import type { CgdRateItem, ClaimGroup } from '../types/cgd';

export interface ScannedCandidateItem {
  id: string;
  selected: boolean;
  code: string;
  name: string;
  categoryId: number;
  categoryName: string;
  group: ClaimGroup;
  unit: string;
  cgdRate: number | null;
  quantity: number;
  hospitalAmount: number | null;
  isUnknown: boolean;
  note?: string;
  rawLine?: string;
}

function makeId(index: number): string {
  return `scan-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Extract numeric tokens from the text AFTER the matched CGD code.
 * Convention on Thai hospital receipts:
 *   <code> <description> [qty] [unit_price] <line_total>
 * The rightmost monetary number is almost always the line total billed by the hospital.
 */
function extractQtyAndAmount(afterCodeText: string): {
  quantity: number;
  hospitalAmount: number | null;
} {
  // Match numbers like 1,500.00 | 250.00 | 250 | 2
  const matches = afterCodeText.match(/\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g);
  if (!matches || matches.length === 0) {
    return { quantity: 1, hospitalAmount: null };
  }

  const parsed = matches
    .map((raw) => ({
      raw,
      hasDecimal: raw.includes('.'),
      value: Number.parseFloat(raw.replace(/,/g, '')),
    }))
    .filter((n) => Number.isFinite(n.value) && n.value >= 0);

  if (parsed.length === 0) {
    return { quantity: 1, hospitalAmount: null };
  }

  // Rightmost decimal number, or rightmost number overall, is treated as line total
  const lastDecimalIdx = [...parsed].reverse().findIndex((n) => n.hasDecimal);
  const amountIdx =
    lastDecimalIdx !== -1 ? parsed.length - 1 - lastDecimalIdx : parsed.length - 1;
  const hospitalAmount = parsed[amountIdx].value;

  // Look backwards from just before the amount for the closest integer quantity (1..99)
  let quantity = 1;
  for (let i = amountIdx - 1; i >= 0; i--) {
    const candidate = parsed[i];
    if (
      !candidate.hasDecimal &&
      Number.isInteger(candidate.value) &&
      candidate.value >= 1 &&
      candidate.value <= 99
    ) {
      quantity = candidate.value;
      break;
    }
  }

  return { quantity, hospitalAmount };
}

/**
 * Parse raw OCR / PDF text into ScannedCandidateItem[] by matching 4-5 digit CGD codes
 * against the official CGD catalog. Matching against the catalog prevents false positives
 * from dates, HN numbers, or receipt numbers, and automatically replaces mangled Thai OCR
 * item names with the exact official CGD name and rate.
 */
export function parseReceiptText(
  rawText: string,
  catalog: CgdRateItem[]
): ScannedCandidateItem[] {
  if (!rawText.trim()) return [];

  const catalogByCode = new Map<string, CgdRateItem>();
  for (const item of catalog) {
    catalogByCode.set(item.code.trim(), item);
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const results: ScannedCandidateItem[] = [];

  lines.forEach((line, idx) => {
    // Find 4-5 digit code tokens (also normalize common OCR lookalikes only if pure 5-char token)
    const tokenRegex = /(?<!\d)(\d{4,5})(?!\d)/g;
    let matchedItem: CgdRateItem | null = null;
    let matchEndIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(line)) !== null) {
      const candidateCode = match[1];
      const found = catalogByCode.get(candidateCode);
      if (found) {
        matchedItem = found;
        matchEndIndex = match.index + match[0].length;
        break;
      }
    }

    if (!matchedItem) return;

    const afterCode = line.slice(matchEndIndex);
    let { quantity, hospitalAmount } = extractQtyAndAmount(afterCode);

    // Fallback: if no price appeared after the CGD code, check the text before the code
    if (hospitalAmount === null) {
      const beforeCode = line.slice(0, matchEndIndex - matchedItem.code.length);
      const fallback = extractQtyAndAmount(beforeCode);
      if (fallback.hospitalAmount !== null) {
        quantity = fallback.quantity;
        hospitalAmount = fallback.hospitalAmount;
      }
    }

    results.push({
      id: makeId(idx),
      selected: true,
      code: matchedItem.code,
      name: matchedItem.name,
      categoryId: matchedItem.categoryId,
      categoryName: matchedItem.categoryName,
      group: matchedItem.group,
      unit: matchedItem.unit,
      cgdRate: matchedItem.rate,
      quantity,
      hospitalAmount,
      isUnknown: false,
      note: matchedItem.note,
      rawLine: line,
    });
  });

  return results;
}

interface GeminiRawRow {
  code?: string | number | null;
  name?: string | null;
  quantity?: number | string | null;
  hospitalAmount?: number | string | null;
}

/**
 * Parse JSON response returned by Gemini Vision (BYOK mode) and hydrate against official CGD catalog.
 */
export function parseGeminiResponse(
  rawResponseText: string,
  catalog: CgdRateItem[]
): ScannedCandidateItem[] {
  const cleaned = rawResponseText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Extract JSON array substring if wrapped in extra prose
  const startIdx = cleaned.indexOf('[');
  const endIdx = cleaned.lastIndexOf(']');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return [];
  }

  let rows: GeminiRawRow[];
  try {
    const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
    if (!Array.isArray(parsed)) return [];
    rows = parsed;
  } catch {
    return [];
  }

  const catalogByCode = new Map<string, CgdRateItem>();
  for (const item of catalog) {
    catalogByCode.set(item.code.trim(), item);
  }

  const results: ScannedCandidateItem[] = [];

  rows.forEach((row, idx) => {
    const code = row.code !== null && row.code !== undefined ? String(row.code).trim() : '';
    const rawName = row.name ? String(row.name).trim() : '';
    if (!code && !rawName) return;

    const parsedQty = Math.max(1, Number.parseInt(String(row.quantity ?? '1'), 10) || 1);
    const rawAmt = row.hospitalAmount;
    const parsedAmt =
      rawAmt === null || rawAmt === undefined || String(rawAmt).trim() === ''
        ? null
        : Math.max(0, Number.parseFloat(String(rawAmt).replace(/,/g, '')) || 0);

    const found = code ? catalogByCode.get(code) : undefined;
    if (found) {
      results.push({
        id: makeId(idx),
        selected: true,
        code: found.code,
        name: found.name,
        categoryId: found.categoryId,
        categoryName: found.categoryName,
        group: found.group,
        unit: found.unit,
        cgdRate: found.rate,
        quantity: parsedQty,
        hospitalAmount: parsedAmt,
        isUnknown: false,
        note: found.note,
      });
    } else {
      const isRoom = rawName.includes('ค่าห้อง') || code.startsWith('21');
      results.push({
        id: makeId(idx),
        selected: true,
        code: code || '-',
        name: rawName || `รายการไม่พบในฐานข้อมูล (${code})`,
        categoryId: isRoom ? 1 : 16,
        categoryName: isRoom ? 'หมวด 1 ค่าห้องและค่าอาหาร' : 'รายการไม่พบในฐานข้อมูล',
        group: isRoom ? 'room' : 'other',
        unit: isRoom ? 'คืน' : 'ครั้ง',
        cgdRate: null,
        quantity: parsedQty,
        hospitalAmount: parsedAmt,
        isUnknown: true,
      });
    }
  });

  return results;
}

/** Re-hydrate a single candidate row when user manually fixes its CGD code in preview */
export function hydrateCandidateByCode(
  candidate: ScannedCandidateItem,
  newCode: string,
  catalog: CgdRateItem[]
): ScannedCandidateItem {
  const trimmed = newCode.trim();
  const found = catalog.find((i) => i.code === trimmed);
  if (found) {
    return {
      ...candidate,
      code: found.code,
      name: found.name,
      categoryId: found.categoryId,
      categoryName: found.categoryName,
      group: found.group,
      unit: found.unit,
      cgdRate: found.rate,
      isUnknown: false,
      note: found.note,
    };
  }
  return {
    ...candidate,
    code: trimmed,
    cgdRate: null,
    isUnknown: true,
    note: undefined,
  };
}

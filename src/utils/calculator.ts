import type {
  CalculatedLineItem,
  CgdRateItem,
  ClaimLineItem,
  ClaimSummary,
} from '../types/cgd';

/** Round to 2 decimal places safely to prevent floating-point drift */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatBaht(value: number): string {
  return roundMoney(value).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function calculateLineItem(
  item: ClaimLineItem,
  roomCapPerNight: number
): CalculatedLineItem {
  const safeQty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
  const safeRoomCap = Number.isFinite(roomCapPerNight) && roomCapPerNight >= 0 ? roomCapPerNight : 0;

  let effectiveUnitCap: number;
  let isOverridden = false;

  if (item.customCap !== null && Number.isFinite(item.customCap) && item.customCap >= 0) {
    effectiveUnitCap = item.customCap;
    const baseCap =
      item.group === 'room' && (item.code === '21201' || item.cgdRate === null)
        ? safeRoomCap
        : item.cgdRate;
    isOverridden = item.isUnknown ? true : item.customCap !== baseCap;
  } else if (item.group === 'room' && (item.code === '21201' || item.cgdRate === null)) {
    effectiveUnitCap = safeRoomCap;
  } else {
    effectiveUnitCap = item.cgdRate !== null && Number.isFinite(item.cgdRate) && item.cgdRate >= 0
      ? item.cgdRate
      : 0;
  }

  const maxReimbursable = roundMoney(effectiveUnitCap * safeQty);

  const hasHospitalAmount =
    item.hospitalAmount !== null &&
    Number.isFinite(item.hospitalAmount) &&
    item.hospitalAmount >= 0;

  const reimbursable = hasHospitalAmount
    ? roundMoney(Math.min(item.hospitalAmount as number, maxReimbursable))
    : maxReimbursable;

  const excess = hasHospitalAmount
    ? roundMoney(Math.max(0, (item.hospitalAmount as number) - reimbursable))
    : 0;

  return {
    ...item,
    quantity: safeQty,
    effectiveUnitCap: roundMoney(effectiveUnitCap),
    maxReimbursable,
    reimbursable,
    excess,
    isOverridden,
  };
}

export function calculateSummary(
  items: ClaimLineItem[],
  roomCapPerNight: number
): { calculatedItems: CalculatedLineItem[]; summary: ClaimSummary } {
  const calculatedItems = items.map((item) => calculateLineItem(item, roomCapPerNight));

  const summary: ClaimSummary = {
    room: { count: 0, reimbursable: 0, hospitalBilled: 0, excess: 0 },
    other: { count: 0, reimbursable: 0, hospitalBilled: 0, excess: 0 },
    totalCount: calculatedItems.length,
    totalReimbursable: 0,
    totalHospitalBilled: 0,
    totalExcess: 0,
    unknownCount: 0,
    overriddenCount: 0,
    hasHospitalAmountInput: false,
  };

  for (const item of calculatedItems) {
    const bucket = item.group === 'room' ? summary.room : summary.other;
    bucket.count += 1;
    bucket.reimbursable = roundMoney(bucket.reimbursable + item.reimbursable);
    bucket.excess = roundMoney(bucket.excess + item.excess);

    if (item.hospitalAmount !== null && Number.isFinite(item.hospitalAmount) && item.hospitalAmount >= 0) {
      bucket.hospitalBilled = roundMoney(bucket.hospitalBilled + item.hospitalAmount);
      summary.hasHospitalAmountInput = true;
    }

    if (item.isUnknown) {
      summary.unknownCount += 1;
    }
    if (item.isOverridden) {
      summary.overriddenCount += 1;
    }
  }

  summary.totalReimbursable = roundMoney(summary.room.reimbursable + summary.other.reimbursable);
  summary.totalHospitalBilled = roundMoney(summary.room.hospitalBilled + summary.other.hospitalBilled);
  summary.totalExcess = roundMoney(summary.room.excess + summary.other.excess);

  return { calculatedItems, summary };
}

/** Fast autocomplete search by CGD code prefix, exact code, or Thai/English name */
export function searchCgdItems(
  items: CgdRateItem[],
  query: string,
  limit = 12
): CgdRateItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return items.slice(0, limit);
  }

  const exactCode: CgdRateItem[] = [];
  const prefixCode: CgdRateItem[] = [];
  const nameOrCategoryMatch: CgdRateItem[] = [];

  for (const item of items) {
    const codeLower = item.code.toLowerCase();
    const nameLower = item.name.toLowerCase();
    const catLower = item.categoryName.toLowerCase();

    if (codeLower === trimmed) {
      exactCode.push(item);
    } else if (codeLower.startsWith(trimmed)) {
      prefixCode.push(item);
    } else if (
      codeLower.includes(trimmed) ||
      nameLower.includes(trimmed) ||
      catLower.includes(trimmed)
    ) {
      nameOrCategoryMatch.push(item);
    }
  }

  return [...exactCode, ...prefixCode, ...nameOrCategoryMatch].slice(0, limit);
}

/**
 * Re-sync saved draft items from localStorage against the latest official CGD dataset.
 * Prevents stale rates/names when the database is updated while a draft is saved.
 */
export function rehydrateDraftItems(
  draftItems: ClaimLineItem[],
  catalog: CgdRateItem[]
): ClaimLineItem[] {
  const byCode = new Map(catalog.map((i) => [i.code.trim(), i]));
  return draftItems.map((item) => {
    const official = byCode.get(item.code.trim());
    if (!official) return item;
    return {
      ...item,
      name: official.name,
      categoryId: official.categoryId,
      categoryName: official.categoryName,
      group: official.group,
      unit: official.unit,
      cgdRate: official.rate,
      isUnknown: false,
      note: official.note,
    };
  });
}

export type SortMode = 'code' | 'added';

/**
 * Sort calculated claim items.
 * - 'code': Section 1 (room) first, then ascending by CGD code (numeric-aware); unknown '-' codes last.
 * - 'added': Preserve insertion order.
 */
export function sortCalculatedItems(
  items: CalculatedLineItem[],
  mode: SortMode
): CalculatedLineItem[] {
  if (mode === 'added') return items;
  return [...items].sort((a, b) => {
    // Section 1 (room) before Section 2 (other)
    if (a.group !== b.group) {
      return a.group === 'room' ? -1 : 1;
    }
    const aUnknownCode = !a.code || a.code === '-';
    const bUnknownCode = !b.code || b.code === '-';
    if (aUnknownCode !== bUnknownCode) {
      return aUnknownCode ? 1 : -1;
    }
    return a.code.localeCompare(b.code, 'en', { numeric: true });
  });
}

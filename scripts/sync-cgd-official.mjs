#!/usr/bin/env node
/**
 * Official CGD Medical Service Fee Sync Script
 * Fetches all public items from https://mbdb.cgd.go.th/mwa-api/mwa/getMedSearch
 * and writes them into src/data/cgd-rates.json with diff stats.
 *
 * Usage:
 *   npm run sync-data
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TARGET_PATH = path.resolve(__dirname, '../src/data/cgd-rates.json');
const API_URL = 'https://mbdb.cgd.go.th/mwa-api/mwa/getMedSearch';
const SOURCE_URL = 'https://mbdb.cgd.go.th/wel/mwa03q040';

function inferCategory(code, name) {
  const cleanName = (name || '').trim();
  const cleanCode = (code || '').trim();

  if (cleanCode.startsWith('21') || cleanName.includes('ค่าห้อง')) {
    return { categoryId: 1, categoryName: 'หมวด 1 ค่าห้องและค่าอาหาร', group: 'room' };
  }
  if (cleanCode.startsWith('1')) {
    return { categoryId: 6, categoryName: 'หมวด 6 ค่าบริการโลหิตและส่วนประกอบ', group: 'other' };
  }
  if (cleanCode.startsWith('2')) {
    return { categoryId: 2, categoryName: 'หมวด 2 ค่าอวัยวะเทียมและอุปกรณ์ฯ', group: 'other' };
  }
  if (cleanCode.startsWith('3')) {
    return { categoryId: 7, categoryName: 'หมวด 7 ค่าตรวจวินิจฉัยทางเทคนิคการแพทย์ (Lab)', group: 'other' };
  }
  if (cleanCode.startsWith('4')) {
    return { categoryId: 8, categoryName: 'หมวด 8 ค่าตรวจวินิจฉัยและรักษาทางรังสีวิทยา', group: 'other' };
  }
  if (/^5[0-4]/.test(cleanCode)) {
    return { categoryId: 9, categoryName: 'หมวด 9 ค่าตรวจวินิจฉัยโดยวิธีพิเศษอื่น ๆ', group: 'other' };
  }
  if (cleanCode.startsWith('55')) {
    return { categoryId: 12, categoryName: 'หมวด 12 ค่าบริการทางการพยาบาล', group: 'other' };
  }
  if (/^5[6-9]/.test(cleanCode)) {
    return { categoryId: 11, categoryName: 'หมวด 11 ค่าทำหัตถการและวิสัญญี', group: 'other' };
  }
  if (/^6[0-3]/.test(cleanCode)) {
    return { categoryId: 13, categoryName: 'หมวด 13 ค่าบริการทางทันตกรรม', group: 'other' };
  }
  if (cleanCode.startsWith('64')) {
    return { categoryId: 14, categoryName: 'หมวด 14 ค่าบริการกายภาพบำบัดและฟื้นฟู', group: 'other' };
  }
  if (/^6[5-9]/.test(cleanCode)) {
    return { categoryId: 15, categoryName: 'หมวด 15 ค่าบริการแพทย์แผนไทยและทางเลือก', group: 'other' };
  }
  return { categoryId: 16, categoryName: 'หมวด 16 ค่าบริการอื่น ๆ', group: 'other' };
}

function cleanText(str) {
  if (!str) return '';
  return String(str).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchBatch(offset, limit) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ medIdName: '', limit, offset }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} at offset ${offset}`);
  }
  return res.json();
}

async function main() {
  console.log('Syncing official CGD dataset from', API_URL);
  const pageSize = 500;
  let offset = 0;
  let totalCount = null;
  const rawRows = [];

  while (totalCount === null || offset < totalCount) {
    const data = await fetchBatch(offset, pageSize);
    if (totalCount === null) {
      totalCount = data?.paginator?.count ?? 0;
      console.log(`Official API reports ${totalCount} total records.`);
    }
    const batch = Array.isArray(data?.results) ? data.results : [];
    if (batch.length === 0) break;
    rawRows.push(...batch);
    offset += batch.length;
    console.log(`Fetched ${offset}/${totalCount}...`);
  }

  let existingMap = new Map();
  if (fs.existsSync(TARGET_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(TARGET_PATH, 'utf8'));
      existingMap = new Map((prev.items || []).map((i) => [i.code, i]));
    } catch {
      // Ignore parse errors
    }
  }

  const byCode = new Map();
  for (const row of rawRows) {
    const code = cleanText(row.medId);
    const name = cleanText(row.medName);
    const rate = Number(row.price);
    if (!code || !name || !Number.isFinite(rate)) continue;

    const unit = cleanText(row.unitName) || 'ครั้ง';
    const note = cleanText(row.remark);
    const cat = inferCategory(code, name);

    byCode.set(code, {
      code,
      name,
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      group: cat.group,
      unit,
      rate,
      ...(note ? { note } : {}),
    });
  }

  // Ensure standard Room & Board entry exists for Section 1 calculation if not included in getMedSearch
  if (![...byCode.values()].some((i) => i.group === 'room')) {
    byCode.set('21101', {
      code: '21101',
      name: 'ค่าห้องและค่าอาหาร (ปรับเพดานต่อคืนได้ตามสิทธิ)',
      categoryId: 1,
      categoryName: 'หมวด 1 ค่าห้องและค่าอาหาร',
      group: 'room',
      unit: 'คืน',
      rate: 1000,
      note: 'สิทธิกรมบัญชีกลางปกติ 1,000 บาท/คืน (ปรับเพดานตามสิทธิหน่วยงานได้ในการ์ดสรุปยอด)',
    });
  }

  const items = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code, 'en'));

  // Safety Guard: abort if upstream returned unexpectedly few records to prevent accidental data wipe
  const MIN_EXPECTED_ITEMS = 1000;
  if (items.length < MIN_EXPECTED_ITEMS) {
    throw new Error(
      `Safety Guard triggered: fetched only ${items.length} items (minimum expected: ${MIN_EXPECTED_ITEMS}). Aborting without overwriting.`
    );
  }

  let added = 0;
  let updated = 0;
  const priceChanges = [];
  for (const item of items) {
    const prev = existingMap.get(item.code);
    if (!prev) {
      added++;
    } else if (prev.rate !== item.rate || prev.name !== item.name) {
      updated++;
      if (prev.rate !== item.rate) {
        priceChanges.push(`- \`${item.code}\` ${item.name}: ${prev.rate} → **${item.rate}** บาท`);
      }
    }
  }
  const removed = [...existingMap.keys()].filter((code) => !byCode.has(code)).length;

  const today = new Date().toISOString().slice(0, 10);
  const output = {
    meta: {
      version: today,
      updatedAt: today,
      sourceUrl: SOURCE_URL,
      circularRef: 'ระบบสืบค้นอัตราค่าบริการสาธารณสุข กรมบัญชีกลาง (mbdb.cgd.go.th)',
      isSampleDataset: false,
      disclaimer:
        'ข้อมูลซิงค์จากระบบสืบค้นอัตราค่าบริการสาธารณสุข กรมบัญชีกลาง (mbdb.cgd.go.th) ณ วันที่อัปเดต',
    },
    items,
  };

  fs.writeFileSync(TARGET_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`\nSync complete -> ${TARGET_PATH}`);
  console.log(`Total: ${items.length} | Added: ${added} | Updated: ${updated} | Removed: ${removed}`);

  if (process.argv.includes('--write-summary')) {
    const summaryPath = path.resolve(__dirname, '../SYNC_SUMMARY.md');
    const summaryLines = [
      `## สรุปการซิงค์ฐานข้อมูลกรมบัญชีกลาง (${today})`,
      '',
      `- แหล่งข้อมูล: ${SOURCE_URL}`,
      `- รายการทั้งหมด: **${items.length}** รายการ`,
      `- เพิ่มใหม่: **${added}** | แก้ไข: **${updated}** | ลบออก: **${removed}**`,
      '',
    ];
    if (priceChanges.length > 0) {
      summaryLines.push('### รายการที่ปรับอัตราเบิกจ่าย', ...priceChanges.slice(0, 50), '');
      if (priceChanges.length > 50) {
        summaryLines.push(`*(และอีก ${priceChanges.length - 50} รายการ — ดูทั้งหมดได้ในแท็บ Files changed)*`, '');
      }
    }
    fs.writeFileSync(summaryPath, summaryLines.join('\n'), 'utf8');
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * Admin script to import/update src/data/cgd-rates.json from a CSV file.
 * Expected CSV headers: code,name,categoryId,unit,rate,note
 *
 * Usage:
 *   npm run import-data -- path/to/cgd-official.csv --version "2026.2" --ref "หนังสือเวียน ว xxx"
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TARGET_PATH = path.resolve(__dirname, '../src/data/cgd-rates.json');

const CATEGORY_NAMES = {
  1: 'หมวด 1 ค่าห้องและค่าอาหาร',
  2: 'หมวด 2 ค่าอวัยวะเทียมและอุปกรณ์ฯ',
  3: 'หมวด 3 ค่ายาและสารอาหารทางเส้นเลือด',
  4: 'หมวด 4 ค่ายากลับบ้าน',
  5: 'หมวด 5 ค่าเวชภัณฑ์ที่มิใช่ยา',
  6: 'หมวด 6 ค่าบริการโลหิตและส่วนประกอบ',
  7: 'หมวด 7 ค่าตรวจวินิจฉัยทางเทคนิคการแพทย์ (Lab)',
  8: 'หมวด 8 ค่าตรวจวินิจฉัยและรักษาทางรังสีวิทยา',
  9: 'หมวด 9 ค่าตรวจวินิจฉัยโดยวิธีพิเศษอื่น ๆ',
  10: 'หมวด 10 ค่าอุปกรณ์ของใช้และเครื่องมือแพทย์',
  11: 'หมวด 11 ค่าทำหัตถการและวิสัญญี',
  12: 'หมวด 12 ค่าบริการทางการพยาบาล',
  13: 'หมวด 13 ค่าบริการทางทันตกรรม',
  14: 'หมวด 14 ค่าบริการกายภาพบำบัดและฟื้นฟู',
  15: 'หมวด 15 ค่าบริการแพทย์แผนไทยและทางเลือก',
  16: 'หมวด 16 ค่าบริการอื่น ๆ',
};

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const args = process.argv.slice(2);
const csvPath = args.find((a) => !a.startsWith('--'));
if (!csvPath) {
  console.error('Usage: npm run import-data -- <path-to-csv> [--version "2026.2"] [--ref "ว xxx"]');
  process.exit(1);
}

const getFlag = (name, fallback) => {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};

const raw = fs.readFileSync(path.resolve(csvPath), 'utf8').replace(/^\uFEFF/, '');
const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
if (lines.length < 2) {
  console.error('CSV file must have a header row and at least one data row.');
  process.exit(1);
}

const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
const col = (name) => headers.indexOf(name.toLowerCase());

const codeIdx = col('code');
const nameIdx = col('name');
const catIdx = col('categoryid');
const unitIdx = col('unit');
const rateIdx = col('rate');
const noteIdx = col('note');

if (codeIdx === -1 || nameIdx === -1 || rateIdx === -1) {
  console.error('CSV must contain at least columns: code, name, rate');
  process.exit(1);
}

const existing = JSON.parse(fs.readFileSync(TARGET_PATH, 'utf8'));
const existingMap = new Map(existing.items.map((item) => [item.code, item]));

const nextItems = [];
const seen = new Set();
let added = 0;
let updated = 0;

for (let i = 1; i < lines.length; i++) {
  const row = parseCsvLine(lines[i]);
  const code = row[codeIdx]?.trim();
  const name = row[nameIdx]?.trim();
  const rate = Number.parseFloat((row[rateIdx] || '0').replace(/,/g, ''));

  if (!code || !name || !Number.isFinite(rate) || seen.has(code)) continue;
  seen.add(code);

  const categoryId = catIdx !== -1 ? Number.parseInt(row[catIdx], 10) || 16 : 16;
  const item = {
    code,
    name,
    categoryId,
    categoryName: CATEGORY_NAMES[categoryId] || `หมวด ${categoryId}`,
    group: categoryId === 1 ? 'room' : 'other',
    unit: (unitIdx !== -1 && row[unitIdx]) || 'ครั้ง',
    rate,
    ...(noteIdx !== -1 && row[noteIdx] ? { note: row[noteIdx] } : {}),
  };

  const prev = existingMap.get(code);
  if (!prev) {
    added++;
  } else if (prev.rate !== item.rate || prev.name !== item.name) {
    updated++;
  }

  nextItems.push(item);
}

const removed = existing.items.filter((i) => !seen.has(i.code)).length;
const today = new Date().toISOString().slice(0, 10);

const output = {
  meta: {
    version: getFlag('version', today),
    updatedAt: today,
    sourceUrl: 'https://www.cgd.go.th',
    circularRef: getFlag('ref', 'นำเข้าจากฐานข้อมูลอัตราค่าบริการสาธารณสุข กรมบัญชีกลาง'),
    isSampleDataset: false,
    disclaimer: 'ข้อมูลอ้างอิงตามประกาศกรมบัญชีกลาง ณ วันที่อัปเดต กรุณาตรวจสอบกับประกาศล่าสุดหากมีการเปลี่ยนแปลง',
  },
  items: nextItems,
};

fs.writeFileSync(TARGET_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Updated ${TARGET_PATH}`);
console.log(`Total: ${nextItems.length} | Added: ${added} | Updated: ${updated} | Removed: ${removed}`);

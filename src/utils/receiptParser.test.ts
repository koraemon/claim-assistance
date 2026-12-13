import { describe, expect, it } from 'vitest';
import cgdData from '../data/cgd-rates.json';
import type { CgdDataset } from '../types/cgd';
import {
  extractReceiptNumber,
  hydrateCandidateByCode,
  parseGeminiReceiptResult,
  parseGeminiResponse,
  parseReceiptText,
} from './receiptParser';

const dataset = cgdData as CgdDataset;

describe('parseReceiptText (Local OCR / PDF)', () => {
  it('extracts official CGD items with quantity and line total from noisy Thai OCR lines', () => {
    const sampleOcr = `
      โรงพยาบาลตัวอย่าง วันที่ 13/12/2569
      ใบเสร็จรับเงิน เลขที่ 690012345
      32004 ตรวจไขมันในเลือด Lipid prof1le 1 250.00
      32204 กาsทดสอบน้ำตาล OGTT 1 200.00
      31001 ตรวจปัสสาวะ UA 2 150.00
      21201 ค่าห้องพิเศษ 2 1,800.00 3,600.00
      รวมเงินทั้งสิ้น 4,200.00 บาท
    `;

    const items = parseReceiptText(sampleOcr, dataset.items);
    expect(items).toHaveLength(4);

    // 32004 Lipid profile — official name & rate 200 hydrated automatically
    expect(items[0].code).toBe('32004');
    expect(items[0].cgdRate).toBe(200);
    expect(items[0].quantity).toBe(1);
    expect(items[0].hospitalAmount).toBe(250);
    expect(items[0].isUnknown).toBe(false);

    // 32204 OGTT — official rate 170
    expect(items[1].code).toBe('32204');
    expect(items[1].cgdRate).toBe(170);
    expect(items[1].hospitalAmount).toBe(200);

    // 31001 UA — qty 2, billed 150
    expect(items[2].code).toBe('31001');
    expect(items[2].cgdRate).toBe(60);
    expect(items[2].quantity).toBe(2);
    expect(items[2].hospitalAmount).toBe(150);

    // 21201 Private Room — qty 2, unit price 1,800, line total 3,600 (takes rightmost total!)
    expect(items[3].code).toBe('21201');
    expect(items[3].group).toBe('room');
    expect(items[3].quantity).toBe(2);
    expect(items[3].hospitalAmount).toBe(3600);
  });

  it('handles Thai hospital table format where Qty and Amount appear BEFORE CGD code', () => {
    const tableOcr = `
      Creatinine 1 230.00 32202 Creatinine
      Uric Acid 1 230.00 32205 Uric acid (Urate)(Quantitative)
      Lipid profile (Chol, Tri, HDL, LDL-cal) 1 920.00 32004 Lipid profile
      SGPT (ALT) 1 210.00 32311 SGPT (ALT Alanine aminotransferase)
      ค่าบริการผู้ป่วยนอก 1 250.00 55021 ค่าบริการผู้ป่วยนอก นอกเวลาราชการ
    `;
    const items = parseReceiptText(tableOcr, dataset.items);
    expect(items).toHaveLength(5);
    expect(items.map((i) => [i.code, i.quantity, i.hospitalAmount])).toEqual([
      ['32202', 1, 230],
      ['32205', 1, 230],
      ['32004', 1, 920],
      ['32311', 1, 210],
      ['55021', 1, 250],
    ]);
  });

  it('handles lines where hospital amount is missing', () => {
    const items = parseReceiptText('32004 Lipid profile', dataset.items);
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(1);
    expect(items[0].hospitalAmount).toBeNull();
  });

  it('ignores non-CGD numbers like years and receipt numbers', () => {
    const items = parseReceiptText('วันที่ 2569 ใบเสร็จ 99887 โทร 02470', dataset.items);
    expect(items).toHaveLength(0);
  });
});

describe('parseGeminiResponse (BYOK Gemini Vision)', () => {
  it('parses fenced JSON array and hydrates known + unknown items', () => {
    const geminiOutput = `
      \`\`\`json
      [
        { "code": "32004", "name": "Lipid profile", "quantity": 1, "hospitalAmount": 250 },
        { "code": "99999", "name": "ค่ายานอกบัญชี", "quantity": 1, "hospitalAmount": 450 }
      ]
      \`\`\`
    `;

    const items = parseGeminiResponse(geminiOutput, dataset.items);
    expect(items).toHaveLength(2);

    expect(items[0].code).toBe('32004');
    expect(items[0].cgdRate).toBe(200);
    expect(items[0].isUnknown).toBe(false);

    expect(items[1].code).toBe('99999');
    expect(items[1].name).toBe('ค่ายานอกบัญชี');
    expect(items[1].cgdRate).toBeNull();
    expect(items[1].isUnknown).toBe(true);
    expect(items[1].hospitalAmount).toBe(450);
  });

  it('returns empty array on malformed JSON', () => {
    expect(parseGeminiResponse('not json at all', dataset.items)).toEqual([]);
  });
});

describe('hydrateCandidateByCode', () => {
  it('upgrades an unknown candidate to a known official CGD item when user fixes code', () => {
    const items = parseGeminiResponse(
      '[{"code":"32000","name":"Lipid","quantity":1,"hospitalAmount":250}]',
      dataset.items
    );
    expect(items[0].isUnknown).toBe(true);

    const fixed = hydrateCandidateByCode(items[0], '32004', dataset.items);
    expect(fixed.isUnknown).toBe(false);
    expect(fixed.cgdRate).toBe(200);
    expect(fixed.name).toContain('Lipid profile');
  });
});

describe('extractReceiptNumber', () => {
  it('extracts receipt/document numbers across diverse Thai and English hospital labels', () => {
    expect(extractReceiptNumber('ใบเสร็จรับเงิน เลขที่ใบเสร็จ: 690012345')).toBe('690012345');
    expect(extractReceiptNumber('ใบเสร็จเลขที่ RC-69/00421 วันที่ 13/12/2569')).toBe('RC-69/00421');
    expect(extractReceiptNumber('เลขที่เอกสาร : DOC-2026-8891')).toBe('DOC-2026-8891');
    expect(extractReceiptNumber('HN. 1443124   Case No. 1008461335')).toBe('1008461335');
    expect(extractReceiptNumber('Receipt No.: INV-998877')).toBe('INV-998877');
  });

  it('ignores national ID lines to preserve PDPA safety', () => {
    expect(extractReceiptNumber('เลขที่บัตรประชาชน: 1100800123456')).toBeNull();
  });

  it('extracts receiptNo and items from Gemini structured JSON response', () => {
    const res = parseGeminiReceiptResult(
      '```json\n{"receiptNo":"1008461335","items":[{"code":"32004","name":"Lipid","quantity":1,"hospitalAmount":920}]}\n```',
      dataset.items
    );
    expect(res.receiptNo).toBe('1008461335');
    expect(res.items).toHaveLength(1);
    expect(res.items[0].code).toBe('32004');
    expect(res.items[0].hospitalAmount).toBe(920);
  });
});

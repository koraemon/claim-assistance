import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import cgdData from '../data/cgd-rates.json';
import type { CgdDataset } from '../types/cgd';
import { calculateLineItem, searchCgdItems } from './calculator';
import { parseGeminiResponse, parseReceiptText } from './receiptParser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '..');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Security & PDPA Static Code Audit', () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);

  it('contains no unsafe DOM injection or dynamic code execution sinks', () => {
    const forbiddenPatterns = [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\s*=/,
      /\.outerHTML\s*=/,
      /document\.write\s*\(/,
      /\beval\s*\(/,
      /new\s+Function\s*\(/,
    ];

    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(pattern.test(content), `Forbidden pattern ${pattern} found in ${file}`).toBe(false);
      }
    }
  });

  it('contains no hardcoded API keys or secret tokens', () => {
    const secretPatterns = [
      /AIzaSy[0-9A-Za-z_-]{20,}/,
      /sk-[0-9A-Za-z]{20,}/,
      /ghp_[0-9A-Za-z]{20,}/,
      /github_pat_[0-9A-Za-z_]{20,}/,
    ];

    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of secretPatterns) {
        expect(pattern.test(content), `Potential secret found in ${file}`).toBe(false);
      }
    }
  });

  it('only makes outbound fetch() calls inside ocrEngine.ts to official Google Gemini BYOK endpoint', () => {
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const hasFetch = /\bfetch\s*\(/.test(content);
      if (hasFetch) {
        expect(path.basename(file)).toBe('ocrEngine.ts');
        expect(content).toContain('https://generativelanguage.googleapis.com/');
      }
    }
  });

  it('contains strict CSP and no third-party analytics or tracking scripts in index.html', () => {
    const indexHtml = fs.readFileSync(path.resolve(SRC_DIR, '../index.html'), 'utf8');
    expect(indexHtml).toContain('name="referrer" content="no-referrer"');
    expect(indexHtml).toContain('http-equiv="Content-Security-Policy"');
    expect(indexHtml).toContain("object-src 'none'");
    expect(indexHtml).not.toContain('connect-src *');
    expect(indexHtml).not.toMatch(/googletagmanager|google-analytics|fbevents|hotjar|mixpanel/i);
  });
});

describe('Input Sanitization & Robustness Security Tests', () => {
  const dataset = cgdData as CgdDataset;

  it('handles XSS-like strings safely as plain data in search and parser', () => {
    const xssPayload = '<img src=x onerror=alert(1)> 32004 250.00';
    expect(() => searchCgdItems(dataset.items, xssPayload)).not.toThrow();

    const parsed = parseReceiptText(xssPayload, dataset.items);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].code).toBe('32004');
    // Official name replaces untrusted text completely
    expect(parsed[0].name).not.toContain('<img');
  });

  it('safely handles prototype pollution payloads in Gemini JSON response', () => {
    const maliciousJson =
      '[{"__proto__":{"polluted":true},"code":"32004","name":"Test","quantity":1,"hospitalAmount":100}]';
    const parsed = parseGeminiResponse(maliciousJson, dataset.items);
    expect(parsed).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('guards against negative, NaN, and Infinity values in financial calculations', () => {
    const res = calculateLineItem(
      {
        id: 'sec-1',
        code: '32004',
        name: 'Lipid profile',
        categoryId: 7,
        categoryName: 'หมวด 7',
        group: 'other',
        unit: 'Test',
        cgdRate: Number.POSITIVE_INFINITY,
        customCap: -500,
        quantity: -3,
        hospitalAmount: Number.NaN,
        isUnknown: false,
      },
      -1000
    );

    expect(res.reimbursable).toBe(0);
    expect(res.excess).toBe(0);
    expect(Number.isFinite(res.effectiveUnitCap)).toBe(true);
  });

  it('verifies official CGD dataset integrity', () => {
    expect(dataset.meta.isSampleDataset).toBe(false);
    expect(dataset.meta.sourceUrl).toBe('https://mbdb.cgd.go.th/wel/mwa03q040');
    expect(dataset.items.length).toBeGreaterThanOrEqual(1500);
    for (const item of dataset.items) {
      expect(item.code.length).toBeGreaterThan(0);
      expect(Number.isFinite(item.rate) && item.rate >= 0).toBe(true);
    }
  });
});

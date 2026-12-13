import { describe, expect, it } from 'vitest';
import cgdData from '../data/cgd-rates.json';
import type { CgdDataset, ClaimLineItem } from '../types/cgd';
import {
  calculateLineItem,
  calculateSummary,
  formatBaht,
  rehydrateDraftItems,
  roundMoney,
  searchCgdItems,
  sortCalculatedItems,
} from './calculator';

const dataset = cgdData as CgdDataset;

const makeItem = (overrides: Partial<ClaimLineItem> = {}): ClaimLineItem => ({
  id: '1',
  code: '31001',
  name: 'Urinalysis (UA)',
  categoryId: 7,
  categoryName: 'หมวด 7 ค่าตรวจวินิจฉัยทางเทคนิคการแพทย์ (Lab)',
  group: 'other',
  unit: 'ครั้ง',
  cgdRate: 50,
  customCap: null,
  quantity: 1,
  hospitalAmount: null,
  isUnknown: false,
  ...overrides,
});

describe('roundMoney & formatBaht', () => {
  it('avoids floating point drift', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(100.005)).toBe(100.01);
    expect(roundMoney(Number.NaN)).toBe(0);
  });

  it('formats Thai Baht with 2 decimals', () => {
    expect(formatBaht(1500)).toBe('1,500.00');
    expect(formatBaht(50.5)).toBe('50.50');
  });
});

describe('calculateLineItem', () => {
  it('uses CGD cap * qty when hospitalAmount is omitted (optional)', () => {
    const res = calculateLineItem(makeItem({ cgdRate: 50, quantity: 2, hospitalAmount: null }), 1000);
    expect(res.effectiveUnitCap).toBe(50);
    expect(res.maxReimbursable).toBe(100);
    expect(res.reimbursable).toBe(100);
    expect(res.excess).toBe(0);
    expect(res.isOverridden).toBe(false);
  });

  it('caps reimbursement when hospital bills MORE than CGD cap and computes excess', () => {
    const res = calculateLineItem(makeItem({ cgdRate: 50, quantity: 2, hospitalAmount: 180 }), 1000);
    expect(res.maxReimbursable).toBe(100);
    expect(res.reimbursable).toBe(100);
    expect(res.excess).toBe(80);
  });

  it('uses hospital billed amount when hospital bills LESS than CGD cap (no over-reimbursement)', () => {
    const res = calculateLineItem(makeItem({ cgdRate: 90, quantity: 1, hospitalAmount: 65 }), 1000);
    expect(res.maxReimbursable).toBe(90);
    expect(res.reimbursable).toBe(65);
    expect(res.excess).toBe(0);
  });

  it('applies roomCapPerNight for private room (21201) and keeps exact CGD rate for general/observation bed', () => {
    const privateRoom = makeItem({
      code: '21201',
      group: 'room',
      categoryId: 1,
      cgdRate: 1000,
      quantity: 3,
      hospitalAmount: 6000,
    });

    const defaultCap = calculateLineItem(privateRoom, 1000);
    expect(defaultCap.reimbursable).toBe(3000);
    expect(defaultCap.excess).toBe(3000);

    const higherOrgCap = calculateLineItem(privateRoom, 1500);
    expect(higherOrgCap.reimbursable).toBe(4500);
    expect(higherOrgCap.excess).toBe(1500);

    const generalBed = makeItem({
      code: '21101',
      group: 'room',
      categoryId: 1,
      cgdRate: 400,
      quantity: 2,
      hospitalAmount: 1000,
    });
    expect(calculateLineItem(generalBed, 1500).reimbursable).toBe(800);
  });

  it('respects per-line customCap override (isolated to that item)', () => {
    const res = calculateLineItem(
      makeItem({ cgdRate: 50, customCap: 60, quantity: 2, hospitalAmount: 150 }),
      1000
    );
    expect(res.effectiveUnitCap).toBe(60);
    expect(res.reimbursable).toBe(120);
    expect(res.excess).toBe(30);
    expect(res.isOverridden).toBe(true);
  });

  it('handles unknown items defaulting to 0 and allows manual cap or explicit 0', () => {
    const unknownDefault = calculateLineItem(
      makeItem({ code: '99999', cgdRate: null, isUnknown: true, hospitalAmount: 500 }),
      1000
    );
    expect(unknownDefault.reimbursable).toBe(0);
    expect(unknownDefault.excess).toBe(500);

    const unknownWithCustom = calculateLineItem(
      makeItem({ code: '99999', cgdRate: null, customCap: 300, isUnknown: true, hospitalAmount: 500 }),
      1000
    );
    expect(unknownWithCustom.reimbursable).toBe(300);
    expect(unknownWithCustom.excess).toBe(200);
  });

  it('handles zero or negative quantity gracefully', () => {
    const res = calculateLineItem(makeItem({ quantity: 0, hospitalAmount: 100 }), 1000);
    expect(res.maxReimbursable).toBe(0);
    expect(res.reimbursable).toBe(0);
    expect(res.excess).toBe(100);
  });
});

describe('calculateSummary', () => {
  it('splits totals cleanly into Section 1 (Room) and Section 2 (Other)', () => {
    const items: ClaimLineItem[] = [
      makeItem({
        id: 'r1',
        code: '21201',
        group: 'room',
        categoryId: 1,
        cgdRate: 1000,
        quantity: 2,
        hospitalAmount: 3500,
      }),
      makeItem({
        id: 'o1',
        code: '31001',
        group: 'other',
        cgdRate: 50,
        quantity: 1,
        hospitalAmount: 80,
      }),
      makeItem({
        id: 'o2',
        code: '41001',
        group: 'other',
        cgdRate: 200,
        quantity: 1,
        hospitalAmount: null, // Optional
      }),
      makeItem({
        id: 'u1',
        code: '88888',
        group: 'other',
        cgdRate: null,
        isUnknown: true,
        quantity: 1,
        hospitalAmount: 120,
      }),
    ];

    const { summary } = calculateSummary(items, 1500);

    // Room: 2 nights * 1500 = 3000 reimbursable, 3500 billed, 500 excess
    expect(summary.room.count).toBe(1);
    expect(summary.room.reimbursable).toBe(3000);
    expect(summary.room.hospitalBilled).toBe(3500);
    expect(summary.room.excess).toBe(500);

    // Other: 50 + 200 + 0 = 250 reimbursable; billed = 80 + 120 = 200; excess = 30 + 0 + 120 = 150
    expect(summary.other.count).toBe(3);
    expect(summary.other.reimbursable).toBe(250);
    expect(summary.other.hospitalBilled).toBe(200);
    expect(summary.other.excess).toBe(150);

    expect(summary.totalCount).toBe(4);
    expect(summary.totalReimbursable).toBe(3250);
    expect(summary.totalExcess).toBe(650);
    expect(summary.unknownCount).toBe(1);
    expect(summary.hasHospitalAmountInput).toBe(true);
  });
});

describe('searchCgdItems', () => {
  it('ranks exact code match first', () => {
    const results = searchCgdItems(dataset.items, '31001');
    expect(results[0]?.code).toBe('31001');
  });

  it('finds items by Thai or English partial name and official codes 32004 / 32204', () => {
    const lipidResults = searchCgdItems(dataset.items, '32004');
    expect(lipidResults[0]?.code).toBe('32004');
    expect(lipidResults[0]?.rate).toBe(200);

    const ogttResults = searchCgdItems(dataset.items, '32204');
    expect(ogttResults[0]?.code).toBe('32204');
    expect(ogttResults[0]?.rate).toBe(170);

    const engResults = searchCgdItems(dataset.items, 'cholesterol');
    expect(engResults.some((i) => i.code === '32501')).toBe(true);
  });

  it('returns empty array for unknown code', () => {
    const results = searchCgdItems(dataset.items, 'ZZZZZ999');
    expect(results).toHaveLength(0);
  });
});

describe('rehydrateDraftItems', () => {
  it('refreshes stale saved draft rates (e.g. 32202/32311) to latest official CGD rates while keeping user qty/hospitalAmount', () => {
    const staleDraft: ClaimLineItem[] = [
      makeItem({
        code: '32202',
        name: 'Creatinine (Cr) old',
        cgdRate: 50,
        quantity: 2,
        hospitalAmount: 120,
      }),
      makeItem({
        code: '32311',
        name: 'SGPT old',
        cgdRate: 50,
        quantity: 1,
        hospitalAmount: null,
      }),
    ];

    const refreshed = rehydrateDraftItems(staleDraft, dataset.items);
    expect(refreshed[0].cgdRate).toBe(40);
    expect(refreshed[0].quantity).toBe(2);
    expect(refreshed[0].hospitalAmount).toBe(120);
    expect(refreshed[1].cgdRate).toBe(40);
  });
});

describe('sortCalculatedItems', () => {
  it('sorts Section 1 (room) first, then ascending by CGD code', () => {
    const items = [
      calculateLineItem(makeItem({ id: '1', code: '32205', group: 'other' }), 1000),
      calculateLineItem(makeItem({ id: '2', code: '32004', group: 'other' }), 1000),
      calculateLineItem(makeItem({ id: '3', code: '55021', group: 'other' }), 1000),
      calculateLineItem(makeItem({ id: '4', code: '21201', group: 'room' }), 1000),
      calculateLineItem(makeItem({ id: '5', code: '-', group: 'other', isUnknown: true }), 1000),
    ];

    const sorted = sortCalculatedItems(items, 'code');
    expect(sorted.map((i) => i.code)).toEqual(['21201', '32004', '32205', '55021', '-']);
  });
});

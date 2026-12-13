export type ClaimGroup = 'room' | 'other';

export interface CgdRateItem {
  code: string;
  name: string;
  categoryId: number;
  categoryName: string;
  group: ClaimGroup;
  unit: string;
  rate: number;
  note?: string;
}

export interface CgdDataset {
  meta: {
    version: string;
    updatedAt: string;
    sourceUrl: string;
    circularRef: string;
    isSampleDataset: boolean;
    disclaimer: string;
  };
  items: CgdRateItem[];
}

export interface ClaimLineItem {
  id: string;
  code: string;
  name: string;
  categoryId: number;
  categoryName: string;
  group: ClaimGroup;
  unit: string;
  /** Official CGD unit rate (null if unknown / not found in dataset) */
  cgdRate: number | null;
  /** User-overridden unit cap for this receipt only (null = use default) */
  customCap: number | null;
  quantity: number;
  /** Total amount billed by the hospital for this line (null = optional / not provided) */
  hospitalAmount: number | null;
  /** True when the code was not found in the local CGD dataset */
  isUnknown: boolean;
  note?: string;
}

export interface CalculatedLineItem extends ClaimLineItem {
  effectiveUnitCap: number;
  maxReimbursable: number;
  reimbursable: number;
  excess: number;
  isOverridden: boolean;
}

export interface ClaimSummary {
  room: {
    count: number;
    reimbursable: number;
    hospitalBilled: number;
    excess: number;
  };
  other: {
    count: number;
    reimbursable: number;
    hospitalBilled: number;
    excess: number;
  };
  totalCount: number;
  totalReimbursable: number;
  totalHospitalBilled: number;
  totalExcess: number;
  unknownCount: number;
  overriddenCount: number;
  hasHospitalAmountInput: boolean;
}

export const CGD_CATEGORIES: Record<number, string> = {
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

export const DEFAULT_ROOM_CAP_PER_NIGHT = 1000;

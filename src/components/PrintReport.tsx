import type { CalculatedLineItem, CgdDataset, ClaimSummary } from '../types/cgd';
import { formatBaht } from '../utils/calculator';

interface PrintReportProps {
  items: CalculatedLineItem[];
  summary: ClaimSummary;
  roomCapPerNight: number;
  receiptNo: string;
  meta: CgdDataset['meta'];
}

export function PrintReport({
  items,
  summary,
  roomCapPerNight,
  receiptNo,
  meta,
}: PrintReportProps) {
  const printedDate = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="print-only hidden bg-white text-slate-900">
      <div className="border-b-2 border-slate-900 pb-3">
        <h1 className="text-lg font-bold">
          เอกสารสรุปรายการคำนวณสิทธิเบิกค่ารักษาพยาบาล (อ้างอิงอัตรากรมบัญชีกลาง)
        </h1>
        <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
          <span>
            ฐานข้อมูลอ้างอิง: กรมบัญชีกลาง ({meta.sourceUrl}) ณ วันที่ {meta.updatedAt} (เวอร์ชั่น{' '}
            {meta.version})
          </span>
          <span>วันที่จัดทำเอกสาร: {printedDate}</span>
        </div>
        {receiptNo.trim() && (
          <p className="mt-1 text-xs font-semibold text-slate-800">
            เลขที่ใบเสร็จ / เอกสารอ้างอิง: <span className="font-mono">{receiptNo.trim()}</span>
          </p>
        )}
      </div>

      {/* 2-Part Summary Box */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-600">ส่วนที่ 1: ค่าห้องและค่าอาหาร</p>
          <p className="tabular-nums mt-1 text-lg font-bold">
            {formatBaht(summary.room.reimbursable)} บาท
          </p>
          <p className="text-[11px] text-slate-500">
            เพดานอ้างอิง {formatBaht(roomCapPerNight)} บาท/คืน ({summary.room.count} รายการ)
          </p>
        </div>

        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-600">ส่วนที่ 2: ค่าใช้จ่ายส่วนอื่น ๆ</p>
          <p className="tabular-nums mt-1 text-lg font-bold">
            {formatBaht(summary.other.reimbursable)} บาท
          </p>
          <p className="text-[11px] text-slate-500">
            หมวด 2–16 ({summary.other.count} รายการ)
          </p>
        </div>

        <div className="rounded-lg border-2 border-slate-900 bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">ยอดรวมเบิกได้ทั้งหมด</p>
          <p className="tabular-nums mt-1 text-xl font-bold">
            {formatBaht(summary.totalReimbursable)} บาท
          </p>
          {summary.hasHospitalAmountInput && (
            <p className="text-[11px] text-slate-600">
              ส่วนเกินที่จ่ายเอง: {formatBaht(summary.totalExcess)} บาท
            </p>
          )}
        </div>
      </div>

      {/* Itemized Table */}
      <table className="mt-5 w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-slate-400 bg-slate-100 text-left">
            <th className="py-2 pr-2 pl-2">#</th>
            <th className="px-2 py-2">รหัส</th>
            <th className="px-2 py-2">รายการ / กลุ่ม</th>
            <th className="px-2 py-2 text-right">จำนวน</th>
            <th className="px-2 py-2 text-right">รพ. คิด</th>
            <th className="px-2 py-2 text-right">เพดาน/หน่วย</th>
            <th className="px-2 py-2 text-right">เบิกได้จริง</th>
            <th className="py-2 pr-2 pl-2 text-right">ส่วนเกิน</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td className="py-2 pr-2 pl-2 text-slate-500">{idx + 1}</td>
              <td className="px-2 py-2 font-mono font-semibold">{item.code}</td>
              <td className="px-2 py-2">
                <div className="font-medium">{item.name}</div>
                <div className="text-[10px] text-slate-500">
                  {item.group === 'room' ? 'ส่วนที่ 1: ค่าห้อง' : 'ส่วนที่ 2: ส่วนอื่น ๆ'}
                  {item.isUnknown ? ' • [ไม่พบในฐานข้อมูล - ระบุเพดานเอง]' : ''}
                  {item.isOverridden && !item.isUnknown ? ' • [ปรับเพดานเฉพาะใบนี้]' : ''}
                </div>
              </td>
              <td className="tabular-nums px-2 py-2 text-right">
                {item.quantity} {item.unit}
              </td>
              <td className="tabular-nums px-2 py-2 text-right">
                {item.hospitalAmount !== null ? formatBaht(item.hospitalAmount) : '-'}
              </td>
              <td className="tabular-nums px-2 py-2 text-right">
                {formatBaht(item.effectiveUnitCap)}
              </td>
              <td className="tabular-nums px-2 py-2 text-right font-semibold">
                {formatBaht(item.reimbursable)}
              </td>
              <td className="tabular-nums py-2 pr-2 pl-2 text-right">
                {item.excess > 0 ? formatBaht(item.excess) : '0.00'}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-900 font-bold">
            <td colSpan={4} className="py-2 pr-2 pl-2">
              รวมทั้งหมด ({summary.totalCount} รายการ)
            </td>
            <td className="tabular-nums px-2 py-2 text-right">
              {summary.hasHospitalAmountInput ? formatBaht(summary.totalHospitalBilled) : '-'}
            </td>
            <td className="px-2 py-2" />
            <td className="tabular-nums px-2 py-2 text-right">
              {formatBaht(summary.totalReimbursable)}
            </td>
            <td className="tabular-nums py-2 pr-2 pl-2 text-right">
              {formatBaht(summary.totalExcess)}
            </td>
          </tr>
        </tfoot>
      </table>

      <p className="mt-6 text-[10px] text-slate-500">
        หมายเหตุ: เอกสารนี้จัดทำเพื่อช่วยตรวจสอบและสรุปยอดประกอบการยื่นเบิกเท่านั้น
        ไม่มีการจัดเก็บข้อมูลส่วนบุคคลของผู้ป่วยบนเซิร์ฟเวอร์ (PDPA)
        — หากใช้เครื่องคอมพิวเตอร์ส่วนรวม กรุณาลบไฟล์หลังใช้งาน
      </p>
    </div>
  );
}

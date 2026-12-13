import { AlertTriangle, Check, Copy, Printer, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_ROOM_CAP_PER_NIGHT, type ClaimSummary } from '../types/cgd';
import { formatBaht, roundMoney } from '../utils/calculator';

interface SummaryCardProps {
  summary: ClaimSummary;
  roomCapPerNight: number;
  receiptNo: string;
  onChangeReceiptNo: (value: string) => void;
  onChangeRoomCap: (value: number) => void;
  onPrintPdf: () => void;
}

export function SummaryCard({
  summary,
  roomCapPerNight,
  receiptNo,
  onChangeReceiptNo,
  onChangeRoomCap,
  onPrintPdf,
}: SummaryCardProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyText = async (key: string, textValue: string) => {
    try {
      await navigator.clipboard.writeText(textValue);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = textValue;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    }
  };

  const handleCopy = (key: string, amount: number) =>
    handleCopyText(key, roundMoney(amount).toFixed(2));

  return (
    <>
      <aside className="no-print space-y-4 lg:sticky lg:top-20">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">สรุปยอดเบิก (แยกตามระบบหน่วยงาน)</h2>

          {/* Receipt Number Row (Optional, 1-Click Copy) */}
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <label
              htmlFor="summary-receipt-no"
              className="block text-[11px] font-medium text-slate-500"
            >
              เลขที่ใบเสร็จ / เอกสาร (ไม่บังคับ)
            </label>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                id="summary-receipt-no"
                type="text"
                value={receiptNo}
                onChange={(e) => onChangeReceiptNo(e.target.value)}
                placeholder="เช่น 1008461335 หรือ RC-69/001"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!receiptNo.trim()}
                onClick={() => handleCopyText('receiptNo', receiptNo.trim())}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copiedKey === 'receiptNo' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Section 1: Room & Board */}
          <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-indigo-900">
                  ส่วนที่ 1: ค่าห้องและค่าอาหาร
                </span>
                <p className="text-[11px] text-indigo-700/80">
                  {summary.room.count} รายการ
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('room', summary.room.reimbursable)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100"
              >
                {copiedKey === 'room' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="tabular-nums mt-2 text-2xl font-bold text-indigo-950">
              {formatBaht(summary.room.reimbursable)}{' '}
              <span className="text-xs font-normal text-indigo-700">บาท</span>
            </div>

            {/* Configurable Room Cap per night */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-indigo-100 pt-2.5">
              <label
                htmlFor="room-cap-input"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-800"
              >
                <SlidersHorizontal className="h-3 w-3" />
                เพดานค่าห้อง/คืน:
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="room-cap-input"
                  type="number"
                  min={0}
                  step={100}
                  value={roomCapPerNight}
                  onChange={(e) =>
                    onChangeRoomCap(Math.max(0, Number.parseFloat(e.target.value) || 0))
                  }
                  className="tabular-nums w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-right text-xs font-semibold text-indigo-950 focus:border-indigo-500 focus:outline-none"
                />
                {roomCapPerNight !== DEFAULT_ROOM_CAP_PER_NIGHT && (
                  <button
                    type="button"
                    onClick={() => onChangeRoomCap(DEFAULT_ROOM_CAP_PER_NIGHT)}
                    className="text-[11px] text-indigo-600 underline hover:text-indigo-800"
                  >
                    1,000
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Other Expenses */}
          <div className="mt-3 rounded-xl border border-teal-100 bg-teal-50/50 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-teal-900">
                  ส่วนที่ 2: ค่าใช้จ่ายส่วนอื่น ๆ
                </span>
                <p className="text-[11px] text-teal-700/80">
                  {summary.other.count} รายการ (หมวด 2–16)
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('other', summary.other.reimbursable)}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-100"
              >
                {copiedKey === 'other' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="tabular-nums mt-2 text-2xl font-bold text-teal-950">
              {formatBaht(summary.other.reimbursable)}{' '}
              <span className="text-xs font-normal text-teal-700">บาท</span>
            </div>
          </div>

          {/* Grand Total */}
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">รวมเบิกได้ทั้งหมด</span>
              <button
                type="button"
                onClick={() => handleCopy('total', summary.totalReimbursable)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                {copiedKey === 'total' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="tabular-nums text-3xl font-bold tracking-tight text-slate-900">
              {formatBaht(summary.totalReimbursable)}{' '}
              <span className="text-sm font-normal text-slate-500">บาท</span>
            </div>

            {summary.hasHospitalAmountInput && (
              <div className="mt-2 space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>ยอดที่ รพ. เรียกเก็บ (ที่กรอก)</span>
                  <span className="tabular-nums font-medium">
                    {formatBaht(summary.totalHospitalBilled)} ฿
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>ส่วนเกินที่ต้องจ่ายเอง</span>
                  <span className="tabular-nums font-semibold">
                    {formatBaht(summary.totalExcess)} ฿
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Warnings */}
          {summary.unknownCount > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                มี <strong>{summary.unknownCount} รายการ</strong> ที่ไม่พบในฐานข้อมูล
                กรุณาตรวจสอบเพดานกับเว็บกรมบัญชีกลางก่อนยื่นเบิก
              </span>
            </div>
          )}

          {/* Print / Export PDF */}
          <button
            type="button"
            onClick={onPrintPdf}
            disabled={summary.totalCount === 0}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Printer className="h-4 w-4" />
            <span>พิมพ์ / บันทึกเป็น PDF แนบเบิก</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Bottom Bar */}
      {summary.totalCount > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-slate-500">
                ค่าห้อง {formatBaht(summary.room.reimbursable)} • อื่น ๆ{' '}
                {formatBaht(summary.other.reimbursable)}
              </p>
              <p className="tabular-nums text-base font-bold text-slate-900">
                รวมเบิกได้ {formatBaht(summary.totalReimbursable)} ฿
              </p>
            </div>
            <button
              type="button"
              onClick={onPrintPdf}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Printer className="h-4 w-4" />
              PDF
            </button>
          </div>
        </div>
      )}
    </>
  );
}

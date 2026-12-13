import { ShieldCheck, Trash2, UserX, X } from 'lucide-react';

interface PdpaWelcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  isFirstVisit: boolean;
}

export function PdpaWelcomeModal({
  isOpen,
  onClose,
  isFirstVisit,
}: PdpaWelcomeModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdpa-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="pdpa-modal-title" className="text-base font-semibold text-slate-900">
                ความเป็นส่วนตัวและ PDPA
              </h2>
              <p className="text-xs text-slate-500">
                ออกแบบมาเพื่อความปลอดภัยของข้อมูลสุขภาพของคุณ
              </p>
            </div>
          </div>
          {!isFirstVisit && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <ul className="mt-5 space-y-3 text-sm text-slate-700">
          <li className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong className="font-semibold text-slate-900">ประมวลผลในเครื่องคุณ 100%</strong> —
              เว็บนี้ไม่มีเซิร์ฟเวอร์เก็บข้อมูล รายการรักษาและยอดเงินไม่ถูกส่งออกไปที่ใด
            </span>
          </li>
          <li className="flex items-start gap-3">
            <UserX className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong className="font-semibold text-slate-900">ไม่เก็บข้อมูลระบุตัวตน</strong> —
              ไม่ขอชื่อ-นามสกุล เลขบัตรประชาชน หรือรหัสผู้ป่วย (HN)
            </span>
          </li>
          <li className="flex items-start gap-3">
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong className="font-semibold text-slate-900">ควบคุมข้อมูลเองได้ตลอดเวลา</strong> —
              บันทึกร่างไว้เฉพาะในเบราว์เซอร์เครื่องนี้ และกดปุ่มล้างข้อมูลทั้งหมดได้ทันที
            </span>
          </li>
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 active:scale-[0.99]"
        >
          {isFirstVisit ? 'รับทราบและเริ่มใช้งาน' : 'ปิดหน้าต่าง'}
        </button>
      </div>
    </div>
  );
}

import { ExternalLink, Lock, RotateCcw, Stethoscope } from 'lucide-react';
import type { CgdDataset } from '../types/cgd';

interface HeaderProps {
  meta: CgdDataset['meta'];
  itemCount: number;
  onOpenPdpa: () => void;
  onClearAll: () => void;
}

export function Header({ meta, itemCount, onOpenPdpa, onClearAll }: HeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              เช็คสิทธิเบิกค่ารักษาพยาบาล
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span>อ้างอิงอัตรา กรมบัญชีกลาง</span>
              <span aria-hidden="true">•</span>
              <a
                href={meta.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                title={meta.circularRef}
              >
                ข้อมูล ณ {meta.updatedAt}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPdpa}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
            title="ดูรายละเอียดความเป็นส่วนตัว (PDPA)"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>ประมวลผลในเครื่อง</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            disabled={itemCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ล้างข้อมูล</span>
          </button>
        </div>
      </div>
    </header>
  );
}

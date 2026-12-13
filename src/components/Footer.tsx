import { ExternalLink, MessageSquareWarning, ShieldCheck } from 'lucide-react';
import type { CgdDataset } from '../types/cgd';

interface FooterProps {
  meta: CgdDataset['meta'];
  onOpenPdpa: () => void;
}

const GITHUB_REPO_URL = (import.meta.env.VITE_GITHUB_REPO_URL as string | undefined)?.trim();

export function Footer({ meta, onOpenPdpa }: FooterProps) {
  const issuesUrl = GITHUB_REPO_URL ? `${GITHUB_REPO_URL.replace(/\/$/, '')}/issues` : null;

  return (
    <footer className="no-print mt-12 border-t border-slate-200/80 bg-white/70">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
        <div className="space-y-0.5">
          <p>
            อ้างอิงฐานข้อมูลจาก{' '}
            <a
              href={meta.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
            >
              ระบบสืบค้นอัตราค่าบริการสาธารณสุข กรมบัญชีกลาง (mbdb.cgd.go.th)
              <ExternalLink className="h-3 w-3" />
            </a>
          </p>
          <p className="text-[11px] text-slate-400">
            ข้อมูลล่าสุด ณ {meta.updatedAt} • ใช้เพื่อช่วยตรวจสอบเบื้องต้น กรุณาเทียบกับประกาศล่าสุดหากมีการเปลี่ยนแปลง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenPdpa}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-emerald-700"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            นโยบาย PDPA
          </button>

          {issuesUrl ? (
            <a
              href={issuesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-teal-700"
            >
              <MessageSquareWarning className="h-3.5 w-3.5" />
              แจ้งปัญหา / แจ้งอัตราปรับใหม่
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-1 text-slate-400"
              title="กำหนด VITE_GITHUB_REPO_URL ตอน Deploy บน GitHub Pages เพื่อเปิดลิงก์ GitHub Issues"
            >
              <MessageSquareWarning className="h-3.5 w-3.5" />
              แจ้งปัญหา / แจ้งอัตราปรับใหม่ (GitHub Issues)
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}

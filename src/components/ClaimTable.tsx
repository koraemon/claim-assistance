import { AlertTriangle, ArrowUpDown, Ban, ExternalLink, RotateCcw, Trash2 } from 'lucide-react';
import type { CalculatedLineItem, ClaimLineItem } from '../types/cgd';
import { formatBaht, type SortMode } from '../utils/calculator';

interface ClaimTableProps {
  items: CalculatedLineItem[];
  officialSourceUrl: string;
  sortMode: SortMode;
  onChangeSortMode: (mode: SortMode) => void;
  onUpdateItem: (id: string, patch: Partial<ClaimLineItem>) => void;
  onRemoveItem: (id: string) => void;
}

export function ClaimTable({
  items,
  officialSourceUrl,
  sortMode,
  onChangeSortMode,
  onUpdateItem,
  onRemoveItem,
}: ClaimTableProps) {
  if (items.length === 0) {
    return (
      <section className="no-print rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
        <p className="text-sm font-medium text-slate-600">ยังไม่มีรายการค่ารักษาพยาบาล</p>
        <p className="mt-1 text-xs text-slate-400">
          พิมพ์รหัสกรมบัญชีกลางหรือชื่อรายการด้านบน เพื่อเริ่มคำนวณยอดที่เบิกได้
        </p>
      </section>
    );
  }

  return (
    <section className="no-print overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            รายการคำนวณ ({items.length} รายการ)
          </h2>
          <button
            type="button"
            onClick={() => onChangeSortMode(sortMode === 'code' ? 'added' : 'code')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            title="สลับการเรียงลำดับรายการ (มีผลทั้งหน้าจอและเอกสาร PDF)"
          >
            <ArrowUpDown className="h-3 w-3" />
            <span>{sortMode === 'code' ? 'เรียงตามรหัส (น้อย → มาก)' : 'เรียงตามลำดับที่เพิ่ม'}</span>
          </button>
        </div>
        <span className="text-xs text-slate-400">
          คลิกแก้จำนวน / ราคา รพ. / เพดานเฉพาะใบนี้ได้โดยตรง
        </span>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
              <th className="py-2.5 pr-2 pl-5">รหัส / รายการ</th>
              <th className="w-20 px-2 py-2.5 text-right">จำนวน</th>
              <th className="w-28 px-2 py-2.5 text-right">รพ. คิด (รวม)</th>
              <th className="w-32 px-2 py-2.5 text-right">เพดาน/หน่วย</th>
              <th className="w-28 px-2 py-2.5 text-right text-teal-700">เบิกได้จริง</th>
              <th className="w-24 px-2 py-2.5 text-right">ส่วนเกิน</th>
              <th className="w-16 py-2.5 pr-4 pl-2 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr
                key={item.id}
                className={`align-top transition hover:bg-slate-50/70 ${
                  item.isUnknown ? 'bg-amber-50/35' : ''
                }`}
              >
                {/* Code & Name */}
                <td className="py-3 pr-2 pl-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {item.code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        item.group === 'room'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.group === 'room' ? 'ส่วนที่ 1: ค่าห้อง' : 'ส่วนที่ 2: ส่วนอื่น ๆ'}
                    </span>
                    {item.isUnknown && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        ไม่พบในฐานข้อมูล
                      </span>
                    )}
                    {item.isOverridden && !item.isUnknown && (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                        แก้เพดานเฉพาะใบนี้
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-400">{item.categoryName}</p>
                  {item.note && <p className="mt-1 text-xs text-amber-700">{item.note}</p>}

                  {item.isUnknown && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateItem(item.id, { customCap: 0 })}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                      >
                        <Ban className="h-3 w-3" />
                        เบิกไม่ได้ (0 บาท)
                      </button>
                      <a
                        href={officialSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                      >
                        เช็คเว็บ cgd.go.th
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </td>

                {/* Quantity */}
                <td className="px-2 py-3 text-right">
                  <input
                    type="number"
                    min={1}
                    step={1}
                    aria-label={`จำนวนของ ${item.name}`}
                    value={item.quantity}
                    onChange={(e) =>
                      onUpdateItem(item.id, {
                        quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="tabular-nums w-16 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm focus:border-teal-500 focus:outline-none"
                  />
                  <span className="mt-0.5 block text-[11px] text-slate-400">{item.unit}</span>
                </td>

                {/* Hospital Billed (Optional) */}
                <td className="px-2 py-3 text-right">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    aria-label={`ราคาที่ รพ. คิดของ ${item.name}`}
                    value={item.hospitalAmount === null ? '' : item.hospitalAmount}
                    placeholder="ไม่ระบุ"
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      onUpdateItem(item.id, {
                        hospitalAmount:
                          raw === '' ? null : Math.max(0, Number.parseFloat(raw) || 0),
                      });
                    }}
                    className="tabular-nums w-24 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm placeholder:text-xs placeholder:text-slate-300 focus:border-teal-500 focus:outline-none"
                  />
                </td>

                {/* Effective Unit Cap (Editable per-line override) */}
                <td className="px-2 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label={`เพดานต่อหน่วยของ ${item.name}`}
                      value={item.customCap !== null ? item.customCap : item.effectiveUnitCap}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        onUpdateItem(item.id, {
                          customCap: raw === '' ? null : Math.max(0, Number.parseFloat(raw) || 0),
                        });
                      }}
                      className={`tabular-nums w-24 rounded-lg border px-2 py-1 text-right text-sm focus:border-teal-500 focus:outline-none ${
                        item.isOverridden
                          ? 'border-sky-300 bg-sky-50/50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    />
                    {item.isOverridden && !item.isUnknown && (
                      <button
                        type="button"
                        onClick={() => onUpdateItem(item.id, { customCap: null })}
                        title="คืนค่าเพดานเดิม"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <span className="mt-0.5 block text-[11px] text-slate-400">
                    รวมเพดาน {formatBaht(item.maxReimbursable)}
                  </span>
                </td>

                {/* Reimbursable */}
                <td className="tabular-nums px-2 py-3 text-right font-semibold text-teal-700">
                  <div>{formatBaht(item.reimbursable)}</div>
                  {item.hospitalAmount === null && (
                    <span className="block text-[10px] font-normal text-amber-600">
                      อิงเพดาน (ยังไม่กรอก รพ. คิด)
                    </span>
                  )}
                </td>

                {/* Excess */}
                <td
                  className={`tabular-nums px-2 py-3 text-right font-medium ${
                    item.excess > 0 ? 'text-rose-600' : 'text-slate-300'
                  }`}
                >
                  {item.excess > 0 ? formatBaht(item.excess) : '0.00'}
                </td>

                {/* Actions */}
                <td className="py-3 pr-4 pl-2 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <a
                      href={officialSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="เปิดหน้าค้นหาเว็บกรมบัญชีกลาง"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      title="ลบรายการ"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List */}
      <div className="divide-y divide-slate-100 md:hidden">
        {items.map((item) => (
          <div
            key={item.id}
            className={`space-y-3 p-4 ${item.isUnknown ? 'bg-amber-50/35' : ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                    {item.code}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      item.group === 'room'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.group === 'room' ? 'ส่วนที่ 1: ค่าห้อง' : 'ส่วนที่ 2: ส่วนอื่น ๆ'}
                  </span>
                  {item.isUnknown && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      ไม่พบในฐานข้อมูล
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm font-medium text-slate-900">{item.name}</p>
              </div>
              <button
                type="button"
                onClick={() => onRemoveItem(item.id)}
                aria-label="ลบรายการ"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500">จำนวน ({item.unit})</label>
                <input
                  type="number"
                  min={1}
                  value={item.quantity}
                  onChange={(e) =>
                    onUpdateItem(item.id, {
                      quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                    })
                  }
                  className="tabular-nums mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">รพ. คิด (รวม)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={item.hospitalAmount === null ? '' : item.hospitalAmount}
                  placeholder="ไม่ระบุ"
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onUpdateItem(item.id, {
                      hospitalAmount:
                        raw === '' ? null : Math.max(0, Number.parseFloat(raw) || 0),
                    });
                  }}
                  className="tabular-nums mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm placeholder:text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">เพดาน/หน่วย</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={item.customCap !== null ? item.customCap : item.effectiveUnitCap}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onUpdateItem(item.id, {
                      customCap: raw === '' ? null : Math.max(0, Number.parseFloat(raw) || 0),
                    });
                  }}
                  className="tabular-nums mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
              <div>
                <span className="text-slate-500">เบิกได้จริง: </span>
                <strong className="tabular-nums text-sm text-teal-700">
                  {formatBaht(item.reimbursable)} ฿
                </strong>
              </div>
              <div>
                <span className="text-slate-500">ส่วนเกิน: </span>
                <strong
                  className={`tabular-nums ${
                    item.excess > 0 ? 'text-rose-600' : 'text-slate-400'
                  }`}
                >
                  {formatBaht(item.excess)} ฿
                </strong>
              </div>
            </div>

            {item.isUnknown && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateItem(item.id, { customCap: 0 })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600"
                >
                  <Ban className="h-3 w-3" />
                  เบิกไม่ได้ (0 บาท)
                </button>
                <a
                  href={officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700"
                >
                  เช็ค cgd.go.th
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

import { AlertCircle, Plus, ScanLine, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CgdRateItem, ClaimGroup } from '../types/cgd';
import { formatBaht, searchCgdItems } from '../utils/calculator';

interface QuickAddFormProps {
  catalog: CgdRateItem[];
  onAddKnown: (item: CgdRateItem, quantity: number, hospitalAmount: number | null) => void;
  onAddUnknown: (
    code: string,
    name: string,
    group: ClaimGroup,
    quantity: number,
    hospitalAmount: number | null
  ) => void;
  onOpenScanner: () => void;
}

export function QuickAddForm({
  catalog,
  onAddKnown,
  onAddUnknown,
  onOpenScanner,
}: QuickAddFormProps) {
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<CgdRateItem | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [hospitalAmount, setHospitalAmount] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [unknownGroup, setUnknownGroup] = useState<ClaimGroup>('other');

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => searchCgdItems(catalog, query, 10), [catalog, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const parseInputs = () => {
    const parsedQty = Math.max(1, Number.parseInt(quantity, 10) || 1);
    const trimmedAmt = hospitalAmount.trim();
    const parsedAmt =
      trimmedAmt === ''
        ? null
        : Math.max(0, Number.parseFloat(trimmedAmt.replace(/,/g, '')) || 0);
    return { parsedQty, parsedAmt };
  };

  const resetForm = () => {
    setQuery('');
    setSelectedItem(null);
    setQuantity('1');
    setHospitalAmount('');
    setUnknownGroup('other');
    setIsDropdownOpen(false);
    searchInputRef.current?.focus();
  };

  const handleSelectSuggestion = (item: CgdRateItem) => {
    setSelectedItem(item);
    setQuery(`${item.code} — ${item.name}`);
    setIsDropdownOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { parsedQty, parsedAmt } = parseInputs();

    if (selectedItem) {
      onAddKnown(selectedItem, parsedQty, parsedAmt);
      resetForm();
      return;
    }

    const trimmed = query.trim();
    if (!trimmed) return;

    // Exact code auto-match if user typed code and hit Enter immediately
    const exactMatch = catalog.find((i) => i.code.toLowerCase() === trimmed.toLowerCase());
    if (exactMatch) {
      onAddKnown(exactMatch, parsedQty, parsedAmt);
      resetForm();
      return;
    }

    // Add as unknown item
    const looksLikeCode = /^[0-9A-Za-z-]{3,12}$/.test(trimmed);
    onAddUnknown(
      looksLikeCode ? trimmed : '-',
      looksLikeCode ? `รายการไม่พบในฐานข้อมูล (${trimmed})` : trimmed,
      unknownGroup,
      parsedQty,
      parsedAmt
    );
    resetForm();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' && !selectedItem && suggestions[activeIndex]) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsDropdownOpen(false);
    }
  };

  const showUnknownHint = query.trim().length > 0 && !selectedItem && suggestions.length === 0;

  return (
    <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">เพิ่มรายการจากใบเสร็จ</h2>
          <p className="text-xs text-slate-400">
            พิมพ์รหัส 5 หลัก หรือชื่อรายการ (เช่น 32004, 32204, ค่าห้อง)
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenScanner}
          className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 shadow-xs transition hover:bg-teal-100 active:scale-[0.99]"
        >
          <ScanLine className="h-4 w-4 text-teal-700" />
          <span>สแกนใบเสร็จ (รูป / PDF)</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          {/* Search Input */}
          <div ref={containerRef} className="relative sm:col-span-6">
            <label htmlFor="cgd-search" className="mb-1 block text-xs font-medium text-slate-600">
              รหัสกรมบัญชีกลาง / ชื่อรายการ
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                id="cgd-search"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedItem(null);
                  setIsDropdownOpen(true);
                }}
                onFocus={() => setIsDropdownOpen(true)}
                onKeyDown={handleKeyDown}
                placeholder="ค้นหารหัส 31001 หรือชื่อรายการ..."
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
              />
            </div>

            {isDropdownOpen && suggestions.length > 0 && (
              <ul
                role="listbox"
                className="absolute z-20 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
              >
                {suggestions.map((item, idx) => (
                  <li key={item.code}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm transition ${
                        idx === activeIndex ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                            {item.code}
                          </span>
                          <span className="truncate font-medium text-slate-900">{item.name}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {item.categoryName}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="tabular-nums text-xs font-semibold text-teal-700">
                          {formatBaht(item.rate)} ฿
                        </span>
                        <span className="block text-[11px] text-slate-400">/{item.unit}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quantity */}
          <div className="sm:col-span-2">
            <label htmlFor="cgd-qty" className="mb-1 block text-xs font-medium text-slate-600">
              จำนวน
            </label>
            <input
              id="cgd-qty"
              type="number"
              min={1}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="tabular-nums w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-right text-sm text-slate-900 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
            />
          </div>

          {/* Optional Hospital Total */}
          <div className="sm:col-span-2">
            <label htmlFor="cgd-hosp-amt" className="mb-1 block text-xs font-medium text-slate-600">
              รพ. คิด <span className="font-normal text-slate-400">(ไม่บังคับ)</span>
            </label>
            <input
              id="cgd-hosp-amt"
              type="number"
              min={0}
              step="0.01"
              value={hospitalAmount}
              onChange={(e) => setHospitalAmount(e.target.value)}
              placeholder="ยอดรวมบรรทัด"
              className="tabular-nums w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-right text-sm text-slate-900 placeholder:text-xs placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
            />
          </div>

          {/* Submit */}
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={!query.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              <Plus className="h-4 w-4" />
              <span>เพิ่ม</span>
            </button>
          </div>
        </div>

        {/* Selected Preview or Unknown Item Helper */}
        {selectedItem && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
            <span>
              เพดานกรมบัญชีกลาง:{' '}
              <strong className="tabular-nums">
                {formatBaht(selectedItem.rate)} บาท/{selectedItem.unit}
              </strong>{' '}
              ({selectedItem.group === 'room' ? 'ส่วนที่ 1: ค่าห้อง' : 'ส่วนที่ 2: ส่วนอื่น ๆ'})
            </span>
            {selectedItem.note && <span className="text-teal-700">{selectedItem.note}</span>}
          </div>
        )}

        {showUnknownHint && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                ไม่พบ <strong>"{query.trim()}"</strong> ในฐานข้อมูล — กดปุ่ม "เพิ่ม" เพื่อใส่เข้าตารางและระบุเพดานเองได้
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-amber-700">จัดกลุ่มเป็น:</span>
              <select
                value={unknownGroup}
                onChange={(e) => setUnknownGroup(e.target.value as ClaimGroup)}
                className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none"
              >
                <option value="other">ส่วนที่ 2: ส่วนอื่น ๆ</option>
                <option value="room">ส่วนที่ 1: ค่าห้องและค่าอาหาร</option>
              </select>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

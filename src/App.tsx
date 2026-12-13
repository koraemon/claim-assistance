import { Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ClaimTable } from './components/ClaimTable';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { PdpaWelcomeModal } from './components/PdpaWelcomeModal';
import { PrintReport } from './components/PrintReport';
import { QuickAddForm } from './components/QuickAddForm';
import { ReceiptScannerModal } from './components/ReceiptScannerModal';
import { SummaryCard } from './components/SummaryCard';
import rawCgdData from './data/cgd-rates.json';
import {
  DEFAULT_ROOM_CAP_PER_NIGHT,
  type CgdDataset,
  type CgdRateItem,
  type ClaimGroup,
  type ClaimLineItem,
} from './types/cgd';
import {
  calculateSummary,
  rehydrateDraftItems,
  sortCalculatedItems,
  type SortMode,
} from './utils/calculator';
import type { ScannedCandidateItem } from './utils/receiptParser';

const STORAGE_ITEMS_KEY = 'cgd_claim_draft_items_v1';
const STORAGE_ROOM_CAP_KEY = 'cgd_claim_room_cap_v1';
const STORAGE_RECEIPT_NO_KEY = 'cgd_claim_receipt_no_v1';
const STORAGE_PDPA_ACK_KEY = 'cgd_pdpa_ack_v1';

const dataset = rawCgdData as CgdDataset;

function loadDraftItems(): ClaimLineItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? rehydrateDraftItems(parsed, dataset.items) : [];
  } catch {
    return [];
  }
}

function loadRoomCap(): number {
  try {
    const raw = localStorage.getItem(STORAGE_ROOM_CAP_KEY);
    if (!raw) return DEFAULT_ROOM_CAP_PER_NIGHT;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_ROOM_CAP_PER_NIGHT;
  } catch {
    return DEFAULT_ROOM_CAP_PER_NIGHT;
  }
}

export function App() {
  const [items, setItems] = useState<ClaimLineItem[]>(loadDraftItems);
  const [roomCapPerNight, setRoomCapPerNight] = useState<number>(loadRoomCap);
  const [receiptNo, setReceiptNo] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_RECEIPT_NO_KEY) || '';
    } catch {
      return '';
    }
  });
  const [sortMode, setSortMode] = useState<SortMode>('code');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [pdpaModalState, setPdpaModalState] = useState<{ open: boolean; isFirstVisit: boolean }>(
    () => {
      try {
        const acknowledged = localStorage.getItem(STORAGE_PDPA_ACK_KEY) === '1';
        return { open: !acknowledged, isFirstVisit: !acknowledged };
      } catch {
        return { open: false, isFirstVisit: false };
      }
    }
  );

  // Auto-save draft locally (no PII stored)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ROOM_CAP_KEY, String(roomCapPerNight));
    } catch {
      // Ignore storage quota errors
    }
  }, [roomCapPerNight]);

  useEffect(() => {
    try {
      if (receiptNo.trim()) {
        localStorage.setItem(STORAGE_RECEIPT_NO_KEY, receiptNo);
      } else {
        localStorage.removeItem(STORAGE_RECEIPT_NO_KEY);
      }
    } catch {
      // Ignore
    }
  }, [receiptNo]);

  const { calculatedItems, summary } = useMemo(() => {
    const res = calculateSummary(items, roomCapPerNight);
    return {
      calculatedItems: sortCalculatedItems(res.calculatedItems, sortMode),
      summary: res.summary,
    };
  }, [items, roomCapPerNight, sortMode]);

  const handleClosePdpa = () => {
    try {
      localStorage.setItem(STORAGE_PDPA_ACK_KEY, '1');
    } catch {
      // Ignore
    }
    setPdpaModalState({ open: false, isFirstVisit: false });
  };

  const handleAddKnown = (
    catalogItem: CgdRateItem,
    quantity: number,
    hospitalAmount: number | null
  ) => {
    const next: ClaimLineItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      code: catalogItem.code,
      name: catalogItem.name,
      categoryId: catalogItem.categoryId,
      categoryName: catalogItem.categoryName,
      group: catalogItem.group,
      unit: catalogItem.unit,
      cgdRate: catalogItem.rate,
      customCap: null,
      quantity,
      hospitalAmount,
      isUnknown: false,
      note: catalogItem.note,
    };
    setItems((prev) => [next, ...prev]);
  };

  const handleAddUnknown = (
    code: string,
    name: string,
    group: ClaimGroup,
    quantity: number,
    hospitalAmount: number | null
  ) => {
    const next: ClaimLineItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      code,
      name,
      categoryId: group === 'room' ? 1 : 16,
      categoryName: group === 'room' ? 'หมวด 1 ค่าห้องและค่าอาหาร' : 'รายการไม่พบในฐานข้อมูล',
      group,
      unit: group === 'room' ? 'คืน' : 'ครั้ง',
      cgdRate: null,
      customCap: null,
      quantity,
      hospitalAmount,
      isUnknown: true,
    };
    setItems((prev) => [next, ...prev]);
  };

  const handleUpdateItem = (id: string, patch: Partial<ClaimLineItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAll = () => {
    if (items.length === 0 && !receiptNo.trim()) return;
    if (window.confirm('ต้องการล้างรายการคำนวณทั้งหมดในเครื่องนี้ใช่หรือไม่?')) {
      setItems([]);
      setReceiptNo('');
      try {
        localStorage.removeItem(STORAGE_ITEMS_KEY);
        localStorage.removeItem(STORAGE_RECEIPT_NO_KEY);
      } catch {
        // Ignore
      }
    }
  };

  const handleImportScanned = (
    scannedItems: ScannedCandidateItem[],
    mode: 'append' | 'replace',
    scannedReceiptNo: string | null
  ) => {
    const mapped: ClaimLineItem[] = scannedItems.map((s, idx) => ({
      id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      code: s.code,
      name: s.name,
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      group: s.group,
      unit: s.unit,
      cgdRate: s.cgdRate,
      customCap: null,
      quantity: s.quantity,
      hospitalAmount: s.hospitalAmount,
      isUnknown: s.isUnknown,
      note: s.note,
    }));

    setItems((prev) => (mode === 'replace' ? mapped : [...mapped, ...prev]));
    if (scannedReceiptNo) {
      setReceiptNo(scannedReceiptNo);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24 lg:pb-12">
      <Header
        meta={dataset.meta}
        itemCount={items.length}
        onOpenPdpa={() => setPdpaModalState({ open: true, isFirstVisit: false })}
        onClearAll={handleClearAll}
      />

      <main className="no-print mx-auto max-w-7xl px-4 pt-5 sm:px-6">
        {dataset.meta.isSampleDataset && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2 text-xs text-sky-900">
            <Info className="h-4 w-4 shrink-0 text-sky-600" />
            <span>
              <strong>ชุดข้อมูลตั้งต้น Phase 1 ({dataset.items.length} รายการพบบ่อย):</strong>{' '}
              ใช้ทดสอบระบบและสามารถนำเข้าฐานข้อมูลเต็มจากกรมบัญชีกลางได้ทันทีด้วยคำสั่ง{' '}
              <code className="rounded bg-sky-100 px-1 py-0.5 font-mono text-[11px]">
                npm run import-data
              </code>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Quick Add + Editable Claim Table */}
          <div className="space-y-4 lg:col-span-8">
            <QuickAddForm
              catalog={dataset.items}
              onAddKnown={handleAddKnown}
              onAddUnknown={handleAddUnknown}
              onOpenScanner={() => setIsScannerOpen(true)}
            />
            <ClaimTable
              items={calculatedItems}
              officialSourceUrl={dataset.meta.sourceUrl}
              sortMode={sortMode}
              onChangeSortMode={setSortMode}
              onUpdateItem={handleUpdateItem}
              onRemoveItem={handleRemoveItem}
            />
          </div>

          {/* Right Column: Sticky 2-Part Summary Card */}
          <div className="lg:col-span-4">
            <SummaryCard
              summary={summary}
              roomCapPerNight={roomCapPerNight}
              receiptNo={receiptNo}
              onChangeReceiptNo={setReceiptNo}
              onChangeRoomCap={setRoomCapPerNight}
              onPrintPdf={handlePrintPdf}
            />
          </div>
        </div>
      </main>

      <Footer
        meta={dataset.meta}
        onOpenPdpa={() => setPdpaModalState({ open: true, isFirstVisit: false })}
      />

      <PrintReport
        items={calculatedItems}
        summary={summary}
        roomCapPerNight={roomCapPerNight}
        receiptNo={receiptNo}
        meta={dataset.meta}
      />

      <PdpaWelcomeModal
        isOpen={pdpaModalState.open}
        isFirstVisit={pdpaModalState.isFirstVisit}
        onClose={handleClosePdpa}
      />

      <ReceiptScannerModal
        isOpen={isScannerOpen}
        catalog={dataset.items}
        hasExistingItems={items.length > 0}
        onClose={() => setIsScannerOpen(false)}
        onImport={handleImportScanned}
      />
    </div>
  );
}
export default App;

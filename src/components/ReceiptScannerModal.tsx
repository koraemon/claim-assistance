import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CgdRateItem } from '../types/cgd';
import { formatBaht } from '../utils/calculator';
import { extractFromPdf, runGeminiByokOcr, runLocalOcr } from '../utils/ocrEngine';
import {
  extractReceiptNumber,
  hydrateCandidateByCode,
  parseGeminiReceiptResult,
  parseReceiptText,
  type ScannedCandidateItem,
} from '../utils/receiptParser';
import { ImageRedactCanvas, type ImageRedactCanvasHandle } from './ImageRedactCanvas';

const STORAGE_GEMINI_KEY = 'cgd_byok_gemini_key_v1';
const STORAGE_BYOK_ACK = 'cgd_byok_pdpa_ack_v1';

type ScanMode = 'local' | 'byok';
type WizardStep = 'upload' | 'prepare' | 'review';

interface ReceiptScannerModalProps {
  isOpen: boolean;
  catalog: CgdRateItem[];
  hasExistingItems: boolean;
  onClose: () => void;
  onImport: (
    items: ScannedCandidateItem[],
    mode: 'append' | 'replace',
    receiptNo: string | null
  ) => void;
}

export function ReceiptScannerModal({
  isOpen,
  catalog,
  hasExistingItems,
  onClose,
  onImport,
}: ReceiptScannerModalProps) {
  const [step, setStep] = useState<WizardStep>('upload');
  const [scanMode, setScanMode] = useState<ScanMode>('local');
  const [apiKey, setApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_GEMINI_KEY) || '';
    } catch {
      return '';
    }
  });
  const [byokConsentChecked, setByokConsentChecked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_BYOK_ACK) === '1';
    } catch {
      return false;
    }
  });

  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [isScanning, setIsScanning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressStatus, setProgressStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<ScannedCandidateItem[]>([]);
  const [detectedReceiptNo, setDetectedReceiptNo] = useState('');
  const [rawExtractedText, setRawExtractedText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [wasPdfDirectText, setWasPdfDirectText] = useState(false);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  const canvasEditorRef = useRef<ImageRedactCanvasHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean up temporary image data from memory whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      setStep('upload');
      setImageSrc(null);
      setFileName('');
      setIsScanning(false);
      setProgressPct(0);
      setProgressStatus('');
      setErrorMsg(null);
      setCandidates([]);
      setDetectedReceiptNo('');
      setRawExtractedText('');
      setShowRawText(false);
      setWasPdfDirectText(false);
      setImportMode('append');
    }
  }, [isOpen]);

  // Persist user's BYOK key locally in their own browser
  const handleApiKeyChange = (nextKey: string) => {
    setApiKey(nextKey);
    try {
      if (nextKey.trim()) {
        localStorage.setItem(STORAGE_GEMINI_KEY, nextKey.trim());
      } else {
        localStorage.removeItem(STORAGE_GEMINI_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleDeleteApiKey = () => {
    setApiKey('');
    try {
      localStorage.removeItem(STORAGE_GEMINI_KEY);
    } catch {
      // Ignore
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setFileName(file.name);

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      setIsScanning(true);
      setProgressPct(30);
      setProgressStatus('กำลังอ่านข้อความจากไฟล์ PDF...');
      try {
        const res = await extractFromPdf(file);
        if (res.text && scanMode === 'local') {
          setRawExtractedText(res.text);
          const parsed = parseReceiptText(res.text, catalog);
          setCandidates(parsed);
          setDetectedReceiptNo(extractReceiptNumber(res.text) ?? '');
          setWasPdfDirectText(true);
          setStep('review');
        } else if (res.fallbackImageDataUrl) {
          // Scanned PDF without text layer -> move to Crop/Redact step
          setWasPdfDirectText(false);
          setImageSrc(res.fallbackImageDataUrl);
          setStep('prepare');
        } else {
          // Has text but user chose BYOK or wants image -> still show parsed text
          setRawExtractedText(res.text);
          setCandidates(parseReceiptText(res.text, catalog));
          setDetectedReceiptNo(extractReceiptNumber(res.text) ?? '');
          setWasPdfDirectText(true);
          setStep('review');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? `อ่านไฟล์ PDF ไม่สำเร็จ: ${err.message}` : 'อ่านไฟล์ PDF ไม่สำเร็จ'
        );
      } finally {
        setIsScanning(false);
        setProgressPct(0);
      }
      return;
    }

    if (!file.type.startsWith('image/')) {
      setErrorMsg('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WebP) และไฟล์ PDF เท่านั้น');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setStep('prepare');
      }
    };
    reader.onerror = () => setErrorMsg('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
    reader.readAsDataURL(file);
  };

  const handleRunScan = async () => {
    const exportedCanvas = canvasEditorRef.current?.exportCanvas();
    if (!exportedCanvas) {
      setErrorMsg('ไม่พบภาพสำหรับสแกน กรุณาลองอัปโหลดใหม่อีกครั้ง');
      return;
    }

    if (scanMode === 'byok') {
      if (!apiKey.trim()) {
        setErrorMsg('กรุณากรอก Gemini API Key ของคุณก่อนเริ่มสแกนในโหมด BYOK');
        return;
      }
      if (!byokConsentChecked) {
        setErrorMsg('กรุณากดยืนยันรับทราบการส่งรูปไปยัง Google API ในโหมด BYOK');
        return;
      }
      try {
        localStorage.setItem(STORAGE_BYOK_ACK, '1');
      } catch {
        // Ignore
      }
    }

    setErrorMsg(null);
    setIsScanning(true);
    setProgressPct(10);

    try {
      if (scanMode === 'local') {
        const text = await runLocalOcr(exportedCanvas, (pct, status) => {
          setProgressPct(pct);
          setProgressStatus(status);
        });
        setRawExtractedText(text);
        setCandidates(parseReceiptText(text, catalog));
        setDetectedReceiptNo(extractReceiptNumber(text) ?? '');
      } else {
        setProgressStatus('กำลังส่งรูป (ที่ครอบแล้ว) ไปอ่านด้วย Gemini Vision...');
        setProgressPct(45);
        const dataUrl = exportedCanvas.toDataURL('image/jpeg', 0.9);
        const rawJson = await runGeminiByokOcr(dataUrl, apiKey);
        setProgressPct(90);
        setRawExtractedText(rawJson);
        const parsed = parseGeminiReceiptResult(rawJson, catalog);
        setCandidates(parsed.items);
        setDetectedReceiptNo(parsed.receiptNo ?? '');
      }

      // Immediately release image from RAM once scan completes
      setImageSrc(null);
      setStep('review');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างสแกนใบเสร็จ');
    } finally {
      setIsScanning(false);
      setProgressPct(0);
    }
  };

  const handleUpdateCandidate = (id: string, patch: Partial<ScannedCandidateItem>) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        if (typeof patch.code === 'string' && patch.code !== c.code) {
          return hydrateCandidateByCode({ ...c, ...patch }, patch.code, catalog);
        }
        return { ...c, ...patch };
      })
    );
  };

  const selectedCount = candidates.filter((c) => c.selected).length;

  const handleConfirmImport = () => {
    const chosen = candidates.filter((c) => c.selected);
    if (chosen.length === 0) return;
    const trimmedReceiptNo = detectedReceiptNo.trim() || null;
    onImport(chosen, importMode, trimmedReceiptNo);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <ScanLine className="h-5 w-5" />
            </div>
            <div>
              <h2 id="scanner-modal-title" className="text-sm font-bold text-slate-900 sm:text-base">
                สแกนใบเสร็จค่ารักษาพยาบาล
              </h2>
              <p className="text-xs text-slate-500">
                {step === 'upload' && 'ขั้นที่ 1/3: เลือกโหมดสแกนและอัปโหลดรูปหรือไฟล์ PDF'}
                {step === 'prepare' && 'ขั้นที่ 2/3: เตรียมรูปก่อนสแกน (ครอบตาราง / คาดดำ PDPA)'}
                {step === 'review' && 'ขั้นที่ 3/3: ตรวจสอบรายการที่อ่านได้ก่อนนำเข้าตาราง'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isScanning}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: Upload + Mode Selection */}
          {step === 'upload' && (
            <div className="space-y-4">
              {/* Mode Selector */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setScanMode('local')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    scanMode === 'local'
                      ? 'border-teal-500 bg-teal-50/60 ring-2 ring-teal-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">
                        โหมดฟรีในเครื่อง
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        เริ่มต้น
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      อ่าน PDF / OCR ในเบราว์เซอร์ 100% ไม่ต้องใส่ Key ข้อมูลไม่ออกจากเครื่อง
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setScanMode('byok')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    scanMode === 'byok'
                      ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">
                        โหมดแม่นยำสูง (BYOK)
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ใช้ Gemini API Key ฟรีของคุณเอง อ่านตารางซับซ้อนและรูปถ่ายไม่ชัดได้แม่นมาก
                    </p>
                  </div>
                </button>
              </div>

              {/* BYOK Key Settings */}
              {scanMode === 'byok' && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="byok-key"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-950"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Gemini API Key ของคุณ (เก็บเฉพาะในเครื่องนี้)
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                    >
                      ขอ API Key ฟรีจาก Google AI Studio
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex gap-2">
                    <input
                      id="byok-key"
                      type="password"
                      value={apiKey}
                      onChange={(e) => handleApiKeyChange(e.target.value)}
                      placeholder="AIzaSy..."
                      className="flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                    {apiKey && (
                      <button
                        type="button"
                        onClick={handleDeleteApiKey}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        ลบ Key
                      </button>
                    )}
                  </div>

                  <label className="flex items-start gap-2 text-xs text-indigo-900">
                    <input
                      type="checkbox"
                      checked={byokConsentChecked}
                      onChange={(e) => setByokConsentChecked(e.target.checked)}
                      className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      รับทราบว่าโหมด BYOK จะส่งภาพ (ที่ครอบแล้ว) ตรงจากเครื่องคุณไปยัง Google Gemini API
                      ด้วย Key ของคุณเองโดยไม่ผ่านเซิร์ฟเวอร์ผู้พัฒนา (แนะนำให้ครอบเฉพาะตาราง/คาดดำข้อมูลส่วนตัวก่อนส่ง)
                    </span>
                  </label>
                </div>
              )}

              {/* File Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                onClick={() => !isScanning && fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center transition hover:border-teal-400 hover:bg-teal-50/30"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {isScanning ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
                    <p className="text-sm font-medium text-slate-700">{progressStatus}</p>
                  </div>
                ) : (
                  <>
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-sm ring-1 ring-slate-200">
                      <Upload className="h-6 w-6" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-900">
                      คลิกเพื่อเลือกรูปใบเสร็จ หรือไฟล์ PDF (e-Receipt)
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      หรือลากไฟล์มาวางที่นี่ • รองรับ JPG, PNG, WebP, PDF
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: PDPA Crop & Redact */}
          {step === 'prepare' && imageSrc && (
            <div className="space-y-4">
              <ImageRedactCanvas ref={canvasEditorRef} imageSrc={imageSrc} />

              {isScanning && (
                <div className="space-y-1.5 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-teal-900">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {progressStatus}
                    </span>
                    <span className="tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-teal-100">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Review Checklist */}
          {step === 'review' && (
            <div className="space-y-4">
              {wasPdfDirectText && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                  อ่านข้อความจากไฟล์ PDF บนเครื่องคุณโดยตรง (ไม่ต้องครอบภาพ และไม่ส่งไฟล์ออกนอกเครื่อง — ระบบคัดเฉพาะรหัสรายการ ไม่เก็บชื่อหรือข้อมูลส่วนตัว)
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <FileText className="h-4 w-4 text-slate-400" />
                  <span>
                    ไฟล์: <strong>{fileName || 'ใบเสร็จ'}</strong> • พบ{' '}
                    <strong className="text-teal-700">{candidates.length} รายการ</strong>
                  </span>
                </div>
                {rawExtractedText && (
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="text-xs font-medium text-slate-500 underline hover:text-slate-800"
                  >
                    {showRawText ? 'ซ่อนข้อความดิบ' : 'ดูข้อความที่อ่านได้ทั้งหมด'}
                  </button>
                )}
              </div>

              {showRawText && (
                <pre className="max-h-36 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] whitespace-pre-wrap text-slate-200">
                  {rawExtractedText}
                </pre>
              )}

              {/* Detected / Editable Receipt Number */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <label
                  htmlFor="detected-receipt-no"
                  className="text-xs font-medium text-slate-600"
                >
                  เลขที่ใบเสร็จ / เอกสาร:
                </label>
                <input
                  id="detected-receipt-no"
                  type="text"
                  value={detectedReceiptNo}
                  onChange={(e) => setDetectedReceiptNo(e.target.value)}
                  placeholder="ไม่พบ (พิมพ์เพิ่มเองได้)"
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
                />
              </div>

              {candidates.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                  <p className="text-sm font-semibold text-amber-900">
                    ยังไม่พบรหัสกรมบัญชีกลาง 4–5 หลักจากภาพนี้
                  </p>
                  <p className="mt-1 text-xs text-amber-800">
                    แนะนำ: ลองลากครอบเฉพาะคอลัมน์รหัสและราคาให้ชัดขึ้น หรือลองใช้โหมดแม่นยำสูง (BYOK)
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {candidates.map((item) => (
                    <div
                      key={item.id}
                      className={`flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between ${
                        item.selected ? 'bg-white' : 'bg-slate-50 opacity-55'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) =>
                            handleUpdateCandidate(item.id, { selected: e.target.checked })
                          }
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={item.code}
                              onChange={(e) =>
                                handleUpdateCandidate(item.id, { code: e.target.value })
                              }
                              aria-label="รหัสกรมบัญชีกลาง"
                              className="w-20 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                            />
                            {item.isUnknown ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                ไม่พบในฐานข้อมูล
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                เพดาน {formatBaht(item.cgdRate ?? 0)} ฿/{item.unit}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs font-medium text-slate-900">{item.name}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pl-6 sm:pl-0">
                        <div>
                          <label className="block text-[10px] text-slate-400">จำนวน</label>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateCandidate(item.id, {
                                quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="tabular-nums w-14 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400">รพ. คิด (รวม)</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.hospitalAmount === null ? '' : item.hospitalAmount}
                            placeholder="ไม่ระบุ"
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              handleUpdateCandidate(item.id, {
                                hospitalAmount:
                                  raw === '' ? null : Math.max(0, Number.parseFloat(raw) || 0),
                              });
                            }}
                            className="tabular-nums w-24 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs placeholder:text-slate-300"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Append vs Replace (only when main table already has items) */}
              {hasExistingItems && candidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                  <span className="font-semibold">วิธีนำเข้า:</span>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="import-mode"
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                      className="text-teal-600 focus:ring-teal-500"
                    />
                    เพิ่มต่อท้ายรายการเดิม (แนะนำสำหรับหลายใบ/หลายหน้า)
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="import-mode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="text-teal-600 focus:ring-teal-500"
                    />
                    แทนที่รายการเดิมทั้งหมด
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          {step === 'upload' ? (
            <span className="text-xs text-slate-400">
              รูปใบเสร็จจะถูกลบออกจากหน่วยความจำทันทีหลังสแกนเสร็จ
            </span>
          ) : (
            <button
              type="button"
              disabled={isScanning}
              onClick={() => {
                setErrorMsg(null);
                setStep('upload');
                setImageSrc(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              เลือกไฟล์ใหม่
            </button>
          )}

          <div className="flex items-center gap-2">
            {step === 'prepare' && (
              <button
                type="button"
                onClick={handleRunScan}
                disabled={isScanning}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-50"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    กำลังสแกน...
                  </>
                ) : (
                  <>
                    <ScanLine className="h-4 w-4" />
                    {scanMode === 'local' ? 'เริ่มสแกน (ฟรีในเครื่อง)' : 'เริ่มสแกน (BYOK Gemini)'}
                  </>
                )}
              </button>
            )}

            {step === 'review' && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={selectedCount === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400"
              >
                นำเข้าตาราง ({selectedCount} รายการ)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Client-side OCR & PDF extraction engines (0 creator tokens).
 * - Method 1: PDF.js (e-Receipt text) & Tesseract.js (eng+tha local browser OCR)
 * - Method 2: BYOK Gemini Vision (direct browser -> Google API using user's own key)
 */

export interface PdfExtractResult {
  text: string;
  pageCount: number;
  /** If PDF has no text layer (scanned PDF), page 1 is rendered as an image for Crop/OCR */
  fallbackImageDataUrl?: string;
}

/**
 * Extract text directly from an e-Receipt PDF using pdfjs-dist in the browser.
 * If the PDF is a scanned image (no selectable text), renders page 1 to a PNG data URL.
 */
export async function extractFromPdf(file: File): Promise<PdfExtractResult> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({
    data: arrayBuffer,
    isEvalSupported: false,
  }).promise;
  const pageCount = pdf.numPages;

  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group items by approximate Y coordinate to preserve receipt rows
    const rows = new Map<number, { x: number; str: string }[]>();
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const x = Math.round(item.transform[4]);
      const y = Math.round(item.transform[5] / 4) * 4;
      const list = rows.get(y) ?? [];
      list.push({ x, str: item.str });
      rows.set(y, list);
    }

    const sortedYs = [...rows.keys()].sort((a, b) => b - a);
    for (const y of sortedYs) {
      const lineItems = (rows.get(y) ?? []).sort((a, b) => a.x - b.x);
      pageTexts.push(lineItems.map((i) => i.str).join(' '));
    }
  }

  const combinedText = pageTexts.join('\n').trim();
  if (combinedText.length >= 20) {
    return { text: combinedText, pageCount };
  }

  // Fallback for scanned PDF: render page 1 to canvas for PDPA crop + OCR
  const firstPage = await pdf.getPage(1);
  const viewport = firstPage.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    await firstPage.render({ canvasContext: ctx, canvas, viewport }).promise;
  }

  return {
    text: '',
    pageCount,
    fallbackImageDataUrl: canvas.toDataURL('image/png'),
  };
}

/**
 * Light image preprocessing (grayscale + contrast boost + upscaling small images)
 * to improve Tesseract.js digit/code recognition on hospital receipts.
 */
export function preprocessCanvasForOcr(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const minWidth = 1400;
  const scale = sourceCanvas.width < minWidth ? Math.min(2.5, minWidth / sourceCanvas.width) : 1;

  const out = document.createElement('canvas');
  out.width = Math.round(sourceCanvas.width * scale);
  out.height = Math.round(sourceCanvas.height * scale);

  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, out.width, out.height);

  const imgData = ctx.getImageData(0, 0, out.width, out.height);
  const data = imgData.data;

  // Grayscale + gentle contrast boost (1.35x)
  const contrast = 1.35;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const adjusted = Math.max(0, Math.min(255, gray * contrast + intercept));
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Method 1: Free client-side OCR using Tesseract.js (eng+tha).
 * Runs 100% inside the user's browser; worker is terminated immediately after scan.
 */
export async function runLocalOcr(
  canvas: HTMLCanvasElement,
  onProgress?: (percent: number, status: string) => void
): Promise<string> {
  onProgress?.(5, 'กำลังเตรียมภาพและโหลดเอนจิน OCR...');
  const processed = preprocessCanvasForOcr(canvas);

  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker('eng+tha', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(25 + m.progress * 70), 'กำลังอ่านข้อความและรหัสจากใบเสร็จ...');
      } else if (m.status) {
        onProgress?.(15, 'กำลังโหลดโมเดลภาษา (ครั้งแรกอาจใช้เวลาสักครู่)...');
      }
    },
  });

  try {
    const { data } = await worker.recognize(processed);
    onProgress?.(100, 'อ่านข้อความเสร็จสิ้น');
    return data.text || '';
  } finally {
    await worker.terminate();
  }
}

/**
 * Method 2: BYOK Gemini Vision (direct browser -> Google API using user's own API key).
 * Extracts a clean JSON array of { code, name, quantity, hospitalAmount }.
 */
export async function runGeminiByokOcr(
  imageDataUrl: string,
  apiKey: string
): Promise<string> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('กรุณากรอก Gemini API Key ของคุณก่อนใช้งานโหมด BYOK');
  }

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('รูปแบบไฟล์ภาพไม่ถูกต้อง');
  }

  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = `คุณคือผู้ช่วยอ่านใบเสร็จค่ารักษาพยาบาลของโรงพยาบาลในประเทศไทย
กรุณาดึงข้อมูลออกมาเป็น JSON Object เท่านั้น (ห้ามใส่ข้อความอธิบายอื่น) ในรูปแบบนี้:
{
  "receiptNo": "เลขที่ใบเสร็จ / เลขที่เอกสาร / Case No. (string หรือ null ถ้าไม่เห็น ห้ามดึงชื่อผู้ป่วยหรือ HN)",
  "items": [
    {
      "code": "รหัสกรมบัญชีกลาง 4-5 หลัก (string เช่น \"32004\" ถ้าไม่มีให้ใส่ \"\")",
      "name": "ชื่อรายการ (string)",
      "quantity": 1,
      "hospitalAmount": 250.00
    }
  ]
}

ข้อสำคัญ: ข้ามบรรทัดหัวตาราง ชื่อผู้ป่วย HN ยอดรวมสุทธิ (Total) และส่วนลด`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    trimmedKey
  )}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    let errDetail = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        errDetail = errJson.error.message;
      }
    } catch {
      // Ignore parse error
    }
    throw new Error(`เรียก Gemini API ไม่สำเร็จ (${errDetail})`);
  }

  const json = await response.json();
  const text: string =
    json?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? '')
      .join('\n') ?? '';

  return text;
}

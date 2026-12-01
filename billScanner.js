const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCAN_ENDPOINT = import.meta.env.VITE_SCAN_API_URL || 'http://localhost:5000/api/scan-bill';
const SCAN_APP_SECRET = import.meta.env.VITE_SCAN_APP_SECRET || '';

const REQUEST_TIMEOUT_MS = 35000;
const MAX_RETRIES = 2;

function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function loadImageFromBase64(base64Image) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = base64Image.startsWith('data:')
            ? base64Image
            : `data:image/jpeg;base64,${base64Image}`;
    });
}

function canvasToBase64(canvas, quality = 0.78) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return dataUrl.split(',')[1] || '';
}

// 1. Image Resize & Compression Before Upload
export async function compressImageToBase64(file, maxWidth = 1500, quality = 0.8) {
    const img = await loadImageFromFile(file);
    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let q = quality;
    let base64 = canvasToBase64(canvas, q);

    while (base64.length > 2_500_000 && q > 0.45) {
        q = Number((q - 0.1).toFixed(2));
        base64 = canvasToBase64(canvas, q);
    }

    return base64;
}

// 2. Long Bill / Multi-Part Splitting
export async function splitLongInvoiceBase64(
    base64Image,
    { maxSliceHeight = 2100, overlapPx = 220, maxSlices = 4 } = {},
) {
    const img = await loadImageFromBase64(base64Image);
    const w = Math.max(1, img.width);
    const h = Math.max(1, img.height);
    const isLongBill = h > maxSliceHeight || h / w > 2.1;

    if (!isLongBill) {
        return [base64Image];
    }

    const slices = [];
    const step = Math.max(500, maxSliceHeight - overlapPx);

    for (let y = 0; y < h && slices.length < maxSlices; y += step) {
        const remaining = h - y;
        const sliceH = remaining <= maxSliceHeight * 1.15 ? remaining : maxSliceHeight;

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = Math.round(sliceH);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, y, w, sliceH, 0, 0, w, Math.round(sliceH));

        slices.push(canvasToBase64(canvas, 0.76));
        if (y + sliceH >= h) break;
    }

    return slices.length > 0 ? slices : [base64Image];
}

function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const medicineName = String(raw.medicineName || '').trim();
    if (!medicineName) return null;

    return {
        medicineName,
        batchNumber: String(raw.batchNumber || '').trim(),
        expiryDate: String(raw.expiryDate || 'PENDING').trim() || 'PENDING',
        qty: Number.isFinite(Number(raw.qty)) ? Number(raw.qty) : 1,
        bonusQty: Number.isFinite(Number(raw.bonusQty)) ? Number(raw.bonusQty) : 0,
        tradePrice: Number.isFinite(Number(raw.tradePrice)) ? Number(raw.tradePrice) : 0,
        isCoolChain: Boolean(raw.isCoolChain),
        checked: typeof raw.checked === 'boolean' ? raw.checked : true,
    };
}

function mergeAndDedupeItems(list) {
    const seen = new Set();
    const out = [];

    for (const raw of list) {
        const item = normalizeItem(raw);
        if (!item) continue;
        const key = [
            item.medicineName.toLowerCase(),
            item.batchNumber.toLowerCase(),
            item.expiryDate.toLowerCase(),
            item.qty,
        ].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }

    return out;
}

// 3. Protected Backend Call (gpt-4o runs on backend) + Timeout & Retry
async function callBackendScanner(base64Image, partLabel = '') {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (SCAN_APP_SECRET) {
                headers['x-app-secret'] = SCAN_APP_SECRET;
            }

            const res = await fetch(SCAN_ENDPOINT, {
                method: 'POST',
                signal: controller.signal,
                headers,
                body: JSON.stringify({ base64Image, partLabel }),
            });
            clearTimeout(timer);

            if (!res.ok) {
                const err = new Error(`Backend OCR HTTP ${res.status}`);
                err.status = res.status;
                throw err;
            }

            const parsed = await res.json();
            return {
                supplierName: String(parsed.supplierName || '').trim(),
                returnWindowDays: Number(parsed.returnWindowDays) || 90,
                items: Array.isArray(parsed.items) ? parsed.items : [],
            };
        } catch (err) {
            clearTimeout(timer);
            const retryable = err.name === 'AbortError' || err.status === 429 || err.status >= 500;

            if (!retryable || attempt === MAX_RETRIES) {
                throw err;
            }
            await sleep(700 * attempt);
        }
    }
}

// 4. Main Scanner Entry with Long-Bill Splitting & Partial Recovery
export async function scanInvoiceImage(base64Image) {
    const slices = await splitLongInvoiceBase64(base64Image);
    let supplierName = '';
    let returnWindowDays = 90;
    const collectedItems = [];
    let succeededSlices = 0;
    let lastError = null;

    for (let i = 0; i < slices.length; i++) {
        const partLabel = slices.length > 1 ? `part ${i + 1} of ${slices.length}` : '';
        try {
            const parsed = await callBackendScanner(slices[i], partLabel);
            succeededSlices += 1;

            if (!supplierName && parsed.supplierName) {
                supplierName = parsed.supplierName;
            }
            if (parsed.returnWindowDays && parsed.returnWindowDays !== 90) {
                returnWindowDays = parsed.returnWindowDays;
            }
            if (Array.isArray(parsed.items) && parsed.items.length > 0) {
                collectedItems.push(...parsed.items);
            }
        } catch (err) {
            lastError = err;
        }
    }

    const mergedItems = mergeAndDedupeItems(collectedItems);

    if (succeededSlices > 0) {
        return {
            supplierName,
            returnWindowDays,
            items: mergedItems,
        };
    }

    throw lastError || new Error('SCAN_FAILED');
}

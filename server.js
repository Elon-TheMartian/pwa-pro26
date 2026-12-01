/* global process */
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { getClientAccount, canClientScan, consumeScanCredit } from './clientsStore';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const CLIENT_APP_SECRET = process.env.CLIENT_APP_SECRET;
const PRIMARY_MODEL = 'gpt-4o';

if (!OPENAI_API_KEY) {
    console.error('FATAL: OPENAI_API_KEY is missing in backend .env');
    process.exit(1);
}

app.use(
    cors({
        origin: process.env.ALLOWED_ORIGIN ? process.env.ALLOWED_ORIGIN.split(',') : true,
        methods: ['POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'x-app-secret'],
    }),
);

// Limit payload size so oversized requests cannot choke the server
app.use(express.json({ limit: '6mb' }));

// Basic protection against rapid abuse / spam scans
const scanLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 25, // max 25 slice/bill requests per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many scan requests. Please wait a moment.',
    },
});

const BILL_RESPONSE_SCHEMA = {
    type: 'json_schema',
    json_schema: {
        name: 'pharmacy_invoice_data',
        strict: true,
        schema: {
            type: 'object',
            additionalProperties: false,
            required: ['supplierName', 'returnWindowDays', 'items'],
            properties: {
                supplierName: { type: 'string' },
                returnWindowDays: { type: 'number' },
                items: {
                    type: 'array',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: [
                            'medicineName',
                            'batchNumber',
                            'expiryDate',
                            'qty',
                            'bonusQty',
                            'tradePrice',
                            'isCoolChain',
                            'checked',
                        ],
                        properties: {
                            medicineName: { type: 'string' },
                            batchNumber: { type: 'string' },
                            expiryDate: { type: 'string' },
                            qty: { type: 'number' },
                            bonusQty: { type: 'number' },
                            tradePrice: { type: 'number' },
                            isCoolChain: { type: 'boolean' },
                            checked: { type: 'boolean' },
                        },
                    },
                },
            },
        },
    },
};

const INVOICE_SYSTEM_PROMPT = `You are a precision pharmaceutical invoice & stock-list parser for medical stores in Quetta, Pakistan.
Read rotated, tilted, or upside-down bills and printed lists accurately.
Rules:
- Extract supplierName (empty string if unclear).
- Extract returnWindowDays: 6 months = 180, 5 months = 150, 3 months = 90, default = 90.
- Convert expiryDate to YYYY-MM-DD (last day of month if day is missing), or "PENDING" if not printed.
- If a line/medicine has a strike-through line drawn across it or is crossed out, set checked: false (and still extract the row so the user can verify). If ticked/checked or normal uncrossed row, set checked: true.
- Never drop clear rows because other rows are blurry or near a split edge.`;

app.post('/api/scan-bill', scanLimiter, async (req, res) => {
    try {
        // Optional lightweight shared app secret check (if CLIENT_APP_SECRET is set)
        if (CLIENT_APP_SECRET) {
            const incomingSecret = req.headers['x-app-secret'];
            if (incomingSecret !== CLIENT_APP_SECRET) {
                return res.status(401).json({ error: 'UNAUTHORIZED_CLIENT' });
            }
        }

        const { base64Image, partLabel = '' } = req.body || {};
        if (!base64Image || typeof base64Image !== 'string') {
            return res.status(400).json({ error: 'INVALID_IMAGE_PAYLOAD' });
        }

        // Strip data URI prefix if present and enforce reasonable base64 length (~4.5 MB max)
        const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        if (!cleanBase64 || cleanBase64.length > 6_000_000) {
            return res.status(413).json({ error: 'IMAGE_TOO_LARGE' });
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 35000);

        const userText = partLabel
            ? `Extract all visible pharmaceutical rows from ${partLabel}.`
            : 'Extract all visible pharmaceutical rows from this bill or stock list.';

        const openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            signal: controller.signal,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: PRIMARY_MODEL,
                temperature: 0.1,
                response_format: BILL_RESPONSE_SCHEMA,
                messages: [
                    { role: 'system', content: INVOICE_SYSTEM_PROMPT },
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: userText },
                            {
                                type: 'image_url',
                                image_url: {
                                    url: `data:image/jpeg;base64,${cleanBase64}`,
                                    detail: 'high',
                                },
                            },
                        ],
                    },
                ],
            }),
        });

        clearTimeout(timer);

        if (!openaiRes.ok) {
            return res.status(502).json({
                error: 'UPSTREAM_OCR_ERROR',
                status: openaiRes.status,
            });
        }

        const data = await openaiRes.json();
        const rawContent = data?.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(rawContent);

        return res.json({
            supplierName: String(parsed.supplierName || '').trim(),
            returnWindowDays: Number(parsed.returnWindowDays) || 90,
            items: Array.isArray(parsed.items) ? parsed.items : [],
        });
    } catch (err) {
        if (err.name === 'AbortError') {
            return res.status(504).json({ error: 'OCR_TIMEOUT' });
        }
        return res.status(500).json({ error: 'INTERNAL_SCAN_ERROR' });
    }
    // server.js — inside POST /api/scan-bill

    app.post('/api/scan-bill', async (req, res) => {
        try {
            const clientId = req.header('x-client-id') || req.body?.clientId;
            const client = getClientAccount(clientId);
            const gate = canClientScan(client);

            if (!gate.allowed) {
                return res.status(402).json({
                    ok: false,
                    code: gate.code,
                    error: gate.message,
                    remainingScans: 0,
                });
            }

            // Yahan tumhara existing gpt-4o scan logic chalega (with timeout/retry)
            const scanResult = await runOpenAIBillScan(req.body);

            // Sirf kamyab scan ke baad credit deduct karo
            const updated = consumeScanCredit(clientId, 1);
            const remainingScans = Math.max(
                0,
                (updated?.monthlyQuota || 0) - (updated?.scansUsed || 0),
            );

            return res.json({
                ok: true,
                data: scanResult,
                remainingScans,
            });
        } catch (err) {
            return res.status(500).json({
                ok: false,
                code: 'SCAN_FAILED',
                error: 'Could not read bill clearly. Try again with better light.',
            });
        }
    });
});

app.listen(PORT, () => {
    console.log(`Secure Scan Backend running on port ${PORT}`);
});

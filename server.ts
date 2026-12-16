import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  CsvColumn,
  CsvSchemaTemplate,
  ExtractedRow,
} from './src/types/schema.ts';
import {
  EXPECTED_BILLING_ACCOUNT_NAME,
  getBillingAccountMatchStatus,
} from './src/utils/billingAccount.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const SUPPORTED_BILL_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
interface ConvertRequestBody {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  schema?: CsvSchemaTemplate;
  sequenceOffset?: number;
}

function formatSequenceCode(pattern: string, zeroBasedIndex: number): string {
  const trimmed = (pattern || 'ASR01').trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) {
    return `${trimmed}${String(zeroBasedIndex + 1).padStart(2, '0')}`;
  }
  const prefix = match[1];
  const startNumStr = match[2];
  const startNum = parseInt(startNumStr, 10);
  const padWidth = startNumStr.length;
  const nextNum = startNum + zeroBasedIndex;
  return `${prefix}${String(nextNum).padStart(padWidth, '0')}`;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it to .env.local for local development or your deployment secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await sleep(800 * Math.pow(2, attempt));
    }
  }
  throw lastError;
}

function buildGranularityInstruction(granularity: CsvSchemaTemplate['granularity']): string {
  switch (granularity) {
    case 'line_items':
      return (
        'Extraction mode: ONE ROW PER LINE ITEM. Extract every individual line item, product, service, or charge from the bill as a separate row. ' +
        'Repeat document-level fields (such as Vendor, Invoice Number, Bill Date, Currency, Grand Total if present in schema) consistently across every row. ' +
        'If the bill has no itemized line items (e.g., a flat utility bill or single-charge receipt), return 1 row representing the bill.'
      );
    case 'document_summary':
      return (
        'Extraction mode: ONE ROW PER BILL DOCUMENT. Consolidate the entire bill into exactly 1 summary row. ' +
        'For description/item columns, provide a concise summary of the billed goods or services. Use document totals for amount columns.'
      );
    case 'auto':
    default:
      return (
        'Extraction mode: AUTO. If the bill lists multiple distinct line items or itemized charges, emit 1 row per line item (repeating bill-level fields on each row). ' +
        'If the bill represents a single consolidated charge or summary statement without multiple line items, emit 1 summary row.'
      );
  }
}

function describeColumnForPrompt(col: CsvColumn, index: number, schema: CsvSchemaTemplate): string {
  const safeKey = `col_${index}`;
  const parts = [
    `Key "${safeKey}" -> CSV Column Header: "${col.header}"`,
    `Data Type: ${col.type}`,
  ];
  if (col.type === 'static') {
    parts.push(`Rule: Always output the exact static value "${col.defaultValue}"`);
  } else {
    const dateFormat = col.dateFormat ?? schema.dialect.dateFormat;
    if (col.type === 'date' && dateFormat !== 'AS_DEFINED') {
      parts.push(`Date Format: ${dateFormat}`);
    }
    if (col.type === 'currency' && schema.dialect.stripCurrencySymbol) {
      parts.push('Format: Numeric value only, omit currency symbols and thousand separators (e.g. 1250.50)');
    }
    if (col.instruction.trim()) {
      parts.push(`Extraction Instruction: ${col.instruction.trim()}`);
    }
    if (col.defaultValue.trim()) {
      parts.push(`Fallback if absent on bill: "${col.defaultValue.trim()}"`);
    } else {
      parts.push('Fallback if absent on bill: empty string ""');
    }
  }
  parts.push(col.required ? 'Required: Yes' : 'Required: Optional');
  return `- ${parts.join(' | ')}`;
}

export async function createServer(
  options: { serveFrontend?: boolean } = {}
) {
  const app = express();
  const serveFrontend = options.serveFrontend ?? true;
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post(['/api/convert-bill', '/api/convert-pdf'], async (req, res) => {
    try {
      const body = req.body as ConvertRequestBody;
      const { fileName, mimeType, base64Data, schema, sequenceOffset = 0 } = body;

      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Missing bill file payload.' });
        return;
      }
      const normalizedMimeType = mimeType.toLowerCase();
      if (!SUPPORTED_BILL_MIME_TYPES.has(normalizedMimeType)) {
        res.status(415).json({
          error: 'Unsupported bill file type. Use PDF, JPG/JPEG, PNG, or WebP.',
        });
        return;
      }
      if (!schema || !Array.isArray(schema.columns) || schema.columns.length === 0) {
        res.status(400).json({ error: 'CSV format schema must contain at least one column.' });
        return;
      }

      const ai = getAiClient();

      // Map extractable columns to safe JSON schema keys (col_0, col_1, ...).
      // Static and sequence columns are populated deterministically on the server.
      const rowProperties: Record<string, { type: Type; description: string }> = {};
      const requiredKeys: string[] = [];
      const extractableColumns: { col: CsvColumn; index: number }[] = [];

      schema.columns.forEach((col, index) => {
        if (col.type === 'static' || col.type === 'sequence') {
          return;
        }
        const key = `col_${index}`;
        rowProperties[key] = {
          type: Type.STRING,
          description: `Value for CSV column "${col.header}" (${col.type}). ${col.instruction || ''}`.trim(),
        };
        requiredKeys.push(key);
        extractableColumns.push({ col, index });
      });

      const columnSpecs = extractableColumns
        .map(({ col, index }) => describeColumnForPrompt(col, index, schema))
        .join('\n');

      const sampleReferenceBlock = schema.sampleCsvText?.trim()
        ? `\nReference CSV Format / Example provided by the user (match this exact style, formatting, casing, and conventions):\n---\n${schema.sampleCsvText.trim()}\n---\n`
        : '';

      const systemInstruction =
        'You are a high-precision financial document and bill extraction engine. ' +
        'Your job is to inspect any type of bill or invoice PDF or image (utility bills, GST/VAT tax invoices, vendor bills, retail/restaurant receipts, telecom bills, medical bills, logistics bills, SaaS subscriptions, credit memos, multi-page statements) ' +
        'and convert its data into the exact target CSV column structure specified by the user. ' +
        'Never invent numbers or hallucinate amounts not supported by the document. Read every page or image carefully. ' +
        'Preserve exact numeric accuracy, dates, tax amounts, invoice numbers, and vendor details. Return strings cleanly formatted for CSV export without wrapping extra quotes around values.';

      const userPrompt = [
        `Document filename: ${fileName || 'bill'}`,
        buildGranularityInstruction(schema.granularity),
        '',
        'Target CSV Columns (in exact order):',
        columnSpecs,
        sampleReferenceBlock,
        'Instructions:',
        '1. Return a JSON object with detectedBillType, billSummary, warnings, and rows.',
        '2. Every object in "rows" MUST include all keys: ' + requiredKeys.join(', ') + '.',
        '3. If a field is missing from the bill, use its configured fallback or empty string "". Do NOT output "N/A" or "null" unless configured as fallback.',
        '4. Carefully inspect the "Billing To", "Bill To", or "A/C Name" section and return its exact name as billingToAccountName. Do not use the seller/vendor name. If it is absent or unreadable, return an empty string.',
        '5. Add concise warnings if critical totals appear illegible, truncated, or ambiguous.',
      ].join('\n');

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMimeType,
                  data: base64Data,
                },
              },
              { text: userPrompt },
            ],
          },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedBillType: {
                  type: Type.STRING,
                  description:
                    'Short classification of the uploaded bill, e.g. "Electricity Utility Bill", "GST Tax Invoice", "Restaurant Receipt".',
                },
                billSummary: {
                  type: Type.STRING,
                  description: 'One concise sentence summarizing vendor, bill date, and grand total.',
                },
                billingToAccountName: {
                  type: Type.STRING,
                  description:
                    'Exact name shown in the bill-to, billing-to, or A/C name section; empty string if absent or unreadable. Do not use the seller/vendor name.',
                },
                warnings: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Any extraction ambiguities or missing required fields.',
                },
                rows: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: rowProperties,
                    required: requiredKeys,
                  },
                },
              },
              required: [
                'detectedBillType',
                'billSummary',
                'billingToAccountName',
                'warnings',
                'rows',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        detectedBillType?: string;
        billSummary?: string;
        billingToAccountName?: string;
        warnings?: string[];
        rows?: Record<string, string>[];
      };
      const billingToAccountName = parsed.billingToAccountName?.trim() ?? '';
      const billingAccountMatchStatus =
        getBillingAccountMatchStatus(billingToAccountName);
      const billingAccountMatches =
        billingAccountMatchStatus === 'exact' ||
        billingAccountMatchStatus === 'recognized';
      const warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
      if (!billingAccountMatches) {
        warnings.push(
          billingToAccountName
            ? `Billing To / A/C Name is "${billingToAccountName}", but the expected name is "${EXPECTED_BILLING_ACCOUNT_NAME}".`
            : `Could not verify the Billing To / A/C Name. Expected "${EXPECTED_BILLING_ACCOUNT_NAME}".`
        );
      }

      const safeOffset = Number.isFinite(sequenceOffset) && sequenceOffset >= 0 ? Math.floor(sequenceOffset) : 0;

      const mappedRows: ExtractedRow[] = (parsed.rows ?? []).map((rawRow, rowIdx) => {
        const row: ExtractedRow = {};
        schema.columns.forEach((col, index) => {
          const safeKey = `col_${index}`;
          if (col.type === 'static') {
            row[col.id] = col.defaultValue ?? '';
          } else if (col.type === 'sequence') {
            row[col.id] = formatSequenceCode(col.defaultValue || 'APRI01', safeOffset + rowIdx);
          } else {
            const val = rawRow[safeKey];
            row[col.id] =
              val !== undefined && val !== null && String(val).trim() !== ''
                ? String(val)
                : col.defaultValue ?? '';
          }
        });
        return row;
      });

      res.json({
        detectedBillType: parsed.detectedBillType || 'Bill Document',
        billSummary: parsed.billSummary || 'Extracted structured bill data.',
        billingToAccountName,
        billingAccountMatches,
        billingAccountMatchStatus,
        warnings,
        rows: mappedRows,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unexpected server error while converting bill file.';
      let statusCode = 500;
      let userMessage = message;

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        statusCode = 403;
        userMessage =
          'Gemini API key is missing or invalid. Check .env.local or your deployment secrets.';
      } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        statusCode = 429;
        userMessage = 'API rate limit reached. Please wait a moment and retry.';
      }

      res.status(statusCode).json({ error: userMessage });
    }
  });

  app.post('/api/infer-schema-from-pdf', async (req, res) => {
    try {
      const body = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
      };
      const { fileName, mimeType, base64Data } = body;

      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Missing PDF file payload.' });
        return;
      }

      const ai = getAiClient();

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: [
                  `Reference filename: ${fileName || 'sample_format.pdf'}`,
                  'Analyze this PDF which represents a target CSV / spreadsheet table format.',
                  'Extract the EXACT column headers in the exact left-to-right order shown in the PDF.',
                  'Preserve exact header spelling, spacing, underscores, punctuation, and capitalization.',
                  'Also extract up to 5 sample rows from the PDF into valid comma-separated CSV text (including the header row as line 1) so the user can download it as a CSV and use it as an exact format reference.',
                  'If the PDF shows multiple line items for a single bill, set granularity to "line_items". If it shows one summary row per bill, set granularity to "document_summary". Otherwise set "auto".',
                ].join('\n'),
              },
            ],
          },
          config: {
            systemInstruction:
              'You are a strict tabular schema extraction engine. Read the uploaded PDF table/spreadsheet and reproduce its exact column headers, column order, data types, date formatting conventions, and sample CSV rows without inventing or omitting columns.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestedName: {
                  type: Type.STRING,
                  description: 'Short descriptive name for this CSV format profile.',
                },
                granularity: {
                  type: Type.STRING,
                  description: 'One of: auto, line_items, document_summary',
                },
                dateFormat: {
                  type: Type.STRING,
                  description:
                    'Detected date format, e.g. YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, DD-MMM-YYYY, or AS_DEFINED',
                },
                columns: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      header: {
                        type: Type.STRING,
                        description: 'Exact column header name as shown in the PDF.',
                      },
                      type: {
                        type: Type.STRING,
                        description: 'One of: text, date, currency, number, integer',
                      },
                      instruction: {
                        type: Type.STRING,
                        description:
                          'Brief formatting or extraction rule observed from the sample values in this column.',
                      },
                      required: {
                        type: Type.BOOLEAN,
                      },
                    },
                    required: ['header', 'type', 'instruction', 'required'],
                  },
                },
                sampleCsvText: {
                  type: Type.STRING,
                  description:
                    'Exact RFC-4180 CSV text containing the header line and all visible sample data rows from the PDF.',
                },
              },
              required: [
                'suggestedName',
                'granularity',
                'dateFormat',
                'columns',
                'sampleCsvText',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        suggestedName?: string;
        granularity?: string;
        dateFormat?: string;
        columns?: Array<{
          header?: string;
          type?: string;
          instruction?: string;
          required?: boolean;
        }>;
        sampleCsvText?: string;
      };

      const validTypes = new Set(['text', 'date', 'currency', 'number', 'integer']);
      const validGranularities = new Set(['auto', 'line_items', 'document_summary']);

      const columns = (parsed.columns ?? []).map((col, idx) => ({
        id: `col_${Date.now()}_${idx}`,
        header: col.header?.trim() || `Column_${idx + 1}`,
        type: validTypes.has(col.type ?? '') ? col.type : 'text',
        instruction: col.instruction?.trim() || '',
        defaultValue: '',
        required: Boolean(col.required),
      }));

      if (columns.length === 0) {
        res.status(422).json({
          error: 'Could not detect tabular columns in this PDF. Please verify the PDF contains a clear table or header row.',
        });
        return;
      }

      res.json({
        suggestedName: parsed.suggestedName || 'Imported PDF CSV Format',
        granularity: validGranularities.has(parsed.granularity ?? '')
          ? parsed.granularity
          : 'auto',
        dateFormat: parsed.dateFormat || 'AS_DEFINED',
        columns,
        sampleCsvText: parsed.sampleCsvText || '',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to extract CSV structure from PDF.';
      let statusCode = 500;
      let userMessage = message;

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        statusCode = 403;
        userMessage =
          'Gemini API key is missing or invalid. Check .env.local or your deployment secrets.';
      } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        statusCode = 429;
        userMessage = 'API rate limit reached. Please wait a moment and retry.';
      }

      res.status(statusCode).json({ error: userMessage });
    }
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (
      error instanceof Error &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Bill upload is too large for the server. Reduce the file size and retry.',
      });
      return;
    }
    next(error);
  });

  if (serveFrontend) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        const indexFile = path.join(distPath, 'index.html');
        if (fs.existsSync(indexFile)) {
          res.sendFile(indexFile);
        } else {
          res.status(404).send('Build output not found. Run npm run build first.');
        }
      });
    }
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  createServer().then((app) => app.listen(PORT, '0.0.0.0', () => {
    console.log(`BillSheet server running at http://localhost:${PORT}`);
  }));
}

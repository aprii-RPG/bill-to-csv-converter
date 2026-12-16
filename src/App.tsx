/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BillQueueSidebar } from './components/BillQueueSidebar.tsx';
import { RawCsvView } from './components/RawCsvView.tsx';
import { ResultsWorkspace } from './components/ResultsWorkspace.tsx';
import { SchemaEditor } from './components/SchemaEditor.tsx';
import { TopBar, type AppView } from './components/TopBar.tsx';
import {
  DEFAULT_DIALECT,
  EXACT_PDF_SCHEMA_TEMPLATE,
  INITIAL_SCHEMA_TEMPLATES,
  PRELOADED_REFERENCE_BILL,
  PRELOADED_SECOND_VENDOR_BILL,
  PRELOADED_THIRD_VENDOR_BILL,
  PRELOADED_FOURTH_VENDOR_BILL,
} from './data/presets.ts';
import type {
  BillDocument,
  ConvertBillResponse,
  CsvSchemaTemplate,
  ExtractedRow,
  BillingAccountMatchStatus,
} from './types/schema.ts';
import {
  createColumnId,
  downloadCsvFile,
  fileToBase64,
  formatSequenceCode,
  getSequencePrefixKey,
  serializeRowsToCsv,
} from './utils/csv.ts';
import { EXPECTED_BILLING_ACCOUNT_NAME } from './utils/billingAccount.ts';
import { prepareBillFile } from './utils/billUpload.ts';

const STORAGE_SCHEMAS_KEY = 'billsheet_schemas_v5';
const STORAGE_ACTIVE_SCHEMA_KEY = 'billsheet_active_schema_v5';
const STORAGE_SEQ_COUNTERS_KEY = 'billsheet_seq_counters_v1';
const STORAGE_ITEM_REGISTRY_KEY = 'billsheet_item_registry_v1';
const BILL_MIME_TYPES_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const SUPPORTED_BILL_MIME_TYPES = new Set(Object.values(BILL_MIME_TYPES_BY_EXTENSION));

function getBillMimeType(file: File): string | null {
  const fileMimeType = file.type.toLowerCase();
  if (SUPPORTED_BILL_MIME_TYPES.has(fileMimeType)) return fileMimeType;
  if (fileMimeType && fileMimeType !== 'application/octet-stream') return null;

  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return BILL_MIME_TYPES_BY_EXTENSION[extension] ?? null;
}

function normalizeLookupText(val: string | undefined): string {
  return (val ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function makeRegistryKey(
  prefixKey: string,
  party: string,
  product: string,
  pack: string
): string {
  return `${prefixKey}::${normalizeLookupText(party)}||${normalizeLookupText(product)}||${normalizeLookupText(pack)}`;
}

function findItemIdentityColumns(
  columns: CsvSchemaTemplate['columns']
): {
  partyColId: string | null;
  productColId: string | null;
  packColId: string | null;
} {
  let partyColId: string | null = null;
  let productColId: string | null = null;
  let packColId: string | null = null;

  for (const col of columns) {
    if (col.type === 'sequence') continue;
    const h = col.header.toLowerCase();
    if (
      !partyColId &&
      (h.includes('supplier') ||
        h.includes('party') ||
        h.includes('vendor') ||
        h.includes('seller') ||
        h.includes('biller'))
    ) {
      partyColId = col.id;
    } else if (
      !packColId &&
      (h === 'pack' || h.includes('packing') || h.includes('package'))
    ) {
      packColId = col.id;
    } else if (
      !productColId &&
      !h.includes('code') &&
      (h.includes('product') ||
        h.includes('item') ||
        h.includes('description') ||
        h.includes('particular'))
    ) {
      productColId = col.id;
    }
  }
  return { partyColId, productColId, packColId };
}

function buildBaselineItemRegistry(): Record<string, string> {
  const baseline: Record<string, string> = {};
  const seedBills = [
    PRELOADED_REFERENCE_BILL,
    PRELOADED_SECOND_VENDOR_BILL,
    PRELOADED_THIRD_VENDOR_BILL,
    PRELOADED_FOURTH_VENDOR_BILL,
  ];
  for (const bill of seedBills) {
    for (const row of bill.rows) {
      const party = row.ex_supplier;
      const product = row.ex_product;
      const pack = row.ex_pack;
      const code = row.ex_item_code;
      if (party && product && code) {
        baseline[makeRegistryKey('APRI', party, product, pack)] = code;
      }
    }
  }
  return baseline;
}

function loadItemRegistry(): Record<string, string> {
  const baseline = buildBaselineItemRegistry();
  try {
    const raw = localStorage.getItem(STORAGE_ITEM_REGISTRY_KEY);
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      const merged: Record<string, string> = { ...baseline };
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) {
          merged[k] = v.trim();
        }
      }
      return merged;
    }
  } catch {
    // ignore storage errors
  }
  return baseline;
}

function loadSeqCounters(): Record<string, number> {
  const baseline: Record<string, number> = { APRI: 89 };
  try {
    const raw = localStorage.getItem(STORAGE_SEQ_COUNTERS_KEY);
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      const merged: Record<string, number> = { ...baseline };
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          merged[k] = Math.max(merged[k] ?? 0, Math.floor(v));
        }
      }
      return merged;
    }
  } catch {
    // ignore storage errors
  }
  return baseline;
}

function loadSavedSchemas(): CsvSchemaTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCHEMAS_KEY);
    if (!raw) return INITIAL_SCHEMA_TEMPLATES;
    const parsed = JSON.parse(raw) as CsvSchemaTemplate[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((schema) => {
        if (schema.id !== 'preset_exact_pdf_bill') return schema;
        const currentExpiryColumn = EXACT_PDF_SCHEMA_TEMPLATE.columns.find(
          (column) => column.id === 'ex_exp'
        );
        const currentDisColumn = EXACT_PDF_SCHEMA_TEMPLATE.columns.find(
          (column) => column.id === 'ex_dis'
        );
        return {
          ...schema,
          sampleCsvText: EXACT_PDF_SCHEMA_TEMPLATE.sampleCsvText,
          columns: schema.columns.map((column) => {
            if (column.id === 'ex_exp' && currentExpiryColumn) {
              return {
                ...column,
                dateFormat: currentExpiryColumn.dateFormat,
                instruction: currentExpiryColumn.instruction,
              };
            }
            if (column.id === 'ex_dis' && currentDisColumn) {
              return {
                ...column,
                type: currentDisColumn.type,
                instruction: currentDisColumn.instruction,
              };
            }
            return column.id === 'ex_item_code' &&
              column.type === 'sequence' &&
              column.defaultValue === 'APRI01'
              ? {
                  ...column,
                  defaultValue: 'ASR01',
                  instruction: column.instruction.replace('APRI01', 'ASR01'),
                }
              : column;
          }),
        };
      });
    }
  } catch {
    // ignore storage errors
  }
  return INITIAL_SCHEMA_TEMPLATES;
}

export default function App() {
  const [schemas, setSchemas] = useState<CsvSchemaTemplate[]>(loadSavedSchemas);
  const [activeSchemaId, setActiveSchemaId] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(STORAGE_ACTIVE_SCHEMA_KEY) ||
        INITIAL_SCHEMA_TEMPLATES[0].id
      );
    } catch {
      return INITIAL_SCHEMA_TEMPLATES[0].id;
    }
  });

  const [activeView, setActiveView] = useState<AppView>('workspace');
  const [bills, setBills] = useState<BillDocument[]>([
    PRELOADED_REFERENCE_BILL,
  ]);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(
    PRELOADED_REFERENCE_BILL.id
  );
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [billingAccountAlerts, setBillingAccountAlerts] = useState<
    {
      fileName: string;
      actualName: string;
      status: BillingAccountMatchStatus;
    }[]
  >([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const billsRef = useRef<BillDocument[]>(bills);
  billsRef.current = bills;
  const seqCountersRef = useRef<Record<string, number>>(loadSeqCounters());
  const itemRegistryRef = useRef<Record<string, string>>(loadItemRegistry());

  const allocateSequenceBlock = useCallback((pattern: string, count: number): number => {
    const key = getSequencePrefixKey(pattern);
    const current = seqCountersRef.current[key] ?? 0;
    if (count > 0) {
      seqCountersRef.current = {
        ...seqCountersRef.current,
        [key]: current + count,
      };
      try {
        localStorage.setItem(
          STORAGE_SEQ_COUNTERS_KEY,
          JSON.stringify(seqCountersRef.current)
        );
      } catch {
        // ignore quota errors
      }
    }
    return current;
  }, []);

  const resolveItemCodeForRow = useCallback(
    (
      pattern: string,
      party: string,
      product: string,
      pack: string
    ): string => {
      const prefixKey = getSequencePrefixKey(pattern);
      const normParty = normalizeLookupText(party);
      const normProduct = normalizeLookupText(product);

      if (normParty && normProduct) {
        const regKey = makeRegistryKey(
          prefixKey,
          normParty,
          normProduct,
          normalizeLookupText(pack)
        );
        const existing = itemRegistryRef.current[regKey];
        if (existing) {
          return existing;
        }
        const offset = allocateSequenceBlock(pattern, 1);
        const generated = formatSequenceCode(pattern, offset);
        itemRegistryRef.current = {
          ...itemRegistryRef.current,
          [regKey]: generated,
        };
        try {
          localStorage.setItem(
            STORAGE_ITEM_REGISTRY_KEY,
            JSON.stringify(itemRegistryRef.current)
          );
        } catch {
          // ignore quota errors
        }
        return generated;
      }

      const offset = allocateSequenceBlock(pattern, 1);
      return formatSequenceCode(pattern, offset);
    },
    [allocateSequenceBlock]
  );

  const activeSchema =
    schemas.find((s) => s.id === activeSchemaId) ?? schemas[0];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SCHEMAS_KEY, JSON.stringify(schemas));
    } catch {
      // ignore quota errors
    }
  }, [schemas]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_SCHEMA_KEY, activeSchema.id);
    } catch {
      // ignore quota errors
    }
  }, [activeSchema.id]);

  // Revoke blob object URLs on unmount
  useEffect(() => {
    return () => {
      billsRef.current.forEach((b) => {
        if (b.objectUrl.startsWith('blob:')) {
          URL.revokeObjectURL(b.objectUrl);
        }
      });
    };
  }, []);

  const ensureBase64Data = useCallback(async (
    bill: BillDocument
  ): Promise<{ base64Data: string; mimeType: string }> => {
    if (bill.base64Data) {
      return {
        base64Data: bill.base64Data,
        mimeType: bill.processingMimeType || bill.mimeType,
      };
    }
    const res = await fetch(bill.objectUrl);
    if (!res.ok) {
      throw new Error(`Unable to load file bytes for ${bill.fileName}`);
    }
    const blob = await res.blob();
    const file = new File([blob], bill.fileName, {
      type: bill.mimeType || 'application/pdf',
    });
    const preparedFile = await prepareBillFile(file);
    const encoded = await fileToBase64(preparedFile);
    const mimeType = preparedFile.type || bill.mimeType;
    setBills((prev) =>
      prev.map((b) =>
        b.id === bill.id
          ? { ...b, base64Data: encoded, processingMimeType: mimeType }
          : b
      )
    );
    return { base64Data: encoded, mimeType };
  }, []);

  const convertBillWithSchema = useCallback(
    async (
      billId: string,
      base64Data: string,
      fileName: string,
      mimeType: string,
      schemaSnapshot: CsvSchemaTemplate
    ) => {
      setBills((prev) =>
        prev.map((b) =>
          b.id === billId
            ? { ...b, status: 'processing', errorMessage: undefined }
            : b
        )
      );

      try {
        const res = await fetch('/api/convert-bill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName,
            mimeType,
            base64Data,
            schema: schemaSnapshot,
          }),
        });

        const responseText = await res.text();
        let payload: Partial<ConvertBillResponse> & { error?: string };
        try {
          payload = JSON.parse(responseText) as Partial<ConvertBillResponse> & {
            error?: string;
          };
        } catch {
          const responseMessage = responseText
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (
            res.status === 413 ||
            /request entity too large|payload too large/i.test(responseMessage)
          ) {
            throw new Error(
              `The bill "${fileName}" is too large for the server to accept. Large photos are compressed automatically; crop the bill page or reduce the PDF size and retry.`
            );
          }
          throw new Error(
            responseMessage
              ? `The conversion server returned an unexpected response (${res.status}): ${responseMessage.slice(0, 200)}`
              : `The conversion server returned an empty response (${res.status}).`
          );
        }

        if (!res.ok) {
          throw new Error(payload.error || `Server error (${res.status})`);
        }

        const rawRows = payload.rows || [];
        const billingAccountMatchStatus =
          payload.billingAccountMatchStatus ?? 'unknown';
        if (billingAccountMatchStatus !== 'exact') {
          const actualName = payload.billingToAccountName?.trim() ?? '';
          setBillingAccountAlerts((current) => [
            ...current,
            { fileName, actualName, status: billingAccountMatchStatus },
          ]);
        }
        const seqCols = schemaSnapshot.columns.filter((c) => c.type === 'sequence');
        const { partyColId, productColId, packColId } =
          findItemIdentityColumns(schemaSnapshot.columns);

        const returnedRows = rawRows.map((row) => {
          if (seqCols.length === 0) return row;
          const nextRow = { ...row };
          const party = partyColId ? (nextRow[partyColId] ?? '') : '';
          const product = productColId ? (nextRow[productColId] ?? '') : '';
          const pack = packColId ? (nextRow[packColId] ?? '') : '';
          seqCols.forEach((col) => {
            nextRow[col.id] = resolveItemCodeForRow(
              col.defaultValue || 'ASR01',
              party,
              product,
              pack
            );
          });
          return nextRow;
        });

        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? {
                  ...b,
                  status: 'completed',
                  detectedBillType: payload.detectedBillType || 'Bill Document',
                  billSummary: payload.billSummary || '',
                  billingToAccountName: payload.billingToAccountName || '',
                  billingAccountMatches: payload.billingAccountMatches === true,
                  billingAccountMatchStatus,
                  warnings: payload.warnings || [],
                  rows: returnedRows,
                  processedAt: new Date().toISOString(),
                }
              : b
          )
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to convert bill document.';
        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? { ...b, status: 'error', errorMessage: message }
              : b
          )
        );
      }
    },
    [resolveItemCodeForRow]
  );

  const handleFilesAdded = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      const validFiles = incoming.flatMap((file) => {
        const mimeType = getBillMimeType(file);
        return mimeType ? [{ file, mimeType }] : [];
      });

      if (validFiles.length === 0) {
        setUploadNotice('Select bill files in PDF, JPG, PNG, or WebP format.');
        setTimeout(() => setUploadNotice(null), 4000);
        return;
      }

      if (validFiles.length < incoming.length) {
        setUploadNotice('Skipped unsupported files. Accepted: PDF, JPG/JPEG, PNG, and WebP.');
        setTimeout(() => setUploadNotice(null), 4000);
      }

      const schemaSnapshot = activeSchema;
      const newDocs: BillDocument[] = [];

      for (const { file, mimeType } of validFiles) {
        const id = `bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const objectUrl = URL.createObjectURL(file);
        try {
          const preparedFile = await prepareBillFile(file);
          const base64Data = await fileToBase64(preparedFile);
          newDocs.push({
            id,
            fileName: file.name,
            fileSize: file.size,
            mimeType,
            processingMimeType: preparedFile.type || mimeType,
            objectUrl,
            base64Data,
            status: 'queued',
            rows: [],
          });
        } catch (error) {
          URL.revokeObjectURL(objectUrl);
          const message =
            error instanceof Error ? error.message : 'Unable to prepare bill file.';
          setUploadNotice(`${file.name}: ${message}`);
          setTimeout(() => setUploadNotice(null), 6000);
        }
      }

      if (newDocs.length === 0) return;
      setBills((prev) => [...prev, ...newDocs]);
      setSelectedBillId(newDocs[0]?.id ?? null);
      setActiveView('workspace');

      for (const doc of newDocs) {
        await convertBillWithSchema(
          doc.id,
          doc.base64Data,
          doc.fileName,
          doc.processingMimeType || doc.mimeType,
          schemaSnapshot
        );
      }
    },
    [activeSchema, convertBillWithSchema]
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void handleFilesAdded(e.target.files);
      e.target.value = '';
    }
  };

  const handleRetryBill = async (billId: string) => {
    const target = bills.find((b) => b.id === billId);
    if (!target) return;
    try {
      const prepared = await ensureBase64Data(target);
      await convertBillWithSchema(
        target.id,
        prepared.base64Data,
        target.fileName,
        prepared.mimeType,
        activeSchema
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to read bill file.';
      setBills((prev) =>
        prev.map((b) =>
          b.id === billId ? { ...b, status: 'error', errorMessage: message } : b
        )
      );
    }
  };

  const handleReconvertAll = async () => {
    setActiveView('workspace');
    const snapshot = activeSchema;
    for (const bill of bills) {
      try {
        const prepared = await ensureBase64Data(bill);
        await convertBillWithSchema(
          bill.id,
          prepared.base64Data,
          bill.fileName,
          prepared.mimeType,
          snapshot
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to read bill file.';
        setBills((prev) =>
          prev.map((b) =>
            b.id === bill.id ? { ...b, status: 'error', errorMessage: message } : b
          )
        );
      }
    }
  };

  const handleRemoveBill = (billId: string) => {
    setBills((prev) => {
      const target = prev.find((b) => b.id === billId);
      if (target && target.objectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.objectUrl);
      }
      const next = prev.filter((b) => b.id !== billId);
      if (selectedBillId === billId) {
        setSelectedBillId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleUpdateCell = (
    billId: string,
    rowIndex: number,
    colId: string,
    value: string
  ) => {
    const col = activeSchema.columns.find((c) => c.id === colId);
    if (col?.type === 'sequence') {
      const m = value.trim().match(/^(.*?)(\d+)$/);
      const patternKey = getSequencePrefixKey(col.defaultValue || 'ASR01');
      if (m && m[1].toUpperCase() === patternKey) {
        const startMatch = (col.defaultValue || 'ASR01').trim().match(/^(.*?)(\d+)$/);
        const startNum = startMatch ? parseInt(startMatch[2], 10) : 1;
        const nextOffset = parseInt(m[2], 10) - startNum + 1;
        if (nextOffset > (seqCountersRef.current[patternKey] ?? 0)) {
          seqCountersRef.current = {
            ...seqCountersRef.current,
            [patternKey]: nextOffset,
          };
          try {
            localStorage.setItem(
              STORAGE_SEQ_COUNTERS_KEY,
              JSON.stringify(seqCountersRef.current)
            );
          } catch {
            // ignore storage errors
          }
        }
      }

      const targetBill = bills.find((b) => b.id === billId);
      const targetRow = targetBill?.rows[rowIndex];
      if (targetRow && value.trim()) {
        const { partyColId, productColId, packColId } =
          findItemIdentityColumns(activeSchema.columns);
        const party = partyColId ? (targetRow[partyColId] ?? '') : '';
        const product = productColId ? (targetRow[productColId] ?? '') : '';
        const pack = packColId ? (targetRow[packColId] ?? '') : '';
        if (normalizeLookupText(party) && normalizeLookupText(product)) {
          const regKey = makeRegistryKey(patternKey, party, product, pack);
          itemRegistryRef.current = {
            ...itemRegistryRef.current,
            [regKey]: value.trim(),
          };
          try {
            localStorage.setItem(
              STORAGE_ITEM_REGISTRY_KEY,
              JSON.stringify(itemRegistryRef.current)
            );
          } catch {
            // ignore storage errors
          }
        }
      }
    }

    setBills((prev) =>
      prev.map((bill) => {
        if (bill.id !== billId) return bill;
        const nextRows = bill.rows.map((row, idx) =>
          idx === rowIndex ? { ...row, [colId]: value } : row
        );
        return { ...bill, rows: nextRows };
      })
    );
  };

  const handleAddRow = (billId: string) => {
    const emptyRow: ExtractedRow = {};
    activeSchema.columns.forEach((col) => {
      if (col.type === 'sequence') {
        const pattern = col.defaultValue || 'ASR01';
        const offset = allocateSequenceBlock(pattern, 1);
        emptyRow[col.id] = formatSequenceCode(pattern, offset);
      } else {
        emptyRow[col.id] = col.defaultValue ?? '';
      }
    });
    setBills((prev) =>
      prev.map((b) =>
        b.id === billId ? { ...b, rows: [...b.rows, emptyRow] } : b
      )
    );
  };

  const handleDeleteRow = (billId: string, rowIndex: number) => {
    setBills((prev) =>
      prev.map((b) =>
        b.id === billId
          ? { ...b, rows: b.rows.filter((_, idx) => idx !== rowIndex) }
          : b
      )
    );
  };

  const handleCreateSchema = () => {
    const newSchema: CsvSchemaTemplate = {
      id: `schema_${Date.now()}`,
      name: `Custom CSV Format ${schemas.length + 1}`,
      description: 'Custom user-defined CSV structure',
      granularity: 'auto',
      sampleCsvText: '',
      dialect: { ...DEFAULT_DIALECT },
      updatedAt: new Date().toISOString(),
      columns: [
        {
          id: createColumnId(),
          header: 'Date',
          type: 'date',
          instruction: 'Bill or invoice date',
          defaultValue: '',
          required: true,
        },
        {
          id: createColumnId(),
          header: 'Vendor',
          type: 'text',
          instruction: 'Vendor or merchant name',
          defaultValue: '',
          required: true,
        },
        {
          id: createColumnId(),
          header: 'Total_Amount',
          type: 'currency',
          instruction: 'Final bill amount',
          defaultValue: '',
          required: true,
        },
      ],
    };
    setSchemas((prev) => [...prev, newSchema]);
    setActiveSchemaId(newSchema.id);
    setActiveView('format');
  };

  const handleUpdateSchema = (updated: CsvSchemaTemplate) => {
    setSchemas((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  const handleDeleteSchema = (id: string) => {
    if (schemas.length <= 1) return;
    const next = schemas.filter((s) => s.id !== id);
    setSchemas(next);
    if (activeSchemaId === id) {
      setActiveSchemaId(next[0].id);
    }
  };

  const handleDownloadSelected = (bill: BillDocument) => {
    const csv = serializeRowsToCsv(
      bill.rows,
      activeSchema.columns,
      activeSchema.dialect
    );
    const outName = bill.fileName.replace(/\.(?:pdf|jpe?g|png|webp)$/i, '') + '.csv';
    downloadCsvFile(csv, outName);
  };

  const handleDownloadAll = () => {
    const allRows = bills
      .filter((b) => b.status === 'completed')
      .flatMap((b) => b.rows);
    const csv = serializeRowsToCsv(
      allRows,
      activeSchema.columns,
      activeSchema.dialect
    );
    const slug = activeSchema.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    downloadCsvFile(csv, `${slug}_converted_bills.csv`);
  };

  const selectedBill = bills.find((b) => b.id === selectedBillId) ?? null;
  const totalCombinedRows = bills
    .filter((b) => b.status === 'completed')
    .reduce((sum, b) => sum + b.rows.length, 0);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 lg:h-screen lg:overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />

      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        totalRows={totalCombinedRows}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onDownloadAll={handleDownloadAll}
      />

      {uploadNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900">
          {uploadNotice}
        </div>
      )}

      {billingAccountAlerts.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="billing-account-alert-title"
            aria-describedby="billing-account-alert-description"
            className={`w-full max-w-md rounded-xl bg-white p-6 shadow-xl ${
              billingAccountAlerts[0].status === 'recognized'
                ? 'border border-emerald-200'
                : ''
            }`}
          >
            <h2
              id="billing-account-alert-title"
              className={`text-lg font-semibold ${
                billingAccountAlerts[0].status === 'recognized'
                  ? 'text-emerald-800'
                  : 'text-amber-900'
              }`}
            >
              {billingAccountAlerts[0].status === 'recognized'
                ? 'Billing account recognized'
                : billingAccountAlerts[0].actualName
                ? 'Please verify the bill-to account'
                : 'Billing account name could not be verified'}
            </h2>
            <p
              id="billing-account-alert-description"
              className="mt-3 text-sm text-slate-700"
            >
              {billingAccountAlerts[0].status === 'recognized' ? (
                <>
                  The bill is addressed to{' '}
                  <strong>{billingAccountAlerts[0].actualName}</strong>. We
                  recognize this as a valid variation of your account name,{' '}
                  <strong>{EXPECTED_BILLING_ACCOUNT_NAME}</strong>.
                </>
              ) : billingAccountAlerts[0].actualName ? (
                <>
                  The bill "{billingAccountAlerts[0].fileName}" is addressed to{' '}
                  <strong>{billingAccountAlerts[0].actualName}</strong>. Your
                  account is <strong>{EXPECTED_BILLING_ACCOUNT_NAME}</strong>.
                  This name does not appear to be a close variation of your
                  account name. Please confirm the bill is for your business
                </>
              ) : (
                <>
                  We couldn't read a Billing To / A/C Name on "
                  {billingAccountAlerts[0].fileName}". Your account is{' '}
                  <strong>{EXPECTED_BILLING_ACCOUNT_NAME}</strong>. Please check
                  the bill manually before using its extracted data
                </>
              )}
              .
            </p>
            <button
              type="button"
              autoFocus
              onClick={() =>
                setBillingAccountAlerts((current) => current.slice(1))
              }
              className={`mt-5 rounded-md px-4 py-2 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                billingAccountAlerts[0].status === 'recognized'
                  ? 'bg-emerald-700 hover:bg-emerald-800 focus:ring-emerald-600'
                  : 'bg-amber-700 hover:bg-amber-800 focus:ring-amber-600'
              }`}
            >
              {billingAccountAlerts[0].status === 'recognized'
                ? 'Continue'
                : 'Review bill'}
            </button>
          </section>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <BillQueueSidebar
          schemas={schemas}
          activeSchemaId={activeSchema.id}
          onSelectSchema={(id) => setActiveSchemaId(id)}
          onCreateSchema={handleCreateSchema}
          onOpenFormatEditor={() => setActiveView('format')}
          bills={bills}
          selectedBillId={selectedBillId}
          onSelectBill={(id) => {
            setSelectedBillId(id);
            if (activeView === 'format') {
              setActiveView('workspace');
            }
          }}
          onFilesAdded={(files) => void handleFilesAdded(files)}
          onRetryBill={(id) => void handleRetryBill(id)}
          onRemoveBill={handleRemoveBill}
          onTriggerUpload={() => fileInputRef.current?.click()}
        />

        <main className="flex-1 min-w-0 lg:min-h-0 overflow-visible lg:overflow-y-auto">
          {activeView === 'workspace' && (
            <ResultsWorkspace
              schema={activeSchema}
              bills={bills}
              selectedBill={selectedBill}
              onFilesAdded={(files) => void handleFilesAdded(files)}
              onTriggerUpload={() => fileInputRef.current?.click()}
              onOpenFormatEditor={() => setActiveView('format')}
              onRetryBill={(id) => void handleRetryBill(id)}
              onUpdateCell={handleUpdateCell}
              onAddRow={handleAddRow}
              onDeleteRow={handleDeleteRow}
              onDownloadSelected={handleDownloadSelected}
              onDownloadAll={handleDownloadAll}
            />
          )}

          {activeView === 'format' && (
            <SchemaEditor
              schema={activeSchema}
              canDeleteSchema={schemas.length > 1}
              hasBills={bills.length > 0}
              onUpdateSchema={handleUpdateSchema}
              onDeleteSchema={handleDeleteSchema}
              onReconvertAll={() => void handleReconvertAll()}
              onGoToWorkspace={() => setActiveView('workspace')}
            />
          )}

          {activeView === 'raw' && (
            <RawCsvView
              schema={activeSchema}
              bills={bills}
              selectedBill={selectedBill}
              onDownloadCsv={(content, fileName) =>
                downloadCsvFile(content, fileName)
              }
            />
          )}
        </main>
      </div>
    </div>
  );
}

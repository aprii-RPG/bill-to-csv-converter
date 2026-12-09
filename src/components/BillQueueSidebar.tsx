import { useState, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BillDocument, CsvSchemaTemplate } from '../types/schema.ts';
import { formatBytes } from '../utils/csv.ts';

interface BillQueueSidebarProps {
  schemas: CsvSchemaTemplate[];
  activeSchemaId: string;
  onSelectSchema: (id: string) => void;
  onCreateSchema: () => void;
  onOpenFormatEditor: () => void;
  bills: BillDocument[];
  selectedBillId: string | null;
  onSelectBill: (id: string) => void;
  onFilesAdded: (files: FileList | File[]) => void;
  onRetryBill: (id: string) => void;
  onRemoveBill: (id: string) => void;
  onTriggerUpload: () => void;
}

export function BillQueueSidebar({
  schemas,
  activeSchemaId,
  onSelectSchema,
  onCreateSchema,
  onOpenFormatEditor,
  bills,
  selectedBillId,
  onSelectBill,
  onFilesAdded,
  onRetryBill,
  onRemoveBill,
  onTriggerUpload,
}: BillQueueSidebarProps) {
  const [isDragging, setIsDragging] = useState(false);

  const activeSchema = schemas.find((s) => s.id === activeSchemaId) ?? schemas[0];

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesAdded(e.dataTransfer.files);
    }
  };

  return (
    <aside className="w-full lg:w-[276px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
      {/* CSV Format Selector Block */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="schema-select"
            className="text-xs font-semibold text-slate-700"
          >
            Target CSV Format
          </label>
          <button
            type="button"
            onClick={onCreateSchema}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Format</span>
          </button>
        </div>

        <select
          id="schema-select"
          value={activeSchemaId}
          onChange={(e) => onSelectSchema(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
        >
          {schemas.map((schema) => (
            <option key={schema.id} value={schema.id}>
              {schema.name}
            </option>
          ))}
        </select>

        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="tabular-nums truncate">
            {activeSchema?.columns.length ?? 0} columns ·{' '}
            {activeSchema?.granularity === 'document_summary'
              ? '1 row/bill'
              : activeSchema?.granularity === 'line_items'
                ? 'Line items'
                : 'Auto rows'}
          </span>
          <button
            type="button"
            onClick={onOpenFormatEditor}
            className="inline-flex items-center gap-1 text-slate-700 hover:text-blue-700 font-medium whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Configure</span>
          </button>
        </div>
      </div>

      {/* Bill File Dropzone */}
      <div className="p-4 border-b border-slate-200">
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-md border border-dashed p-4 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <Upload className="w-5 h-5 text-slate-500 mx-auto mb-2" />
          <p className="text-xs font-medium text-slate-800 mb-1">
            Drop bill PDFs or images here
          </p>
          <p className="text-xs text-slate-500 mb-3">
            Invoices, utility bills, receipts
          </p>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="w-full px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
          >
            Browse Bill Files
          </button>
        </div>
      </div>

      {/* Bill Document Queue */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        <div className="px-1 pb-1.5 flex items-center justify-between text-xs text-slate-500">
          <span className="font-semibold text-slate-700">Uploaded Bills</span>
          <span className="font-mono tabular-nums">{bills.length}</span>
        </div>

        {bills.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-slate-500">
            No bills uploaded yet. Add PDF, JPG, PNG, or WebP files to convert them into your CSV format.
          </div>
        ) : (
          bills.map((bill) => {
            const isSelected = bill.id === selectedBillId;
            return (
              <div
                key={bill.id}
                onClick={() => onSelectBill(bill.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBill(bill.id);
                  }
                }}
                className={`group rounded-md border p-2.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-blue-50/70 border-blue-300'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {bill.fileName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {formatBytes(bill.fileSize)}
                        {bill.status === 'completed' && ` · ${bill.rows.length} rows`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {bill.status === 'error' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRetryBill(bill.id);
                        }}
                        title="Retry conversion"
                        className="p-1 text-slate-500 hover:text-blue-700 rounded"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveBill(bill.id);
                      }}
                      title="Remove bill"
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Explicit status line (text + icon, never color-only) */}
                <div className="mt-2 flex items-center gap-1.5 text-xs">
                  {bill.status === 'queued' && (
                    <>
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-slate-600">Queued</span>
                    </>
                  )}
                  {bill.status === 'processing' && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin shrink-0" />
                      <span className="text-blue-700 font-medium">Converting bill...</span>
                    </>
                  )}
                  {bill.status === 'completed' && (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-700 shrink-0" />
                      <span className="text-green-700 truncate">
                        {bill.detectedBillType || 'Converted'}
                      </span>
                    </>
                  )}
                  {bill.status === 'error' && (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span className="text-red-700 truncate">
                        {bill.errorMessage || 'Conversion failed'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

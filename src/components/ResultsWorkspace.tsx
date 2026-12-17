import { useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Download,
  Eye,
  EyeOff,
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

interface ResultsWorkspaceProps {
  schema: CsvSchemaTemplate;
  bills: BillDocument[];
  selectedBill: BillDocument | null;
  onFilesAdded: (files: FileList | File[]) => void;
  onTriggerUpload: () => void;
  onOpenFormatEditor: () => void;
  onRetryBill: (id: string) => void;
  onUpdateCell: (billId: string, rowIndex: number, colId: string, value: string) => void;
  onAddRow: (billId: string) => void;
  onDeleteRow: (billId: string, rowIndex: number) => void;
  onDownloadSelected: (bill: BillDocument) => void;
  onDownloadAll: () => void;
}

export function ResultsWorkspace({
  schema,
  bills,
  selectedBill,
  onFilesAdded,
  onTriggerUpload,
  onOpenFormatEditor,
  onRetryBill,
  onUpdateCell,
  onAddRow,
  onDeleteRow,
  onDownloadSelected,
  onDownloadAll,
}: ResultsWorkspaceProps) {
  const [scope, setScope] = useState<'selected' | 'all'>('selected');
  const [showPdfPreview, setShowPdfPreview] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});

  const completedBills = bills.filter((b) => b.status === 'completed');
  const totalCombinedRows = completedBills.reduce((sum, b) => sum + b.rows.length, 0);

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

  // Empty state before any bill file is uploaded
  if (bills.length === 0 || !selectedBill) {
    return (
      <div className="max-w-4xl mx-auto p-6 lg:p-10 space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Convert Any Bill PDF or Image into Your Exact CSV Format
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Upload invoices, utility bills, tax receipts, or vendor statements. All extracted rows follow your active CSV column structure and formatting rules.
          </p>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`bg-white border border-dashed rounded-lg p-10 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-300 hover:border-slate-400'
          }`}
        >
          <div className="w-11 h-11 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4">
            <Upload className="w-5 h-5 text-slate-700" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 mb-1">
            Drop bill PDFs or images here to start conversion
          </h2>
          <p className="text-xs text-slate-500 mb-6">
            Supports PDF, JPG, PNG, and WebP bills, including batch uploads.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Select Bill Files</span>
            </button>
            <button
              type="button"
              onClick={onOpenFormatEditor}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Paste / Define CSV Format</span>
            </button>
          </div>
        </div>

        {/* Active CSV Format Preview */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{schema.name}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums">{schema.columns.length} columns</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Delimiter:{' '}
                <code className="font-mono text-slate-900">
                  {schema.dialect.delimiter === '\t' ? 'TAB' : schema.dialect.delimiter}
                </code>
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenFormatEditor}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Edit CSV Columns
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-xs font-mono text-slate-700">
                  {schema.columns.map((col) => (
                    <th
                      key={col.id}
                      className="py-2 px-3 border-r last:border-r-0 border-slate-200 whitespace-nowrap font-medium"
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="text-xs text-slate-400">
                  {schema.columns.map((col) => (
                    <td
                      key={col.id}
                      className="py-2 px-3 border-t border-r last:border-r-0 border-slate-200 whitespace-nowrap font-mono"
                    >
                      {col.type === 'static' && col.defaultValue
                        ? col.defaultValue
                        : `<${col.type}>`}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Rows to display depending on scope
  const combinedRows = completedBills.flatMap((bill) =>
    bill.rows.map((row, rowIndex) => ({
      billId: bill.id,
      fileName: bill.fileName,
      rowIndex,
      row,
    }))
  );

  const selectedRows = selectedBill.rows.map((row, rowIndex) => ({
    billId: selectedBill.id,
    fileName: selectedBill.fileName,
    rowIndex,
    row,
  }));

  const displayRows = scope === 'all' ? combinedRows : selectedRows;
  const filteredDisplayRows = displayRows.filter((entry) =>
    schema.columns.every((col) => {
      const filterValue = columnFilters[col.id];
      if (!filterValue) return true;
      const cellValue =
        col.type === 'static' ? (col.defaultValue ?? '') : (entry.row[col.id] ?? '');
      return String(cellValue) === filterValue;
    })
  );

  return (
    <div className="h-full flex flex-col">
      {/* Workspace Toolbar */}
      <div className="sticky top-16 z-20 bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0 lg:top-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              {scope === 'all'
                ? `All Converted Bills (${completedBills.length})`
                : selectedBill.fileName}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {scope === 'all' ? (
              <>
                {totalCombinedRows} total rows · {schema.columns.length} columns · Format:{' '}
                {schema.name}
              </>
            ) : (
              <>
                {selectedBill.detectedBillType || 'Bill Document'} ·{' '}
                {formatBytes(selectedBill.fileSize)} · {selectedBill.rows.length} rows ·
                Format: {schema.name}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented Scope Filter */}
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => setScope('selected')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                scope === 'selected'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Current Bill
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                scope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Bills ({totalCombinedRows})
            </button>
          </div>

          {scope === 'selected' && (
            <button
              type="button"
              onClick={() => setShowPdfPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {showPdfPreview ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide Preview</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show Preview</span>
                </>
              )}
            </button>
          )}

          {scope === 'selected' && (
            <button
              type="button"
              onClick={() => onRetryBill(selectedBill.id)}
              disabled={selectedBill.status === 'processing'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  selectedBill.status === 'processing' ? 'animate-spin' : ''
                }`}
              />
              <span>Re-convert</span>
            </button>
          )}

          {scope === 'selected' && selectedBill.status === 'completed' && (
            <button
              type="button"
              onClick={() => onAddRow(selectedBill.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          )}

          <button
            type="button"
            disabled={displayRows.length === 0}
            onClick={() =>
              scope === 'all' ? onDownloadAll() : onDownloadSelected(selectedBill)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{scope === 'all' ? 'Download Combined CSV' : 'Download Bill CSV'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Optional Side-by-Side Document Preview */}
        {scope === 'selected' && showPdfPreview && (
          <div className="w-full lg:w-[42%] h-[360px] lg:h-auto border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-100 flex flex-col shrink-0">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium text-slate-800 truncate">
                Source Document Preview
              </span>
              <span className="font-mono text-slate-500">
                {selectedBill.mimeType.startsWith('image/') ? 'IMAGE' : 'PDF'}
              </span>
            </div>
            {selectedBill.mimeType.startsWith('image/') ? (
              <img
                src={selectedBill.objectUrl}
                alt={selectedBill.fileName}
                className="w-full flex-1 min-h-0 object-contain bg-white"
              />
            ) : (
              <iframe
                title={selectedBill.fileName}
                src={selectedBill.objectUrl}
                className="w-full flex-1 bg-white"
              />
            )}
          </div>
        )}

        {/* CSV Data Grid Pane */}
        <div className="flex-1 min-w-0 overflow-auto p-5 space-y-4">
          {scope === 'selected' && selectedBill.billSummary && (
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Summary:</span>{' '}
              {selectedBill.billSummary}
            </p>
          )}

          {scope === 'selected' &&
            selectedBill.warnings &&
            selectedBill.warnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Review recommended</p>
                  <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                    {selectedBill.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

          {scope === 'selected' && selectedBill.status === 'processing' && (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
              <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Extracting bill data into "{schema.name}"
                </p>
                <p className="text-xs text-slate-500">
                  Reading document pages and mapping fields to {schema.columns.length} columns...
                </p>
              </div>
            </div>
          )}

          {scope === 'selected' && selectedBill.status === 'error' && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-6 space-y-3">
              <p className="text-sm font-semibold text-red-900">
                Could not convert "{selectedBill.fileName}"
              </p>
              <p className="text-xs text-red-800">
                {selectedBill.errorMessage || 'Unknown extraction error.'}
              </p>
              <button
                type="button"
                onClick={() => onRetryBill(selectedBill.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Conversion</span>
              </button>
            </div>
          )}

          {((scope === 'selected' && selectedBill.status === 'completed') ||
            scope === 'all') && (
            <>
              {filteredDisplayRows.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
                  <FileText className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-800">
                    No CSV rows extracted yet
                  </p>
                  <p className="text-xs text-slate-500">
                    Wait for queued bills to finish or add a row manually.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="max-h-[70vh] overflow-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                          <th className="sticky top-0 z-10 bg-slate-50 py-2.5 px-3 w-10 text-slate-400 font-mono tabular-nums">
                            #
                          </th>
                          {scope === 'all' && (
                            <th className="sticky top-0 z-10 bg-slate-50 py-2.5 px-3 min-w-[140px] whitespace-nowrap">
                              Source File
                            </th>
                          )}
                          {schema.columns.map((col) => {
                            const isNumeric =
                              col.type === 'currency' ||
                              col.type === 'number' ||
                              col.type === 'integer';
                            const uniqueValues = Array.from(
                              new Set(
                                displayRows
                                  .map((entry) =>
                                    col.type === 'static'
                                      ? (col.defaultValue ?? '')
                                      : (entry.row[col.id] ?? '')
                                  )
                                  .map((value) => String(value))
                                  .filter((value) => value !== '')
                              )
                            ).sort((a, b) => a.localeCompare(b));
                            return (
                              <th
                                key={col.id}
                                className={`sticky top-0 z-10 bg-slate-50 py-2.5 px-3 min-w-[130px] ${
                                  isNumeric ? 'text-right' : 'text-left'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="whitespace-nowrap">{col.header}</span>
                                  {uniqueValues.length > 0 && (
                                    <select
                                      aria-label={`Filter ${col.header}`}
                                      title={`Filter ${col.header}`}
                                      value={columnFilters[col.id] ?? ''}
                                      onChange={(e) =>
                                        setColumnFilters((current) => ({
                                          ...current,
                                          [col.id]: e.target.value,
                                        }))
                                      }
                                      className="h-6 max-w-[120px] rounded border border-slate-300 bg-white px-1 text-[10px] font-normal text-slate-700 outline-none focus:border-blue-600"
                                    >
                                      <option value="">All</option>
                                      {uniqueValues.map((value) => (
                                        <option key={value} value={value}>
                                          {value}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                          <th className="sticky top-0 z-10 bg-slate-50 py-2.5 px-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {filteredDisplayRows.map((entry, idx) => (
                          <tr
                            key={`${entry.billId}_${entry.rowIndex}`}
                            className="hover:bg-slate-50/70"
                          >
                            <td className="py-1.5 px-3 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            {scope === 'all' && (
                              <td className="py-1.5 px-3 text-slate-600 truncate max-w-[160px]">
                                {entry.fileName}
                              </td>
                            )}
                            {schema.columns.map((col) => {
                              const isNumeric =
                                col.type === 'currency' ||
                                col.type === 'number' ||
                                col.type === 'integer';
                              const cellVal =
                                col.type === 'static'
                                  ? col.defaultValue
                                  : (entry.row[col.id] ?? '');
                              return (
                                <td key={col.id} className="p-1">
                                  <input
                                    type="text"
                                    value={cellVal}
                                    readOnly={col.type === 'static'}
                                    onChange={(e) =>
                                      onUpdateCell(
                                        entry.billId,
                                        entry.rowIndex,
                                        col.id,
                                        e.target.value
                                      )
                                    }
                                    className={`w-full px-2 py-1.5 text-xs rounded border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none bg-transparent text-slate-900 ${
                                      isNumeric
                                        ? 'text-right font-mono tabular-nums'
                                        : col.type === 'date' || col.type === 'sequence'
                                          ? 'font-mono tabular-nums'
                                          : ''
                                    } ${col.type === 'static' ? 'text-slate-500' : ''}`}
                                  />
                                </td>
                              );
                            })}
                            <td className="py-1.5 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => onDeleteRow(entry.billId, entry.rowIndex)}
                                title="Delete row"
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

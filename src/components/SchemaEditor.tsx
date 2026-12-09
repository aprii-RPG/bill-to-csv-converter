import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ColumnType,
  CsvColumn,
  CsvDialect,
  CsvSchemaTemplate,
  ExtractionGranularity,
} from '../types/schema.ts';
import { createColumnId, parseCsvTemplateInput } from '../utils/csv.ts';

interface SchemaEditorProps {
  schema: CsvSchemaTemplate;
  canDeleteSchema: boolean;
  hasBills: boolean;
  onUpdateSchema: (updated: CsvSchemaTemplate) => void;
  onDeleteSchema: (id: string) => void;
  onReconvertAll: () => void;
  onGoToWorkspace: () => void;
}

const COLUMN_TYPES: { value: ColumnType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'date', label: 'Date' },
  { value: 'currency', label: 'Currency / Amount' },
  { value: 'number', label: 'Number / Qty' },
  { value: 'integer', label: 'Integer' },
  { value: 'sequence', label: 'Sequential Code' },
  { value: 'static', label: 'Static Constant' },
];

export function SchemaEditor({
  schema,
  canDeleteSchema,
  hasBills,
  onUpdateSchema,
  onDeleteSchema,
  onReconvertAll,
  onGoToWorkspace,
}: SchemaEditorProps) {
  const [pasteInput, setPasteInput] = useState(schema.sampleCsvText ?? '');
  const [applyFeedback, setApplyFeedback] = useState<string | null>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPasteInput(schema.sampleCsvText ?? '');
    setApplyFeedback(null);
  }, [schema.id, schema.sampleCsvText]);

  const patchSchema = (partial: Partial<CsvSchemaTemplate>) => {
    onUpdateSchema({
      ...schema,
      ...partial,
      updatedAt: new Date().toISOString(),
    });
  };

  const patchDialect = (partial: Partial<CsvDialect>) => {
    patchSchema({
      dialect: {
        ...schema.dialect,
        ...partial,
      },
    });
  };

  const handleApplyPastedCsv = (rawText?: string) => {
    const source = (rawText ?? pasteInput).trim();
    if (!source) return;

    const { columns, delimiter, sampleCount } = parseCsvTemplateInput(source);
    if (columns.length === 0) return;

    patchSchema({
      columns,
      sampleCsvText: source,
      dialect: {
        ...schema.dialect,
        delimiter,
      },
    });

    setApplyFeedback(
      sampleCount > 0
        ? `Applied ${columns.length} columns and ${sampleCount} reference sample row(s).`
        : `Applied ${columns.length} columns from pasted header.`
    );
    setTimeout(() => setApplyFeedback(null), 4000);
  };

  const handleUploadSampleCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setPasteInput(text);
    handleApplyPastedCsv(text);
    e.target.value = '';
  };

  const updateColumn = (colId: string, partial: Partial<CsvColumn>) => {
    patchSchema({
      columns: schema.columns.map((c) => (c.id === colId ? { ...c, ...partial } : c)),
    });
  };

  const moveColumn = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= schema.columns.length) return;
    const next = [...schema.columns];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    patchSchema({ columns: next });
  };

  const removeColumn = (colId: string) => {
    if (schema.columns.length <= 1) return;
    patchSchema({
      columns: schema.columns.filter((c) => c.id !== colId),
    });
  };

  const addColumn = () => {
    const newCol: CsvColumn = {
      id: createColumnId(),
      header: `Column_${schema.columns.length + 1}`,
      type: 'text',
      instruction: '',
      defaultValue: '',
      required: false,
    };
    patchSchema({
      columns: [...schema.columns, newCol],
    });
  };

  return (
    <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            CSV Format Studio
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Paste your exact CSV header or sample rows below, or configure each column manually. Every uploaded bill PDF will be mapped strictly into this structure.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hasBills && (
            <button
              type="button"
              onClick={onReconvertAll}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Re-convert Bills</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoToWorkspace}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <span>Convert Bills</span>
          </button>
        </div>
      </div>

      {/* Paste Exact CSV Format Section */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Paste Your Exact CSV Header or Sample CSV
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports comma, semicolon, tab, or pipe delimiters. Including 1–2 sample rows helps match exact date, number, and text formatting.
            </p>
          </div>
          <div>
            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleUploadSampleCsv}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import .csv Template</span>
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={pasteInput}
          onChange={(e) => setPasteInput(e.target.value)}
          placeholder={
            'Example:\nDate,Invoice_No,Vendor_Name,Item_Description,Qty,Unit_Price,Tax,Total\n2026-03-14,INV-1042,Apex Supplies,Laser Toner Cartridge,2,45.00,16.20,106.20'
          }
          className="w-full font-mono text-xs bg-slate-50 border border-slate-200 rounded-md p-3 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            {applyFeedback ? (
              <span className="inline-flex items-center gap-1.5 text-green-700 font-medium">
                <Check className="w-3.5 h-3.5" />
                {applyFeedback}
              </span>
            ) : (
              <span>
                Active structure outputs{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {schema.columns.length}
                </strong>{' '}
                exact columns.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!pasteInput.trim()}
            onClick={() => handleApplyPastedCsv()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Apply CSV Structure</span>
          </button>
        </div>
      </section>

      {/* Profile Settings & Dialect */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            2. Format Profile & CSV Dialect
          </h2>
          {canDeleteSchema && (
            <button
              type="button"
              onClick={() => onDeleteSchema(schema.id)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Profile</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700">
              Format Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={schema.name}
              onChange={(e) => patchSchema({ name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="granularity-select" className="block text-xs font-medium text-slate-700">
              Row Extraction Mode
            </label>
            <select
              id="granularity-select"
              value={schema.granularity}
              onChange={(e) =>
                patchSchema({ granularity: e.target.value as ExtractionGranularity })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="auto">Auto-detect (Line items if present, else 1 row)</option>
              <option value="line_items">Always 1 row per line item</option>
              <option value="document_summary">Always 1 summary row per bill</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="date-format-select" className="block text-xs font-medium text-slate-700">
              Date Output Format
            </label>
            <select
              id="date-format-select"
              value={schema.dialect.dateFormat}
              onChange={(e) => patchDialect({ dateFormat: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="DD-MMM-YYYY">DD-MMM-YYYY (e.g. 14-Mar-2026)</option>
              <option value="AS_DEFINED">Keep as written on bill / sample</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div className="space-y-1.5">
            <label htmlFor="delimiter-select" className="block text-xs font-medium text-slate-700">
              Delimiter
            </label>
            <select
              id="delimiter-select"
              value={schema.dialect.delimiter}
              onChange={(e) =>
                patchDialect({ delimiter: e.target.value as CsvDialect['delimiter'] })
              }
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value=",">Comma (,)</option>
              <option value=";">Semicolon (;)</option>
              <option value="\t">Tab (\t)</option>
              <option value="|">Pipe (|)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="quote-select" className="block text-xs font-medium text-slate-700">
              Quoting
            </label>
            <select
              id="quote-select"
              value={schema.dialect.quoteMode}
              onChange={(e) =>
                patchDialect({ quoteMode: e.target.value as CsvDialect['quoteMode'] })
              }
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="as_needed">Quote as needed</option>
              <option value="always">Always quote all cells</option>
            </select>
          </div>

          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={schema.dialect.includeHeader}
                onChange={(e) => patchDialect({ includeHeader: e.target.checked })}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Include header row</span>
            </label>
          </div>

          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={schema.dialect.stripCurrencySymbol}
                onChange={(e) => patchDialect({ stripCurrencySymbol: e.target.checked })}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Numeric amounts only</span>
            </label>
          </div>
        </div>

      </section>

      {/* Column Structure Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              3. Exact CSV Columns ({schema.columns.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Headers, column order, extraction rules, and fallback values.
            </p>
          </div>
          <button
            type="button"
            onClick={addColumn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Column</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3 w-20">Order</th>
                <th className="py-2.5 px-3 min-w-[180px]">CSV Header Name</th>
                <th className="py-2.5 px-3 w-40">Type</th>
                <th className="py-2.5 px-3 min-w-[240px]">Extraction Rule / Hint</th>
                <th className="py-2.5 px-3 w-36">Default / Static</th>
                <th className="py-2.5 px-3 w-20 text-center">Req</th>
                <th className="py-2.5 px-3 w-12 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {schema.columns.map((col, idx) => (
                <tr key={col.id} className="hover:bg-slate-50/70">
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-1">
                      <span className="font-mono tabular-nums text-slate-400 w-5">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveColumn(idx, -1)}
                        disabled={idx === 0}
                        title="Move up"
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveColumn(idx, 1)}
                        disabled={idx === schema.columns.length - 1}
                        title="Move down"
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={col.header}
                      onChange={(e) => updateColumn(col.id, { header: e.target.value })}
                      className="w-full px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </td>

                  <td className="py-2 px-3">
                    <select
                      value={col.type}
                      onChange={(e) =>
                        updateColumn(col.id, { type: e.target.value as ColumnType })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {COLUMN_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={col.instruction}
                      disabled={col.type === 'static' || col.type === 'sequence'}
                      placeholder={
                        col.type === 'static'
                          ? 'Uses static value'
                          : col.type === 'sequence'
                            ? 'Never-repeating sequential code (persists past deletions)'
                            : 'Optional hint (e.g. CGST only, exclude symbol)'
                      }
                      onChange={(e) =>
                        updateColumn(col.id, { instruction: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </td>

                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={col.defaultValue}
                      placeholder={
                        col.type === 'static'
                          ? 'Fixed value'
                          : col.type === 'sequence'
                            ? 'Start e.g. ASR01'
                            : 'If missing'
                      }
                      onChange={(e) =>
                        updateColumn(col.id, { defaultValue: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </td>

                  <td className="py-2 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={col.required}
                      onChange={(e) => updateColumn(col.id, { required: e.target.checked })}
                      aria-label={`Mark ${col.header} required`}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                  </td>

                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => removeColumn(col.id)}
                      disabled={schema.columns.length <= 1}
                      title="Delete column"
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

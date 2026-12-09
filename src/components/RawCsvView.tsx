import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { BillDocument, CsvSchemaTemplate } from '../types/schema.ts';
import { serializeRowsToCsv } from '../utils/csv.ts';

interface RawCsvViewProps {
  schema: CsvSchemaTemplate;
  bills: BillDocument[];
  selectedBill: BillDocument | null;
  onDownloadCsv: (csvContent: string, fileName: string) => void;
}

export function RawCsvView({
  schema,
  bills,
  selectedBill,
  onDownloadCsv,
}: RawCsvViewProps) {
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [copied, setCopied] = useState(false);

  const completedBills = bills.filter((b) => b.status === 'completed');
  const activeRows =
    scope === 'selected' && selectedBill
      ? selectedBill.rows
      : completedBills.flatMap((b) => b.rows);

  const csvText = serializeRowsToCsv(activeRows, schema.columns, schema.dialect);
  const lineCount = csvText ? csvText.split(/\r?\n/).length : 0;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(csvText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const exportFileName =
    scope === 'selected' && selectedBill
      ? selectedBill.fileName.replace(/\.pdf$/i, '') + '.csv'
      : `${schema.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_export.csv`;

  return (
    <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Raw CSV Output
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {activeRows.length} data rows · {lineCount} total lines ·{' '}
            {schema.columns.length} columns · Delimiter:{' '}
            {schema.dialect.delimiter === '\t' ? 'TAB' : `"${schema.dialect.delimiter}"`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Bills Combined
            </button>
            <button
              type="button"
              disabled={!selectedBill}
              onClick={() => setScope('selected')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap disabled:opacity-40 ${
                scope === 'selected'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Selected Bill
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-green-700" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy CSV</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={activeRows.length === 0}
            onClick={() => onDownloadCsv(csvText, exportFileName)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .csv</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <pre className="p-4 text-xs font-mono text-slate-900 overflow-x-auto leading-relaxed whitespace-pre">
          {csvText || 'No rows converted yet.'}
        </pre>
      </div>
    </div>
  );
}

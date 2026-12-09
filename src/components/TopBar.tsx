import { Download, Upload } from 'lucide-react';

export type AppView = 'workspace' | 'format' | 'raw';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  totalRows: number;
  onTriggerUpload: () => void;
  onDownloadAll: () => void;
}

export function TopBar({
  activeView,
  onChangeView,
  totalRows,
  onTriggerUpload,
  onDownloadAll,
}: TopBarProps) {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'workspace', label: 'Convert Bills' },
    { id: 'format', label: 'CSV Format' },
    { id: 'raw', label: 'Raw Output' },
  ];

  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={() => onChangeView('workspace')}
        className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        BillSheet
      </button>

      <nav className="flex items-center gap-6" aria-label="Primary navigation">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                isActive
                  ? 'text-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-blue-700"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        {totalRows > 0 ? (
          <button
            type="button"
            onClick={onDownloadAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Download className="w-4 h-4" />
            <span>Download CSV</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Bill PDFs</span>
          </button>
        )}
      </div>
    </header>
  );
}

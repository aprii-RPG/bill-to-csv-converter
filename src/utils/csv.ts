import type {
  ColumnType,
  CsvColumn,
  CsvDialect,
  ExtractedRow,
} from '../types/schema.ts';

export function createColumnId(): string {
  return `col_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatSequenceCode(pattern: string, zeroBasedIndex: number): string {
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

export function getSequencePrefixKey(pattern: string): string {
  const trimmed = (pattern || 'ASR01').trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  return (match ? match[1] : trimmed).toUpperCase() || 'SEQ';
}

export function detectDelimiter(firstLine: string): CsvDialect['delimiter'] {
  const candidates: CsvDialect['delimiter'][] = [',', ';', '\t', '|'];
  let best: CsvDialect['delimiter'] = ',';
  let bestCount = -1;

  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delim) {
        count++;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function parseCsvRecords(
  rawText: string,
  delimiter: CsvDialect['delimiter']
): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function inferColumnType(header: string, samples: string[]): ColumnType {
  const h = header.toLowerCase();
  if (h.includes('date') || h.includes('period') || h === 'dt') {
    return 'date';
  }
  if (
    h.includes('amount') ||
    h.includes('total') ||
    h.includes('price') ||
    h.includes('rate') ||
    h.includes('tax') ||
    h.includes('gst') ||
    h.includes('vat') ||
    h.includes('subtotal') ||
    h.includes('discount') ||
    h.includes('charge') ||
    h.includes('fee') ||
    h.includes('balance')
  ) {
    return 'currency';
  }
  if (h.includes('qty') || h.includes('quantity') || h.includes('units') || h.includes('count')) {
    return 'number';
  }
  if (h === 'sl' || h === 'sr' || h.includes('line_no') || h.includes('item_no')) {
    return 'integer';
  }

  const nonEmpty = samples.filter((s) => s.trim().length > 0);
  if (nonEmpty.length > 0) {
    if (nonEmpty.every((s) => /^\d{2,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(s))) {
      return 'date';
    }
    if (nonEmpty.every((s) => /^[$€£₹]?\s*-?\d[\d,]*(\.\d+)?$/.test(s))) {
      return 'currency';
    }
  }

  return 'text';
}

export function parseCsvTemplateInput(rawText: string): {
  columns: CsvColumn[];
  delimiter: CsvDialect['delimiter'];
  sampleCount: number;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { columns: [], delimiter: ',', sampleCount: 0 };
  }

  const firstLine = trimmed.split(/\r?\n/)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const records = parseCsvRecords(trimmed, delimiter);

  if (records.length === 0) {
    return { columns: [], delimiter, sampleCount: 0 };
  }

  const headers = records[0];
  const sampleRows = records.slice(1);

  const columns: CsvColumn[] = headers.map((header, idx) => {
    const cleanHeader = header || `Column_${idx + 1}`;
    const samplesForCol = sampleRows.map((r) => r[idx] ?? '');
    const inferredType = inferColumnType(cleanHeader, samplesForCol);
    const firstSample = samplesForCol.find((s) => s.length > 0);

    return {
      id: createColumnId(),
      header: cleanHeader,
      type: inferredType,
      instruction: firstSample ? `Match example style: "${firstSample}"` : '',
      defaultValue: '',
      required: false,
    };
  });

  return {
    columns,
    delimiter,
    sampleCount: sampleRows.length,
  };
}

function escapeCsvCell(
  value: string,
  delimiter: string,
  quoteMode: CsvDialect['quoteMode']
): string {
  const str = value ?? '';
  const needsQuote =
    quoteMode === 'always' ||
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (!needsQuote) {
    return str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function serializeRowsToCsv(
  rows: ExtractedRow[],
  columns: CsvColumn[],
  dialect: CsvDialect
): string {
  const lineBreak = dialect.lineEnding === 'CRLF' ? '\r\n' : '\n';
  const lines: string[] = [];

  if (dialect.includeHeader) {
    lines.push(
      columns
        .map((col) => escapeCsvCell(col.header, dialect.delimiter, dialect.quoteMode))
        .join(dialect.delimiter)
    );
  }

  for (const row of rows) {
    const line = columns
      .map((col) => {
        const raw =
          col.type === 'static'
            ? col.defaultValue
            : (row[col.id] ?? col.defaultValue ?? '');
        const str = String(raw);
        return escapeCsvCell(str, dialect.delimiter, dialect.quoteMode);
      })
      .join(dialect.delimiter);
    lines.push(line);
  }

  return lines.join(lineBreak);
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Failed to encode file as base64.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error(`Unable to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

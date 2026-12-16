export type ColumnType =
  | 'text'
  | 'date'
  | 'currency'
  | 'number'
  | 'integer'
  | 'sequence'
  | 'static';

export type ExtractionGranularity =
  | 'auto'
  | 'line_items'
  | 'document_summary';

export interface CsvColumn {
  id: string;
  header: string;
  type: ColumnType;
  dateFormat?: string;
  instruction: string;
  defaultValue: string;
  required: boolean;
}

export interface CsvDialect {
  delimiter: ',' | ';' | '\t' | '|';
  quoteMode: 'as_needed' | 'always';
  includeHeader: boolean;
  lineEnding: 'LF' | 'CRLF';
  dateFormat: string;
  stripCurrencySymbol: boolean;
}

export interface CsvSchemaTemplate {
  id: string;
  name: string;
  description: string;
  granularity: ExtractionGranularity;
  sampleCsvText?: string;
  columns: CsvColumn[];
  dialect: CsvDialect;
  updatedAt: string;
}

export type BillStatus = 'queued' | 'processing' | 'completed' | 'error';

export type BillingAccountMatchStatus =
  | 'exact'
  | 'recognized'
  | 'mismatch'
  | 'unknown';

export type ExtractedRow = Record<string, string>;

export interface BillDocument {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  processingMimeType?: string;
  objectUrl: string;
  base64Data: string;
  status: BillStatus;
  errorMessage?: string;
  detectedBillType?: string;
  billSummary?: string;
  billingToAccountName?: string;
  billingAccountMatches?: boolean;
  billingAccountMatchStatus?: BillingAccountMatchStatus;
  warnings?: string[];
  rows: ExtractedRow[];
  processedAt?: string;
}

export interface ConvertBillResponse {
  detectedBillType: string;
  billSummary: string;
  billingToAccountName: string;
  billingAccountMatches: boolean;
  billingAccountMatchStatus: BillingAccountMatchStatus;
  warnings: string[];
  rows: ExtractedRow[];
}

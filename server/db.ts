import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  BillItem,
  BillRecord,
  BillStats,
  BillStatus,
} from './types.js';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'genslip.db');

export const DEFAULT_CATEGORIES = [
  'ซื้อสินค้าเพื่อขาย',
  'วัสดุก่อสร้าง/อุปกรณ์ช่าง',
  'อุปกรณ์สำนักงาน',
  'ค่าเดินทาง/น้ำมัน',
  'ค่าอาหาร/รับรอง',
  'ค่าซ่อมแซมและบำรุงรักษา',
  'ค่าขนส่ง/ไปรษณีย์',
  'ค่าสาธารณูปโภค/สื่อสาร',
  'ค่าบริการทั่วไป',
  'อื่นๆ',
];

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    batch_name TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL,
    original_filename TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued',
    confidence_score REAL NOT NULL DEFAULT 0,
    math_check_passed INTEGER NOT NULL DEFAULT 1,
    math_warnings TEXT NOT NULL DEFAULT '[]',
    bill_date TEXT NOT NULL DEFAULT '',
    bill_number TEXT NOT NULL DEFAULT '',
    vendor_name TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'อื่นๆ',
    subtotal REAL NOT NULL DEFAULT 0,
    vat_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    has_vat INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    raw_ai_json TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bill_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id TEXT NOT NULL,
    line_no INTEGER NOT NULL DEFAULT 1,
    description TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL DEFAULT 1,
    unit TEXT NOT NULL DEFAULT '',
    unit_price REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL DEFAULT 0,
    line_math_ok INTEGER NOT NULL DEFAULT 1,
    confidence TEXT NOT NULL DEFAULT 'high',
    note TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);
  CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date);
  CREATE INDEX IF NOT EXISTS idx_items_bill_id ON bill_items(bill_id);
`);

function getSettingRaw(key: string): string | null {
  const row = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

function setSettingRaw(key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function getSettings(maskApiKey = false): AppSettings {
  const dbKey = getSettingRaw('gemini_api_key') ?? '';
  const effectiveKey = dbKey || process.env.GEMINI_API_KEY || '';
  let model =
    getSettingRaw('gemini_model') ||
    process.env.GEMINI_MODEL ||
    'gemini-3.5-flash-lite';
  // Auto-migrate retired 2.5 defaults for new users
  if (model === 'gemini-2.5-flash') {
    model = 'gemini-3.5-flash-lite';
    setSettingRaw('gemini_model', model);
  } else if (model === 'gemini-2.5-pro') {
    model = 'gemini-pro-latest';
    setSettingRaw('gemini_model', model);
  }
  const defaultVatRate = Number(getSettingRaw('default_vat_rate') ?? '7');
  const companyName =
    getSettingRaw('company_name') ??
    'ห้างหุ้นส่วนจำกัด พี่เตน้องต้อง  (สำนักงานใหญ่)';
  const companyNameEn =
    getSettingRaw('company_name_en') ??
    'PHI TE NONG TONG LIMITED PARTNERSHIP';
  const companyShortName =
    getSettingRaw('company_short_name') ?? 'ห้างหุ้นส่วนจำกัด พี่เตน้องต้อง';
  const companyAddress =
    getSettingRaw('company_address') ??
    '39 หมู่ที่ 4 ตำบลบ้านแหลม อำเภอบ้านแหลม จังหวัดเพชรบุรี 76110';
  const companyTaxId = getSettingRaw('company_tax_id') ?? '0763566000250';
  const claimantName = getSettingRaw('claimant_name') ?? 'นายอนุชา สุขคล้าย';
  const claimantPosition =
    getSettingRaw('claimant_position') ?? 'ผู้เป็นหุ้นส่วน';
  const approverName =
    getSettingRaw('approver_name') ?? 'นางสาวเบญจมาศ ชูชื่น';
  const categoriesRaw = getSettingRaw('categories');
  let categories = DEFAULT_CATEGORIES;
  if (categoriesRaw) {
    try {
      const parsed = JSON.parse(categoriesRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        categories = parsed;
      }
    } catch {
      categories = DEFAULT_CATEGORIES;
    }
  }

  return {
    gemini_api_key: maskApiKey
      ? effectiveKey
        ? `${effectiveKey.slice(0, 6)}••••••••${effectiveKey.slice(-4)}`
        : ''
      : effectiveKey,
    has_api_key: Boolean(effectiveKey),
    gemini_model: model,
    default_vat_rate: Number.isFinite(defaultVatRate) ? defaultVatRate : 7,
    company_name: companyName,
    company_name_en: companyNameEn,
    company_short_name: companyShortName,
    company_address: companyAddress,
    company_tax_id: companyTaxId,
    claimant_name: claimantName,
    claimant_position: claimantPosition,
    approver_name: approverName,
    categories,
  };
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  if (
    typeof partial.gemini_api_key === 'string' &&
    !partial.gemini_api_key.includes('••••')
  ) {
    setSettingRaw('gemini_api_key', partial.gemini_api_key.trim());
  }
  if (typeof partial.gemini_model === 'string' && partial.gemini_model.trim()) {
    setSettingRaw('gemini_model', partial.gemini_model.trim());
  }
  if (
    typeof partial.default_vat_rate === 'number' &&
    Number.isFinite(partial.default_vat_rate)
  ) {
    setSettingRaw('default_vat_rate', String(partial.default_vat_rate));
  }
  const stringFields: Array<keyof AppSettings> = [
    'company_name',
    'company_name_en',
    'company_short_name',
    'company_address',
    'company_tax_id',
    'claimant_name',
    'claimant_position',
    'approver_name',
  ];
  for (const field of stringFields) {
    const val = partial[field];
    if (typeof val === 'string') {
      setSettingRaw(field, val.trim());
    }
  }
  if (Array.isArray(partial.categories) && partial.categories.length > 0) {
    const clean = partial.categories
      .map((c) => String(c).trim())
      .filter(Boolean);
    if (clean.length > 0) {
      setSettingRaw('categories', JSON.stringify(clean));
    }
  }
  return getSettings(true);
}

function hydrateBill(row: Record<string, unknown>, items: BillItem[]): BillRecord {
  let warnings: string[] = [];
  try {
    warnings = JSON.parse(String(row.math_warnings || '[]'));
  } catch {
    warnings = [];
  }
  return {
    id: String(row.id),
    batch_name: String(row.batch_name || ''),
    image_path: String(row.image_path || ''),
    original_filename: String(row.original_filename || ''),
    status: String(row.status) as BillStatus,
    confidence_score: Number(row.confidence_score || 0),
    math_check_passed: Boolean(row.math_check_passed),
    math_warnings: warnings,
    bill_date: String(row.bill_date || ''),
    bill_number: String(row.bill_number || ''),
    vendor_name: String(row.vendor_name || ''),
    customer_name: String(row.customer_name || ''),
    category: String(row.category || 'อื่นๆ'),
    subtotal: Number(row.subtotal || 0),
    vat_amount: Number(row.vat_amount || 0),
    total_amount: Number(row.total_amount || 0),
    has_vat: Boolean(row.has_vat),
    notes: String(row.notes || ''),
    raw_ai_json: String(row.raw_ai_json || ''),
    error_message: String(row.error_message || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
    items,
  };
}

function getItemsForBill(billId: string): BillItem[] {
  const rows = db
    .prepare('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY line_no ASC, id ASC')
    .all(billId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    bill_id: String(r.bill_id),
    line_no: Number(r.line_no || 1),
    description: String(r.description || ''),
    quantity: Number(r.quantity || 0),
    unit: String(r.unit || ''),
    unit_price: Number(r.unit_price || 0),
    amount: Number(r.amount || 0),
    line_math_ok: Boolean(r.line_math_ok),
    confidence: (String(r.confidence || 'high') as BillItem['confidence']),
    note: String(r.note || ''),
  }));
}

export function createBill(input: {
  id: string;
  batch_name: string;
  image_path: string;
  original_filename: string;
  customer_name?: string;
  status?: BillStatus;
}): BillRecord {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO bills (
      id, batch_name, image_path, original_filename, customer_name, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.id,
    input.batch_name || now.slice(0, 10),
    input.image_path,
    input.original_filename || '',
    input.customer_name || '',
    input.status || 'queued',
    now,
    now
  );
  return getBillById(input.id)!;
}

export function getBillById(id: string): BillRecord | null {
  const row = db
    .prepare('SELECT * FROM bills WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return hydrateBill(row, getItemsForBill(id));
}

export interface BillFilter {
  status?: string;
  math_issue?: boolean;
  search?: string;
  batch_name?: string;
  date_from?: string;
  date_to?: string;
  ids?: string[];
}

export function listBills(filter: BillFilter = {}): BillRecord[] {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.ids && filter.ids.length > 0) {
    conditions.push(`id IN (${filter.ids.map(() => '?').join(',')})`);
    params.push(...filter.ids);
  }
  if (filter.status && filter.status !== 'all') {
    if (filter.status === 'math_issues') {
      conditions.push(`status = 'needs_review' AND math_check_passed = 0`);
    } else {
      conditions.push('status = ?');
      params.push(filter.status);
    }
  }
  if (filter.math_issue) {
    conditions.push('math_check_passed = 0');
  }
  if (filter.batch_name && filter.batch_name !== 'all') {
    conditions.push('batch_name = ?');
    params.push(filter.batch_name);
  }
  if (filter.date_from) {
    conditions.push('bill_date >= ?');
    params.push(filter.date_from);
  }
  if (filter.date_to) {
    conditions.push('bill_date <= ?');
    params.push(filter.date_to);
  }
  if (filter.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    conditions.push(
      '(vendor_name LIKE ? OR customer_name LIKE ? OR bill_number LIKE ? OR batch_name LIKE ? OR notes LIKE ? OR original_filename LIKE ?)'
    );
    params.push(q, q, q, q, q, q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM bills ${where} ORDER BY created_at DESC`)
    .all(...params) as Record<string, unknown>[];

  return rows.map((r) => hydrateBill(r, getItemsForBill(String(r.id))));
}

export function updateBillStatus(
  id: string,
  status: BillStatus,
  errorMessage = ''
): void {
  db.prepare(
    'UPDATE bills SET status = ?, error_message = ?, updated_at = ? WHERE id = ?'
  ).run(status, errorMessage, new Date().toISOString(), id);
}

export function saveBillData(
  id: string,
  data: {
    batch_name?: string;
    status: BillStatus;
    confidence_score?: number;
    math_check_passed: boolean;
    math_warnings: string[];
    bill_date: string;
    bill_number: string;
    vendor_name: string;
    customer_name: string;
    category: string;
    subtotal: number;
    vat_amount: number;
    total_amount: number;
    has_vat: boolean;
    notes: string;
    raw_ai_json?: string;
    error_message?: string;
    items: BillItem[];
  }
): BillRecord | null {
  const existing = getBillById(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE bills SET
        batch_name = ?,
        status = ?,
        confidence_score = ?,
        math_check_passed = ?,
        math_warnings = ?,
        bill_date = ?,
        bill_number = ?,
        vendor_name = ?,
        customer_name = ?,
        category = ?,
        subtotal = ?,
        vat_amount = ?,
        total_amount = ?,
        has_vat = ?,
        notes = ?,
        raw_ai_json = ?,
        error_message = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      data.batch_name ?? existing.batch_name,
      data.status,
      data.confidence_score ?? existing.confidence_score,
      data.math_check_passed ? 1 : 0,
      JSON.stringify(data.math_warnings || []),
      data.bill_date || '',
      data.bill_number || '',
      data.vendor_name || '',
      data.customer_name || '',
      data.category || 'อื่นๆ',
      Number(data.subtotal) || 0,
      Number(data.vat_amount) || 0,
      Number(data.total_amount) || 0,
      data.has_vat ? 1 : 0,
      data.notes || '',
      data.raw_ai_json !== undefined ? data.raw_ai_json : existing.raw_ai_json,
      data.error_message ?? '',
      now,
      id
    );

    db.prepare('DELETE FROM bill_items WHERE bill_id = ?').run(id);
    const insertItem = db.prepare(
      `INSERT INTO bill_items (
        bill_id, line_no, description, quantity, unit, unit_price, amount, line_math_ok, confidence, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.items || []).forEach((item, idx) => {
      insertItem.run(
        id,
        idx + 1,
        item.description || '',
        Number(item.quantity) || 0,
        item.unit || '',
        Number(item.unit_price) || 0,
        Number(item.amount) || 0,
        item.line_math_ok ? 1 : 0,
        item.confidence || 'high',
        item.note || ''
      );
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getBillById(id);
}

export function deleteBills(ids: string[]): number {
  let deleted = 0;
  for (const id of ids) {
    const bill = getBillById(id);
    if (!bill) continue;
    db.prepare('DELETE FROM bills WHERE id = ?').run(id);
    deleted++;
    // Remove image file if inside uploads
    if (bill.image_path) {
      const filePath = path.join(UPLOADS_DIR, path.basename(bill.image_path));
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // ignore file unlink errors
        }
      }
    }
  }
  return deleted;
}

export function getStats(): BillStats {
  const row = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued,
        SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) AS processing,
        SUM(CASE WHEN status = 'needs_review' THEN 1 ELSE 0 END) AS needs_review,
        SUM(CASE WHEN status = 'needs_review' AND math_check_passed = 0 THEN 1 ELSE 0 END) AS math_issues,
        SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error,
        COALESCE(SUM(total_amount), 0) AS total_amount_sum,
        COALESCE(SUM(CASE WHEN status = 'verified' THEN total_amount ELSE 0 END), 0) AS verified_amount_sum
      FROM bills`
    )
    .get() as Record<string, number | null>;

  return {
    total: Number(row.total || 0),
    queued: Number(row.queued || 0),
    processing: Number(row.processing || 0),
    needs_review: Number(row.needs_review || 0),
    math_issues: Number(row.math_issues || 0),
    verified: Number(row.verified || 0),
    error: Number(row.error || 0),
    total_amount_sum: Number(row.total_amount_sum || 0),
    verified_amount_sum: Number(row.verified_amount_sum || 0),
  };
}

export function listBatches(): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT batch_name FROM bills WHERE batch_name != '' ORDER BY batch_name DESC`
    )
    .all() as { batch_name: string }[];
  return rows.map((r) => r.batch_name);
}

export function resetStuckProcessingBills(): string[] {
  const rows = db
    .prepare(`SELECT id FROM bills WHERE status IN ('queued', 'processing')`)
    .all() as { id: string }[];
  if (rows.length > 0) {
    db.prepare(
      `UPDATE bills SET status = 'queued', updated_at = ? WHERE status = 'processing'`
    ).run(new Date().toISOString());
  }
  return rows.map((r) => r.id);
}

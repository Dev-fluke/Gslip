export type BillStatus =
  | 'queued'
  | 'processing'
  | 'needs_review'
  | 'verified'
  | 'error';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface BillItem {
  id?: number;
  bill_id?: string;
  line_no: number;
  description: string;
  quantity: number;
  unit: string;
  unit_price: number;
  amount: number;
  line_math_ok: boolean;
  confidence: ConfidenceLevel;
  note: string;
}

export interface BillRecord {
  id: string;
  batch_name: string;
  image_path: string;
  original_filename: string;
  status: BillStatus;
  confidence_score: number;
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
  raw_ai_json: string;
  error_message: string;
  created_at: string;
  updated_at: string;
  items: BillItem[];
}

export interface AppSettings {
  gemini_api_key: string;
  has_api_key?: boolean;
  gemini_model: string;
  default_vat_rate: number;
  company_name: string;
  company_name_en: string;
  company_short_name: string;
  company_address: string;
  company_tax_id: string;
  claimant_name: string;
  claimant_position: string;
  approver_name: string;
  categories: string[];
}

export interface BillStats {
  total: number;
  queued: number;
  processing: number;
  needs_review: number;
  math_issues: number;
  verified: number;
  error: number;
  total_amount_sum: number;
  verified_amount_sum: number;
}

export interface NetworkInfo {
  lanIp: string;
  allIps: string[];
  desktopUrl: string;
  mobileUrl: string;
  qrDataUrl: string;
}

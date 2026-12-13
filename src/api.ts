import type { AppSettings, BillRecord, BillStats, NetworkInfo } from './types';

export interface BillsResponse {
  bills: BillRecord[];
  stats: BillStats;
  queue: { active: number; waiting: number };
  batches: string[];
}

export async function fetchBills(params: {
  status?: string;
  search?: string;
  batch_name?: string;
  date_from?: string;
  date_to?: string;
} = {}): Promise<BillsResponse> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  if (params.batch_name && params.batch_name !== 'all') {
    qs.set('batch_name', params.batch_name);
  }
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);

  const res = await fetch(`/api/bills?${qs.toString()}`);
  if (!res.ok) throw new Error('ไม่สามารถโหลดรายการบิลได้');
  return res.json();
}

export async function uploadBills(
  files: File[],
  options: { batch_name?: string; customer_name?: string } = {}
): Promise<{ uploaded: number; bills: BillRecord[]; stats: BillStats }> {
  const fd = new FormData();
  if (options.batch_name) fd.append('batch_name', options.batch_name);
  if (options.customer_name) fd.append('customer_name', options.customer_name);
  for (const file of files) {
    fd.append('files', file);
  }
  const res = await fetch('/api/bills/upload', {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'อัปโหลดไม่สำเร็จ' }));
    throw new Error(err.error || 'อัปโหลดไม่สำเร็จ');
  }
  return res.json();
}

export async function saveBill(
  id: string,
  payload: Partial<BillRecord>
): Promise<BillRecord> {
  const res = await fetch(`/api/bills/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('ไม่สามารถบันทึกข้อมูลบิลได้');
  return res.json();
}

export async function reprocessBill(id: string): Promise<BillRecord> {
  const res = await fetch(`/api/bills/${id}/reprocess`, { method: 'POST' });
  if (!res.ok) throw new Error('ไม่สามารถส่งให้ AI อ่านซ้ำได้');
  return res.json();
}

export async function bulkAction(
  action: 'delete' | 'reprocess' | 'verify',
  ids: string[]
): Promise<{ stats: BillStats }> {
  const res = await fetch('/api/bills/bulk-action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ids }),
  });
  if (!res.ok) throw new Error('ดำเนินการแบบกลุ่มไม่สำเร็จ');
  return res.json();
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch('/api/settings');
  if (!res.ok) throw new Error('ไม่สามารถโหลดการตั้งค่าได้');
  return res.json();
}

export async function updateSettings(
  payload: Partial<AppSettings>
): Promise<AppSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('ไม่สามารถบันทึกการตั้งค่าได้');
  return res.json();
}

export async function fetchNetworkInfo(): Promise<NetworkInfo> {
  const port = window.location.port || '3000';
  const res = await fetch(`/api/network-info?port=${encodeURIComponent(port)}`);
  if (!res.ok) throw new Error('ไม่สามารถตรวจสอบ IP เครือข่ายได้');
  return res.json();
}

export async function seedDemoBills(): Promise<{
  created: number;
  bills: BillRecord[];
  stats: BillStats;
}> {
  const res = await fetch('/api/demo/seed', { method: 'POST' });
  if (!res.ok) throw new Error('ไม่สามารถสร้างบิลตัวอย่างได้');
  return res.json();
}

export type ExcelExportFormat =
  | 'voucher_per_bill'
  | 'voucher_combined'
  | 'summary_2sheet';

export function buildExcelExportUrl(params: {
  format?: ExcelExportFormat;
  status?: string;
  search?: string;
  batch_name?: string;
  date_from?: string;
  date_to?: string;
  ids?: string[];
}): string {
  const qs = new URLSearchParams();
  if (params.format) qs.set('format', params.format);
  if (params.ids && params.ids.length > 0) {
    qs.set('ids', params.ids.join(','));
  } else {
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    if (params.batch_name && params.batch_name !== 'all') {
      qs.set('batch_name', params.batch_name);
    }
    if (params.date_from) qs.set('date_from', params.date_from);
    if (params.date_to) qs.set('date_to', params.date_to);
  }
  return `/api/export/excel?${qs.toString()}`;
}

export function formatMoney(n: number): string {
  return (Number(n) || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

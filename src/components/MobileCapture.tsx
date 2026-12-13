import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Images,
  Loader2,
  Monitor,
  RefreshCw,
} from 'lucide-react';
import { fetchBills, formatMoney, uploadBills } from '../api';
import { StatusBadge } from './StatusBadge';
import type { BillRecord, BillStats } from '../types';

export function MobileCapture({
  onSwitchToDesktop,
}: {
  onSwitchToDesktop: () => void;
}) {
  const [batchName, setBatchName] = useState(
    () => localStorage.getItem('genslip_mobile_batch') || new Date().toISOString().slice(0, 10)
  );
  const [customerName, setCustomerName] = useState(
    () => localStorage.getItem('genslip_mobile_customer') || ''
  );
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');
  const [error, setError] = useState('');
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [stats, setStats] = useState<BillStats | null>(null);

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const loadRecent = async () => {
    try {
      const data = await fetchBills();
      setBills(data.bills.slice(0, 30));
      setStats(data.stats);
    } catch {
      // ignore transient network errors
    }
  };

  useEffect(() => {
    loadRecent();
    const timer = setInterval(loadRecent, 3500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem('genslip_mobile_batch', batchName);
  }, [batchName]);

  useEffect(() => {
    localStorage.setItem('genslip_mobile_customer', customerName);
  }, [customerName]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploading(true);
    setError('');
    setUploadNotice(`กำลังอัปโหลด ${files.length} รูป...`);
    try {
      const res = await uploadBills(files, {
        batch_name: batchName,
        customer_name: customerName,
      });
      setUploadNotice(`ส่งเข้าคิวสำเร็จ ${res.uploaded} ใบ! AI กำลังอ่านบนคอมพิวเตอร์`);
      await loadRecent();
      setTimeout(() => setUploadNotice(''), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ');
      setUploadNotice('');
    } finally {
      setUploading(false);
      if (cameraRef.current) cameraRef.current.value = '';
      if (galleryRef.current) galleryRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-10">
      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-slate-900 px-4 py-3.5 text-white shadow-md">
        <div>
          <h1 className="text-base font-bold leading-tight">GenSlip โหมดถ่ายบิล</h1>
          <p className="text-[11px] text-emerald-300">
            เชื่อมต่อคอมพิวเตอร์สำนักงานแล้ว
          </p>
        </div>
        <button
          onClick={onSwitchToDesktop}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
        >
          <Monitor className="h-3.5 w-3.5" />
          หน้าคอมฯ
        </button>
      </header>

      <div className="mx-auto max-w-md space-y-4 p-4">
        {/* Quick Stats */}
        {stats && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-white p-3 text-center shadow-2xs border border-slate-200">
              <div className="text-xl font-bold text-slate-900 tabular-nums">
                {stats.total}
              </div>
              <div className="text-[11px] text-slate-500">บิลทั้งหมด</div>
            </div>
            <div className="rounded-xl bg-white p-3 text-center shadow-2xs border border-blue-200">
              <div className="text-xl font-bold text-blue-600 tabular-nums">
                {stats.queued + stats.processing}
              </div>
              <div className="text-[11px] text-slate-500">AI กำลังอ่าน</div>
            </div>
            <div className="rounded-xl bg-white p-3 text-center shadow-2xs border border-emerald-200">
              <div className="text-xl font-bold text-emerald-600 tabular-nums">
                {stats.verified}
              </div>
              <div className="text-[11px] text-slate-500">ยืนยันแล้ว</div>
            </div>
          </div>
        )}

        {/* Batch & Customer Inputs */}
        <div className="rounded-2xl bg-white p-4 shadow-xs border border-slate-200 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ชื่อชุดบิล (จำค่าให้อัตโนมัติระหว่างถ่ายรัว)
            </label>
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ชื่อลูกค้า (ไม่บังคับ)
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="เช่น บจก. สยามการช่าง"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        {/* Big Capture Buttons */}
        <div className="space-y-3">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 py-5 px-4 text-lg font-bold text-white shadow-lg shadow-emerald-600/20 active:scale-[0.98] transition disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Camera className="h-7 w-7" />
            )}
            ถ่ายรูปบิลด้วยกล้องทันที
          </button>

          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => galleryRef.current?.click()}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-slate-900 py-4 px-4 text-base font-semibold text-white shadow-md active:scale-[0.98] transition disabled:opacity-50"
          >
            <Images className="h-5 w-5 text-sky-400" />
            เลือกรูปหลายใบจากอัลบั้ม (ส่งทีละ 50+ ใบ)
          </button>
        </div>

        {uploadNotice && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            {uploadNotice}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Recent Uploads Feed */}
        <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-800">
              บิลที่ส่งเข้าคิวล่าสุด
            </h2>
            <button
              onClick={loadRecent}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {bills.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                ยังไม่มีรูปบิล กดปุ่มสีเขียวด้านบนเพื่อเริ่มถ่ายได้เลยครับ
              </p>
            ) : (
              bills.map((b) => (
                <div key={b.id} className="flex items-center gap-3 p-3">
                  <img
                    src={b.image_path}
                    alt=""
                    className="h-12 w-12 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {b.vendor_name || b.original_filename || 'กำลังอ่านชื่อร้าน...'}
                      </p>
                      <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                        {b.total_amount > 0 ? `${formatMoney(b.total_amount)} ฿` : '-'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 truncate">
                        {b.bill_date || 'รออ่านวันที่'} • {b.items.length} รายการ
                      </span>
                      <StatusBadge bill={b} />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildExcelExportUrl,
  bulkAction,
  fetchBills,
  fetchSettings,
  formatMoney,
  seedDemoBills,
  type ExcelExportFormat,
} from './api';
import { MobileCapture } from './components/MobileCapture';
import { QrModal } from './components/QrModal';
import { SettingsModal } from './components/SettingsModal';
import { SplitReview } from './components/SplitReview';
import { StatusBadge } from './components/StatusBadge';
import { UploadModal } from './components/UploadModal';
import type { AppSettings, BillRecord, BillStats } from './types';

const EMPTY_STATS: BillStats = {
  total: 0,
  queued: 0,
  processing: 0,
  needs_review: 0,
  math_issues: 0,
  verified: 0,
  error: 0,
  total_amount_sum: 0,
  verified_amount_sum: 0,
};

export default function App() {
  const [mobileMode, setMobileMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'mobile';
  });

  const [bills, setBills] = useState<BillRecord[]>([]);
  const [stats, setStats] = useState<BillStats>(EMPTY_STATS);
  const [batches, setBatches] = useState<string[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selection & Views
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [reviewBillId, setReviewBillId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [seeding, setSeeding] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const s = await fetchSettings();
      setSettings(s);
    } catch {
      // ignore
    }
  }, []);

  const loadBills = useCallback(async () => {
    try {
      const data = await fetchBills({
        status: statusFilter,
        batch_name: batchFilter,
        search,
        date_from: dateFrom,
        date_to: dateTo,
      });
      setBills(data.bills);
      setStats(data.stats);
      setBatches(data.batches);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, [statusFilter, batchFilter, search, dateFrom, dateTo]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (mobileMode) return;
    loadBills();
  }, [loadBills, mobileMode]);

  // Auto-poll every 2.5s while any bills are queued or processing (or every 8s idle for phone uploads)
  useEffect(() => {
    if (mobileMode) return;
    const isBusy = stats.queued + stats.processing > 0;
    const timer = setInterval(loadBills, isBusy ? 2500 : 8000);
    return () => clearInterval(timer);
  }, [loadBills, stats.queued, stats.processing, mobileMode]);

  const showNotice = (msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => setBannerMsg(''), 3500);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === bills.length && bills.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(bills.map((b) => b.id)));
    }
  };

  const handleBulk = async (action: 'delete' | 'reprocess' | 'verify') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (
      action === 'delete' &&
      !window.confirm(`ต้องการลบบิลที่เลือกจำนวน ${ids.length} ใบใช่หรือไม่?`)
    ) {
      return;
    }
    try {
      await bulkAction(action, ids);
      setSelectedIds(new Set());
      await loadBills();
      if (action === 'verify') showNotice(`ยืนยันบิลแล้ว ${ids.length} ใบ`);
      if (action === 'reprocess') showNotice(`ส่งให้ AI อ่านซ้ำ ${ids.length} ใบ`);
      if (action === 'delete') showNotice(`ลบบิลแล้ว ${ids.length} ใบ`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await seedDemoBills();
      await loadBills();
      showNotice(
        `สร้างบิลตัวอย่าง ${res.created} ใบเรียบร้อย! ลองคลิกเปิดหน้าตรวจงานได้เลย`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'สร้างตัวอย่างไม่สำเร็จ');
    } finally {
      setSeeding(false);
    }
  };

  const startFastReview = () => {
    // Prioritize math issues (red) -> needs_review (yellow) -> any bill
    const firstRed = bills.find(
      (b) => b.status === 'needs_review' && !b.math_check_passed
    );
    const firstPending = bills.find((b) => b.status === 'needs_review');
    const target = firstRed || firstPending || bills[0];
    if (target) {
      setReviewBillId(target.id);
    }
  };

  const getExportHref = (format: ExcelExportFormat) =>
    buildExcelExportUrl({
      format,
      status: statusFilter,
      batch_name: batchFilter,
      search,
      date_from: dateFrom,
      date_to: dateTo,
      ids: selectedIds.size > 0 ? Array.from(selectedIds) : undefined,
    });

  if (mobileMode) {
    return (
      <MobileCapture
        onSwitchToDesktop={() => {
          setMobileMode(false);
          const url = new URL(window.location.href);
          url.searchParams.delete('mode');
          window.history.replaceState({}, '', url.toString());
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Main Top Navigation */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between px-4 gap-3">
          <div
            onClick={() => setReviewBillId(null)}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 font-black text-base shadow-sm">
              GS
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight">
                GenSlip บัญชี
              </h1>
              <p className="text-[11px] text-slate-400 leading-tight">
                แกะบิลเขียนมือด้วย AI → ตรวจทาน → Excel 2 ชีต
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(stats.queued + stats.processing) > 0 && (
              <div className="hidden md:flex items-center gap-1.5 rounded-lg bg-blue-500/20 border border-blue-400/30 px-3 py-1.5 text-xs font-medium text-blue-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                AI กำลังอ่าน {stats.processing} / รอคิว {stats.queued} ใบ
              </div>
            )}

            <button
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              <QrCode className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">เชื่อมต่อมือถือ (QR)</span>
            </button>

            <button
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-500 shadow-xs"
            >
              <Upload className="h-4 w-4" />
              <span>อัปโหลดบิล</span>
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-sky-500 shadow-xs"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span className="hidden md:inline">
                  {selectedIds.size > 0
                    ? `ส่งออก Excel (${selectedIds.size} ใบ)`
                    : 'ส่งออก Excel (.xlsx)'}
                </span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl z-50">
                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    เลือกรูปแบบไฟล์ Excel
                  </div>
                  <a
                    href={getExportHref('voucher_per_bill')}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 hover:bg-sky-50 transition"
                  >
                    <FileText className="h-4 w-4 text-sky-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        ใบรับรองแทนใบเสร็จฯ (แยก 1 ชีต / บิล)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ตามแบบฟอร์ม หจก. พี่เตน้องต้อง พร้อมพิมพ์ A4 แนบทีละบิล
                      </div>
                    </div>
                  </a>
                  <a
                    href={getExportHref('voucher_combined')}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 hover:bg-emerald-50 transition"
                  >
                    <Layers className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        ใบรับรองแทนใบเสร็จฯ (รวมทุกบิลในใบเดียว)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        รวมรายจ่ายหลายบิลไว้ในฟอร์มเดียว พร้อมรวมยอดและบาทถ้วน
                      </div>
                    </div>
                  </a>
                  <div className="my-1 border-t border-slate-100" />
                  <a
                    href={getExportHref('summary_2sheet')}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 hover:bg-slate-100 transition"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-slate-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-slate-800">
                        ตารางสรุปบัญชี 2 ชีต (สรุปรายบิล + สินค้า)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        สำหรับทำรายงานภาพรวมหรือนำเข้าโปรแกรมบัญชี
                      </div>
                    </div>
                  </a>
                </div>
              )}
            </div>

            <button
              onClick={() => setSettingsOpen(true)}
              title="ตั้งค่า API Key และหมวดหมู่บัญชี"
              className="relative rounded-xl bg-slate-800 border border-slate-700 p-2 text-slate-200 hover:bg-slate-700"
            >
              <Settings className="h-4 w-4" />
              {settings && !settings.has_api_key && (
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-amber-400 ring-2 ring-slate-900" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Route: Split-Screen Review Mode OR Dashboard List */}
      {reviewBillId ? (
        <SplitReview
          bills={bills}
          currentId={reviewBillId}
          categories={settings?.categories || ['อื่นๆ']}
          defaultVatRate={settings?.default_vat_rate ?? 7}
          onSelectBill={(id) => setReviewBillId(id)}
          onClose={() => {
            setReviewBillId(null);
            loadBills();
          }}
          onBillUpdated={(updated) => {
            setBills((prev) =>
              prev.map((b) => (b.id === updated.id ? updated : b))
            );
            loadBills();
          }}
        />
      ) : (
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 space-y-5">
          {/* Missing API Key Setup Banner */}
          {settings && !settings.has_api_key && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-2xs">
              <div className="flex items-start gap-3">
                <KeyRound className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-bold">
                    เริ่มต้นใช้งาน: กรุณาใส่ Google Gemini API Key เพื่อเปิดใช้งานการอ่านลายมืออัตโนมัติ
                  </h2>
                  <p className="text-xs text-amber-800 mt-0.5">
                    รับคีย์ฟรีได้ที่ Google AI Studio (aistudio.google.com/apikey) หรือกด "โหลดบิลตัวอย่าง" เพื่อทดลองหน้าตรวจบิลและส่งออก Excel 2 ชีตได้ทันที
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSeedDemo}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {seeding ? 'กำลังสร้าง...' : 'โหลดบิลตัวอย่าง 3 ใบ'}
                </button>
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  ใส่ Gemini API Key
                </button>
              </div>
            </div>
          )}

          {bannerMsg && (
            <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm">
              {bannerMsg}
            </div>
          )}

          {/* Traffic-Light Accounting Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <button
              onClick={() => setStatusFilter('all')}
              className={`rounded-2xl border p-4 text-left transition ${
                statusFilter === 'all'
                  ? 'border-slate-900 bg-white ring-2 ring-slate-900/10'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>บิลทั้งหมด</span>
                <Layers className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {stats.total}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                ยอดรวม {formatMoney(stats.total_amount_sum)} ฿
              </div>
            </button>

            <button
              onClick={() => setStatusFilter('math_issues')}
              className={`rounded-2xl border p-4 text-left transition ${
                statusFilter === 'math_issues'
                  ? 'border-red-600 bg-red-50/40 ring-2 ring-red-600/15'
                  : 'border-red-200 bg-white hover:border-red-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-red-700">
                <span>ยอดไม่ตรง (ต้องแก้)</span>
                <AlertTriangle className="h-4 w-4 text-red-500" />
              </div>
              <div className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
                {stats.math_issues}
              </div>
              <div className="mt-1 text-xs text-red-600">
                ระบบเช็คสูตรบวกพบผลต่าง
              </div>
            </button>

            <button
              onClick={() => setStatusFilter('needs_review')}
              className={`rounded-2xl border p-4 text-left transition ${
                statusFilter === 'needs_review'
                  ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/15'
                  : 'border-amber-200 bg-white hover:border-amber-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                <span>รอตรวจทานทั้งหมด</span>
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                {stats.needs_review}
              </div>
              <div className="mt-1 text-xs text-amber-700">
                AI อ่านเสร็จ รอคนกดยืนยัน
              </div>
            </button>

            <button
              onClick={() => setStatusFilter('verified')}
              className={`rounded-2xl border p-4 text-left transition ${
                statusFilter === 'verified'
                  ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-600/15'
                  : 'border-emerald-200 bg-white hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                <span>ยืนยันแล้ว</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                {stats.verified}
              </div>
              <div className="mt-1 text-xs text-emerald-700 tabular-nums">
                ยอดสุทธิ {formatMoney(stats.verified_amount_sum)} ฿
              </div>
            </button>

            <div className="col-span-2 lg:col-span-1 flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white">
              <div>
                <div className="text-xs font-medium text-slate-300">
                  โหมดตรวจบิลความเร็วสูง
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  เปิดดูรูปคู่ตาราง ไล่ตรวจจากใบยอดไม่ตรงก่อน
                </p>
              </div>
              <button
                disabled={bills.length === 0}
                onClick={startFastReview}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <Play className="h-4 w-4 fill-current" />
                เริ่มตรวจบิล ({stats.needs_review || bills.length})
              </button>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อร้าน, ลูกค้า, เลขที่บิล, หมายเหตุ..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              <option value="all">ทุกชุดบิล (Batch)</option>
              {batches.map((b) => (
                <option key={b} value={b}>
                  ชุด: {b}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800"
              />
              <span>ถึง</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800"
              />
            </div>

            <button
              onClick={loadBills}
              title="รีเฟรชรายการ"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              onClick={() => setMobileMode(true)}
              title="สลับดูหน้าจอมือถือ"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <Smartphone className="h-4 w-4" />
              <span className="hidden xl:inline">โหมดมือถือ</span>
            </button>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-md">
              <span className="text-sm font-semibold">
                เลือกแล้ว {selectedIds.size} บิล
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleBulk('verify')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-500"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ยืนยันทั้งหมด
                </button>
                <button
                  onClick={() => handleBulk('reprocess')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-600"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  ส่ง AI อ่านซ้ำ
                </button>
                <a
                  href={getExportHref('voucher_per_bill')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold hover:bg-sky-500"
                >
                  <FileText className="h-3.5 w-3.5" />
                  ใบรับรองฯ (แยกใบ)
                </a>
                <a
                  href={getExportHref('voucher_combined')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold hover:bg-teal-500"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  ใบรับรองฯ (รวมใบเดียว)
                </a>
                <button
                  onClick={() => handleBulk('delete')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold hover:bg-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ลบ
                </button>
              </div>
            </div>
          )}

          {/* Bills Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          bills.length > 0 && selectedIds.size === bills.length
                        }
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    </th>
                    <th className="p-3 w-16">รูปบิล</th>
                    <th className="p-3">วันที่ / เลขที่</th>
                    <th className="p-3">ชื่อร้าน / ลูกค้า</th>
                    <th className="p-3">หมวดหมู่ / รายการ</th>
                    <th className="p-3 text-right">ยอดสุทธิ (บาท)</th>
                    <th className="p-3 text-center">สถานะ</th>
                    <th className="p-3 text-right">ตรวจทาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-16 text-center text-slate-400">
                        กำลังโหลดรายการบิล...
                      </td>
                    </tr>
                  ) : bills.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-16 text-center space-y-3">
                        <p className="text-base font-semibold text-slate-700">
                          ยังไม่มีรูปบิลในระบบ
                        </p>
                        <p className="text-xs text-slate-500">
                          กด "เชื่อมต่อมือถือ (QR)" เพื่อใช้มือถือถ่ายบิลผ่าน Wi-Fi หรืออัปโหลดรูปจากคอมพิวเตอร์ได้เลยครับ
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <button
                            onClick={() => setUploadOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Upload className="h-4 w-4" />
                            อัปโหลดรูปบิล
                          </button>
                          <button
                            onClick={handleSeedDemo}
                            disabled={seeding}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Sparkles className="h-4 w-4 text-amber-500" />
                            โหลดบิลตัวอย่าง 3 ใบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    bills.map((b) => (
                      <tr
                        key={b.id}
                        className={`hover:bg-slate-50/90 transition ${
                          b.status === 'needs_review' && !b.math_check_passed
                            ? 'bg-red-50/30'
                            : ''
                        }`}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(b.id)}
                            onChange={() => toggleSelect(b.id)}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                        </td>
                        <td className="p-3">
                          <img
                            src={b.image_path}
                            alt=""
                            onClick={() => setReviewBillId(b.id)}
                            className="h-12 w-12 cursor-pointer rounded-lg border border-slate-200 object-cover bg-slate-100 hover:opacity-80"
                          />
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {b.bill_date || '-'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.bill_number || 'ไม่ระบุเลขที่'} •{' '}
                            <span className="text-slate-400">{b.batch_name}</span>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900">
                            {b.vendor_name || (
                              <span className="text-slate-400 italic">
                                {b.status === 'queued' || b.status === 'processing'
                                  ? 'AI กำลังอ่าน...'
                                  : 'ไม่ระบุชื่อร้าน'}
                              </span>
                            )}
                          </div>
                          {b.customer_name && (
                            <div className="text-xs text-slate-500">
                              ลูกค้า: {b.customer_name}
                            </div>
                          )}
                        </td>
                        <td className="p-3 max-w-xs">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {b.category}
                          </span>
                          <div className="mt-1 truncate text-xs text-slate-500">
                            {b.items.length > 0
                              ? `${b.items.length} รายการ: ${b.items
                                  .map((i) => i.description)
                                  .filter(Boolean)
                                  .join(', ')}`
                              : b.error_message || b.original_filename}
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="font-bold text-slate-900 tabular-nums">
                            {formatMoney(b.total_amount)}
                          </div>
                          {b.has_vat && (
                            <div className="text-[11px] text-sky-700 tabular-nums">
                              VAT {formatMoney(b.vat_amount)}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <StatusBadge bill={b} />
                          {!b.math_check_passed &&
                            b.status === 'needs_review' &&
                            b.math_warnings.length > 0 && (
                              <div
                                className="mt-1 text-[10px] text-red-600 max-w-[160px] mx-auto truncate"
                                title={b.math_warnings.join('\n')}
                              >
                                {b.math_warnings[0]}
                              </div>
                            )}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => setReviewBillId(b.id)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-900 hover:text-white transition"
                          >
                            เปิดตรวจ
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      )}

      {/* Modals */}
      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} />
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaved={(updated) => {
          setSettings(updated);
          showNotice('บันทึกการตั้งค่าเรียบร้อยแล้ว');
        }}
      />
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(count) => {
          loadBills();
          showNotice(`อัปโหลดเข้าคิวแล้ว ${count} ใบ — AI กำลังทยอยอ่านอัตโนมัติ`);
        }}
      />
    </div>
  );
}

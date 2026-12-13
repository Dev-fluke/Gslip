import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { buildExcelExportUrl, formatMoney, reprocessBill, saveBill } from '../api';
import { StatusBadge } from './StatusBadge';
import type { BillItem, BillRecord } from '../types';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function SplitReview({
  bills,
  currentId,
  categories,
  defaultVatRate,
  onSelectBill,
  onClose,
  onBillUpdated,
}: {
  bills: BillRecord[];
  currentId: string;
  categories: string[];
  defaultVatRate: number;
  onSelectBill: (id: string) => void;
  onClose: () => void;
  onBillUpdated: (updated: BillRecord) => void;
}) {
  const currentIndex = useMemo(
    () => bills.findIndex((b) => b.id === currentId),
    [bills, currentId]
  );
  const bill = bills[currentIndex] || null;

  // Image transform state
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Editable form state
  const [billDate, setBillDate] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [batchName, setBatchName] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [category, setCategory] = useState('อื่นๆ');
  const [hasVat, setHasVat] = useState(false);
  const [subtotal, setSubtotal] = useState(0);
  const [vatAmount, setVatAmount] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<BillItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [toast, setToast] = useState('');

  // Sync form when switching bill
  useEffect(() => {
    if (!bill) return;
    setBillDate(bill.bill_date || '');
    setBillNumber(bill.bill_number || '');
    setBatchName(bill.batch_name || '');
    setVendorName(bill.vendor_name || '');
    setCustomerName(bill.customer_name || '');
    setCategory(bill.category || categories[0] || 'อื่นๆ');
    setHasVat(Boolean(bill.has_vat));
    setSubtotal(Number(bill.subtotal) || 0);
    setVatAmount(Number(bill.vat_amount) || 0);
    setTotalAmount(Number(bill.total_amount) || 0);
    setNotes(bill.notes || '');
    setItems(
      bill.items && bill.items.length > 0
        ? bill.items.map((it) => ({ ...it }))
        : []
    );
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }, [bill?.id, bill?.updated_at]);

  // Live math cross-check in browser as the user types
  const liveValidation = useMemo(() => {
    const warnings: string[] = [];
    let hasError = false;
    const lineOkFlags: boolean[] = [];

    items.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0;
      const price = Number(it.unit_price) || 0;
      const amt = round2(Number(it.amount) || 0);
      let ok = true;
      if (qty > 0 && price > 0) {
        const expected = round2(qty * price);
        if (Math.abs(expected - amt) > 0.05) {
          ok = false;
          hasError = true;
          warnings.push(
            `รายการที่ ${idx + 1}: ${qty} × ${formatMoney(price)} = ${formatMoney(expected)} (แต่ช่องยอดรวมคือ ${formatMoney(amt)})`
          );
        }
      }
      lineOkFlags.push(ok);
    });

    const itemsSum = round2(
      items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)
    );

    if (items.length > 0) {
      if (hasVat) {
        if (
          Math.abs(itemsSum - round2(subtotal)) > 0.05 &&
          Math.abs(itemsSum - round2(totalAmount)) > 0.05
        ) {
          hasError = true;
          warnings.push(
            `ผลรวมรายการ (${formatMoney(itemsSum)}) ไม่ตรงกับยอดก่อน VAT (${formatMoney(subtotal)})`
          );
        }
        if (Math.abs(round2(subtotal + vatAmount) - round2(totalAmount)) > 0.05) {
          hasError = true;
          warnings.push(
            `ยอดก่อน VAT + VAT = ${formatMoney(subtotal + vatAmount)} ไม่ตรงกับยอดสุทธิ (${formatMoney(totalAmount)})`
          );
        }
      } else if (Math.abs(itemsSum - round2(totalAmount)) > 0.05) {
        hasError = true;
        warnings.push(
          `ผลรวมรายการ (${formatMoney(itemsSum)}) ไม่ตรงกับยอดสุทธิ (${formatMoney(totalAmount)}) ต่างกัน ${formatMoney(Math.abs(itemsSum - totalAmount))} บาท`
        );
      }
    }

    if (totalAmount <= 0) {
      hasError = true;
      warnings.push('ยอดสุทธิยังเป็น 0 กรุณาระบุยอดรวม');
    }

    return {
      ok: !hasError,
      warnings,
      itemsSum,
      lineOkFlags,
    };
  }, [items, hasVat, subtotal, vatAmount, totalAmount]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  const handleSave = useCallback(
    async (verifyAndNext: boolean) => {
      if (!bill || saving) return;
      setSaving(true);
      try {
        const updated = await saveBill(bill.id, {
          batch_name: batchName,
          bill_date: billDate,
          bill_number: billNumber,
          vendor_name: vendorName,
          customer_name: customerName,
          category,
          has_vat: hasVat,
          subtotal: hasVat ? round2(subtotal) : round2(totalAmount),
          vat_amount: hasVat ? round2(vatAmount) : 0,
          total_amount: round2(totalAmount),
          notes,
          status: verifyAndNext ? 'verified' : bill.status === 'verified' ? 'verified' : 'needs_review',
          items: items.map((it, idx) => ({
            ...it,
            line_no: idx + 1,
            confidence: verifyAndNext ? 'high' : it.confidence,
          })),
        });
        onBillUpdated(updated);

        if (verifyAndNext) {
          // Jump to next unverified bill if available, else next bill
          const nextUnverified = bills.find(
            (b, i) => i > currentIndex && b.status !== 'verified'
          );
          if (nextUnverified) {
            onSelectBill(nextUnverified.id);
          } else if (currentIndex + 1 < bills.length) {
            onSelectBill(bills[currentIndex + 1].id);
          } else {
            showToast('ยืนยันครบใบสุดท้ายแล้ว!');
          }
        } else {
          showToast('บันทึกข้อมูลแล้ว');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
      } finally {
        setSaving(false);
      }
    },
    [
      bill,
      saving,
      batchName,
      billDate,
      billNumber,
      vendorName,
      customerName,
      category,
      hasVat,
      subtotal,
      vatAmount,
      totalAmount,
      notes,
      items,
      bills,
      currentIndex,
      onBillUpdated,
      onSelectBill,
    ]
  );

  // Keyboard shortcuts for high-speed accounting verification
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        handleSave(true);
      } else if (e.altKey && e.key === 'ArrowRight' && currentIndex + 1 < bills.length) {
        e.preventDefault();
        onSelectBill(bills[currentIndex + 1].id);
      } else if (e.altKey && e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        onSelectBill(bills[currentIndex - 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, bills, currentIndex, onSelectBill]);

  if (!bill) {
    return (
      <div className="p-10 text-center text-slate-500">
        ไม่พบบิลที่เลือก{' '}
        <button onClick={onClose} className="text-sky-600 underline">
          กลับหน้ารายการ
        </button>
      </div>
    );
  }

  const updateItemField = <K extends keyof BillItem>(
    idx: number,
    field: K,
    value: BillItem[K]
  ) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it))
    );
  };

  const recalcRow = (idx: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const amt = round2((Number(it.quantity) || 0) * (Number(it.unit_price) || 0));
        return { ...it, amount: amt };
      })
    );
  };

  const recalcAllFromItems = () => {
    const fixedItems = items.map((it) => {
      const qty = Number(it.quantity) || 0;
      const price = Number(it.unit_price) || 0;
      if (qty > 0 && price > 0) {
        return { ...it, amount: round2(qty * price) };
      }
      return it;
    });
    const sum = round2(
      fixedItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0)
    );
    setItems(fixedItems);
    if (hasVat) {
      const vat = round2((sum * defaultVatRate) / 100);
      setSubtotal(sum);
      setVatAmount(vat);
      setTotalAmount(round2(sum + vat));
    } else {
      setSubtotal(sum);
      setVatAmount(0);
      setTotalAmount(sum);
    }
  };

  const extractIncludedVat = () => {
    const rate = defaultVatRate || 7;
    const total = round2(totalAmount || liveValidation.itemsSum);
    const sub = round2(total / (1 + rate / 100));
    const vat = round2(total - sub);
    setHasVat(true);
    setSubtotal(sub);
    setVatAmount(vat);
    setTotalAmount(total);
  };

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        line_no: prev.length + 1,
        description: '',
        quantity: 1,
        unit: '',
        unit_price: 0,
        amount: 0,
        line_math_ok: true,
        confidence: 'high',
        note: '',
      },
    ]);
  };

  const removeItemRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleReprocess = async () => {
    setReprocessing(true);
    try {
      const updated = await reprocessBill(bill.id);
      onBillUpdated(updated);
      showToast('ส่งให้ AI อ่านซ้ำแล้ว รอสักครู่...');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ส่งอ่านซ้ำไม่สำเร็จ');
    } finally {
      setReprocessing(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-slate-100">
      {/* Top Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            กลับหน้ารายการ
          </button>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              disabled={currentIndex <= 0}
              onClick={() => onSelectBill(bills[currentIndex - 1].id)}
              title="ใบก่อนหน้า (Alt + ←)"
              className="rounded-md p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">
              ใบที่ {currentIndex + 1} / {bills.length}
            </span>
            <button
              disabled={currentIndex >= bills.length - 1}
              onClick={() => onSelectBill(bills[currentIndex + 1].id)}
              title="ใบถัดไป (Alt + →)"
              className="rounded-md p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <StatusBadge bill={bill} />

          {bill.confidence_score > 0 && (
            <span className="hidden md:inline text-xs text-slate-500">
              ความมั่นใจ AI: {Math.round(bill.confidence_score * 100)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-medium text-white">
              {toast}
            </span>
          )}
          <a
            href={buildExcelExportUrl({
              format: 'voucher_per_bill',
              ids: [bill.id],
            })}
            title="ดาวน์โหลดใบรับรองแทนใบเสร็จรับเงินสำหรับบิลใบนี้"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            ส่งออกใบรับรองฯ
          </a>
          <button
            type="button"
            disabled={reprocessing || bill.status === 'processing'}
            onClick={handleReprocess}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                reprocessing || bill.status === 'processing' ? 'animate-spin' : ''
              }`}
            />
            ให้ AI อ่านซ้ำ
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            บันทึก
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            title="คีย์ลัด Ctrl + Enter"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 shadow-xs disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            ยืนยัน & ไปใบถัดไป (Ctrl+Enter)
          </button>
        </div>
      </div>

      {/* Main Split-Screen Body */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* LEFT: Interactive Image Viewer */}
        <div className="relative flex flex-col lg:col-span-5 bg-slate-900 overflow-hidden min-h-[300px]">
          <div className="flex items-center justify-between bg-slate-800/90 px-3 py-2 text-xs text-slate-200 z-10">
            <span className="truncate max-w-[200px]" title={bill.original_filename}>
              {bill.original_filename || 'รูปภาพบิล'}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setZoom((z) => Math.max(0.4, round2(z - 0.25)))}
                className="rounded p-1.5 hover:bg-slate-700"
                title="ย่อภาพ"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="w-11 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(4, round2(z + 0.25)))}
                className="rounded p-1.5 hover:bg-slate-700"
                title="ขยายภาพ"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                onClick={() => setRotation((r) => (r - 90) % 360)}
                className="rounded p-1.5 hover:bg-slate-700"
                title="หมุนซ้าย 90°"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="rounded p-1.5 hover:bg-slate-700"
                title="หมุนขวา 90°"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                  setOffset({ x: 0, y: 0 });
                }}
                className="rounded px-2 py-1 text-[11px] bg-slate-700 hover:bg-slate-600"
              >
                รีเซ็ต
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing select-none p-4"
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.15 : -0.15;
              setZoom((z) => Math.min(4, Math.max(0.4, round2(z + delta))));
            }}
            onMouseDown={(e) => {
              dragRef.current = {
                dragging: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: offset.x,
                origY: offset.y,
              };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current.dragging) return;
              setOffset({
                x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
              });
            }}
            onMouseUp={() => {
              dragRef.current.dragging = false;
            }}
            onMouseLeave={() => {
              dragRef.current.dragging = false;
            }}
          >
            <img
              src={bill.image_path}
              alt="รูปภาพบิล"
              draggable={false}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                transition: dragRef.current.dragging
                  ? 'none'
                  : 'transform 120ms ease-out',
              }}
              className="max-h-full max-w-full object-contain rounded shadow-lg bg-white"
            />
          </div>
          <div className="bg-slate-950/70 px-3 py-1 text-center text-[11px] text-slate-400">
            เลื่อนลูกกลิ้งเมาส์เพื่อซูม • คลิกลากเพื่อเลื่อนดูรายละเอียดลายมือ
          </div>
        </div>

        {/* RIGHT: Editable Accounting Form */}
        <div className="lg:col-span-7 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Error message if AI failed */}
          {bill.status === 'error' && bill.error_message && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-800 flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
              <div>
                <p className="font-semibold">AI ไม่สามารถอ่านบิลใบนี้ได้</p>
                <p className="text-xs mt-0.5">{bill.error_message}</p>
              </div>
            </div>
          )}

          {/* Live Math Cross-Check Banner */}
          {liveValidation.ok ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <span>ตรวจสอบสูตรบวกลบผ่าน 100% — ยอดรวมทุกรายการตรงกับยอดสุทธิ</span>
              </div>
              <span className="text-xs font-semibold tabular-nums">
                รวมรายการ {formatMoney(liveValidation.itemsSum)} ฿
              </span>
            </div>
          ) : (
            <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3.5 text-sm text-red-900 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-red-800">
                  <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
                  พบจุดที่ยอดบวกลบไม่ตรงกัน กรุณาตรวจสอบกับรูปบิลด้านซ้าย:
                </div>
                <button
                  type="button"
                  onClick={recalcAllFromItems}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 shrink-0"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  คำนวณยอดใหม่ทั้งหมด
                </button>
              </div>
              <ul className="list-disc pl-6 text-xs space-y-0.5 text-red-800">
                {liveValidation.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Header Metadata Fields */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-slate-800">ข้อมูลหัวบิล</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  วันที่บิล (ค.ศ.)
                </label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  เลขที่บิล / เล่มที่
                </label>
                <input
                  type="text"
                  value={billNumber}
                  onChange={(e) => setBillNumber(e.target.value)}
                  placeholder="เช่น 001/045"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ชุดบิล (Batch)
                </label>
                <input
                  type="text"
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ชื่อร้านค้า / ผู้ขาย
                </label>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="ระบุชื่อร้านค้า"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ชื่อลูกค้า / ผู้ซื้อ
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="ระบุชื่อลูกค้า"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  หมวดหมู่บัญชี
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  {Array.from(new Set([...categories, category])).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  รายละเอียดสินค้า/บริการ ({items.length} รายการ)
                </h3>
                <p className="text-[11px] text-slate-500">
                  แถวสีเหลือง = AI แจ้งว่าลายมือไม่ชัด • ช่องสีแดง = จำนวน × ราคา ไม่ตรงกับยอดรวม
                </p>
              </div>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                เพิ่มรายการ
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-2 text-left w-7">#</th>
                    <th className="py-2 px-1.5 text-left min-w-[160px]">รายการ</th>
                    <th className="py-2 px-1.5 text-right w-20">จำนวน</th>
                    <th className="py-2 px-1.5 text-left w-20">หน่วย</th>
                    <th className="py-2 px-1.5 text-right w-24">ราคา/หน่วย</th>
                    <th className="py-2 px-1.5 text-right w-28">ยอดรวม</th>
                    <th className="py-2 pl-1 text-center w-16">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-6 text-center text-xs text-slate-400"
                      >
                        ยังไม่มีรายการย่อย กด "เพิ่มรายการ" เพื่อกรอกข้อมูล
                      </td>
                    </tr>
                  ) : (
                    items.map((item, idx) => {
                      const lineOk = liveValidation.lineOkFlags[idx] ?? true;
                      const isLowConf = item.confidence === 'low';
                      return (
                        <tr
                          key={idx}
                          className={
                            !lineOk
                              ? 'bg-red-50/70'
                              : isLowConf
                              ? 'bg-amber-50/80'
                              : ''
                          }
                        >
                          <td className="py-2 pr-2 text-xs text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) =>
                                updateItemField(idx, 'description', e.target.value)
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-slate-900 focus:outline-none"
                            />
                            {item.note && (
                              <p className="text-[11px] text-amber-700 mt-0.5">
                                หมายเหตุ AI: {item.note}
                              </p>
                            )}
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="any"
                              value={item.quantity}
                              onChange={(e) =>
                                updateItemField(
                                  idx,
                                  'quantity',
                                  Number(e.target.value)
                                )
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="text"
                              value={item.unit}
                              onChange={(e) =>
                                updateItemField(idx, 'unit', e.target.value)
                              }
                              placeholder="ชิ้น"
                              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-slate-900 focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="any"
                              value={item.unit_price}
                              onChange={(e) =>
                                updateItemField(
                                  idx,
                                  'unit_price',
                                  Number(e.target.value)
                                )
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="any"
                              value={item.amount}
                              onChange={(e) =>
                                updateItemField(
                                  idx,
                                  'amount',
                                  Number(e.target.value)
                                )
                              }
                              className={`w-full rounded-md border px-2 py-1 text-right text-sm font-semibold tabular-nums focus:outline-none ${
                                !lineOk
                                  ? 'border-red-500 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white focus:border-slate-900'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 pl-1 text-center">
                            <div className="inline-flex items-center gap-0.5">
                              {!lineOk && (
                                <button
                                  type="button"
                                  onClick={() => recalcRow(idx)}
                                  title="คำนวณ จำนวน × ราคา ลงช่องยอดรวม"
                                  className="rounded p-1 text-red-600 hover:bg-red-100"
                                >
                                  <Calculator className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeItemRow(idx)}
                                title="ลบรายการ"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Summary & VAT Panel */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasVat}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setHasVat(checked);
                    if (!checked) {
                      setVatAmount(0);
                      setSubtotal(totalAmount);
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
                บิลนี้มีภาษีมูลค่าเพิ่ม (VAT {defaultVatRate}%)
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={recalcAllFromItems}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  รวมยอดจากตาราง
                </button>
                <button
                  type="button"
                  onClick={extractIncludedVat}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                >
                  ถอด VAT {defaultVatRate}% จากยอดสุทธิ
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ยอดก่อน VAT (บาท)
                </label>
                <input
                  type="number"
                  step="any"
                  value={subtotal}
                  disabled={!hasVat}
                  onChange={(e) => setSubtotal(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm font-medium tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  VAT {defaultVatRate}% (บาท)
                </label>
                <input
                  type="number"
                  step="any"
                  value={vatAmount}
                  disabled={!hasVat}
                  onChange={(e) => setVatAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm font-medium tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  ยอดรวมสุทธิ (บาท)
                </label>
                <input
                  type="number"
                  step="any"
                  value={totalAmount}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setTotalAmount(val);
                    if (!hasVat) setSubtotal(val);
                  }}
                  className="w-full rounded-lg border-2 border-slate-900 bg-slate-50 px-3 py-2 text-right text-base font-bold text-slate-900 tabular-nums focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                หมายเหตุบัญชี
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="บันทึกเพิ่มเติม (จะแสดงในชีตสรุปรายบิลของ Excel)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

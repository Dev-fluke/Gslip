import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { BillRecord } from '../types';

export function StatusBadge({ bill }: { bill: BillRecord }) {
  if (bill.status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="h-3.5 w-3.5" />
        ยืนยันแล้ว
      </span>
    );
  }

  if (bill.status === 'processing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800 border border-blue-200">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        AI กำลังอ่าน
      </span>
    );
  }

  if (bill.status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 border border-slate-200">
        <Clock className="h-3.5 w-3.5" />
        รอคิวอ่าน
      </span>
    );
  }

  if (bill.status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800 border border-rose-200">
        <XCircle className="h-3.5 w-3.5" />
        อ่านไม่สำเร็จ
      </span>
    );
  }

  // needs_review: distinguish red math issue vs yellow ready-to-verify
  if (!bill.math_check_passed) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 border border-red-300">
        <AlertTriangle className="h-3.5 w-3.5" />
        ยอดไม่ตรง
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 border border-amber-200">
      <Clock className="h-3.5 w-3.5" />
      รอตรวจทาน
    </span>
  );
}

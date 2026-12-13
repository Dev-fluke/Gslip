import { useEffect, useState } from 'react';
import { Check, Copy, Smartphone, Wifi, X } from 'lucide-react';
import { fetchNetworkInfo } from '../api';
import type { NetworkInfo } from '../types';

export function QrModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [info, setInfo] = useState<NetworkInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    fetchNetworkInfo()
      .then(setInfo)
      .catch((e) => setError(String(e)));
  }, [open]);

  if (!open) return null;

  const copyUrl = async () => {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.mobileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold">
              เชื่อมต่อมือถือเพื่อถ่ายรูปบิล (Wi-Fi เดียวกัน)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 text-center space-y-4">
          {error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : !info ? (
            <p className="py-10 text-sm text-slate-500">
              กำลังค้นหา IP ของคอมพิวเตอร์...
            </p>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 border border-emerald-200">
                <Wifi className="h-3.5 w-3.5" />
                ต่อมือถือกับ Wi-Fi วงเดียวกับคอมพิวเตอร์เครื่องนี้
              </div>

              <div className="mx-auto w-fit rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                <img
                  src={info.qrDataUrl}
                  alt="QR Code เชื่อมต่อมือถือ"
                  className="h-56 w-56"
                />
              </div>

              <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-left">
                <code className="flex-1 truncate text-xs font-medium text-slate-800">
                  {info.mobileUrl}
                </code>
                <button
                  onClick={copyUrl}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-xs border border-slate-200 hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      คัดลอกแล้ว
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      คัดลอก
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-xl bg-amber-50 p-3 text-left text-xs text-amber-900 border border-amber-200 space-y-1">
                <p className="font-semibold">วิธีใช้งานบนมือถือ:</p>
                <p>
                  1. เปิดกล้องมือถือสแกน QR Code ด้านบนเพื่อเปิดหน้าถ่ายบิล
                </p>
                <p>
                  2. กด <strong>ถ่ายรูปบิล</strong> หรือ{' '}
                  <strong>เลือกรูปหลายใบ (50+ ใบ)</strong> ส่งเข้ามาที่คอมเครื่องนี้ทันที
                </p>
                <p className="text-amber-700 pt-1">
                  * หากสแกนแล้วเปิดไม่ได้ ให้ตรวจสอบ Windows Firewall ว่าอนุญาตพอร์ต{' '}
                  {window.location.port || '3000'} บนเครือข่าย Private Wi-Fi แล้ว
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

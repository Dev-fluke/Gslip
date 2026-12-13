import { useRef, useState } from 'react';
import { FileUp, ImagePlus, Loader2, Upload, X } from 'lucide-react';
import { uploadBills } from '../api';

export function UploadModal({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: (count: number) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [batchName, setBatchName] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [customerName, setCustomerName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const arr = Array.from(incoming).filter(
      (f) => f.type.startsWith('image/') || f.type === 'application/pdf'
    );
    setFiles((prev) => [...prev, ...arr].slice(0, 100));
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const res = await uploadBills(files, {
        batch_name: batchName,
        customer_name: customerName,
      });
      setFiles([]);
      onUploaded(res.uploaded);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Upload className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold">
              อัปโหลดรูปบิลเข้าคิวอ่าน (รองรับทีละ 50–100 ใบ)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อชุดบิล (Batch) — ไว้กรองเวลาส่งออก Excel
              </label>
              <input
                type="text"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="เช่น 2026-12-13 หรือ ลูกค้า A รอบเช้า"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อลูกค้าค่าเริ่มต้น (ไม่บังคับ)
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

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
              dragging
                ? 'border-emerald-500 bg-emerald-50'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
            <ImagePlus className="mx-auto h-10 w-10 text-slate-400 mb-2" />
            <p className="text-sm font-semibold text-slate-700">
              ลากไฟล์รูปบิลมาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์
            </p>
            <p className="mt-1 text-xs text-slate-500">
              รองรับ JPG, PNG, WebP, HEIC, PDF เลือกพร้อมกันได้สูงสุด 100 ใบ
            </p>
          </div>

          {files.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  เลือกแล้ว {files.length} ไฟล์
                </span>
                <button
                  type="button"
                  onClick={() => setFiles([])}
                  className="text-xs text-rose-600 hover:underline"
                >
                  ล้างทั้งหมด
                </button>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1 text-xs text-slate-700 border border-slate-100"
                  >
                    <span className="truncate flex-1">{f.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="ml-2 text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={files.length === 0 || uploading}
              onClick={handleUpload}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  กำลังส่งเข้าคิว...
                </>
              ) : (
                <>
                  <FileUp className="h-4 w-4" />
                  อัปโหลดและให้ AI อ่าน ({files.length} ใบ)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

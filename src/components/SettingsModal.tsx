import { useEffect, useState } from 'react';
import { ExternalLink, KeyRound, Save, Settings, X } from 'lucide-react';
import { updateSettings } from '../api';
import type { AppSettings } from '../types';

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaved,
}: {
  open: boolean;
  settings: AppSettings | null;
  onClose: () => void;
  onSaved: (updated: AppSettings) => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [companyName, setCompanyName] = useState('');
  const [companyNameEn, setCompanyNameEn] = useState('');
  const [companyShortName, setCompanyShortName] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyTaxId, setCompanyTaxId] = useState('');
  const [claimantName, setClaimantName] = useState('');
  const [claimantPosition, setClaimantPosition] = useState('');
  const [approverName, setApproverName] = useState('');
  const [vatRate, setVatRate] = useState(7);
  const [categoriesText, setCategoriesText] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!open || !settings) return;
    setApiKey('');
    setModel(settings.gemini_model || 'gemini-3.5-flash-lite');
    setCompanyName(settings.company_name || '');
    setCompanyNameEn(settings.company_name_en || '');
    setCompanyShortName(settings.company_short_name || '');
    setCompanyAddress(settings.company_address || '');
    setCompanyTaxId(settings.company_tax_id || '');
    setClaimantName(settings.claimant_name || '');
    setClaimantPosition(settings.claimant_position || '');
    setApproverName(settings.approver_name || '');
    setVatRate(settings.default_vat_rate ?? 7);
    setCategoriesText((settings.categories || []).join('\n'));
    setMessage('');
  }, [open, settings]);

  if (!open || !settings) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const payload: Partial<AppSettings> = {
        gemini_model: model,
        company_name: companyName,
        company_name_en: companyNameEn,
        company_short_name: companyShortName,
        company_address: companyAddress,
        company_tax_id: companyTaxId,
        claimant_name: claimantName,
        claimant_position: claimantPosition,
        approver_name: approverName,
        default_vat_rate: Number(vatRate) || 7,
        categories: categoriesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (apiKey.trim()) {
        payload.gemini_api_key = apiKey.trim();
      }
      const updated = await updateSettings(payload);
      onSaved(updated);
      onClose();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-semibold">
              ตั้งค่าระบบ, Gemini API และข้อมูลใบรับรองแทนใบเสร็จรับเงิน
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Section 1: Gemini AI */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
              1. การเชื่อมต่อ Google Gemini AI
            </h3>
            <div>
              <label className="flex items-center justify-between text-sm font-semibold text-slate-800 mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-amber-600" />
                  Google Gemini API Key
                </span>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline"
                >
                  รับคีย์ฟรีที่ Google AI Studio
                  <ExternalLink className="h-3 w-3" />
                </a>
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  settings.has_api_key
                    ? `บันทึกไว้แล้ว (${settings.gemini_api_key}) — พิมพ์ใหม่หากต้องการเปลี่ยน`
                    : 'วาง AIzaSy... ที่นี่'
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รุ่น AI ที่ใช้แกะลายมือ
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none bg-white"
                >
                  <option value="gemini-3.5-flash-lite">
                    gemini-3.5-flash-lite (แนะนำ: เร็ว + คุ้มค่า + รองรับบัญชีใหม่)
                  </option>
                  <option value="gemini-3.5-flash">
                    gemini-3.5-flash (แม่นยำสูงสำหรับลายมือไทย)
                  </option>
                  <option value="gemini-flash-latest">
                    gemini-flash-latest (รุ่น Flash ล่าสุดอัตโนมัติ)
                  </option>
                  <option value="gemini-pro-latest">
                    gemini-pro-latest (แม่นสูงสุดสำหรับลายมือหวัดมาก)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  อัตรา VAT ค่าเริ่มต้น (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Voucher Template Info */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
              2. ข้อมูลหัวกระดาษและผู้ลงนาม (แบบฟอร์มใบรับรองแทนใบเสร็จรับเงิน)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อกิจการ (ภาษาไทย หัวกระดาษ)
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อกิจการ (ภาษาอังกฤษ)
                </label>
                <input
                  type="text"
                  value={companyNameEn}
                  onChange={(e) => setCompanyNameEn(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อกิจการ (แบบย่อในคำรับรอง)
                </label>
                <input
                  type="text"
                  value={companyShortName}
                  onChange={(e) => setCompanyShortName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  เลขประจำตัวผู้เสียภาษี
                </label>
                <input
                  type="text"
                  value={companyTaxId}
                  onChange={(e) => setCompanyTaxId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ที่อยู่กิจการ
              </label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อผู้เบิกจ่าย
                </label>
                <input
                  type="text"
                  value={claimantName}
                  onChange={(e) => setClaimantName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ตำแหน่งผู้เบิกจ่าย
                </label>
                <input
                  type="text"
                  value={claimantPosition}
                  onChange={(e) => setClaimantPosition(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อผู้อนุมัติ
                </label>
                <input
                  type="text"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Categories */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              3. หมวดหมู่บัญชี (บรรทัดละ 1 หมวดหมู่)
            </label>
            <textarea
              rows={4}
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          {message && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {message}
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
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import path from 'node:path';
import {
  UPLOADS_DIR,
  getBillById,
  getSettings,
  resetStuckProcessingBills,
  saveBillData,
  updateBillStatus,
} from './db.js';
import { extractBillWithGemini } from './gemini.js';
import { validateBillMath } from './validator.js';

const CONCURRENCY = 3;
const queue: string[] = [];
const activeIds = new Set<string>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatFriendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid')) {
    return 'Gemini API Key ไม่ถูกต้อง กรุณาตรวจสอบและแก้ไขที่ปุ่ม "ตั้งค่า"';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
    return 'ใช้งานเกินโควต้าชั่วคราว (Rate Limit) กรุณารอสักครู่แล้วกด "ให้ AI อ่านซ้ำ"';
  }
  if (msg.includes('ENOTFOUND') || msg.includes('fetch failed')) {
    return 'ไม่สามารถเชื่อมต่ออินเทอร์เน็ตเพื่อเรียก Google Gemini API ได้';
  }
  return msg;
}

async function processSingleBill(billId: string): Promise<void> {
  const bill = getBillById(billId);
  if (!bill) return;

  const settings = getSettings(false);
  if (!settings.gemini_api_key) {
    updateBillStatus(
      billId,
      'error',
      'ยังไม่ได้ตั้งค่า Gemini API Key — ไปที่ "ตั้งค่า" เพื่อใส่ API Key แล้วกด "ให้ AI อ่านซ้ำ"'
    );
    return;
  }

  updateBillStatus(billId, 'processing', '');

  const filePath = path.join(UPLOADS_DIR, path.basename(bill.image_path));
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const extracted = await extractBillWithGemini({
        filePath,
        apiKey: settings.gemini_api_key,
        model: settings.gemini_model,
        categories: settings.categories,
      });

      // Preserve user-specified customer_name if AI left it blank
      const customerName = extracted.customer_name || bill.customer_name || '';

      const validation = validateBillMath({
        bill_date: extracted.bill_date,
        subtotal: extracted.subtotal,
        vat_amount: extracted.vat_amount,
        total_amount: extracted.total_amount,
        has_vat: extracted.has_vat,
        items: extracted.items,
      });

      saveBillData(billId, {
        status: 'needs_review',
        confidence_score: extracted.confidence_score,
        math_check_passed: validation.math_check_passed,
        math_warnings: validation.math_warnings,
        bill_date: extracted.bill_date,
        bill_number: extracted.bill_number,
        vendor_name: extracted.vendor_name,
        customer_name: customerName,
        category: extracted.category,
        subtotal: extracted.subtotal,
        vat_amount: extracted.vat_amount,
        total_amount: extracted.total_amount,
        has_vat: extracted.has_vat,
        notes: extracted.notes,
        raw_ai_json: extracted.raw_json,
        error_message: '',
        items: validation.items,
      });
      return;
    } catch (err) {
      lastError = err;
      const errStr = err instanceof Error ? err.message : String(err);
      const isRateLimit =
        errStr.includes('429') || errStr.includes('RESOURCE_EXHAUSTED');
      if (isRateLimit && attempt < 2) {
        await sleep(3500);
        continue;
      }
      break;
    }
  }

  updateBillStatus(billId, 'error', formatFriendlyError(lastError));
}

function drainQueue(): void {
  while (activeIds.size < CONCURRENCY && queue.length > 0) {
    const nextId = queue.shift()!;
    if (activeIds.has(nextId)) continue;
    activeIds.add(nextId);
    processSingleBill(nextId)
      .catch((err) => {
        console.error(`Queue processing failed for ${nextId}:`, err);
      })
      .finally(() => {
        activeIds.delete(nextId);
        drainQueue();
      });
  }
}

export function enqueueBills(billIds: string[]): void {
  for (const id of billIds) {
    if (!activeIds.has(id) && !queue.includes(id)) {
      queue.push(id);
    }
  }
  drainQueue();
}

export function resumePendingQueue(): void {
  const pendingIds = resetStuckProcessingBills();
  if (pendingIds.length > 0) {
    enqueueBills(pendingIds);
  }
}

export function getQueueStatus(): { active: number; waiting: number } {
  return {
    active: activeIds.size,
    waiting: queue.length,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import type { BillItem, ConfidenceLevel } from './types.js';

export interface GeminiBillExtraction {
  bill_date: string;
  bill_number: string;
  vendor_name: string;
  customer_name: string;
  category: string;
  has_vat: boolean;
  subtotal: number;
  vat_amount: number;
  total_amount: number;
  confidence_score: number;
  notes: string;
  items: BillItem[];
  raw_json: string;
}

function detectMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.heic':
      return 'image/heic';
    case '.heif':
      return 'image/heif';
    case '.pdf':
      return 'application/pdf';
    default:
      return 'image/jpeg';
  }
}

function normalizeDate(raw: string): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    let year = Number(isoMatch[1]);
    const month = isoMatch[2].padStart(2, '0');
    const day = isoMatch[3].padStart(2, '0');
    // Convert Buddhist Era if year >= 2400
    if (year >= 2400) {
      year -= 543;
    }
    return `${year}-${month}-${day}`;
  }
  return cleaned;
}

export async function extractBillWithGemini(options: {
  filePath: string;
  apiKey: string;
  model: string;
  categories: string[];
}): Promise<GeminiBillExtraction> {
  if (!options.apiKey) {
    throw new Error(
      'ยังไม่ได้ตั้งค่า Google Gemini API Key กรุณาไปที่ปุ่ม "ตั้งค่า" ด้านบนเพื่อใส่ API Key'
    );
  }

  const ai = new GoogleGenAI({ apiKey: options.apiKey });
  const imageBuffer = fs.readFileSync(options.filePath);
  const base64Data = imageBuffer.toString('base64');
  const mimeType = detectMimeType(options.filePath);

  const categoryList = options.categories.join(', ');
  const currentYearAD = new Date().getFullYear();
  const currentYearBE = currentYearAD + 543;

  const prompt = `คุณคือผู้เชี่ยวชาญด้านบัญชีในประเทศไทยที่มีความสามารถสูงในการอ่าน "บิลเงินสดเขียนมือ ใบเสร็จรับเงิน และใบกำกับภาษีภาษาไทย"

กรุณาอ่านข้อมูลจากรูปภาพบิลนี้อย่างละเอียดและส่งกลับเป็น JSON ตามโครงสร้างที่กำหนด โดยมีหลักเกณฑ์ดังนี้:
1. วันที่บิล (bill_date): แปลงเป็นรูปแบบ ค.ศ. YYYY-MM-DD เสมอ
   - บิลไทยมักเขียนเป็น พ.ศ. เช่น 12/12/69 หรือ 12/12/2569 (ปีปัจจุบัน พ.ศ. ${currentYearBE} = ค.ศ. ${currentYearAD}) ให้ลบ 543 เพื่อแปลงเป็น ค.ศ.
   - หากอ่านวันที่ไม่ได้เลย ให้ส่งค่าว่าง ""
2. เลขที่บิล (bill_number): เล่มที่/เลขที่ เช่น "001/045" หรือ "INV-123" ถ้าไม่มีให้ส่ง ""
3. ชื่อร้าน/ผู้ขาย (vendor_name): ชื่อร้านค้าหรือบริษัทที่ออกบิล (ดูจากหัวบิลหรือตราประทับ)
4. ชื่อลูกค้า/ผู้ซื้อ (customer_name): ชื่อลูกค้าที่เขียนในช่อง "นามผู้ซื้อ / ชื่อ" (ถ้าเป็น "เงินสด" หรือว่าง ให้ส่งตามที่เห็นหรือ "")
5. หมวดหมู่บัญชี (category): เลือก 1 หมวดหมู่ที่เหมาะสมที่สุดจากรายการนี้เท่านั้น: [${categoryList}]
6. รายการสินค้า/บริการ (items):
   - อ่านทุกบรรทัดตามจริง ห้ามมโนหรือแต่งตัวเลขเอง
   - หากมีรอยขีดฆ่าแล้วเขียนแก้ ให้ยึดตัวเลขที่แก้ไขใหม่
   - อ่านตัวเลขไทย (๑๒๓) และแปลงเป็นอารบิก
   - quantity = จำนวน (ถ้าไม่ระบุให้ใส่ 1), unit = หน่วยนับ (เช่น ชิ้น, กก., กล่อง, แพ็ค, ถุง, อัน, เที่ยว), unit_price = ราคาต่อหน่วย (ถ้าบิลเขียนเฉพาะราคารวม ให้ใส่เท่ากับ amount หรือ 0 ตามที่เห็น), amount = จำนวนเงินรวมของบรรทัดนั้นตามที่เขียนในบิลจริง (ห้ามแก้ยอดเองเพื่อให้ลงตัว เพราะระบบจะใช้ตรวจสอบความถูกต้อง)
   - confidence ของแต่ละบรรทัด: "high" (อ่านชัดมั่นใจ), "medium" (พอเดาได้จากบริบท), "low" (ลายมือหวัดมาก/หมึกจาง/มีรอยแก้ ควรให้คนตรวจซ้ำ)
7. ยอดเงินท้ายบิล:
   - has_vat: true ถ้าในบิลมีการคิดภาษีมูลค่าเพิ่ม (VAT 7%) แยกหรือระบุชัดเจน, false ถ้าเป็นบิลเงินสดธรรมดาไม่มี VAT
   - subtotal: ยอดรวมก่อน VAT (ถ้าไม่มี VAT ให้ใส่เท่ากับ total_amount)
   - vat_amount: ยอดภาษีมูลค่าเพิ่ม (ถ้าไม่มีใส่ 0)
   - total_amount: ยอดรวมสุทธิท้ายบิลตามตัวเลข/ตัวอักษรภาษาไทยที่เขียนในบิล (เช่น หนึ่งพันสองร้อยบาทถ้วน = 1200) — หากตัวเลขไม่ชัดให้เทียบกับตัวหนังสือภาษาไทยท้ายบิลด้วย!
8. confidence_score: คะแนนความมั่นใจภาพรวมตั้งแต่ 0.0 ถึง 1.0
9. notes: บันทึกข้อสังเกตสำคัญสำหรับนักบัญชี เช่น "หมึกคาร์บอนจาง", "มีรอยแก้ตัวเลขรายการที่ 2", "ลายเซ็นทับยอดรวม", "เทียบยอดจากตัวหนังสือภาษาไทยแล้ว"`;

  const response = await ai.models.generateContent({
    model: options.model || 'gemini-3.5-flash-lite',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          bill_date: { type: Type.STRING },
          bill_number: { type: Type.STRING },
          vendor_name: { type: Type.STRING },
          customer_name: { type: Type.STRING },
          category: { type: Type.STRING },
          has_vat: { type: Type.BOOLEAN },
          subtotal: { type: Type.NUMBER },
          vat_amount: { type: Type.NUMBER },
          total_amount: { type: Type.NUMBER },
          confidence_score: { type: Type.NUMBER },
          notes: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                description: { type: Type.STRING },
                quantity: { type: Type.NUMBER },
                unit: { type: Type.STRING },
                unit_price: { type: Type.NUMBER },
                amount: { type: Type.NUMBER },
                confidence: {
                  type: Type.STRING,
                  enum: ['high', 'medium', 'low'],
                },
                note: { type: Type.STRING },
              },
              required: ['description', 'quantity', 'unit_price', 'amount', 'confidence'],
            },
          },
        },
        required: [
          'bill_date',
          'vendor_name',
          'category',
          'has_vat',
          'subtotal',
          'vat_amount',
          'total_amount',
          'confidence_score',
          'items',
        ],
      },
    },
  });

  const text = response.text || '{}';
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('AI ส่งข้อมูลกลับมาในรูปแบบที่ไม่ถูกต้อง กรุณาลองกดอ่านซ้ำ');
  }

  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items: BillItem[] = rawItems.map((it: Record<string, unknown>, idx: number) => {
    const confRaw = String(it.confidence || 'medium');
    const confidence: ConfidenceLevel =
      confRaw === 'high' || confRaw === 'medium' || confRaw === 'low'
        ? confRaw
        : 'medium';
    return {
      line_no: idx + 1,
      description: String(it.description || '').trim(),
      quantity: Number(it.quantity) || 0,
      unit: String(it.unit || '').trim(),
      unit_price: Number(it.unit_price) || 0,
      amount: Number(it.amount) || 0,
      line_math_ok: true,
      confidence,
      note: String(it.note || '').trim(),
    };
  });

  const hasVat = Boolean(parsed.has_vat);
  const totalAmount = Number(parsed.total_amount) || 0;
  const vatAmount = hasVat ? Number(parsed.vat_amount) || 0 : 0;
  const subtotal =
    Number(parsed.subtotal) ||
    (hasVat ? Math.max(0, totalAmount - vatAmount) : totalAmount);

  return {
    bill_date: normalizeDate(String(parsed.bill_date || '')),
    bill_number: String(parsed.bill_number || '').trim(),
    vendor_name: String(parsed.vendor_name || '').trim(),
    customer_name: String(parsed.customer_name || '').trim(),
    category: options.categories.includes(String(parsed.category || ''))
      ? String(parsed.category)
      : 'อื่นๆ',
    has_vat: hasVat,
    subtotal,
    vat_amount: vatAmount,
    total_amount: totalAmount,
    confidence_score: Math.min(1, Math.max(0, Number(parsed.confidence_score) || 0.7)),
    notes: String(parsed.notes || '').trim(),
    items,
    raw_json: text,
  };
}

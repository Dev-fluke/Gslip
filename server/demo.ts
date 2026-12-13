import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR, createBill, saveBillData } from './db.js';
import { validateBillMath } from './validator.js';
import type { BillItem, BillRecord } from './types.js';

function createHandwrittenBillSvg(params: {
  shopName: string;
  billNo: string;
  dateThai: string;
  customer: string;
  rows: Array<{ desc: string; qty: string; price: string; total: string }>;
  grandTotal: string;
  thaiText: string;
  paperColor: string;
}): string {
  const rowSvgs = params.rows
    .map(
      (r, idx) => `
    <g transform="translate(0, ${235 + idx * 44})">
      <line x1="28" y1="32" x2="572" y2="32" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3,2"/>
      <text x="42" y="22" font-size="18" fill="#1e3a8a" font-family="'Segoe Print', 'Comic Sans MS', sans-serif">${idx + 1}. ${r.desc}</text>
      <text x="345" y="22" font-size="18" text-anchor="middle" fill="#1e3a8a" font-family="'Segoe Print', 'Comic Sans MS', sans-serif">${r.qty}</text>
      <text x="440" y="22" font-size="18" text-anchor="end" fill="#1e3a8a" font-family="'Segoe Print', 'Comic Sans MS', sans-serif">${r.price}</text>
      <text x="558" y="22" font-size="18" text-anchor="end" font-weight="bold" fill="#1e3a8a" font-family="'Segoe Print', 'Comic Sans MS', sans-serif">${r.total}</text>
    </g>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="760" viewBox="0 0 600 760">
  <rect width="600" height="760" fill="${params.paperColor}" rx="8"/>
  <rect x="18" y="18" width="564" height="724" fill="none" stroke="#334155" stroke-width="2" rx="4"/>
  <text x="300" y="64" font-size="26" font-weight="bold" text-anchor="middle" fill="#0f172a" font-family="sans-serif">บิลเงินสด (ตัวอย่าง)</text>
  <text x="300" y="96" font-size="20" font-weight="bold" text-anchor="middle" fill="#334155" font-family="sans-serif">${params.shopName}</text>
  <text x="40" y="138" font-size="16" fill="#475569" font-family="sans-serif">เลขที่: <tspan fill="#1e3a8a" font-size="18">${params.billNo}</tspan></text>
  <text x="558" y="138" font-size="16" text-anchor="end" fill="#475569" font-family="sans-serif">วันที่: <tspan fill="#1e3a8a" font-size="18">${params.dateThai}</tspan></text>
  <text x="40" y="172" font-size="16" fill="#475569" font-family="sans-serif">นามผู้ซื้อ: <tspan fill="#1e3a8a" font-size="18">${params.customer}</tspan></text>
  <rect x="28" y="192" width="544" height="36" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
  <text x="42" y="216" font-size="15" font-weight="bold" fill="#0f172a" font-family="sans-serif">รายการ</text>
  <text x="345" y="216" font-size="15" font-weight="bold" text-anchor="middle" fill="#0f172a" font-family="sans-serif">จำนวน</text>
  <text x="440" y="216" font-size="15" font-weight="bold" text-anchor="end" fill="#0f172a" font-family="sans-serif">หน่วยละ</text>
  <text x="558" y="216" font-size="15" font-weight="bold" text-anchor="end" fill="#0f172a" font-family="sans-serif">จำนวนเงิน</text>
  ${rowSvgs}
  <rect x="28" y="560" width="544" height="54" fill="#f1f5f9" stroke="#334155" stroke-width="1.5"/>
  <text x="42" y="593" font-size="16" fill="#1e3a8a" font-family="sans-serif">(${params.thaiText})</text>
  <text x="425" y="593" font-size="18" font-weight="bold" text-anchor="end" fill="#0f172a" font-family="sans-serif">รวมเงิน</text>
  <text x="558" y="594" font-size="22" font-weight="bold" text-anchor="end" fill="#b91c1c" font-family="sans-serif">${params.grandTotal}</text>
  <text x="430" y="685" font-size="15" text-anchor="middle" fill="#475569" font-family="sans-serif">ผู้รับเงิน ..................................</text>
</svg>`;
}

export function seedDemoBills(): BillRecord[] {
  const today = new Date().toISOString().slice(0, 10);
  const batchName = `ชุดตัวอย่าง-${today}`;

  const demoSpecs: Array<{
    svg: string;
    filename: string;
    status: 'needs_review' | 'verified';
    confidence: number;
    bill_date: string;
    bill_number: string;
    vendor_name: string;
    customer_name: string;
    category: string;
    has_vat: boolean;
    subtotal: number;
    vat_amount: number;
    total_amount: number;
    notes: string;
    items: BillItem[];
  }> = [
    {
      svg: createHandwrittenBillSvg({
        shopName: 'ร้านสมชายวัสดุก่อสร้าง',
        billNo: '012/084',
        dateThai: '13/12/69',
        customer: 'บจก. สยามการช่าง',
        rows: [
          { desc: 'ปูนซีเมนต์ตราช้าง', qty: '5 ถุง', price: '145', total: '725.00' },
          { desc: 'ท่อ PVC 4 หุน', qty: '10 เส้น', price: '48', total: '480.00' },
          { desc: 'กาวทาท่อ (ลายมือจาง)', qty: '2 กระป๋อง', price: '85', total: '190.00' },
        ],
        grandTotal: '1,395.00',
        thaiText: 'หนึ่งพันสามร้อยเก้าสิบห้าบาทถ้วน',
        paperColor: '#fffbeb',
      }),
      filename: 'demo-bill-math-error.svg',
      status: 'needs_review',
      confidence: 0.81,
      bill_date: today,
      bill_number: '012/084',
      vendor_name: 'ร้านสมชายวัสดุก่อสร้าง',
      customer_name: 'บจก. สยามการช่าง',
      category: 'วัสดุก่อสร้าง/อุปกรณ์ช่าง',
      has_vat: false,
      subtotal: 1395,
      vat_amount: 0,
      total_amount: 1395,
      notes: 'ตัวอย่างบิลที่มีจุดบวกเลขผิด: รายการที่ 3 (2 × 85 = 170 แต่ในบิลเขียน 190) เพื่อให้เห็นระบบเตือนสีแดง',
      items: [
        {
          line_no: 1,
          description: 'ปูนซีเมนต์ตราช้าง',
          quantity: 5,
          unit: 'ถุง',
          unit_price: 145,
          amount: 725,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
        {
          line_no: 2,
          description: 'ท่อ PVC 4 หุน',
          quantity: 10,
          unit: 'เส้น',
          unit_price: 48,
          amount: 480,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
        {
          line_no: 3,
          description: 'กาวทาท่อ',
          quantity: 2,
          unit: 'กระป๋อง',
          unit_price: 85,
          amount: 190,
          line_math_ok: false,
          confidence: 'low',
          note: 'เลข 7 กับ 9 เขียนคล้ายกัน',
        },
      ],
    },
    {
      svg: createHandwrittenBillSvg({
        shopName: 'ร้านเจริญเครื่องเขียน',
        billNo: '004/219',
        dateThai: '13/12/69',
        customer: 'สำนักงานบัญชีของฉัน',
        rows: [
          { desc: 'กระดาษ A4 Double A', qty: '3 รีม', price: '135', total: '405.00' },
          { desc: 'แฟ้มสันกว้าง 3 นิ้ว', qty: '6 เล่ม', price: '65', total: '390.00' },
          { desc: 'ปากกาลูกลื่นน้ำเงิน', qty: '1 กล่อง', price: '120', total: '120.00' },
        ],
        grandTotal: '915.00',
        thaiText: 'เก้าร้อยสิบห้าบาทถ้วน',
        paperColor: '#f8fafc',
      }),
      filename: 'demo-bill-ready.svg',
      status: 'needs_review',
      confidence: 0.96,
      bill_date: today,
      bill_number: '004/219',
      vendor_name: 'ร้านเจริญเครื่องเขียน',
      customer_name: 'สำนักงานบัญชีของฉัน',
      category: 'อุปกรณ์สำนักงาน',
      has_vat: false,
      subtotal: 915,
      vat_amount: 0,
      total_amount: 915,
      notes: 'ตัวอย่างบิลที่ AI อ่านชัดและบวกเลขตรง 100% รอกด Ctrl+Enter ยืนยัน',
      items: [
        {
          line_no: 1,
          description: 'กระดาษ A4 Double A',
          quantity: 3,
          unit: 'รีม',
          unit_price: 135,
          amount: 405,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
        {
          line_no: 2,
          description: 'แฟ้มสันกว้าง 3 นิ้ว',
          quantity: 6,
          unit: 'เล่ม',
          unit_price: 65,
          amount: 390,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
        {
          line_no: 3,
          description: 'ปากกาลูกลื่นน้ำเงิน',
          quantity: 1,
          unit: 'กล่อง',
          unit_price: 120,
          amount: 120,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
      ],
    },
    {
      svg: createHandwrittenBillSvg({
        shopName: 'อู่ช่างเอกเซอร์วิส',
        billNo: 'INV-6902',
        dateThai: '12/12/69',
        customer: 'บจก. สยามการช่าง',
        rows: [
          { desc: 'เปลี่ยนถ่ายน้ำมันเครื่องสังเคราะห์', qty: '1 ชุด', price: '1,400', total: '1,400.00' },
          { desc: 'ไส้กรองน้ำมันเครื่อง + ค่าแรง', qty: '1 รายการ', price: '600', total: '600.00' },
        ],
        grandTotal: '2,140.00',
        thaiText: 'สองพันหนึ่งร้อยสี่สิบบาทถ้วน (รวม VAT 7%)',
        paperColor: '#f0fdf4',
      }),
      filename: 'demo-bill-verified.svg',
      status: 'verified',
      confidence: 0.98,
      bill_date: today,
      bill_number: 'INV-6902',
      vendor_name: 'อู่ช่างเอกเซอร์วิส',
      customer_name: 'บจก. สยามการช่าง',
      category: 'ค่าซ่อมแซมและบำรุงรักษา',
      has_vat: true,
      subtotal: 2000,
      vat_amount: 140,
      total_amount: 2140,
      notes: 'ตัวอย่างบิลที่มี VAT 7% และยืนยันเรียบร้อยพร้อมส่งออก Excel',
      items: [
        {
          line_no: 1,
          description: 'เปลี่ยนถ่ายน้ำมันเครื่องสังเคราะห์',
          quantity: 1,
          unit: 'ชุด',
          unit_price: 1400,
          amount: 1400,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
        {
          line_no: 2,
          description: 'ไส้กรองน้ำมันเครื่อง + ค่าแรง',
          quantity: 1,
          unit: 'รายการ',
          unit_price: 600,
          amount: 600,
          line_math_ok: true,
          confidence: 'high',
          note: '',
        },
      ],
    },
  ];

  const created: BillRecord[] = [];
  for (const spec of demoSpecs) {
    const id = crypto.randomUUID();
    const filename = `${id}.svg`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), spec.svg, 'utf-8');
    createBill({
      id,
      batch_name: batchName,
      image_path: `/uploads/${filename}`,
      original_filename: spec.filename,
      customer_name: spec.customer_name,
      status: spec.status,
    });
    const validation = validateBillMath({
      bill_date: spec.bill_date,
      subtotal: spec.subtotal,
      vat_amount: spec.vat_amount,
      total_amount: spec.total_amount,
      has_vat: spec.has_vat,
      items: spec.items,
    });
    const saved = saveBillData(id, {
      batch_name: batchName,
      status: spec.status,
      confidence_score: spec.confidence,
      math_check_passed: validation.math_check_passed,
      math_warnings: validation.math_warnings,
      bill_date: spec.bill_date,
      bill_number: spec.bill_number,
      vendor_name: spec.vendor_name,
      customer_name: spec.customer_name,
      category: spec.category,
      subtotal: spec.subtotal,
      vat_amount: spec.vat_amount,
      total_amount: spec.total_amount,
      has_vat: spec.has_vat,
      notes: spec.notes,
      items: validation.items,
    });
    if (saved) created.push(saved);
  }

  return created;
}

import type { BillItem } from './types.js';

export interface MathValidationResult {
  math_check_passed: boolean;
  math_warnings: string[];
  items: BillItem[];
}

const TOLERANCE = 0.05;

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmt(n: number): string {
  return round2(n).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function validateBillMath(input: {
  bill_date: string;
  subtotal: number;
  vat_amount: number;
  total_amount: number;
  has_vat: boolean;
  items: BillItem[];
}): MathValidationResult {
  const warnings: string[] = [];
  let hardMathError = false;

  const checkedItems: BillItem[] = (input.items || []).map((item, idx) => {
    const qty = Number(item.quantity) || 0;
    const unitPrice = Number(item.unit_price) || 0;
    const amount = round2(Number(item.amount) || 0);
    let lineMathOk = true;

    if (qty > 0 && unitPrice > 0) {
      const expected = round2(qty * unitPrice);
      const diff = round2(Math.abs(expected - amount));
      if (diff > TOLERANCE) {
        lineMathOk = false;
        hardMathError = true;
        warnings.push(
          `รายการที่ ${idx + 1} (${item.description || 'ไม่ระบุชื่อ'}): ${qty} × ${fmt(unitPrice)} = ${fmt(expected)} แต่ในบิลระบุ ${fmt(amount)} (ต่างกัน ${fmt(diff)} บาท)`
        );
      }
    }

    return {
      ...item,
      line_no: idx + 1,
      quantity: qty,
      unit_price: round2(unitPrice),
      amount,
      line_math_ok: lineMathOk,
    };
  });

  const itemsSum = round2(
    checkedItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0)
  );
  const subtotal = round2(input.subtotal);
  const vatAmount = round2(input.vat_amount);
  const totalAmount = round2(input.total_amount);

  if (checkedItems.length === 0) {
    warnings.push('ไม่พบรายการสินค้า/บริการในบิล กรุณาตรวจสอบและเพิ่มรายการเอง');
  } else {
    if (input.has_vat) {
      // Check itemsSum vs subtotal OR itemsSum vs totalAmount (VAT-inclusive bills)
      const diffSubtotal = round2(Math.abs(itemsSum - subtotal));
      const diffTotal = round2(Math.abs(itemsSum - totalAmount));
      if (diffSubtotal > TOLERANCE && diffTotal > TOLERANCE) {
        hardMathError = true;
        warnings.push(
          `ผลรวมทุกรายการ (${fmt(itemsSum)}) ไม่ตรงกับยอดก่อน VAT (${fmt(subtotal)}) และยอดสุทธิ (${fmt(totalAmount)})`
        );
      }
      const expectedTotal = round2(subtotal + vatAmount);
      const vatDiff = round2(Math.abs(expectedTotal - totalAmount));
      if (vatDiff > TOLERANCE) {
        hardMathError = true;
        warnings.push(
          `ยอดก่อน VAT (${fmt(subtotal)}) + VAT (${fmt(vatAmount)}) = ${fmt(expectedTotal)} ไม่ตรงกับยอดสุทธิ (${fmt(totalAmount)})`
        );
      }
    } else {
      const diff = round2(Math.abs(itemsSum - totalAmount));
      if (diff > TOLERANCE) {
        hardMathError = true;
        warnings.push(
          `ผลรวมรายการ (${fmt(itemsSum)}) ไม่ตรงกับยอดสุทธิท้ายบิล (${fmt(totalAmount)}) ต่างกัน ${fmt(diff)} บาท`
        );
      }
    }
  }

  if (totalAmount <= 0) {
    hardMathError = true;
    warnings.push('ยอดสุทธิเป็น 0 หรืออ่านยอดรวมไม่ได้ กรุณาตรวจสอบจากรูปบิล');
  }

  if (!input.bill_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.bill_date)) {
    warnings.push('ไม่พบวันที่บิลหรือรูปแบบวันที่ไม่สมบูรณ์ กรุณาระบุวันที่');
  }

  const lowConfItems = checkedItems
    .filter((i) => i.confidence === 'low')
    .map((i) => i.line_no);
  if (lowConfItems.length > 0) {
    warnings.push(
      `ลายมือไม่ชัดเจนในรายการที่ ${lowConfItems.join(', ')} (ไฮไลต์สีเหลือง) กรุณาตรวจทาน`
    );
  }

  return {
    math_check_passed: !hardMathError,
    math_warnings: warnings,
    items: checkedItems,
  };
}

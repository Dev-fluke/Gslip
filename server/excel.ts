import ExcelJS from 'exceljs';
import type { BillRecord } from './types.js';

function statusLabelThai(bill: BillRecord): string {
  switch (bill.status) {
    case 'verified':
      return 'ยืนยันแล้ว';
    case 'needs_review':
      return bill.math_check_passed ? 'รอตรวจทาน' : 'ยอดไม่ตรง/รอแก้ไข';
    case 'processing':
      return 'กำลังอ่าน';
    case 'queued':
      return 'รอคิว';
    case 'error':
      return 'อ่านไม่สำเร็จ';
    default:
      return bill.status;
  }
}

function summarizeItems(bill: BillRecord): string {
  if (!bill.items || bill.items.length === 0) return '-';
  const names = bill.items.map((i) => i.description).filter(Boolean);
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} (+${names.length - 2} รายการ)`;
}

export async function generateTwoSheetExcel(
  bills: BillRecord[],
  companyName: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = companyName || 'GenSlip Accounting';
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    name: 'Sarabun',
    size: 11,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  const bodyFont: Partial<ExcelJS.Font> = {
    name: 'Sarabun',
    size: 11,
    color: { argb: 'FF1E293B' },
  };
  const totalFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2E8F0' },
  };
  const totalFont: Partial<ExcelJS.Font> = {
    name: 'Sarabun',
    size: 11,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  // ==========================================
  // Sheet 1: สรุปรายบิล
  // ==========================================
  const wsSummary = wb.addWorksheet('สรุปรายบิล', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsSummary.columns = [
    { header: 'ลำดับ', key: 'seq', width: 8 },
    { header: 'วันที่บิล', key: 'bill_date', width: 14 },
    { header: 'เลขที่บิล', key: 'bill_number', width: 16 },
    { header: 'ชุดบิล', key: 'batch_name', width: 15 },
    { header: 'ชื่อร้าน/ผู้ขาย', key: 'vendor_name', width: 26 },
    { header: 'ชื่อลูกค้า', key: 'customer_name', width: 22 },
    { header: 'หมวดหมู่บัญชี', key: 'category', width: 24 },
    { header: 'รายละเอียดโดยย่อ', key: 'summary', width: 32 },
    { header: 'ยอดก่อน VAT', key: 'subtotal', width: 16 },
    { header: 'VAT 7%', key: 'vat_amount', width: 14 },
    { header: 'ยอดสุทธิ', key: 'total_amount', width: 16 },
    { header: 'สถานะ', key: 'status', width: 16 },
    { header: 'หมายเหตุ', key: 'notes', width: 26 },
  ];

  const sumHeaderRow = wsSummary.getRow(1);
  sumHeaderRow.height = 28;
  sumHeaderRow.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  bills.forEach((bill, idx) => {
    const row = wsSummary.addRow({
      seq: idx + 1,
      bill_date: bill.bill_date || '',
      bill_number: bill.bill_number || '',
      batch_name: bill.batch_name || '',
      vendor_name: bill.vendor_name || '',
      customer_name: bill.customer_name || '',
      category: bill.category || 'อื่นๆ',
      summary: summarizeItems(bill),
      subtotal: Number(bill.subtotal) || 0,
      vat_amount: Number(bill.vat_amount) || 0,
      total_amount: Number(bill.total_amount) || 0,
      status: statusLabelThai(bill),
      notes: bill.notes || '',
    });
    row.height = 22;
    row.eachCell((cell, colNumber) => {
      cell.font = bodyFont;
      cell.border = thinBorder;
      if (idx % 2 === 1) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
      if (colNumber === 1 || colNumber === 2 || colNumber === 12) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber >= 9 && colNumber <= 11) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0.00';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  // Add real Excel SUM row for Sheet 1
  if (bills.length > 0) {
    const lastDataRow = bills.length + 1;
    const totalRow = wsSummary.addRow({
      seq: '',
      bill_date: '',
      bill_number: '',
      batch_name: '',
      vendor_name: `รวมทั้งหมด ${bills.length} บิล`,
      customer_name: '',
      category: '',
      summary: '',
      subtotal: { formula: `SUM(I2:I${lastDataRow})` },
      vat_amount: { formula: `SUM(J2:J${lastDataRow})` },
      total_amount: { formula: `SUM(K2:K${lastDataRow})` },
      status: '',
      notes: '',
    });
    totalRow.height = 26;
    totalRow.eachCell((cell, colNumber) => {
      cell.fill = totalFill;
      cell.font = totalFont;
      cell.border = thinBorder;
      if (colNumber >= 9 && colNumber <= 11) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  }

  wsSummary.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, bills.length + 1), column: 13 },
  };

  // ==========================================
  // Sheet 2: รายละเอียดสินค้า
  // ==========================================
  const wsItems = wb.addWorksheet('รายละเอียดสินค้า', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  wsItems.columns = [
    { header: 'ลำดับ', key: 'seq', width: 8 },
    { header: 'วันที่บิล', key: 'bill_date', width: 14 },
    { header: 'เลขที่บิล', key: 'bill_number', width: 16 },
    { header: 'ชื่อร้าน/ผู้ขาย', key: 'vendor_name', width: 24 },
    { header: 'ชื่อลูกค้า', key: 'customer_name', width: 20 },
    { header: 'หมวดหมู่บัญชี', key: 'category', width: 22 },
    { header: 'รายการสินค้า/บริการ', key: 'description', width: 34 },
    { header: 'จำนวน', key: 'quantity', width: 11 },
    { header: 'หน่วย', key: 'unit', width: 12 },
    { header: 'ราคา/หน่วย', key: 'unit_price', width: 15 },
    { header: 'ยอดรวมรายการ', key: 'amount', width: 16 },
    { header: 'หมายเหตุรายการ', key: 'note', width: 24 },
  ];

  const itemHeaderRow = wsItems.getRow(1);
  itemHeaderRow.height = 28;
  itemHeaderRow.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  let itemSeq = 0;
  for (const bill of bills) {
    const items =
      bill.items && bill.items.length > 0
        ? bill.items
        : [
            {
              line_no: 1,
              description: '(ไม่ระบุรายการย่อย)',
              quantity: 1,
              unit: '',
              unit_price: bill.total_amount,
              amount: bill.total_amount,
              line_math_ok: true,
              confidence: 'medium' as const,
              note: '',
            },
          ];

    for (const item of items) {
      itemSeq++;
      const row = wsItems.addRow({
        seq: itemSeq,
        bill_date: bill.bill_date || '',
        bill_number: bill.bill_number || '',
        vendor_name: bill.vendor_name || '',
        customer_name: bill.customer_name || '',
        category: bill.category || 'อื่นๆ',
        description: item.description || '',
        quantity: Number(item.quantity) || 0,
        unit: item.unit || '',
        unit_price: Number(item.unit_price) || 0,
        amount: Number(item.amount) || 0,
        note: item.note || '',
      });
      row.height = 22;
      row.eachCell((cell, colNumber) => {
        cell.font = bodyFont;
        cell.border = thinBorder;
        if (itemSeq % 2 === 0) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }
        if (colNumber === 1 || colNumber === 2 || colNumber === 9) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (colNumber === 8) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0.##';
        } else if (colNumber === 10 || colNumber === 11) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0.00';
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
      });
    }
  }

  if (itemSeq > 0) {
    const lastItemRow = itemSeq + 1;
    const totalRow = wsItems.addRow({
      seq: '',
      bill_date: '',
      bill_number: '',
      vendor_name: `รวมทั้งหมด ${itemSeq} รายการ`,
      customer_name: '',
      category: '',
      description: '',
      quantity: { formula: `SUM(H2:H${lastItemRow})` },
      unit: '',
      unit_price: '',
      amount: { formula: `SUM(K2:K${lastItemRow})` },
      note: '',
    });
    totalRow.height = 26;
    totalRow.eachCell((cell, colNumber) => {
      cell.fill = totalFill;
      cell.font = totalFont;
      cell.border = thinBorder;
      if (colNumber === 8) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 11) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  }

  wsItems.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, itemSeq + 1), column: 12 },
  };

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

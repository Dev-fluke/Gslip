import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type { AppSettings, BillRecord } from './types.js';
import { toThaiBahtText } from './thaiText.js';

const TEMPLATE_PATH = path.resolve(
  process.cwd(),
  'assets',
  'voucher-template.xlsx'
);

interface VoucherLine {
  dateObj: Date | null;
  description: string;
  quantity: number | null;
  unit: string;
  unitPrice: number | null;
  amount: number;
}

const DEFAULT_ITEM_SLOTS = 9; // Rows 13..21 in voucher-template.xlsx

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseIsoToExcelDate(isoDate: string): Date | null {
  if (!isoDate) return null;
  const m = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  let year = Number(m[1]);
  if (year >= 2400) year -= 543;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = raw
    .replace(/[:\\/?*[\]]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 27);
  let name = cleaned || 'ใบรับรอง';
  let suffix = 2;
  while (usedNames.has(name)) {
    name = `${cleaned.slice(0, 24)}-${suffix}`;
    suffix++;
  }
  usedNames.add(name);
  return name;
}

function extractLinesFromBill(
  bill: BillRecord,
  includeVendorPrefix: boolean
): VoucherLine[] {
  const dateObj = parseIsoToExcelDate(bill.bill_date);
  const vendorTag =
    includeVendorPrefix && bill.vendor_name ? `[${bill.vendor_name}] ` : '';

  const lines: VoucherLine[] = [];

  if (bill.items && bill.items.length > 0) {
    for (const item of bill.items) {
      const qty = Number(item.quantity) || 0;
      const unitPrice = Number(item.unit_price) || 0;
      const amount = round2(Number(item.amount) || 0);
      lines.push({
        dateObj,
        description: `${vendorTag}${item.description || 'ค่าใช้จ่าย'}`,
        quantity: qty > 0 ? qty : null,
        unit: item.unit || '',
        unitPrice: unitPrice > 0 ? unitPrice : null,
        amount,
      });
    }

    // If VAT is separated from line items, append VAT line so total matches bill.total_amount
    const itemsSum = round2(lines.reduce((s, l) => s + l.amount, 0));
    if (
      bill.has_vat &&
      bill.vat_amount > 0 &&
      Math.abs(round2(itemsSum + bill.vat_amount) - round2(bill.total_amount)) <=
        0.05
    ) {
      lines.push({
        dateObj,
        description: `${vendorTag}ภาษีมูลค่าเพิ่ม (VAT)`,
        quantity: 1,
        unit: '',
        unitPrice: round2(bill.vat_amount),
        amount: round2(bill.vat_amount),
      });
    }
  } else {
    lines.push({
      dateObj,
      description: `${vendorTag}${bill.category || 'ค่าใช้จ่ายทั่วไป'}`,
      quantity: 1,
      unit: '',
      unitPrice: round2(bill.total_amount),
      amount: round2(bill.total_amount),
    });
  }

  return lines;
}

function shiftRangeByRows(range: string, delta: number): string {
  return range.replace(/([A-Z]+)(\d+)/g, (_match, col: string, rowStr: string) => {
    const r = Number(rowStr);
    return `${col}${r >= 22 ? r + delta : r}`;
  });
}

function fillTemplateWorksheet(
  ws: ExcelJS.Worksheet,
  params: {
    settings: AppSettings;
    lines: VoucherLine[];
    noteText: string;
    fallbackIsoDate: string;
  }
): void {
  const { settings, lines, noteText, fallbackIsoDate } = params;

  const extraRows = Math.max(0, lines.length - DEFAULT_ITEM_SLOTS);

  // If more than 9 expense lines, cleanly insert rows below row 21 and shift lower merges
  if (extraRows > 0) {
    const existingMerges = [...(ws.model.merges || [])];
    // Unmerge merges at row >= 22 before duplicating rows
    for (const m of existingMerges) {
      const firstRowMatch = m.match(/[A-Z]+(\d+)/);
      if (firstRowMatch && Number(firstRowMatch[1]) >= 22) {
        try {
          ws.unMergeCells(m);
        } catch {
          // ignore
        }
      }
    }

    ws.duplicateRow(21, extraRows, true);

    // Re-apply shifted merges below row 21
    for (const m of existingMerges) {
      const firstRowMatch = m.match(/[A-Z]+(\d+)/);
      if (firstRowMatch && Number(firstRowMatch[1]) >= 22) {
        try {
          ws.mergeCells(shiftRangeByRows(m, extraRows));
        } catch {
          // ignore
        }
      }
    }
  }

  const firstItemRow = 13;
  const lastItemRow = firstItemRow + DEFAULT_ITEM_SLOTS + extraRows - 1;
  const noteRowIdx = lastItemRow + 1; // Row 22 in default 9-row form
  const totalRowIdx = noteRowIdx + 2; // Row 24 in default 9-row form
  const certRow1 = totalRowIdx + 2; // Row 26
  const certDateRow = totalRowIdx + 4; // Row 28
  const sig1NameRow = totalRowIdx + 8; // Row 32
  const sig2NameRow = totalRowIdx + 11; // Row 35

  // Keep user's editable settings synced only if user changed them from template defaults
  if (settings.company_name) {
    ws.getCell('C2').value = settings.company_name;
  }
  if (settings.company_name_en) {
    ws.getCell('C3').value = settings.company_name_en;
  }
  if (settings.company_address) {
    ws.getCell('C6').value = settings.company_address;
  }
  if (settings.company_tax_id) {
    ws.getCell('C7').value = `เลขประจำตัวผู้เสียภาษี ${settings.company_tax_id}`;
  }
  if (settings.company_short_name) {
    ws.getCell('B10').value = `${settings.company_short_name} (ผู้ซื้อ/ผู้รับบริการ)`;
    ws.getCell(`B${certDateRow}`).value = `${settings.company_short_name}  โดยแท้  `;
  }
  if (settings.claimant_name) {
    ws.getCell(`C${certRow1}`).value = settings.claimant_name;
    ws.getCell(`I${sig1NameRow}`).value = settings.claimant_name;
  }
  if (settings.claimant_position) {
    ws.getCell(`K${certRow1}`).value = settings.claimant_position;
  }
  if (settings.approver_name) {
    ws.getCell(`I${sig2NameRow}`).value = settings.approver_name;
  }

  // Fill expense rows (13..lastItemRow) without touching any template fonts/borders/alignments
  let grandTotal = 0;
  let firstValidDate: Date | null = null;

  for (let i = 0; i <= lastItemRow - firstItemRow; i++) {
    const rowIdx = firstItemRow + i;
    const line = lines[i];

    if (line) {
      grandTotal = round2(grandTotal + line.amount);
      if (!firstValidDate && line.dateObj) {
        firstValidDate = line.dateObj;
      }

      ws.getCell(`B${rowIdx}`).value = line.dateObj ?? null;
      ws.getCell(`C${rowIdx}`).value = line.description;
      ws.getCell(`I${rowIdx}`).value = line.quantity;
      ws.getCell(`J${rowIdx}`).value = line.unit || null;
      ws.getCell(`K${rowIdx}`).value = line.unitPrice;

      const canUseFormula =
        line.quantity !== null &&
        line.unitPrice !== null &&
        Math.abs(round2(line.quantity * line.unitPrice) - line.amount) <= 0.05;
      if (canUseFormula) {
        ws.getCell(`L${rowIdx}`).value = {
          formula: `+I${rowIdx}*K${rowIdx}`,
          result: line.amount,
        };
      } else {
        ws.getCell(`L${rowIdx}`).value = line.amount;
      }
    } else {
      // Clear unused template rows cleanly (including sample formula on R13/R14 if fewer items)
      ws.getCell(`B${rowIdx}`).value = null;
      ws.getCell(`C${rowIdx}`).value = null;
      ws.getCell(`I${rowIdx}`).value = null;
      ws.getCell(`J${rowIdx}`).value = null;
      ws.getCell(`K${rowIdx}`).value = null;
      ws.getCell(`L${rowIdx}`).value = null;
    }
  }

  // Row 22 (or shifted): หมายเหตุ : ...
  ws.getCell(`C${noteRowIdx}`).value = `หมายเหตุ : ${noteText || '-'}`;

  // Row 24 (or shifted): Total SUM & Thai BAHTTEXT preserving exact template formulas
  ws.getCell(`L${totalRowIdx}`).value = {
    formula: `SUM(L${firstItemRow}:L${noteRowIdx})`,
    result: grandTotal,
  };
  ws.getCell(`B${totalRowIdx}`).value = {
    formula: `"( "&BAHTTEXT(L${totalRowIdx})&" )"`,
    result: `( ${toThaiBahtText(grandTotal)} )`,
  };

  // Row 28 (or shifted): Date formula +B13 (or fallback date if B13 empty)
  const certDateObj =
    firstValidDate ||
    parseIsoToExcelDate(fallbackIsoDate) ||
    new Date(
      Date.UTC(
        new Date().getFullYear(),
        new Date().getMonth(),
        new Date().getDate()
      )
    );

  if (ws.getCell('B13').value instanceof Date) {
    ws.getCell(`G${certDateRow}`).value = {
      formula: '+B13',
      result: certDateObj,
    };
  } else {
    ws.getCell(`G${certDateRow}`).value = certDateObj;
  }
}

function cloneTemplateSheet(
  wb: ExcelJS.Workbook,
  templateModel: ExcelJS.WorksheetModel,
  templateMerges: string[],
  sheetName: string
): ExcelJS.Worksheet {
  const newWs = wb.addWorksheet(sheetName);
  const clonedModel = structuredClone(templateModel);
  clonedModel.id = newWs.id;
  clonedModel.name = sheetName;
  clonedModel.merges = [];
  newWs.model = clonedModel;

  // Explicitly re-apply all merged cell ranges from template
  for (const mergeRange of templateMerges) {
    try {
      newWs.mergeCells(mergeRange);
    } catch {
      // ignore if already merged
    }
  }
  return newWs;
}

export async function generateVoucherExcel(
  bills: BillRecord[],
  settings: AppSettings,
  mode: 'per_bill' | 'combined'
): Promise<Buffer> {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(
      `ไม่พบไฟล์แม่แบบใบรับรองแทนใบเสร็จรับเงินที่ ${TEMPLATE_PATH}`
    );
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE_PATH);
  const baseSheet = wb.worksheets[0];
  if (!baseSheet) {
    throw new Error('ไฟล์แม่แบบ voucher-template.xlsx ไม่มีชีตข้อมูล');
  }

  // Snapshot pristine template model & merges BEFORE writing data (for multi-bill cloning)
  const pristineModel = structuredClone(baseSheet.model);
  const pristineMerges = [...(baseSheet.model.merges || [])];

  const usedSheetNames = new Set<string>();

  if (bills.length === 0) {
    baseSheet.name = 'ใบรับรองแทนใบเสร็จรับเงิน';
    fillTemplateWorksheet(baseSheet, {
      settings,
      lines: [],
      noteText: '-',
      fallbackIsoDate: new Date().toISOString().slice(0, 10),
    });
  } else if (mode === 'combined') {
    const allLines: VoucherLine[] = [];
    const notesParts: string[] = [];
    let latestDate = '';

    for (const bill of bills) {
      allLines.push(...extractLinesFromBill(bill, true));
      if (bill.bill_date && bill.bill_date > latestDate) {
        latestDate = bill.bill_date;
      }
      if (bill.notes) {
        notesParts.push(
          bill.vendor_name ? `${bill.vendor_name}: ${bill.notes}` : bill.notes
        );
      }
    }

    baseSheet.name = 'ใบรับรองแทนใบเสร็จรับเงิน';
    fillTemplateWorksheet(baseSheet, {
      settings,
      lines: allLines,
      noteText:
        notesParts.length > 0
          ? notesParts.join(' | ')
          : `รวมทั้งหมด ${bills.length} บิล`,
      fallbackIsoDate: latestDate || new Date().toISOString().slice(0, 10),
    });
  } else {
    // mode === 'per_bill': 1 exact template sheet per bill
    bills.forEach((bill, idx) => {
      const labelPart =
        bill.bill_number || bill.vendor_name || bill.bill_date || 'บิล';
      const sheetName = sanitizeSheetName(
        `${idx + 1}-${labelPart}`,
        usedSheetNames
      );

      const ws =
        idx === 0
          ? ((baseSheet.name = sheetName), baseSheet)
          : cloneTemplateSheet(wb, pristineModel, pristineMerges, sheetName);

      const noteSegments: string[] = [];
      if (bill.vendor_name) noteSegments.push(`ร้านค้า: ${bill.vendor_name}`);
      if (bill.bill_number) noteSegments.push(`เลขที่บิล: ${bill.bill_number}`);
      if (bill.notes) noteSegments.push(bill.notes);

      fillTemplateWorksheet(ws, {
        settings,
        lines: extractLinesFromBill(bill, false),
        noteText: noteSegments.length > 0 ? noteSegments.join(' | ') : '-',
        fallbackIsoDate: bill.bill_date || new Date().toISOString().slice(0, 10),
      });
    });
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

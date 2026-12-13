import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  UPLOADS_DIR,
  createBill,
  deleteBills,
  getBillById,
  getSettings,
  getStats,
  listBatches,
  listBills,
  saveBillData,
  updateBillStatus,
  updateSettings,
} from './db.js';
import { enqueueBills, getQueueStatus, resumePendingQueue } from './queue.js';
import { validateBillMath } from './validator.js';
import { generateTwoSheetExcel } from './excel.js';
import { generateVoucherExcel } from './voucherExcel.js';
import { getNetworkInfo } from './network.js';
import { seedDemoBills } from './demo.js';
import type { BillItem, BillStatus } from './types.js';

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve uploaded bill images
app.use('/uploads', express.static(UPLOADS_DIR));

// Multer setup for high-volume batch uploads (up to 100 images per upload, 20MB each)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '.jpg';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 100,
  },
});

// ==========================================
// API Routes
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    queue: getQueueStatus(),
    stats: getStats(),
  });
});

app.get('/api/network-info', async (req, res) => {
  try {
    // Use client port if forwarded from Vite dev proxy, else backend PORT
    const forwardedPort = Number(req.query.port) || PORT;
    const info = await getNetworkInfo(forwardedPort);
    res.json(info);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/settings', (_req, res) => {
  res.json(getSettings(true));
});

app.put('/api/settings', (req, res) => {
  try {
    const updated = updateSettings(req.body || {});
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});

app.get('/api/stats', (_req, res) => {
  res.json({
    stats: getStats(),
    queue: getQueueStatus(),
    batches: listBatches(),
  });
});

app.get('/api/bills', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const batchName =
    typeof req.query.batch_name === 'string' ? req.query.batch_name : 'all';
  const dateFrom =
    typeof req.query.date_from === 'string' ? req.query.date_from : '';
  const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to : '';

  const bills = listBills({
    status,
    search,
    batch_name: batchName,
    date_from: dateFrom,
    date_to: dateTo,
  });

  res.json({
    bills,
    stats: getStats(),
    queue: getQueueStatus(),
    batches: listBatches(),
  });
});

app.get('/api/bills/:id', (req, res) => {
  const bill = getBillById(req.params.id);
  if (!bill) {
    res.status(404).json({ error: 'ไม่พบบิลที่ต้องการ' });
    return;
  }
  res.json(bill);
});

app.post('/api/bills/upload', upload.array('files', 100), (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length === 0) {
    res.status(400).json({ error: 'กรุณาเลือกรูปภาพบิลอย่างน้อย 1 รูป' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const batchName =
    typeof req.body?.batch_name === 'string' && req.body.batch_name.trim()
      ? req.body.batch_name.trim()
      : today;
  const customerName =
    typeof req.body?.customer_name === 'string'
      ? req.body.customer_name.trim()
      : '';

  const createdIds: string[] = [];
  const createdBills = [];

  for (const file of files) {
    const id = path.parse(file.filename).name;
    // Decode UTF-8 original filename if needed
    let originalName = file.originalname || file.filename;
    try {
      originalName = Buffer.from(originalName, 'latin1').toString('utf8');
    } catch {
      // keep as-is
    }
    const bill = createBill({
      id,
      batch_name: batchName,
      image_path: `/uploads/${file.filename}`,
      original_filename: originalName,
      customer_name: customerName,
      status: 'queued',
    });
    createdIds.push(id);
    createdBills.push(bill);
  }

  enqueueBills(createdIds);

  res.status(201).json({
    uploaded: createdBills.length,
    bills: createdBills,
    stats: getStats(),
  });
});

app.put('/api/bills/:id', (req, res) => {
  const existing = getBillById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'ไม่พบบิลที่ต้องการ' });
    return;
  }

  const body = req.body || {};
  const billDate = String(body.bill_date ?? existing.bill_date);
  const subtotal = Number(body.subtotal ?? existing.subtotal) || 0;
  const vatAmount = Number(body.vat_amount ?? existing.vat_amount) || 0;
  const totalAmount = Number(body.total_amount ?? existing.total_amount) || 0;
  const hasVat = Boolean(body.has_vat ?? existing.has_vat);
  const items: BillItem[] = Array.isArray(body.items)
    ? body.items
    : existing.items;

  const validation = validateBillMath({
    bill_date: billDate,
    subtotal,
    vat_amount: vatAmount,
    total_amount: totalAmount,
    has_vat: hasVat,
    items,
  });

  const requestedStatus: BillStatus =
    body.status === 'verified' || body.status === 'needs_review'
      ? body.status
      : existing.status === 'verified'
      ? 'verified'
      : 'needs_review';

  const saved = saveBillData(req.params.id, {
    batch_name:
      typeof body.batch_name === 'string'
        ? body.batch_name.trim()
        : existing.batch_name,
    status: requestedStatus,
    math_check_passed: validation.math_check_passed,
    math_warnings: validation.math_warnings,
    bill_date: billDate,
    bill_number: String(body.bill_number ?? existing.bill_number),
    vendor_name: String(body.vendor_name ?? existing.vendor_name),
    customer_name: String(body.customer_name ?? existing.customer_name),
    category: String(body.category ?? existing.category),
    subtotal,
    vat_amount: vatAmount,
    total_amount: totalAmount,
    has_vat: hasVat,
    notes: String(body.notes ?? existing.notes),
    items: validation.items,
  });

  res.json(saved);
});

app.post('/api/bills/:id/reprocess', (req, res) => {
  const existing = getBillById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'ไม่พบบิลที่ต้องการ' });
    return;
  }
  updateBillStatus(req.params.id, 'queued', '');
  enqueueBills([req.params.id]);
  res.json(getBillById(req.params.id));
});

app.post('/api/bills/bulk-action', (req, res) => {
  const { action, ids } = req.body || {};
  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: 'กรุณาเลือกบิลอย่างน้อย 1 ใบ' });
    return;
  }

  if (action === 'delete') {
    const deleted = deleteBills(ids);
    res.json({ deleted, stats: getStats() });
    return;
  }

  if (action === 'reprocess') {
    for (const id of ids) {
      updateBillStatus(id, 'queued', '');
    }
    enqueueBills(ids);
    res.json({ queued: ids.length, stats: getStats() });
    return;
  }

  if (action === 'verify') {
    let count = 0;
    for (const id of ids) {
      const bill = getBillById(id);
      if (bill && bill.status !== 'queued' && bill.status !== 'processing') {
        updateBillStatus(id, 'verified', '');
        count++;
      }
    }
    res.json({ verified: count, stats: getStats() });
    return;
  }

  res.status(400).json({ error: 'คำสั่งไม่ถูกต้อง' });
});

app.post('/api/demo/seed', (_req, res) => {
  const bills = seedDemoBills();
  res.status(201).json({
    created: bills.length,
    bills,
    stats: getStats(),
  });
});

app.get('/api/export/excel', async (req, res) => {
  try {
    const format =
      typeof req.query.format === 'string'
        ? req.query.format
        : 'voucher_per_bill';
    const status =
      typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const batchName =
      typeof req.query.batch_name === 'string' ? req.query.batch_name : 'all';
    const dateFrom =
      typeof req.query.date_from === 'string' ? req.query.date_from : '';
    const dateTo =
      typeof req.query.date_to === 'string' ? req.query.date_to : '';
    const idsParam =
      typeof req.query.ids === 'string' && req.query.ids.trim()
        ? req.query.ids.split(',').filter(Boolean)
        : undefined;

    const bills = listBills({
      status,
      search,
      batch_name: batchName,
      date_from: dateFrom,
      date_to: dateTo,
      ids: idsParam,
    });

    const settings = getSettings(true);
    const dateStamp = new Date().toISOString().slice(0, 10);

    let buffer: Buffer;
    let filename: string;

    if (format === 'summary_2sheet') {
      buffer = await generateTwoSheetExcel(bills, settings.company_name);
      filename = `GenSlip-Summary-2Sheet-${dateStamp}.xlsx`;
    } else if (format === 'voucher_combined') {
      buffer = await generateVoucherExcel(bills, settings, 'combined');
      filename = `Receipt-Certificate-Combined-${dateStamp}.xlsx`;
    } else {
      buffer = await generateVoucherExcel(bills, settings, 'per_bill');
      filename = `Receipt-Certificate-PerBill-${dateStamp}.xlsx`;
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Excel export error:', err);
    res.status(500).json({ error: 'ไม่สามารถสร้างไฟล์ Excel ได้: ' + String(err) });
  }
});

// Serve built frontend in production
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Resume any queued bills left from a previous session
resumePendingQueue();

app.listen(PORT, '0.0.0.0', async () => {
  const net = await getNetworkInfo(PORT);
  console.log('\n=======================================================');
  console.log('  GenSlip — ระบบแกะบิลเขียนมือลง Excel สำหรับงานบัญชี');
  console.log('=======================================================');
  console.log(`  เปิดบนคอมพิวเตอร์ : ${net.desktopUrl}`);
  console.log(`  เปิดบนมือถือ (Wi-Fi): ${net.mobileUrl}`);
  console.log('=======================================================\n');
});

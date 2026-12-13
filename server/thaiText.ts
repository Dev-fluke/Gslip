const THAI_DIGITS = [
  'ศูนย์',
  'หนึ่ง',
  'สอง',
  'สาม',
  'สี่',
  'ห้า',
  'หก',
  'เจ็ด',
  'แปด',
  'เก้า',
];
const THAI_POSITIONS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

function readIntegerChunk(numStr: string): string {
  let result = '';
  const len = numStr.length;
  for (let i = 0; i < len; i++) {
    const digit = Number(numStr[i]);
    const pos = len - i - 1;
    if (digit === 0) continue;
    if (pos === 0 && digit === 1 && len > 1) {
      result += 'เอ็ด';
    } else if (pos === 1 && digit === 2) {
      result += 'ยี่สิบ';
    } else if (pos === 1 && digit === 1) {
      result += 'สิบ';
    } else {
      result += THAI_DIGITS[digit] + THAI_POSITIONS[pos];
    }
  }
  return result;
}

function readInteger(num: number): string {
  if (num === 0) return 'ศูนย์';
  const str = String(Math.floor(Math.abs(num)));
  const chunks: string[] = [];
  for (let i = str.length; i > 0; i -= 6) {
    chunks.unshift(str.slice(Math.max(0, i - 6), i));
  }
  return chunks
    .map((chunk, idx) => {
      const text = readIntegerChunk(chunk);
      if (!text) return '';
      const suffix = idx < chunks.length - 1 ? 'ล้าน' : '';
      return text + suffix;
    })
    .join('');
}

export function toThaiBahtText(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
  if (safe === 0) return 'ศูนย์บาทถ้วน';
  const isNegative = safe < 0;
  const absVal = Math.abs(safe);
  const baht = Math.floor(absVal);
  const satang = Math.round((absVal - baht) * 100);

  let text = '';
  if (baht > 0) {
    text += `${readInteger(baht)}บาท`;
  }
  if (satang === 0) {
    text += 'ถ้วน';
  } else {
    text += `${readInteger(satang)}สตางค์`;
  }
  return (isNegative ? 'ลบ' : '') + text;
}

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export function formatThaiShortDate(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return isoDate;
  const yearBE = Number(m[1]) + 543;
  const month = m[2].padStart(2, '0');
  const day = m[3].padStart(2, '0');
  return `${day}/${month}/${yearBE}`;
}

export function formatThaiLongDate(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return isoDate;
  const yearBE = Number(m[1]) + 543;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = THAI_MONTHS[monthIdx] || m[2];
  return `${day} ${monthName} ${yearBE}`;
}

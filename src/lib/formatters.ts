import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export function formatCurrency(cents: number, currency = 'COP'): string {
  const amount = cents / 100;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`) : dateStr;
  if (isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatTime(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatDateTime(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (isNaN(d.getTime())) return '—';
  return `${formatDate(d)} · ${formatTime(d)}`;
}

export function toLocalDateInput(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInput(date: Date | string = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function isSafeClientUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450_000;
  }
  return isSafeClientUrl(trimmed);
}

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  instructor: 'Instructor',
  student: 'Estudiante',
  guardian: 'Acudiente',
};

export const HORSE_STATUS_LABELS: Record<string, string> = {
  available: 'Disponible',
  resting: 'En descanso',
  medical_leave: 'Reposo sanitario',
  retired: 'Retirado',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  nequi: 'Nequi',
  bancolombia: 'Bancolombia',
  breb: 'Llave Bre-B',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  cash: 'Efectivo',
  pse: 'PSE',
  other: 'Otro',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  paid: 'Pagado',
  pending: 'Pendiente',
  overdue: 'Vencido',
  void: 'Anulado',
};

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  present: 'Asistió',
  absent: 'Ausente',
  excused: 'Excusado',
  late: 'Tardanza',
};

export const HEALTH_TYPE_LABELS: Record<string, string> = {
  vaccination: 'Vacunación',
  deworming: 'Desparasitación',
  treatment: 'Tratamiento',
  consultation: 'Consulta',
  farrier: 'Herraje',
};

export function exportRowsToCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRowsToExcel(filename: string, sheetName: string, headers: string[], rows: Array<Array<string | number>>) {
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}

export function exportTableToPDF(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(23, 60, 50);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(244, 240, 230);
  doc.setFontSize(16);
  doc.text('EQUUS — Gestión Ecuestre Inteligente', 14, 12);
  doc.setFontSize(10);
  doc.text(title, 14, 19);

  doc.setTextColor(37, 42, 40);
  doc.setFontSize(9);
  doc.text(subtitle, 14, 34);

  autoTable(doc, {
    startY: 40,
    head: [headers],
    body: rows,
    headStyles: { fillColor: [23, 60, 50], textColor: [244, 240, 230], fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [37, 42, 40] },
    alternateRowStyles: { fillColor: [250, 248, 243] },
    styles: { cellPadding: 2.5 },
  });

  doc.save(`${filename}.pdf`);
}

export function generatePaymentReceiptPDF(params: {
  schoolName: string;
  receiptNumber: string;
  studentName: string;
  concept: string;
  amountCents: number;
  paymentDate: string;
  paymentMethod: string;
  referenceCode?: string | null;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  doc.setFillColor(23, 60, 50);
  doc.rect(0, 0, 148, 28, 'F');
  doc.setTextColor(244, 240, 230);
  doc.setFontSize(15);
  doc.text(params.schoolName, 12, 12);
  doc.setFontSize(9.5);
  doc.text(`COMPROBANTE OFICIAL DE PAGO · ${params.receiptNumber}`, 12, 20);

  doc.setTextColor(37, 42, 40);
  doc.setFontSize(10);
  let y = 42;
  const line = (label: string, value: string) => {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 12, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, 54, y);
    y += 9;
  };

  line('Estudiante:', params.studentName);
  line('Concepto:', params.concept);
  line('Fecha de pago:', formatDate(params.paymentDate));
  line('Método:', PAYMENT_METHOD_LABELS[params.paymentMethod] || params.paymentMethod);
  line('Referencia:', params.referenceCode || 'No aplica');

  doc.setDrawColor(184, 154, 90);
  doc.line(12, y + 2, 136, y + 2);
  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`Total recibido: ${formatCurrency(params.amountCents)}`, 12, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(70, 88, 80);
  doc.text('Documento emitido electrónicamente por EQUUS — Gestión Ecuestre Inteligente.', 12, 192);

  doc.save(`${params.receiptNumber}.pdf`);
}

import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';

export interface ExcelImportRow {
  rowIndex: number;
  employeeNumber: string;
  fullName: string;
  jobTitle: string;
  annualEntitlement: number;
  role: 'employee' | 'manager' | 'admin';
  hireDate: string;
  errors: string[];
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseCsvToRecords(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.replace(/^"|"$/g, '').trim());
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = values[i] ?? '';
    });
    return obj;
  });
}

/**
 * Parses an uploaded Excel (.xlsx) or CSV file into validated employee preview rows,
 * checking missing fields and duplicate employee numbers both inside the file and against Firestore.
 */
export async function parseEmployeeExcelFile(
  file: File,
  existingEmployeeNumbers: Set<string>,
  defaultEntitlement: number
): Promise<ExcelImportRow[]> {
  let rawRows: Record<string, string>[] = [];

  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    rawRows = parseCsvToRecords(text);
  } else {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error('ملف Excel لا يحتوي على أي ورقة بيانات.');
    }

    const headerRow = sheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell((cell, colNumber) => {
      headers[colNumber] = String(cell.text ?? cell.value ?? '').trim();
    });

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj: Record<string, string> = {};
      let hasAnyValue = false;
      row.eachCell((cell, colNumber) => {
        const key = headers[colNumber];
        if (!key) return;
        const val = String(cell.text ?? cell.value ?? '').trim();
        if (val) hasAnyValue = true;
        obj[key] = val;
      });
      if (hasAnyValue) rawRows.push(obj);
    });
  }

  const seenInFile = new Set<string>();
  const parsed: ExcelImportRow[] = [];

  rawRows.forEach((row, idx) => {
    const getField = (keys: string[]): string => {
      for (const k of keys) {
        if (row[k] !== undefined && String(row[k]).trim() !== '') {
          return String(row[k]).trim();
        }
      }
      return '';
    };

    const empNoRaw = getField(['الرقم الوظيفي', 'employeeNumber', 'EmployeeNumber', 'Employee Number', 'رقم الموظف']);
    const empNo = empNoRaw.replace(/\D/g, '');
    const fullName = getField(['اسم الموظف', 'الاسم الكامل', 'fullName', 'FullName', 'Name']);
    const jobTitle = getField(['المسمى الوظيفي', 'jobTitle', 'JobTitle', 'Title']) || 'موظف عمليات';
    const entRaw = getField(['الرصيد السنوي', 'annualEntitlement', 'Entitlement']);
    const roleRaw = getField(['الدور', 'role', 'Role']).toLowerCase();
    const hireDate = getField(['تاريخ المباشرة', 'hireDate', 'HireDate']) || '';

    const annualEntitlement = entRaw ? Number(entRaw) : defaultEntitlement;
    const role: 'employee' | 'manager' | 'admin' =
      roleRaw === 'manager' || roleRaw === 'مدير'
        ? 'manager'
        : roleRaw === 'admin' || roleRaw === 'مسؤول'
        ? 'admin'
        : 'employee';

    const errors: string[] = [];
    if (!empNo || empNo.length < 4 || empNo.length > 20) {
      errors.push('الرقم الوظيفي غير صالح (يجب أن يكون 4 إلى 20 رقماً)');
    } else if (existingEmployeeNumbers.has(empNo)) {
      errors.push('الرقم الوظيفي مسجل مسبقاً في قاعدة البيانات');
    } else if (seenInFile.has(empNo)) {
      errors.push('الرقم الوظيفي مكرر داخل ملف Excel');
    }

    if (!fullName || fullName.length < 3) {
      errors.push('الاسم الكامل مفقود أو قصير جداً');
    }

    if (Number.isNaN(annualEntitlement) || annualEntitlement < 1 || annualEntitlement > 120) {
      errors.push('الرصيد السنوي يجب أن يكون رقماً بين 1 و 120');
    }

    if (empNo) seenInFile.add(empNo);

    parsed.push({
      rowIndex: idx + 2,
      employeeNumber: empNo,
      fullName,
      jobTitle,
      annualEntitlement: Number.isNaN(annualEntitlement) ? defaultEntitlement : annualEntitlement,
      role,
      hireDate,
      errors,
    });
  });

  return parsed;
}

/**
 * Downloads a styled Arabic RTL Excel template for bulk employee importing.
 */
export async function downloadEmployeeImportTemplate(): Promise<void> {
  await exportReportToExcel(
    [
      {
        'الرقم الوظيفي': '1122334455',
        'اسم الموظف': 'مثال: سعد عبدالله القحطاني',
        'المسمى الوظيفي': 'مهندس عمليات',
        'الرصيد السنوي': 30,
        'الدور': 'employee',
        'تاريخ المباشرة': '2025-01-15',
      },
    ],
    'نموذج_الموظفين',
    'نموذج_استيراد_الموظفين_إجازاتي'
  );
}

/**
 * Exports any structured report dataset to a styled RTL Arabic Excel workbook (.xlsx) via ExcelJS.
 */
export async function exportReportToExcel(
  rows: Record<string, string | number>[],
  sheetName: string,
  fileName: string
): Promise<void> {
  const safeRows = rows.length > 0 ? rows : [{ 'ملاحظة': 'لا توجد بيانات مطابقة لمعايير التصفية الحالية' }];
  const keys = Object.keys(safeRows[0]);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31), {
    views: [{ rightToLeft: true }],
  });

  sheet.columns = keys.map((k) => ({
    header: k,
    key: k,
    width: Math.max(k.length + 8, 18),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF001F5E' },
  };
  headerRow.alignment = { horizontal: 'right', vertical: 'middle' };
  headerRow.height = 24;

  safeRows.forEach((r) => {
    const added = sheet.addRow(r);
    added.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${fileName}.xlsx`);
}

/**
 * Exports a rendered RTL Arabic HTML element (report table + summary header) into a crisp
 * downloadable PDF document using html2canvas-pro + jsPDF.
 */
export async function exportElementToArabicPdf(
  element: HTMLElement,
  fileName: string
): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + margin;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  pdf.save(`${fileName}.pdf`);
}

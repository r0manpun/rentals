import { formatCell } from './domain/reports.js'

export function saveFile(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const text = (report, money) => [report.columns.map((c) => c.label), ...[...report.rows, ...(report.total ? [report.total] : [])].map((r) => r.map((v, i) => formatCell(v, report.columns[i].type, money)))]

export function toCsv(report) {
  const cell = (v, i) => {
    if (report.columns[i]?.type === 'm' && typeof v === 'number') return v.toFixed(2)
    let s = String(v ?? '')
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s // stop spreadsheets running text as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [...report.rows, ...(report.total ? [report.total] : [])]
  return [report.columns.map((c) => c.label), ...rows.map((r) => r.map(cell))].map((r) => r.join(',')).join('\r\n')
}
export function exportCsv(report, { file }) { saveFile(new Blob(['﻿' + toCsv(report)], { type: 'text/csv;charset=utf-8' }), file + '.csv') }

export async function exportXlsx(report, { title, subtitle, file }) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(title.slice(0, 31))
  ws.addRow([title]).font = { bold: true, size: 14 }; ws.addRow([subtitle]); ws.addRow([])
  ws.addRow(report.columns.map((c) => c.label)).font = { bold: true }
  const add = (r) => ws.addRow(r.map((v, i) => (report.columns[i].type === 'd' && v ? new Date(v + 'T00:00:00Z') : v)))
  report.rows.forEach(add); if (report.total) add(report.total).font = { bold: true }
  report.columns.forEach((c, i) => { const col = ws.getColumn(i + 1); col.width = i === 0 ? 30 : 18; if (c.type === 'm') col.numFmt = '#,##0.00'; if (c.type === 'd') col.numFmt = 'dd mmm yyyy' })
  saveFile(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), file + '.xlsx')
}

export async function exportPdf(report, { title, subtitle, file, money }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: report.columns.length > 5 ? 'landscape' : 'portrait' })
  // The built-in PDF font has no glyphs for some currency signs, so use the currency code there.
  const safe = (s) => s.replace(/₹/g, 'INR ').replace(/₨/g, 'PKR ').replace(/₦/g, 'NGN ').replace(/[—–]/g, '-')
  doc.setFontSize(15); doc.text(title, 14, 15); doc.setFontSize(9); doc.text(safe(subtitle), 14, 21)
  const [head, ...body] = text(report, money).map((r) => r.map(safe))
  autoTable(doc, { startY: 26, head: [head], body, styles: { fontSize: 8 }, headStyles: { fillColor: [15, 118, 110] },
    didParseCell: (c) => { if (report.columns[c.column.index]?.type === 'm') c.cell.styles.halign = 'right' } })
  doc.save(file + '.pdf')
}

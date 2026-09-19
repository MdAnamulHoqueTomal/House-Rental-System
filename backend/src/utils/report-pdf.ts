import type {
  AnalyticsRangeDto,
  BookingDetailReportRowDto,
  ReportMetaDto,
  RevenueReportRowDto,
  SuperAdminReportType,
} from "@rental/contracts";
import PDFDocument from "pdfkit";

import {
  bookingDetailRecord,
  formatDateTime,
  formatMoney,
  humanize,
  REPORT_TIME_ZONE,
  reportLayoutFor,
  type DetailField,
  type ReportColumn,
} from "./report-columns.js";
import {
  drawLine,
  layoutText,
  lineHeight,
  registerReportFonts,
  type Align,
  type Line,
  type TextStyle,
} from "./pdf-text.js";

const COLORS = {
  ink: "#1f1a14",
  muted: "#6b6157",
  accent: "#7a5c2e",
  headerFill: "#efe6dc",
  zebra: "#faf7f3",
  rule: "#d9cfc3",
} as const;

const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 48;
const CELL_PAD_X = 4;
const CELL_PAD_Y = 3;
const MAX_CELL_LINES = 3;

const BODY: TextStyle = { size: 7.5 };
const HEADER: TextStyle = { size: 7.5, weight: "bold" };
const LABEL: TextStyle = { size: 6.5 };
const RECORD_VALUE: TextStyle = { size: 8 };

export interface ReportPdfInput {
  reportType: SuperAdminReportType;
  meta: ReportMetaDto;
  rows: readonly unknown[];
}

/** Human title for the reporting period, in Dhaka time. */
export function periodLabel(range: ReportMetaDto["range"]): string {
  const start = new Date(range.startAt);
  const end = new Date(range.endAt);
  const fullDate = new Intl.DateTimeFormat("en-GB", {
    timeZone: REPORT_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (range.kind === "MONTH") {
    return new Intl.DateTimeFormat("en-GB", { timeZone: REPORT_TIME_ZONE, month: "long", year: "numeric" }).format(
      start,
    );
  }
  if (range.kind === "YEAR") {
    return new Intl.DateTimeFormat("en-GB", { timeZone: REPORT_TIME_ZONE, year: "numeric" }).format(start);
  }
  return `${fullDate.format(start)} – ${fullDate.format(end)}`;
}

/** Safe, fully server-derived filename: report type and validated range only, never user input. */
export function reportExportFilename(reportType: SuperAdminReportType, range: AnalyticsRangeDto): string {
  const slug = reportType.toLowerCase().replaceAll("_", "-");
  const rangePart =
    range.kind === "MONTH"
      ? range.month
      : range.kind === "YEAR"
        ? String(range.year)
        : `${range.startDate}_${range.endDate}`;
  return `${slug}-report-${rangePart}.pdf`;
}

function countBy<T>(rows: readonly T[], key: (row: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

interface SummaryLine {
  label: string;
  value: string;
}

/** Totals and breakdowns shown above the data. Only figures that genuinely add up are summed. */
function summaryFor(reportType: SuperAdminReportType, rows: readonly unknown[]): SummaryLine[] {
  const breakdown = (label: string, entries: [string, number][]): SummaryLine[] =>
    entries.length > 0
      ? [{ label, value: entries.map(([name, count]) => `${humanize(name)} ${count}`).join("  ·  ") }]
      : [];

  switch (reportType) {
    case "BOOKINGS":
    case "BOOKING_DETAILS":
      return breakdown(
        "Bookings by status",
        countBy(rows as { status: string }[], (row) => row.status),
      );
    case "VISITS_AND_VIEWS":
      return breakdown(
        "Visits by status",
        countBy(rows as { status: string }[], (row) => row.status),
      );
    case "CLIENTS_AND_OWNERS":
      return breakdown(
        "Accounts by role",
        countBy(rows as { role: string }[], (row) => row.role),
      );
    case "REVENUE": {
      const totals = new Map<string, { rent: number; commission: number; payout: number }>();
      for (const row of rows as RevenueReportRowDto[]) {
        const total = totals.get(row.currency) ?? { rent: 0, commission: 0, payout: 0 };
        total.rent += row.rentCollectedAmountMinor;
        total.commission += row.commissionAmountMinor;
        total.payout += row.ownerPayoutAmountMinor;
        totals.set(row.currency, total);
      }
      return [...totals.entries()].map(([currency, total]) => ({
        label: `Totals (${currency})`,
        value: `Rent collected ${formatMoney(total.rent, currency)}  ·  Commission ${formatMoney(total.commission, currency)}  ·  Owner payout ${formatMoney(total.payout, currency)}`,
      }));
    }
  }
}

/** Mutable drawing state for one document. */
class Cursor {
  y = MARGIN_TOP;
  constructor(readonly doc: InstanceType<typeof PDFDocument>) {}

  get contentWidth() {
    return this.doc.page.width - MARGIN_X * 2;
  }

  get bottom() {
    return this.doc.page.height - MARGIN_BOTTOM;
  }

  newPage() {
    this.doc.addPage();
    this.y = MARGIN_TOP;
  }
}

function drawLines(
  doc: InstanceType<typeof PDFDocument>,
  lines: Line[],
  x: number,
  y: number,
  width: number,
  style: TextStyle,
  align: Align = "left",
) {
  lines.forEach((line, index) => drawLine(doc, line, x, y + index * lineHeight(style.size), width, style, align));
}

function fillRect(
  doc: InstanceType<typeof PDFDocument>,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
) {
  doc.save().rect(x, y, width, height).fill(color).restore();
}

function hRule(
  doc: InstanceType<typeof PDFDocument>,
  x: number,
  y: number,
  width: number,
  color: string = COLORS.rule,
) {
  doc
    .save()
    .moveTo(x, y)
    .lineTo(x + width, y)
    .lineWidth(0.5)
    .strokeColor(color)
    .stroke()
    .restore();
}

function drawHeading(cursor: Cursor, title: string) {
  const { doc } = cursor;
  doc.fillColor(COLORS.accent);
  drawLine(
    doc,
    layoutText(doc, "RENTAL PLATFORM  ·  SUPER ADMIN REPORT", cursor.contentWidth, { size: 7.5, weight: "bold" })[0]!,
    MARGIN_X,
    cursor.y,
    cursor.contentWidth,
    { size: 7.5, weight: "bold" },
  );
  cursor.y += 14;
  doc.fillColor(COLORS.ink);
  const titleStyle: TextStyle = { size: 20, weight: "bold" };
  drawLine(
    doc,
    layoutText(doc, title, cursor.contentWidth, titleStyle)[0]!,
    MARGIN_X,
    cursor.y,
    cursor.contentWidth,
    titleStyle,
  );
  cursor.y += lineHeight(20) + 4;
  hRule(doc, MARGIN_X, cursor.y, cursor.contentWidth, COLORS.ink);
  cursor.y += 8;
}

function drawMeta(cursor: Cursor, meta: ReportMetaDto) {
  const { doc } = cursor;
  const items: SummaryLine[] = [
    { label: "Period", value: periodLabel(meta.range) },
    { label: "Generated", value: `${formatDateTime(meta.generatedAt)} (Dhaka, UTC+06:00)` },
    { label: "Records", value: String(meta.rowCount) },
    { label: "Currency", value: meta.currencies.length > 0 ? meta.currencies.join(", ") : "—" },
  ];
  if (meta.dataAvailableFrom) items.push({ label: "View data available from", value: meta.dataAvailableFrom });

  const columnWidth = cursor.contentWidth / 4;
  let top = cursor.y;
  items.forEach((item, index) => {
    const column = index % 4;
    if (column === 0 && index > 0) top += 26;
    const x = MARGIN_X + column * columnWidth;
    doc.fillColor(COLORS.muted);
    drawLines(
      doc,
      layoutText(doc, item.label.toUpperCase(), columnWidth - 8, LABEL, 1),
      x,
      top,
      columnWidth - 8,
      LABEL,
    );
    doc.fillColor(COLORS.ink);
    drawLines(
      doc,
      layoutText(doc, item.value, columnWidth - 8, RECORD_VALUE, 2),
      x,
      top + lineHeight(LABEL.size) + 1,
      columnWidth - 8,
      RECORD_VALUE,
    );
  });
  cursor.y = top + 30;

  doc.fillColor(COLORS.muted);
  const notice = layoutText(
    doc,
    "Confidential — contains personal and financial information. For Super Admin use only; do not share or forward.",
    cursor.contentWidth,
    LABEL,
    2,
  );
  drawLines(doc, notice, MARGIN_X, cursor.y, cursor.contentWidth, LABEL);
  cursor.y += notice.length * lineHeight(LABEL.size) + 8;
}

function drawSummary(cursor: Cursor, summary: SummaryLine[]) {
  const { doc } = cursor;
  for (const line of summary) {
    const labelWidth = 120;
    const valueWidth = cursor.contentWidth - labelWidth;
    const valueLines = layoutText(doc, line.value, valueWidth, RECORD_VALUE, 3);
    doc.fillColor(COLORS.muted);
    drawLines(
      doc,
      layoutText(doc, line.label.toUpperCase(), labelWidth - 6, LABEL, 2),
      MARGIN_X,
      cursor.y + 1,
      labelWidth - 6,
      LABEL,
    );
    doc.fillColor(COLORS.ink);
    drawLines(doc, valueLines, MARGIN_X + labelWidth, cursor.y, valueWidth, RECORD_VALUE);
    cursor.y += valueLines.length * lineHeight(RECORD_VALUE.size) + 4;
  }
  if (summary.length > 0) cursor.y += 6;
}

function drawEmpty(cursor: Cursor) {
  const { doc } = cursor;
  fillRect(doc, MARGIN_X, cursor.y, cursor.contentWidth, 40, COLORS.zebra);
  doc.fillColor(COLORS.muted);
  const style: TextStyle = { size: 10 };
  drawLine(
    doc,
    layoutText(doc, "No records for this period.", cursor.contentWidth, style)[0]!,
    MARGIN_X,
    cursor.y + 14,
    cursor.contentWidth,
    style,
    "left",
  );
  cursor.y += 48;
}

function drawTable(cursor: Cursor, columns: ReportColumn<never>[], rows: readonly unknown[]) {
  const { doc } = cursor;
  const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
  const widths = columns.map((column) => (column.weight / totalWeight) * cursor.contentWidth);
  const innerWidths = widths.map((width) => width - CELL_PAD_X * 2);
  const offsets = widths.map((_, index) => MARGIN_X + widths.slice(0, index).reduce((sum, width) => sum + width, 0));

  const drawHeaderRow = () => {
    const cells = columns.map((column, index) => layoutText(doc, column.header, innerWidths[index]!, HEADER, 2));
    const height = Math.max(...cells.map((lines) => lines.length)) * lineHeight(HEADER.size) + CELL_PAD_Y * 2;
    fillRect(doc, MARGIN_X, cursor.y, cursor.contentWidth, height, COLORS.headerFill);
    doc.fillColor(COLORS.ink);
    cells.forEach((lines, index) =>
      drawLines(
        doc,
        lines,
        offsets[index]! + CELL_PAD_X,
        cursor.y + CELL_PAD_Y,
        innerWidths[index]!,
        HEADER,
        columns[index]!.align ?? "left",
      ),
    );
    cursor.y += height;
    hRule(doc, MARGIN_X, cursor.y, cursor.contentWidth, COLORS.muted);
  };

  drawHeaderRow();
  rows.forEach((row, rowIndex) => {
    const cells = columns.map((column, index) =>
      layoutText(doc, column.value(row as never), innerWidths[index]!, BODY, MAX_CELL_LINES),
    );
    const height = Math.max(...cells.map((lines) => lines.length)) * lineHeight(BODY.size) + CELL_PAD_Y * 2;
    if (cursor.y + height > cursor.bottom) {
      cursor.newPage();
      drawHeaderRow();
    }
    if (rowIndex % 2 === 1) fillRect(doc, MARGIN_X, cursor.y, cursor.contentWidth, height, COLORS.zebra);
    doc.fillColor(COLORS.ink);
    cells.forEach((lines, index) =>
      drawLines(
        doc,
        lines,
        offsets[index]! + CELL_PAD_X,
        cursor.y + CELL_PAD_Y,
        innerWidths[index]!,
        BODY,
        columns[index]!.align ?? "left",
      ),
    );
    cursor.y += height;
    hRule(doc, MARGIN_X, cursor.y, cursor.contentWidth);
  });
}

/** Packs fields into rows of four grid units, so a wide field takes the room of two or four narrow ones. */
function packFields(fields: DetailField[]): DetailField[][] {
  const rows: DetailField[][] = [];
  let current: DetailField[] = [];
  let used = 0;
  for (const field of fields) {
    const span = field.span ?? 1;
    if (used + span > 4) {
      rows.push(current);
      current = [];
      used = 0;
    }
    current.push(field);
    used += span;
  }
  if (current.length > 0) rows.push(current);
  return rows;
}

function drawRecord(cursor: Cursor, record: { title: string; fields: DetailField[] }) {
  const { doc } = cursor;
  const unit = cursor.contentWidth / 4;
  const titleStyle: TextStyle = { size: 9, weight: "bold" };
  const titleLines = layoutText(doc, record.title, cursor.contentWidth - CELL_PAD_X * 2, titleStyle, 1);
  const titleHeight = lineHeight(titleStyle.size) + CELL_PAD_Y * 2;

  const rows = packFields(record.fields).map((fields) => {
    const cells = fields.map((field) => {
      const width = unit * (field.span ?? 1) - CELL_PAD_X * 2;
      const valueLines = layoutText(doc, field.value, width, RECORD_VALUE, field.span === 4 ? 3 : 2);
      return { field, width, valueLines };
    });
    const height =
      Math.max(
        ...cells.map((cell) => lineHeight(LABEL.size) + cell.valueLines.length * lineHeight(RECORD_VALUE.size)),
      ) +
      CELL_PAD_Y * 2;
    return { cells, height };
  });
  const total = titleHeight + rows.reduce((sum, row) => sum + row.height, 0) + 8;

  if (cursor.y + total > cursor.bottom) cursor.newPage();

  fillRect(doc, MARGIN_X, cursor.y, cursor.contentWidth, titleHeight, COLORS.headerFill);
  doc.fillColor(COLORS.ink);
  drawLines(
    doc,
    titleLines,
    MARGIN_X + CELL_PAD_X,
    cursor.y + CELL_PAD_Y,
    cursor.contentWidth - CELL_PAD_X * 2,
    titleStyle,
  );
  cursor.y += titleHeight;

  for (const row of rows) {
    let x = MARGIN_X;
    for (const cell of row.cells) {
      doc.fillColor(COLORS.muted);
      drawLines(
        doc,
        layoutText(doc, cell.field.label.toUpperCase(), cell.width, LABEL, 1),
        x + CELL_PAD_X,
        cursor.y + CELL_PAD_Y,
        cell.width,
        LABEL,
      );
      doc.fillColor(COLORS.ink);
      drawLines(
        doc,
        cell.valueLines,
        x + CELL_PAD_X,
        cursor.y + CELL_PAD_Y + lineHeight(LABEL.size),
        cell.width,
        RECORD_VALUE,
      );
      x += unit * (cell.field.span ?? 1);
    }
    cursor.y += row.height;
  }
  hRule(doc, MARGIN_X, cursor.y, cursor.contentWidth);
  cursor.y += 8;
}

function drawFooters(doc: InstanceType<typeof PDFDocument>, title: string, period: string) {
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    const width = doc.page.width - MARGIN_X * 2;
    const y = doc.page.height - MARGIN_BOTTOM + 14;
    hRule(doc, MARGIN_X, y - 4, width);
    doc.fillColor(COLORS.muted);
    const style: TextStyle = { size: 7 };
    drawLine(
      doc,
      layoutText(doc, `${title}  ·  ${period}  ·  Confidential`, width * 0.7, style)[0]!,
      MARGIN_X,
      y,
      width,
      style,
    );
    drawLine(
      doc,
      layoutText(doc, `Page ${index + 1} of ${range.count}`, width, style)[0]!,
      MARGIN_X,
      y,
      width,
      style,
      "right",
    );
  }
}

/**
 * Renders a Super Admin report as a PDF.
 *
 * The document is built fully in memory and returned as a buffer, so a failure while laying it out is reported as a
 * normal error response instead of a truncated download. The row count is already capped by the caller.
 */
export function renderReportPdf(input: ReportPdfInput): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const layout = reportLayoutFor(input.reportType);
      const period = periodLabel(input.meta.range);
      const doc = new PDFDocument({
        size: "A4",
        layout: "landscape",
        margins: { top: MARGIN_TOP, bottom: MARGIN_BOTTOM, left: MARGIN_X, right: MARGIN_X },
        bufferPages: true,
        info: {
          Title: `${layout.title} — ${period}`,
          Author: "Rental Platform",
          Subject: `${layout.title} for ${period}`,
          Producer: "Rental Platform",
          CreationDate: new Date(input.meta.generatedAt),
        },
      });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      registerReportFonts(doc);
      const cursor = new Cursor(doc);
      drawHeading(cursor, layout.title);
      drawMeta(cursor, input.meta);
      drawSummary(cursor, summaryFor(input.reportType, input.rows));

      if (input.rows.length === 0) {
        drawEmpty(cursor);
      } else if (layout.kind === "table") {
        drawTable(cursor, layout.columns, input.rows);
      } else {
        for (const row of input.rows as BookingDetailReportRowDto[]) drawRecord(cursor, bookingDetailRecord(row));
      }

      drawFooters(doc, layout.title, period);
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

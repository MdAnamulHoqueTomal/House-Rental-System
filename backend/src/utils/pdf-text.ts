import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { create as createFont, type Font } from "fontkit";
import type PDFDocument from "pdfkit";

type Doc = InstanceType<typeof PDFDocument>;

/**
 * Unicode-safe text drawing for generated PDFs.
 *
 * PDF's built-in fonts only cover Latin-1, but names, property titles and addresses on this platform are often
 * written in Bengali. So two Noto fonts are embedded: Noto Sans for Latin text and Noto Sans Bengali for Bengali
 * script. Each string is split into runs by which font can render each character, wrapped by hand (so a run is never
 * split in the middle of a conjunct), and drawn run by run — pdfkit shapes each Bengali run correctly.
 */

const require = createRequire(import.meta.url);

type Script = "latin" | "bengali";

interface FontFiles {
  latin: { regular: string; bold: string };
  bengali: { regular: string; bold: string };
}

const FONT_FILES: FontFiles = {
  latin: {
    regular: "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
    bold: "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff",
  },
  bengali: {
    regular: "@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff",
    bold: "@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-700-normal.woff",
  },
};

/** Registered font names, one per script and weight. */
const FONT_NAMES = {
  latin: { regular: "Report-Latin", bold: "Report-Latin-Bold" },
  bengali: { regular: "Report-Bengali", bold: "Report-Bengali-Bold" },
} as const;

export type Weight = "regular" | "bold";

interface LoadedFonts {
  buffers: Record<Script, Record<Weight, Buffer>>;
  coverage: Record<Script, Font>;
}

let loadedFonts: LoadedFonts | undefined;

function loadFonts(): LoadedFonts {
  if (loadedFonts) return loadedFonts;
  const read = (specifier: string) => readFileSync(require.resolve(specifier));
  const buffers = {
    latin: { regular: read(FONT_FILES.latin.regular), bold: read(FONT_FILES.latin.bold) },
    bengali: { regular: read(FONT_FILES.bengali.regular), bold: read(FONT_FILES.bengali.bold) },
  };
  const parse = (buffer: Buffer): Font => {
    const font = createFont(buffer);
    if ("fonts" in font) throw new Error("Unexpected font collection.");
    return font;
  };
  loadedFonts = {
    buffers,
    coverage: { latin: parse(buffers.latin.regular), bengali: parse(buffers.bengali.regular) },
  };
  return loadedFonts;
}

/** Registers the embedded fonts on a document. Call once per document, before drawing any text. */
export function registerReportFonts(doc: Doc) {
  const { buffers } = loadFonts();
  for (const script of ["latin", "bengali"] as const) {
    for (const weight of ["regular", "bold"] as const) {
      doc.registerFont(FONT_NAMES[script][weight], buffers[script][weight]);
    }
  }
}

/** Characters no embedded font can draw are shown as a question mark instead of an empty box. */
const UNSUPPORTED_CHARACTER = "?";

/** Zero-width joiners shape Bengali conjuncts; they belong to the Bengali font even though Latin has no glyph for them. */
const JOINERS = new Set([0x200c, 0x200d]);

function scriptFor(codePoint: number): Script | null {
  const { coverage } = loadFonts();
  if (JOINERS.has(codePoint)) return "bengali";
  if (coverage.latin.hasGlyphForCodePoint(codePoint)) return "latin";
  if (coverage.bengali.hasGlyphForCodePoint(codePoint)) return "bengali";
  return null;
}

export interface Run {
  text: string;
  script: Script;
}

/** Splits a string into consecutive runs that each use exactly one embedded font. */
export function splitRuns(text: string): Run[] {
  const runs: Run[] = [];
  for (const character of text) {
    const codePoint = character.codePointAt(0)!;
    // Control characters (including tabs/newlines) become spaces so they can never break the layout.
    const printable = codePoint < 0x20 || codePoint === 0x7f ? " " : character;
    const script = scriptFor(printable.codePointAt(0)!);
    const drawn = script ? printable : UNSUPPORTED_CHARACTER;
    const drawnScript = script ?? "latin";
    const last = runs[runs.length - 1];
    if (last && last.script === drawnScript) last.text += drawn;
    else runs.push({ text: drawn, script: drawnScript });
  }
  return runs;
}

export interface TextStyle {
  size: number;
  weight?: Weight;
}

export interface Line {
  runs: Run[];
  width: number;
}

const widthCache = new Map<string, number>();

function runWidth(doc: Doc, run: Run, style: TextStyle): number {
  const weight = style.weight ?? "regular";
  const key = `${run.script}|${weight}|${style.size}|${run.text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) return cached;
  const width = doc.font(FONT_NAMES[run.script][weight]).fontSize(style.size).widthOfString(run.text);
  // Bounded so a very large report cannot grow the cache without limit.
  if (widthCache.size > 50_000) widthCache.clear();
  widthCache.set(key, width);
  return width;
}

function textWidth(doc: Doc, text: string, style: TextStyle): number {
  return splitRuns(text).reduce((sum, run) => sum + runWidth(doc, run, style), 0);
}

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Breaks a word wider than a whole line at grapheme boundaries, so a Bengali conjunct is never cut apart. */
function breakLongWord(doc: Doc, word: string, maxWidth: number, style: TextStyle): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const { segment } of graphemes.segment(word)) {
    if (current && textWidth(doc, current + segment, style) > maxWidth) {
      pieces.push(current);
      current = segment;
    } else {
      current += segment;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

function toLine(doc: Doc, text: string, style: TextStyle): Line {
  const runs = splitRuns(text);
  return { runs, width: runs.reduce((sum, run) => sum + runWidth(doc, run, style), 0) };
}

/** Shortens a line so that it, plus an ellipsis, fits the width. */
function truncateWithEllipsis(doc: Doc, text: string, maxWidth: number, style: TextStyle): string {
  let kept = "";
  for (const { segment } of graphemes.segment(text)) {
    if (textWidth(doc, `${kept}${segment}…`, style) > maxWidth) break;
    kept += segment;
  }
  return `${kept.trimEnd()}…`;
}

/**
 * Wraps text into lines no wider than `maxWidth`, with at most `maxLines` lines. Text that does not fit ends in an
 * ellipsis rather than overflowing its cell.
 */
export function layoutText(doc: Doc, text: string, maxWidth: number, style: TextStyle, maxLines = 1): Line[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  const spaceWidth = textWidth(doc, " ", style);

  for (const rawWord of words) {
    const pieces = textWidth(doc, rawWord, style) > maxWidth ? breakLongWord(doc, rawWord, maxWidth, style) : [rawWord];
    for (const piece of pieces) {
      const candidateWidth = current ? textWidth(doc, current, style) + spaceWidth + textWidth(doc, piece, style) : 0;
      if (!current) {
        current = piece;
      } else if (candidateWidth <= maxWidth && pieces.length === 1) {
        current = `${current} ${piece}`;
      } else {
        lines.push(current);
        current = piece;
      }
    }
  }
  if (current) lines.push(current);
  if (lines.length === 0) lines.push("");

  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncateWithEllipsis(
      doc,
      `${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`,
      maxWidth,
      style,
    );
    return kept.map((line) => toLine(doc, line, style));
  }
  return lines.map((line) => toLine(doc, line, style));
}

export type Align = "left" | "right";

/** Draws one laid-out line with its top-left corner at (x, y), right-aligned inside `width` when asked. */
export function drawLine(
  doc: Doc,
  line: Line,
  x: number,
  y: number,
  width: number,
  style: TextStyle,
  align: Align = "left",
) {
  const weight = style.weight ?? "regular";
  let cursor = align === "right" ? x + width - line.width : x;
  for (const run of line.runs) {
    doc.font(FONT_NAMES[run.script][weight]).fontSize(style.size).text(run.text, cursor, y, { lineBreak: false });
    cursor += runWidth(doc, run, style);
  }
}

/** Vertical distance between successive lines of a given font size. */
export function lineHeight(size: number) {
  return size * 1.35;
}

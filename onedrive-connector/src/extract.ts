// 從 Word / PowerPoint / Excel（都是 ZIP 裡包 XML）抽出純文字。

import { unzipSync, strFromU8 } from "fflate";

const decodeEntities = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");

/** 取出所有 <tag>…</tag> 的文字並接起來。 */
function textOf(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g");
  let out = "";
  for (const match of xml.matchAll(re)) out += match[1];
  return decodeEntities(out);
}

const numbered = (name: string) => Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);

function docx(files: Record<string, Uint8Array>): string {
  return xml(files, "word/document.xml")
    .split(/<\/w:p>/)
    .map((paragraph) =>
      textOf(paragraph.replace(/<w:tab\/>/g, "<w:t>\t</w:t>").replace(/<w:br\/>/g, "<w:t>\n</w:t>"), "w:t"),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pptx(files: Record<string, Uint8Array>): string {
  return Object.keys(files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => numbered(a) - numbered(b))
    .map((name, index) => {
      const lines = strFromU8(files[name])
        .split(/<\/a:p>/)
        .map((paragraph) => textOf(paragraph, "a:t"))
        .filter((line) => line.trim());
      return `--- 投影片 ${index + 1} ---\n${lines.join("\n")}`;
    })
    .join("\n\n");
}

const xml = (files: Record<string, Uint8Array>, name: string) => (files[name] ? strFromU8(files[name]) : "");
const attribute = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

/** 依活頁簿的順序列出工作表；檔名編號不一定等於順序，要透過 rels 對應。 */
function sheetsInOrder(files: Record<string, Uint8Array>, workbook: string): { title: string; file: string }[] {
  const targets = new Map(
    [...xml(files, "xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s[^>]*>/g)].map(([tag]) => {
      const path = attribute(tag, "Target") ?? "";
      return [attribute(tag, "Id"), path.startsWith("/") ? path.slice(1) : `xl/${path}`];
    }),
  );
  const listed = [...workbook.matchAll(/<sheet\s[^>]*>/g)].map(([tag]) => ({
    title: decodeEntities(attribute(tag, "name") ?? ""),
    file: targets.get(attribute(tag, "r:id")) ?? "",
  }));
  const known = listed.filter((sheet) => files[sheet.file]);
  if (known.length) return known;
  // 沒有對應資料：依檔名編號排，名稱照順序配。
  return Object.keys(files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => numbered(a) - numbered(b))
    .map((file, index) => ({ title: listed[index]?.title || file, file }));
}

type DateFormat = "date" | "elapsed";

/** 每個儲存格樣式編號是不是日期或時數格式（Excel 把日期存成數字，要看格式才知道）。 */
function cellFormats(styles: string): (DateFormat | undefined)[] {
  const custom = new Map(
    [...styles.matchAll(/<numFmt\s[^>]*>/g)].map(([tag]) => [
      Number(attribute(tag, "numFmtId")),
      decodeEntities(attribute(tag, "formatCode") ?? ""),
    ]),
  );
  const kind = (id: number): DateFormat | undefined => {
    const code = custom.get(id);
    if (code === undefined) {
      if (id === 46) return "elapsed";
      return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)
        ? "date"
        : undefined;
    }
    if (/\[(?:h+|m+|s+)\]/i.test(code)) return "elapsed";
    const bare = code.replace(/"[^"]*"|\[[^\]]*\]|[\\_*]./g, "");
    return /[ymdhs]/i.test(bare) ? "date" : undefined;
  };
  const cellXfs = styles.match(/<cellXfs[\s>].*?<\/cellXfs>/s)?.[0] ?? "";
  return [...cellXfs.matchAll(/<xf\s[^>]*>/g)].map(([tag]) => kind(Number(attribute(tag, "numFmtId") ?? 0)));
}

/** Excel 序號轉成 2026-11-01、2026-11-01 12:00 或 30:00:00（時數）。 */
function formatSerial(serial: number, format: DateFormat, date1904: boolean): string {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2_958_466) return String(serial);
  const pad = (value: number) => String(value).padStart(2, "0");
  const total = Math.round(serial * 86_400);
  if (format === "elapsed") return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  // 1900 系統把不存在的 1900-02-29 也算一天，所以 60 之前要多補一天。
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
  const iso = new Date(epoch + total * 1000).toISOString();
  const time = iso.slice(11, iso.slice(17, 19) === "00" ? 16 : 19);
  if (serial < 1 && !date1904) return time;
  return total % 86_400 === 0 ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${time}`;
}

function xlsx(files: Record<string, Uint8Array>): string {
  const shared = xml(files, "xl/sharedStrings.xml")
    .split(/<\/si>/)
    .slice(0, -1)
    .map((item) => textOf(item, "t"));

  const workbook = xml(files, "xl/workbook.xml");
  const formats = cellFormats(xml(files, "xl/styles.xml"));
  const date1904 = /<workbookPr\s[^>]*date1904="(?:1|true)"/.test(workbook);

  return sheetsInOrder(files, workbook)
    .map(({ title, file }) => {
      const rows = xml(files, file)
        .split(/<\/row>/)
        .slice(0, -1)
        .map((row) => {
          const cells: string[] = [];
          for (const cell of row.matchAll(/<c\s([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
            const attrs = cell[1];
            const inner = cell[2] ?? "";
            const column = columnIndex(attrs.match(/r="([A-Z]+)\d+"/)?.[1]);
            const type = attrs.match(/t="(\w+)"/)?.[1];
            const raw = textOf(inner, "v");
            let value = raw;
            if (type === "s") value = shared[Number(raw)] ?? "";
            else if (type === "inlineStr") value = textOf(inner, "t");
            else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
            else if (raw && (type === undefined || type === "n")) {
              const format = formats[Number(attrs.match(/(?:^|\s)s="(\d+)"/)?.[1] ?? 0)];
              if (format) value = formatSerial(Number(raw), format, date1904);
            }
            cells[column ?? cells.length] = value.replace(/[\t\n]+/g, " ");
          }
          return Array.from(cells, (value) => value ?? "").join("\t");
        });
      return `--- 工作表：${title} ---\n${rows.join("\n")}`;
    })
    .join("\n\n");
}

function columnIndex(letters?: string): number | undefined {
  if (!letters) return undefined;
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

const WANTED: Record<string, RegExp> = {
  docx: /^word\/document\.xml$/,
  pptx: /^ppt\/slides\/slide\d+\.xml$/,
  xlsx: /^xl\/(sharedStrings\.xml|styles\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/,
};

export type OfficeKind = "docx" | "pptx" | "xlsx";

export function officeKind(fileName: string): OfficeKind | undefined {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "docx" || ext === "docm") return "docx";
  if (ext === "pptx" || ext === "pptm") return "pptx";
  if (ext === "xlsx" || ext === "xlsm") return "xlsx";
  return undefined;
}

export function extractOfficeText(kind: OfficeKind, data: Uint8Array): string {
  const files = unzipSync(data, { filter: (file) => WANTED[kind].test(file.name) });
  if (kind === "docx") return docx(files);
  if (kind === "pptx") return pptx(files);
  return xlsx(files);
}

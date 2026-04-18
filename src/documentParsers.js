import JSZip from "jszip";
import mammoth from "mammoth";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import * as XLSX from "xlsx";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_EXTRACTED_CHARS = 24000;

function truncateText(text) {
  const normalized = String(text || "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (normalized.length <= MAX_EXTRACTED_CHARS) {
    return normalized;
  }

  return `${normalized.slice(0, MAX_EXTRACTED_CHARS)}\n\n[Content truncated]`;
}

function getExtension(filename) {
  const lastDot = filename.lastIndexOf(".");
  return lastDot === -1 ? "" : filename.slice(lastDot).toLowerCase();
}

async function extractPlainText(file) {
  return truncateText(await file.text());
}

async function extractPdfText(file) {
  const data = await file.arrayBuffer();
  let pdf;

  try {
    pdf = await getDocument({ data }).promise;
  } catch {
    pdf = await getDocument({ data, disableWorker: true }).promise;
  }

  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    pages.push(`Page ${pageNumber}\n${pageText || "[No text extracted on this page]"}`);
  }

  return truncateText(pages.join("\n\n"));
}

async function extractWordText(file) {
  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return truncateText(result.value);
}

function extractExcelText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const workbook = XLSX.read(event.target?.result, { type: "array" });
        const sheets = workbook.SheetNames.map((sheetName) => {
          const sheet = workbook.Sheets[sheetName];
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
          const lines = rows
            .map((row) => row.join("\t"))
            .filter((line) => line.trim())
            .join("\n");

          return `Sheet: ${sheetName}\n${lines}`;
        });

        resolve(truncateText(sheets.join("\n\n")));
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function decodeXmlText(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function extractPptxText(file) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slidePaths = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

  const slides = await Promise.all(
    slidePaths.map(async (path, index) => {
      const entry = zip.file(path);
      const xml = entry ? await entry.async("string") : "";
      const matches = xml.match(/<a:t>(.*?)<\/a:t>/g) ?? [];
      const text = matches
        .map((segment) =>
          decodeXmlText(segment.replace(/<a:t>/g, "").replace(/<\/a:t>/g, ""))
        )
        .join("\n")
        .trim();

      return `Slide ${index + 1}\n${text}`;
    })
  );

  return truncateText(slides.filter(Boolean).join("\n\n"));
}

export async function extractFileText(file) {
  const extension = getExtension(file.name);

  if (extension === ".pdf") {
    return extractPdfText(file);
  }

  if (extension === ".docx") {
    return extractWordText(file);
  }

  if (extension === ".xlsx" || extension === ".xls" || extension === ".xlsm") {
    return extractExcelText(file);
  }

  if (
    extension === ".csv" ||
    extension === ".txt" ||
    extension === ".md" ||
    extension === ".markdown" ||
    extension === ".json"
  ) {
    return extractPlainText(file);
  }

  if (extension === ".pptx") {
    return extractPptxText(file);
  }

  if (extension === ".doc") {
    throw new Error(
      "Legacy .doc files are not supported yet. Please save them as .docx before uploading."
    );
  }

  if (extension === ".ppt") {
    throw new Error(
      "Legacy .ppt files are not supported yet. Please save them as .pptx before uploading."
    );
  }

  throw new Error("This file type is not supported for text extraction.");
}

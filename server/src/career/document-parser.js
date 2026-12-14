import { parentPort, workerData } from "node:worker_threads";
import { createRequire } from "node:module";
import path from "node:path";
import { parseText, contentSchema } from "../../../shared/resume.js";
import yauzl from "yauzl";
import mammoth from "mammoth";

async function validateArchive(buffer) {
  const zip = await new Promise((resolve, reject) =>
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (e, v) =>
      e ? reject(e) : resolve(v),
    ),
  );
  let count = 0,
    total = 0,
    document = false,
    types = false;
  await new Promise((resolve, reject) => {
    const fail = () => {
      zip.close();
      reject(new Error("Choose a valid DOCX under 20 MB when unpacked."));
    };
    zip.on("error", fail);
    zip.on("end", () => (document && types ? resolve() : fail()));
    zip.on("entry", (e) => {
      if (
        ++count > 400 ||
        total + e.uncompressedSize > 20 * 1024 * 1024 ||
        e.generalPurposeBitFlag & 1
      )
        return fail();
      document ||= e.fileName === "word/document.xml";
      types ||= e.fileName === "[Content_Types].xml";
      zip.openReadStream(e, (err, stream) => {
        if (err) return fail();
        stream.on("data", (chunk) => {
          total += chunk.length;
          if (total > 20 * 1024 * 1024)
            stream.destroy(new Error("Archive too large"));
        });
        stream.on("error", fail);
        stream.on("end", () => zip.readEntry());
      });
    });
    zip.readEntry();
  });
}
async function extract() {
  const buffer = Buffer.from(workerData.bytes);
  let source,
    pages = null;
  if (
    workerData.ext === "pdf" &&
    buffer.subarray(0, 5).toString() === "%PDF-"
  ) {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const packageDir = path.dirname(
      createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
    );
    const loading = getDocument({
      data: new Uint8Array(buffer),
      standardFontDataUrl:
        path.join(packageDir, "standard_fonts").split(path.sep).join("/") + "/",
      isEvalSupported: false,
      useSystemFonts: false,
      disableFontFace: true,
    });
    try {
      const pdf = await loading.promise;
      pages = pdf.numPages;
      if (pages > 10) throw new Error("Choose a PDF with at most 10 pages.");
      const chunks = [];
      for (let i = 1; i <= pages; i++) {
        const page = await pdf.getPage(i),
          data = await page.getTextContent();
        chunks.push(
          data.items
            .map((t) => (t.str || "") + (t.hasEOL ? "\n" : " "))
            .join(""),
        );
        page.cleanup();
      }
      source = chunks.join("\n");
    } catch (e) {
      if (e.name === "PasswordException")
        throw new Error("Upload an unlocked PDF or paste the text.");
      if (pages > 10) throw e;
      throw new Error(
        "Unable to read this PDF. Upload a text-based PDF or paste the text.",
      );
    } finally {
      await loading.destroy();
    }
  } else if (workerData.ext === "docx" && buffer.readUInt16LE(0) === 0x4b50) {
    await validateArchive(buffer);
    source = (await mammoth.extractRawText({ buffer })).value;
  } else if (workerData.ext === "txt" && !buffer.includes(0))
    source = new TextDecoder("utf8", { fatal: true }).decode(buffer);
  else
    throw new Error(
      "The file contents must match its PDF, DOCX or TXT extension.",
    );
  source = source.trim();
  if (source.length < 6)
    throw new Error(
      "Too little readable text. Paste the text or upload a text-based document.",
    );
  if (source.length > 32000)
    throw new Error("Split the document or paste up to 32,000 characters.");
  const content = contentSchema.parse(parseText(source));
  return {
    source,
    content,
    pages,
    review:
      "Review names, section order and unassigned text against the original before saving.",
  };
}
extract()
  .then((result) => parentPort.postMessage({ result }))
  .catch((err) => parentPort.postMessage({ error: err.message.slice(0, 200) }));

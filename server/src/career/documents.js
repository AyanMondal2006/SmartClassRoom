import { Worker } from "node:worker_threads";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import multer from "multer";
import { ApiError, assert } from "../utils/errors.js";
import {
  renderResume,
  fontFiles,
  fontCss,
} from "../../../shared/resume-render.js";
const require = createRequire(import.meta.url);
let embeddedFonts;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 3,
    fieldSize: 130000,
    parts: 4,
  },
}).single("file");
export function documentUpload(req, res, next) {
  upload(req, res, (e) =>
    e
      ? next(new ApiError(400, "Upload one PDF, DOCX or TXT file up to 5 MB."))
      : next(),
  );
}
export function uploadInfo(file) {
  const ext = path
    .extname(file?.originalname || "")
    .slice(1)
    .toLowerCase();
  assert(
    file?.size >= 2 && ["pdf", "docx", "txt"].includes(ext),
    422,
    "Choose a PDF, DOCX or TXT file.",
  );
  return { ext, bytes: file.buffer };
}
export function extractDocument(bytes, ext) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./document-parser.js", import.meta.url),
      {
        // Copy only the file bytes, independent of MongoDB's backing buffer.
        workerData: { bytes: Uint8Array.from(bytes), ext },
        resourceLimits: { maxOldGenerationSizeMb: 192 },
        execArgv: [],
      },
    );
    const timer = setTimeout(() => {
      reject(new ApiError(422, "Parsing timed out. Paste the document text."));
      void worker.terminate();
    }, 18000);
    worker.on("message", (msg) => {
      // Under node --watch, dependency reports arrive on this port before
      // the parser replies. Keep the timeout active until a result or error.
      if (!msg?.result?.content && !msg?.error) return;
      clearTimeout(timer);
      if (msg.error) reject(new ApiError(422, msg.error));
      else resolve(msg.result);
    });
    worker.on("error", () =>
      reject(
        new ApiError(
          422,
          "Unable to read this document. Try pasting the text.",
        ),
      ),
    );
    worker.on("exit", () => {
      clearTimeout(timer);
      // A worker can exit cleanly without delivering a result. A previously
      // resolved/rejected promise ignores this final rejection.
      reject(
        new ApiError(422, "Document processing stopped. Try a smaller file."),
      );
    });
  });
}
export function chromePath() {
  return [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((p) => p && existsSync(p));
}
export async function exportPdf(doc) {
  const executablePath = chromePath();
  assert(
    executablePath,
    503,
    "PDF export needs Chromium on the worker. Retry after it is configured.",
  );
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    timeout: 15000,
    protocolTimeout: 25000,
    args: ["--disable-background-networking"],
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (r) =>
      r.url().startsWith("data:font/ttf;base64,") ? r.continue() : r.abort(),
    );
    embeddedFonts ??= Promise.all(
      fontFiles.map(
        async (f) =>
          "data:font/ttf;base64," +
          (
            await readFile(
              require.resolve(
                "pdfjs-dist/standard_fonts/LiberationSans-" + f + ".ttf",
              ),
            )
          ).toString("base64"),
      ),
    ).then(fontCss);
    await page.setContent(renderResume(doc, await embeddedFonts), {
      waitUntil: "load",
      timeout: 8000,
    });
    return Buffer.from(
      await page.pdf({
        preferCSSPageSize: true,
        printBackground: true,
        timeout: 20000,
      }),
    );
  } finally {
    await browser.close();
  }
}

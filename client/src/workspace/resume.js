export async function readResume(file, { analysis = false, signal } = {}) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose a file under 5 MB.");
  const ext = file.name.split(".").at(-1).toLowerCase();
  let text;
  if (ext === "txt") {
    text = await file.text();
    if (analysis && text.includes("\0"))
      throw new Error("Choose a readable TXT file.");
  } else if (ext === "docx") {
    const { extractRawText } = await import("mammoth/mammoth.browser");
    text = (await extractRawText({ arrayBuffer: await file.arrayBuffer() }))
      .value;
  } else if (ext === "pdf") {
    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    GlobalWorkerOptions.workerSrc = (
      await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
    ).default;
    const loading = getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
    });
    const abort = () => void loading.destroy().catch(() => {});
    signal?.addEventListener("abort", abort, { once: true });
    try {
      signal?.throwIfAborted();
      const doc = await loading.promise;
      if (analysis && doc.numPages > 10)
        throw new Error("Choose a PDF with at most 10 pages.");
      const pages = [];
      for (let i = 1; i <= Math.min(doc.numPages, 15); i++) {
        const page = await doc.getPage(i),
          content = await page.getTextContent();
        pages.push(
          content.items
            .map((t) => (t.str || "") + (t.hasEOL ? "\n" : " "))
            .join(""),
        );
      }
      text = pages.join("\n");
    } catch (error) {
      if (error.name === "PasswordException")
        throw new Error("Upload an unlocked PDF or paste the text.");
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
      if (!loading.destroyed) await loading.destroy();
    }
  } else throw new Error("Choose a PDF, DOCX or TXT file.");
  if (!text?.trim())
    throw new Error(
      "No readable text found. Paste your resume text into the editor.",
    );
  if (analysis && text.trim().length > 32000)
    throw new Error("Split the document or paste up to 32,000 characters.");
  return analysis ? text.trim() : text.trim().slice(0, 20000);
}
export function matchSkills(text, skills) {
  const words =
    " " + text.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ") + " ";
  const matched = skills.filter((s) =>
    words.includes(
      " " +
        s
          .toLowerCase()
          .replace(/[^\p{L}\p{N}+#]+/gu, " ")
          .trim() +
        " ",
    ),
  );
  return {
    matched,
    missing: skills.filter((s) => !matched.includes(s)),
    percent: skills.length
      ? Math.round((matched.length * 100) / skills.length)
      : null,
  };
}
export function readiness(text, skills) {
  const match = matchSkills(text, skills);
  const checks = [
    [/@\S+\.\w+/.test(text), "Include a contact email."],
    [/\beducation\b/i.test(text), "Add an Education heading."],
    [
      /\b(projects?|experience)\b/i.test(text),
      "Use a Projects or Experience heading.",
    ],
    [
      /\b(built|led|developed|designed|created|implemented|analysed|analyzed)\b/i.test(
        text,
      ),
      "Start a bullet with an action you took.",
    ],
    [
      /\d+\s*(%|hours|users|weeks|students|tests)/i.test(text),
      "Quantify a result where you have evidence.",
    ],
    [
      !/[│┃]/.test(text) && text.split("\n").length >= 4,
      "Use a single column with separate section headings.",
    ],
  ];
  return {
    percent: Math.round(
      ((checks.filter((c) => c[0]).length + (match.percent ?? 0) / 100) /
        (checks.length + 1)) *
        100,
    ),
    fixes: [
      ...checks.filter((c) => !c[0]).map((c) => c[1]),
      ...(match.missing.length
        ? [
            "Add relevant keywords where supported by your experience: " +
              match.missing.join(", ") +
              ".",
          ]
        : []),
    ],
  };
}

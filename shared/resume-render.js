const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
const inline = (value) =>
  escape(value)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
const anchor = (url, label) =>
  /^https?:\/\//i.test(url)
    ? '<a href="' +
      escape(url) +
      '" rel="noreferrer">' +
      escape(label || url) +
      "</a>"
    : "";
export const fontFiles = ["Regular", "Bold", "Italic", "BoldItalic"];
export function fontCss(sources) {
  return fontFiles
    .map(
      (f, i) =>
        '@font-face{font-family:"Liberation Sans";font-weight:' +
        (f.includes("Bold") ? 700 : 400) +
        ";font-style:" +
        (f.includes("Italic") ? "italic" : "normal") +
        ';src:url("' +
        sources[i] +
        '") format("truetype")}',
    )
    .join("");
}
export function renderResume({ content, layout: l }, fontStyle = "") {
  const p = content.personal,
    tech = l.template === "Compact Technical",
    campus = l.template === "Campus Academic",
    classic = l.template === "Classic Software";
  const margin = (l.verticalMargin ?? l.margin) + "mm " + l.margin + "mm";
  const head = l.headingStyle || "Template";
  const sections = content.sections
    .filter((s) => s.visible)
    .map((s) => {
      const entries = s.entries
        .map((e) => {
          const title = [e.label, e.organization]
            .filter(Boolean)
            .map(escape)
            .join(" · ");
          const detail = [
            e.location,
            [e.start, e.end].filter(Boolean).join(" – "),
          ]
            .filter(Boolean)
            .map(escape)
            .join(" · ");
          const bullets = e.bullets
            .filter((b) => b.text.trim())
            .map((b) => "<li>" + inline(b.text) + "</li>")
            .join("");
          if (!title && !detail && !e.url && !bullets) return "";
          return (
            '<div class="entry ' +
            (title.length + detail.length + bullets.length < 450
              ? "short"
              : "") +
            '"><div class="entryhead">' +
            (title ? "<strong>" + title + "</strong>" : "") +
            (detail ? "<span>" + detail + "</span>" : "") +
            "</div>" +
            anchor(e.url, e.url) +
            (bullets ? "<ul>" + bullets + "</ul>" : "") +
            "</div>"
          );
        })
        .join("");
      return entries
        ? "<section><h2>" + escape(s.title) + "</h2>" + entries + "</section>"
        : "";
    })
    .join("");
  const css =
    fontStyle +
    "@page{size:A4;margin:" +
    margin +
    "}*{box-sizing:border-box}html{background:white}body{margin:0;color:#171717;font:" +
    l.size +
    "pt/" +
    l.leading +
    ' "' +
    l.font +
    '",sans-serif;overflow-wrap:anywhere}main{width:210mm;min-height:297mm;padding:' +
    margin +
    ";background:white}h1,h2,p,ul{margin:0}" +
    "header{text-align:" +
    (l.template === "Spacious Student" || campus ? "center" : "left") +
    ";" +
    (campus ? "border:2px solid " + l.accent + ";padding:5px" : "") +
    "}h1{font-size:" +
    (l.nameSize ?? (tech ? 24 : 28)) +
    "pt;color:" +
    l.accent +
    "}" +
    "h2{font-size:" +
    (l.headingSize || 12) +
    "pt;color:" +
    l.accent +
    ";margin:" +
    l.gap +
    "px 0 3px;break-after:avoid;" +
    (head === "Shaded"
      ? "background:#edf0f3;padding:2px 4px"
      : head === "Uppercase" || (head === "Template" && tech)
        ? "text-transform:uppercase"
        : "border-bottom:1px solid #aaa") +
    "}ul{padding-left:" +
    (l.indent || 17) +
    "px}li{white-space:pre-wrap;orphans:2;widows:2}.entry{margin:" +
    (l.itemGap || 3) +
    "px 0}.short{break-inside:avoid}.entryhead{break-after:avoid;" +
    (l.dates === "Right" || classic
      ? "display:flex;justify-content:space-between;gap:8px"
      : "") +
    "}.entryhead strong{font-size:" +
    (l.roleSize || 11) +
    "pt}.entryhead span{display:block}a{color:" +
    l.accent +
    ";text-decoration:" +
    (l.links === "Plain" ? "none" : "underline") +
    "}header p{white-space:pre-line}" +
    "@media print{main{width:auto;min-height:0;padding:0}body{print-color-adjust:exact}}";
  return (
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; font-src 'self' data:; base-uri 'none'\"><title>Resume</title><style>" +
    css +
    "</style></head><body><main><header><h1>" +
    escape(p.name) +
    "</h1><p>" +
    escape(p.headline) +
    "</p><p>" +
    [p.email, p.phone, p.location].filter(Boolean).map(escape).join(" · ") +
    "</p><p>" +
    p.links
      .map((l) => anchor(l.url, l.label))
      .filter(Boolean)
      .join(" · ") +
    "</p></header>" +
    sections +
    "</main></body></html>"
  );
}

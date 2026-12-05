// Gets the text out of .docx, .pdf, .txt and .md files. Nothing is uploaded.
// A .docx file is a zip that holds its main text as XML. PDFs are read with Mozilla's PDF.js,
// which is in vendor/pdfjs and only loaded when a PDF is added.

const DocReader = (() => {
  // An error whose message can be shown to the person using the page.
  class ReadError extends Error {}

  const DAMAGED = "This .docx file seems to be damaged. Open it in Word, save a new copy and add that instead.";
  const PROTECTED =
    "This file has a password or is in an old Word format. In Word, remove any password and save it as .docx.";

  // ---------- zip ----------

  // The browser's built-in decompression. The tests pass in Node's version instead.
  async function browserInflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // Returns a Map of file name -> where its data is in the zip.
  function listZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // The end record is 22 bytes, and a comment of up to 65,535 bytes can follow it.
    let end = bytes.length - 22;
    const earliest = Math.max(0, end - 65535);
    while (end >= earliest && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < earliest) throw new ReadError(DAMAGED);

    const entries = new Map();
    let at = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0; left--) {
      if (view.getUint32(at, true) !== 0x02014b50) throw new ReadError(DAMAGED);
      const nameLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      const header = view.getUint32(at + 42, true);
      // The local header can have different extra data, so its own lengths are used here.
      const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
      entries.set(name, {
        method: view.getUint16(at + 10, true),
        data: bytes.subarray(start, start + view.getUint32(at + 20, true)),
      });
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return entries;
  }

  async function unzipText(entry, inflate) {
    if (!entry || (entry.method !== 0 && entry.method !== 8)) throw new ReadError(DAMAGED);
    return new TextDecoder().decode(entry.method === 8 ? await inflate(entry.data) : entry.data);
  }

  // ---------- Word XML ----------

  function decodeEntities(text) {
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, decimal, name) =>
      name ? named[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))
    );
  }

  const attribute = (tag, name) => (tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`)) || [])[1];

  // Deleted or moved-away text, old formatting, and second copies of text boxes.
  const SKIPPED = new Set(["w:del", "w:moveFrom", "w:pPrChange", "mc:Fallback"]);
  const CHARACTERS = { "w:tab": "\t", "w:br": "\n", "w:cr": "\n", "w:noBreakHyphen": "-" };

  // Blank lines go between paragraphs. List items start with "- " and sit on neighbouring lines.
  function documentXmlToText(xml) {
    const done = [];
    // A text box puts paragraphs inside a paragraph, so the open ones are kept in a stack.
    const open = [];
    let skipping = 0;
    let inProperties = 0;
    let inText = false;

    const finish = () => {
      const { text, isList } = open.pop();
      if (text.trim()) done.push({ text: isList ? `- ${text.trim()}` : text.trim(), isList });
    };

    for (const [piece, slash, name] of xml.matchAll(/<(\/?)([\w:]+)[^>]*>|[^<]+/g)) {
      const paragraph = open.at(-1);
      if (!name) {
        if (inText && paragraph && !skipping) paragraph.text += decodeEntities(piece);
        continue;
      }
      const closes = slash === "/";
      const selfCloses = piece.endsWith("/>");

      if (SKIPPED.has(name)) {
        if (!selfCloses) skipping += closes ? -1 : 1;
      } else if (skipping) {
        continue;
      } else if (name === "w:p") {
        if (closes) finish();
        else if (!selfCloses) open.push({ text: "", isList: false });
      } else if (name === "w:pPr") {
        if (!selfCloses) inProperties += closes ? -1 : 1;
      } else if (name === "w:t") {
        inText = !closes && !selfCloses;
      } else if (!paragraph || closes) {
        continue;
      } else if (inProperties) {
        // Number 0 means the list setting is switched off.
        if (name === "w:numId") paragraph.isList = attribute(piece, "w:val") !== "0";
        if (name === "w:pStyle" && /^List(?:Bullet|Number)/.test(attribute(piece, "w:val"))) paragraph.isList = true;
      } else if (name in CHARACTERS) {
        paragraph.text += CHARACTERS[name];
      }
    }

    return done
      .map(({ text, isList }, i) => (i === 0 ? "" : isList && done[i - 1].isList ? "\n" : "\n\n") + text)
      .join("");
  }

  async function readDocx(bytes, inflate) {
    // Word uses this older container for .doc files and anything with a password.
    if ([0xd0, 0xcf, 0x11, 0xe0].every((byte, i) => bytes[i] === byte)) throw new ReadError(PROTECTED);
    try {
      const entries = listZip(bytes);
      let main = "word/document.xml";
      // Some apps give the main text another name, which is recorded here.
      if (entries.has("_rels/.rels")) {
        const links = (await unzipText(entries.get("_rels/.rels"), inflate)).match(/<Relationship\s[^>]*>/g) || [];
        const link = links.find((tag) => /\/officeDocument$/.test(attribute(tag, "Type")));
        if (link) main = attribute(link, "Target").replace(/^\//, "");
      }
      return documentXmlToText(await unzipText(entries.get(main), inflate));
    } catch (error) {
      throw error instanceof ReadError ? error : new ReadError(DAMAGED);
    }
  }

  // ---------- PDF ----------

  const PDF = {
    notPdf: "This file doesn't look like a PDF. Try saving it as a PDF again, or copy and paste the text.",
    password: "This PDF has a password. Save a copy without one, or copy and paste the text.",
    damaged: "This PDF seems to be damaged. Save a new copy and add that, or copy and paste the text.",
    scan: "There's no text in this PDF, so it's probably a scan or a picture. Copy the text from the original document instead.",
    fromFile: "PDFs can only be added on the website, not when this page is opened from a file. Copy and paste the text instead.",
    noReader: "The PDF reader didn't load. Check your connection, reload the page and try again.",
  };
  const ENDS_SENTENCE = /[.!?:;"”’)]$/u;
  const BULLET = /^[•●▪◦‣■□➢►]\s*/u;
  const LIST_ITEM = /^(?:[•●▪◦‣■□➢►]|[-–]\s|\d{1,2}[.)]\s)/u;
  const PAGE_NUMBER = /^(?:page\s+)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i;

  // Groups the pieces of text on one page into lines, in the order the PDF lists them.
  function linesOf(items) {
    const lines = [];
    let line = null;
    for (const item of items) {
      if (!item.str || !item.str.trim()) {
        if (line && item.str) line.text += item.str; // A space between two pieces.
        if (line && item.hasEOL) line.ended = true;
        continue;
      }
      const height = item.height || 10;
      const sameLine = line && !line.ended && Math.abs(item.y - line.y) <= Math.max(height, line.height) * 0.5;
      if (!sameLine) {
        line = { text: "", left: item.x, right: item.x, y: item.y, height, ended: false };
        lines.push(line);
      }
      // A visible gap between two pieces on a line is a space.
      const gap = item.x - line.right;
      if (line.text && !/\s$/.test(line.text) && !/^\s/.test(item.str) && gap > height * 0.15) line.text += " ";
      line.text += item.str;
      line.right = Math.max(line.right, item.x + (item.width || 0));
      line.height = Math.max(line.height, height);
      if (item.hasEOL) line.ended = true;
    }
    return lines
      .map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() }))
      .filter((l) => l.text && !PAGE_NUMBER.test(l.text));
  }

  // Headers and footers repeat in the same place on most pages, with only the numbers changing.
  function withoutRunningHeaders(pagesOfLines) {
    if (pagesOfLines.length < 2) return pagesOfLines;
    const keyOf = (line) => `${Math.round(line.y / 6)}|${line.text.toLowerCase().replace(/\d+/g, "#")}`;
    const seen = new Map();
    for (const lines of pagesOfLines) {
      for (const key of new Set(lines.map(keyOf))) seen.set(key, (seen.get(key) || 0) + 1);
    }
    const needed = Math.max(2, Math.ceil(pagesOfLines.length / 2));
    return pagesOfLines.map((lines) => lines.filter((line) => seen.get(keyOf(line)) < needed));
  }

  // "well-" at the end of a line and "known" on the next make "well-known".
  const joinLines = (a, b) => (/\p{L}-$/u.test(a) ? a + b : `${a} ${b}`);

  // Turns the pieces of text on each page into paragraphs, separated by blank lines.
  // Each piece is { str, x, y, width, height, hasEOL }, with y measured up from the bottom of the page.
  function pdfPagesToText(pages) {
    const paragraphs = [];
    let current = null;
    for (const lines of withoutRunningHeaders(pages.map(linesOf))) {
      if (!lines.length) continue;
      const left = Math.min(...lines.map((l) => l.left));
      const widest = Math.max(...lines.map((l) => l.right - left));
      const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
      // The usual space between lines. Even double-spaced text is no more than about 2.2 times the text size.
      const typical = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : Infinity;
      const step = Math.min(typical, lines[0].height * 2.2);

      lines.forEach((line, i) => {
        const isList = LIST_ITEM.test(line.text);
        const text = line.text.replace(BULLET, "- ");
        const before = lines[i - 1];
        let starts;
        if (!current) starts = true;
        else if (!before) {
          // The first line of a page carries on a paragraph that stopped mid-sentence.
          starts = ENDS_SENTENCE.test(current.text) || !/^\p{Ll}/u.test(text);
        } else {
          const gap = before.y - line.y;
          const shortBefore = before.right - left < widest * 0.75;
          const indented = line.left - left > line.height;
          starts =
            isList || gap > step * 1.4 || gap < 0 || (ENDS_SENTENCE.test(before.text) && (shortBefore || indented));
        }
        if (starts) {
          current = { text, isList };
          paragraphs.push(current);
        } else current.text = joinLines(current.text, text);
      });
    }
    return paragraphs
      .map(({ text, isList }, i) => (i === 0 ? "" : isList && paragraphs[i - 1].isList ? "\n" : "\n\n") + text.trim())
      .join("");
  }

  // Loads PDF.js and returns the text pieces of every page. It can't load from a page opened as a file.
  async function browserLoadPdf(bytes) {
    const base = typeof document !== "undefined" ? document.baseURI : "";
    let pdfjs;
    try {
      pdfjs = await import(new URL("vendor/pdfjs/pdf.min.mjs", base).href);
    } catch {
      const fromFile = typeof location !== "undefined" && location.protocol === "file:";
      throw new ReadError(fromFile ? PDF.fromFile : PDF.noReader);
    }
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", base).href;
    // Only the text is needed, so fonts and scripts in the file are never used.
    const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, enableXfa: false });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        const { items } = await page.getTextContent();
        pages.push(
          items
            .filter((item) => "str" in item)
            .map((item) => ({
              str: item.str,
              x: item.transform[4],
              y: item.transform[5],
              width: item.width,
              height: item.height || Math.abs(item.transform[3]),
              hasEOL: item.hasEOL,
            }))
        );
        page.cleanup();
      }
      return pages;
    } finally {
      // Stops the background worker that PDF.js reads the file in.
      task.destroy();
    }
  }

  async function readPdf(bytes, loadPdf) {
    if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new ReadError(PDF.notPdf);
    let pages;
    try {
      pages = await loadPdf(bytes);
    } catch (error) {
      if (error instanceof ReadError) throw error;
      if (error && error.name === "PasswordException") throw new ReadError(PDF.password);
      // Kept in the console, so a bug here can be told apart from a damaged file.
      if (typeof console !== "undefined") console.warn("PDF could not be read:", error);
      throw new ReadError(PDF.damaged);
    }
    const text = pdfPagesToText(pages);
    if (!text.trim()) throw new ReadError(PDF.scan);
    return text;
  }

  // ---------- plain text ----------

  function readText(bytes) {
    const decode = (encoding, options) => new TextDecoder(encoding, options).decode(bytes);
    let text;
    if (bytes[0] === 0xff && bytes[1] === 0xfe) text = decode("utf-16le");
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = decode("utf-16be");
    else {
      try {
        text = decode("utf-8", { fatal: true });
      } catch {
        text = decode("windows-1252");
      }
    }
    if (text.includes("\0")) throw new ReadError("This doesn't look like a text file. Copy and paste your text instead.");
    return text.replace(/\r\n?/g, "\n");
  }

  // ---------- choosing how to read a file ----------

  async function readDocument(fileName, bytes, inflate = browserInflate, loadPdf = browserLoadPdf) {
    const type = (fileName.match(/\.([^.]+)$/) || ["", ""])[1].toLowerCase();
    let text;
    if (type === "docx") text = await readDocx(bytes, inflate);
    else if (type === "txt" || type === "md") text = readText(bytes);
    else if (type === "pdf") text = await readPdf(bytes, loadPdf);
    else if (type === "doc") {
      throw new ReadError("Old .doc files can't be added. Open it in Word, save it as .docx and add that instead.");
    } else throw new ReadError("This file type can't be added. Choose a .docx, .pdf, .txt or .md file.");

    if (!text.trim()) throw new ReadError("There's no text in this file. If it's a scan or a picture, it can't be read.");
    return text;
  }

  return { readDocument, documentXmlToText, pdfPagesToText, ReadError };
})();

if (typeof module !== "undefined") module.exports = DocReader;

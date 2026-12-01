// Gets the text out of .docx, .txt and .md files. Nothing is uploaded and no library is needed.
// A .docx file is a zip that holds its main text as XML.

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

  async function readDocument(fileName, bytes, inflate = browserInflate) {
    const type = (fileName.match(/\.([^.]+)$/) || ["", ""])[1].toLowerCase();
    let text;
    if (type === "docx") text = await readDocx(bytes, inflate);
    else if (type === "txt" || type === "md") text = readText(bytes);
    else if (type === "pdf") {
      throw new ReadError("PDFs can't be added. Copy and paste the text, or add the original .docx file.");
    } else if (type === "doc") {
      throw new ReadError("Old .doc files can't be added. Open it in Word, save it as .docx and add that instead.");
    } else throw new ReadError("This file type can't be added. Choose a .docx, .txt or .md file.");

    if (!text.trim()) throw new ReadError("There's no text in this file. If it's a scan or a picture, it can't be read.");
    return text;
  }

  return { readDocument, documentXmlToText, ReadError };
})();

if (typeof module !== "undefined") module.exports = DocReader;

const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const DocReader = require("../docreader.js");

// ---------- helpers ----------

const utf8 = (text) => new Uint8Array(Buffer.from(text, "utf8"));
const inflate = async (bytes) => new Uint8Array(zlib.inflateRawSync(bytes));
const read = (name, bytes) => DocReader.readDocument(name, bytes, inflate);

// Builds a small zip the way Word does: the local headers leave the sizes blank and have
// extra data, so only a reader that uses the central directory properly can open it.
function makeZip(files, { compress = true, comment = "" } = {}) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(text, "utf8");
    const data = compress ? zlib.deflateRawSync(raw) : raw;
    const method = compress ? 8 : 0;
    const extra = Buffer.alloc(6);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(extra.length, 28);
    locals.push(local, nameBytes, extra, data);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes);
    offset += local.length + nameBytes.length + extra.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return new Uint8Array(Buffer.concat([...locals, directory, end, Buffer.from(comment)]));
}

const body = (content) => `<?xml version="1.0"?><w:document><w:body>${content}</w:body></w:document>`;
const para = (text, props = "") => `<w:p>${props}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const bullet = (text) => para(text, '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>');
const toText = (content) => DocReader.documentXmlToText(body(content));

// ---------- text inside a Word document ----------

test("paragraphs are separated by a blank line and empty ones are dropped", () => {
  assert.equal(toText(para("One.") + "<w:p/>" + '<w:p w:rsidR="1"></w:p>' + para("Two.")), "One.\n\nTwo.");
});

test("text split into several pieces is joined without extra spaces", () => {
  assert.equal(
    toText('<w:p><w:r><w:t xml:space="preserve">We del</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>ve in.</w:t></w:r></w:p>'),
    "We delve in."
  );
});

test("list items become dashes on neighbouring lines", () => {
  assert.equal(toText(para("List:") + bullet("Speed: fast") + bullet("Cost: low") + para("End.")), "List:\n\n- Speed: fast\n- Cost: low\n\nEnd.");
});

test("list styles count as lists", () => {
  assert.equal(toText(para("Item", '<w:pPr><w:pStyle w:val="ListBullet"/></w:pPr>')), "- Item");
});

test("a paragraph with its numbering switched off isn't a list item", () => {
  assert.equal(toText(para("Plain", '<w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>')), "Plain");
});

test("an old list setting kept by track changes doesn't make a list item", () => {
  const props = '<w:pPr><w:pPrChange w:id="1"><w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr></w:pPrChange></w:pPr>';
  assert.equal(toText(para("Plain", props)), "Plain");
});

test("line breaks and tabs are kept but tab-stop settings aren't", () => {
  const props = '<w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr>';
  assert.equal(toText(`<w:p>${props}<w:r><w:t>A</w:t><w:tab/><w:t>B</w:t><w:br/><w:t>C</w:t></w:r></w:p>`), "A\tB\nC");
});

test("special characters are decoded once", () => {
  assert.equal(toText(para("Q&amp;A &lt;b&gt; &quot;x&quot; it&apos;s &#8212; &#x2013; &amp;lt;")), 'Q&A <b> "x" it\'s — – &lt;');
});

test("tracked insertions are kept, and deleted or moved-away text isn't", () => {
  const text = (value) => `<w:r><w:t>${value}</w:t></w:r>`;
  assert.equal(
    toText(
      `<w:p>${text("Keep")}<w:ins w:id="1">${text(" new")}</w:ins>` +
        '<w:del w:id="2"><w:r><w:tab/><w:delText>gone</w:delText></w:r></w:del>' +
        `<w:moveFrom w:id="3">${text("moved")}</w:moveFrom></w:p>`
    ),
    "Keep new"
  );
});

test("a text box is read once, separately from the paragraph that holds it", () => {
  const box = `<w:txbxContent>${para("Box")}</w:txbxContent>`;
  const text = toText(
    "<w:p><w:r><w:t>Before</w:t></w:r><w:r><mc:AlternateContent>" +
      `<mc:Choice Requires="wps">${box}</mc:Choice><mc:Fallback>${box}</mc:Fallback>` +
      "</mc:AlternateContent></w:r><w:r><w:t> after</w:t></w:r></w:p>"
  );
  assert.deepEqual(text.split("\n\n").sort(), ["Before after", "Box"]);
});

test("field codes are left out but their visible text is kept", () => {
  assert.equal(
    toText("<w:p><w:r><w:instrText>PAGEREF x</w:instrText></w:r><w:r><w:t>7</w:t></w:r></w:p>"),
    "7"
  );
});

// ---------- opening .docx files ----------

test("opens a compressed .docx", async () => {
  const bytes = makeZip({ "[Content_Types].xml": "<x/>", "word/document.xml": body(para("Café — hello")) });
  assert.equal(await read("Essay.DOCX", bytes), "Café — hello");
});

test("opens an uncompressed .docx that has a zip comment", async () => {
  const bytes = makeZip({ "word/document.xml": body(para("Stored")) }, { compress: false, comment: "a comment" });
  assert.equal(await read("a.docx", bytes), "Stored");
});

test("finds the main text when it has a different file name", async () => {
  const rels =
    '<Relationships><Relationship Id="r2" Target="docProps/app.xml" Type="http://x/extended-properties"/>' +
    '<Relationship Id="r1" Type="http://x/officeDocument" Target="/word/document2.xml"/></Relationships>';
  const bytes = makeZip({ "_rels/.rels": rels, "word/document2.xml": body(para("Found")) });
  assert.equal(await read("a.docx", bytes), "Found");
});

// ---------- plain text files ----------

test("reads text files and evens out Windows line endings", async () => {
  assert.equal(await read("a.txt", utf8("One\r\nTwo\rThree")), "One\nTwo\nThree");
  assert.equal(await read("a.md", utf8("# Title")), "# Title");
});

test("reads the text encodings Windows Notepad saves", async () => {
  const cases = [
    [0xef, 0xbb, 0xbf, 0x63, 0xc3, 0xa9], // UTF-8 with a marker
    [0xff, 0xfe, 0x63, 0x00, 0xe9, 0x00], // UTF-16 LE
    [0xfe, 0xff, 0x00, 0x63, 0x00, 0xe9], // UTF-16 BE
    [0x63, 0xe9], // ANSI (Windows-1252)
  ];
  for (const bytes of cases) assert.equal(await read("a.txt", new Uint8Array(bytes)), "cé");
});

// ---------- PDFs ----------

// A piece of text on a PDF page. y is measured up from the bottom, as in a real PDF.
const piece = (str, x, y, { width = str.length * 6, height = 12, eol = false } = {}) => ({ str, x, y, width, height, hasEOL: eol });
// A whole line as one piece, which is how most PDF makers write it.
const line = (str, y, options = {}) => piece(str, options.x ?? 72, y, { eol: true, ...options });
const pdfText = (...pages) => DocReader.pdfPagesToText(pages);
const FULL = 400;

test("joins lines that wrap into one paragraph, and starts a new one after a gap", () => {
  assert.equal(
    pdfText([
      line("The first paragraph starts here and", 700, { width: FULL }),
      line("carries on to the next line.", 686),
      line("A second paragraph begins.", 658),
    ]),
    "The first paragraph starts here and carries on to the next line.\n\nA second paragraph begins."
  );
});

test("a short line that ends a sentence ends the paragraph, even with no gap", () => {
  assert.equal(
    pdfText([
      line("We walked to the station and waited for the", 700, { width: FULL }),
      line("train, which was late again.", 686),
      line("Then it rained.", 672),
    ]),
    "We walked to the station and waited for the train, which was late again.\n\nThen it rained."
  );
});

test("a full line that happens to end with a full stop doesn't end the paragraph", () => {
  assert.equal(
    pdfText([
      line("It was cold, so we went inside and sat by the fire with Dr.", 700, { width: FULL }),
      line("Patel to get warm.", 686),
    ]),
    "It was cold, so we went inside and sat by the fire with Dr. Patel to get warm."
  );
});

test("an indented first line starts a new paragraph", () => {
  assert.equal(
    pdfText([
      line("This is the last line of the first paragraph, which ends here.", 700, { width: FULL }),
      line("A new paragraph starts with an indent.", 686, { x: 108 }),
    ]),
    "This is the last line of the first paragraph, which ends here.\n\nA new paragraph starts with an indent."
  );
});

test("a word broken with a hyphen at the end of a line is joined back up", () => {
  assert.equal(pdfText([line("It is a well-", 700, { width: FULL }), line("known fact.", 686)]), "It is a well-known fact.");
});

test("pieces on the same line are joined, with a space only where there's a gap", () => {
  assert.equal(
    pdfText([
      piece("Hello", 72, 700, { width: 30 }),
      piece("world", 108, 700, { width: 30, eol: true }),
      piece("Hel", 72, 686, { width: 18 }),
      piece("lo", 90, 686, { width: 12 }),
      piece(" ", 102, 686, { width: 3 }),
      piece("again", 105, 686, { width: 30, eol: true }),
    ]),
    "Hello world Hello again"
  );
});

test("empty pieces that only mark the end of a line are handled", () => {
  assert.equal(
    pdfText([piece("One line here", 72, 700, { width: FULL }), piece("", 472, 700, { width: 0, eol: true }), line("and the next.", 686)]),
    "One line here and the next."
  );
});

test("page numbers are left out", () => {
  assert.equal(pdfText([line("Some text.", 700), line("2", 60)], [line("Page 3 of 5", 780), line("More text.", 700)]), "Some text.\n\nMore text.");
});

test("headers and footers that repeat on every page are left out", () => {
  const page = (n, body) => [
    line(`Sam Lee - History essay - ${n} December`, 780),
    line(body, 700),
    line(`file:///C:/essay.html ${n}/2`, 30),
  ];
  assert.equal(pdfText(page(1, "Page one text."), page(2, "Page two text.")), "Page one text.\n\nPage two text.");
});

test("a one-page PDF keeps its header", () => {
  assert.equal(pdfText([line("Sam Lee, History", 780), line("The essay.", 700)]), "Sam Lee, History\n\nThe essay.");
});

test("a paragraph that runs onto the next page is kept together", () => {
  assert.equal(
    pdfText([line("The story carries on and", 100, { width: FULL })], [line("finishes on the next page.", 700)]),
    "The story carries on and finishes on the next page."
  );
});

test("a new page that starts a new sentence starts a new paragraph", () => {
  assert.equal(pdfText([line("The end of page one.", 100)], [line("Page two starts fresh.", 700)]), "The end of page one.\n\nPage two starts fresh.");
});

test("bullet points become dashes, one item per line", () => {
  assert.equal(
    pdfText([line("Things to bring:", 700), line("• A pen", 686), line("• Some paper", 672)]),
    "Things to bring:\n\n- A pen\n- Some paper"
  );
});

test("a page with no text gives no text", () => {
  assert.equal(pdfText([], [piece("", 72, 700, { eol: true })]), "");
});

const readPdf = (bytes, loadPdf) => DocReader.readDocument("essay.pdf", bytes, inflate, loadPdf);

test("opens a PDF and reads its pages in order", async () => {
  const pages = [[line("Page one.", 700)], [line("Page two.", 700)]];
  assert.equal(await readPdf(utf8("%PDF-1.7 rest of file"), async () => pages), "Page one.\n\nPage two.");
});

for (const [name, bytes, loadPdf, message] of [
  ["a PDF that's only a scan or picture", utf8("%PDF-1.7"), async () => [[]], /scan|picture/],
  ["a PDF with a password", utf8("%PDF-1.7"), async () => { const e = new Error("x"); e.name = "PasswordException"; throw e; }, /password/],
  ["a damaged PDF", utf8("%PDF-1.7"), async () => { throw new Error("bad xref"); }, /damaged/],
  ["a file named .pdf that isn't one", utf8("hello"), async () => [[line("x", 700)]], /doesn't look like a PDF/],
  ["a PDF when the reader can't load", utf8("%PDF-1.7"), async () => { throw new DocReader.ReadError("PDFs can only be added on the website."); }, /website/],
]) {
  test(`explains the problem with ${name}`, async () => {
    await assert.rejects(readPdf(bytes, loadPdf), (error) => {
      assert.ok(error instanceof DocReader.ReadError, `unexpected error: ${error}`);
      assert.match(error.message, message);
      return true;
    });
  });
}

// ---------- files that can't be read ----------

for (const [name, fileName, bytes, message] of [
  ["an old Word file", "a.doc", utf8("x"), /\.docx/],
  ["another file type", "a.png", utf8("x"), /\.docx, \.pdf, \.txt or \.md/],
  ["a file with no extension", "essay", utf8("x"), /\.docx, \.pdf, \.txt or \.md/],
  ["a password-protected .docx", "a.docx", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), /password/],
  ["a damaged .docx", "a.docx", utf8("not a zip"), /damaged/],
  ["a cut-off .docx", "a.docx", makeZip({ "word/document.xml": body(para("x")) }).slice(0, 60), /damaged/],
  ["a zip that isn't a Word document", "a.docx", makeZip({ "other.txt": "x" }), /damaged/],
  ["a Word document with no text", "a.docx", makeZip({ "word/document.xml": body("<w:p/>") }), /no text/i],
  ["a blank text file", "a.txt", utf8(" \n "), /no text/i],
  ["a text file that isn't really text", "a.txt", new Uint8Array([0x41, 0, 1, 2]), /text file/],
]) {
  test(`explains the problem with ${name}`, async () => {
    await assert.rejects(read(fileName, bytes), (error) => {
      assert.ok(error instanceof DocReader.ReadError, `unexpected error: ${error}`);
      assert.match(error.message, message);
      return true;
    });
  });
}

test("a .docx with broken compressed data is reported as damaged", async () => {
  const bytes = makeZip({ "word/document.xml": body(para("Hello there")) });
  bytes.fill(0xff, 55, 75);
  await assert.rejects(read("a.docx", bytes), /damaged/);
});

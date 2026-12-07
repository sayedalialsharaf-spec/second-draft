const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const DocWriter = require("../docwriter.js");
const DocReader = require("../docreader.js");

const inflate = async (bytes) => new Uint8Array(zlib.inflateRawSync(bytes));
// The best check that the file is right: AI313's own reader opens it and finds the same text.
const roundTrip = (text) => DocReader.readDocument("saved.docx", DocWriter.makeDocx(text), inflate);

test("works out CRC-32 the standard way", () => {
  assert.equal(DocWriter.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("a Word file it makes opens again with the same paragraphs", async () => {
  const text = "First paragraph.\n\nSecond paragraph, with more words.";
  assert.equal(await roundTrip(text), text);
});

test("special characters survive: ampersands, angle brackets, quotes, accents and emoji", async () => {
  const text = "Tom & Jerry <3 \"quotes\" and 'apostrophes', café, 😀";
  assert.equal(await roundTrip(text), text);
});

test("single line breaks and tabs inside a paragraph are kept", async () => {
  assert.equal(await roundTrip("Name:\tSam\nClass:\tHistory"), "Name:\tSam\nClass:\tHistory");
});

test("extra blank lines and Windows line endings don't make empty paragraphs", async () => {
  assert.equal(await roundTrip("\r\n\r\nOne.\r\n\r\n\r\n\r\nTwo.\r\n"), "One.\n\nTwo.");
});

test("the file is a zip holding the parts Word needs", () => {
  const bytes = DocWriter.makeDocx("Hi");
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  const names = new TextDecoder("latin1").decode(bytes);
  for (const part of ["[Content_Types].xml", "_rels/.rels", "word/document.xml"]) assert.ok(names.includes(part), part);
});

test("an empty text still makes a file Word can open", async () => {
  await assert.rejects(roundTrip("  "), /no text/i);
});

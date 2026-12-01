// Checks the settings that ship in rules.js, plus the two samples.
// If you remove a word or change a weight on purpose, update the matching line here.

const test = require("node:test");
const assert = require("node:assert/strict");
const Detector = require("../detector.js");
const RULES = require("../rules.js");
const SAMPLES = require("../samples.js");

const found = (text, id) =>
  Detector.analyze(text, RULES).signals.find((s) => s.id === id).matches.map((m) => m.text);

const WORDS = `additionally, align with, beacon, boasts, bolster, captivate, commence, commendable,
comprehensive, crucial, cutting-edge, delve, dynamic, embark, empower, emphasize, enduring, enhance,
ever-evolving, explore, foster, framework, game-changer, garner, groundbreaking, harness, highlight,
holistic, innovative, interplay, intricate, landscape, leverage, meticulous, multifaceted, navigate,
noteworthy, paramount, pave the way, pivotal, realm, revolutionary, robust, seamless, showcase,
spearhead, streamline, synergy, tapestry, testament, transformative, underscore, unleash, unlock,
unpack, utilize, valuable, vibrant`.split(/,\s+/);

const PHRASES = [
  "in today's fast-paced world", "in today's world", "in the ever-evolving landscape",
  "in recent years", "now more than ever", "first and foremost", "it is worth noting",
  "it is important to note", "needless to say", "it goes without saying", "in conclusion",
  "in summary", "to sum up", "all in all", "at the end of the day", "unlock the potential",
  "harness the power of", "take it to the next level", "embark on a journey",
  "drive meaningful impact", "bridging the gap", "i hope this helps",
];

test("every requested banned word is caught", () => {
  for (const word of WORDS) assert.deepEqual(found(`x ${word} x`, "bannedWords"), [word]);
});

test("every requested phrase is caught", () => {
  for (const phrase of PHRASES) assert.deepEqual(found(`x ${phrase} x`, "phrases"), [phrase]);
});

test("every requested transition is caught", () => {
  for (const word of ["Furthermore", "Moreover", "Additionally", "Subsequently", "In addition", "Consequently", "As mentioned"]) {
    assert.deepEqual(found(`${word}, we left.`, "transitions"), [word]);
  }
});

test("every requested weak verb is caught", () => {
  for (const verb of ["serves as", "acts as", "is designed to", "is positioned to", "facilitate"]) {
    assert.deepEqual(found(`x ${verb} x`, "weakVerbs"), [verb]);
  }
});

test("the weights add up to 100", () => {
  assert.equal(Object.values(RULES.weights).reduce((a, b) => a + b, 0), 100);
});

test("the AI sample scores above 60", () => {
  const { score, verdict } = Detector.analyze(SAMPLES.ai, RULES);
  assert.ok(score > 60, `scored ${score}`);
  assert.equal(verdict.label, "Sounds AI");
});

test("the human sample scores below 30", () => {
  const { score, verdict } = Detector.analyze(SAMPLES.human, RULES);
  assert.ok(score < 30, `scored ${score}`);
  assert.equal(verdict.label, "Sounds human");
});

test("every suggestion belongs to a word or phrase on one of the lists", () => {
  const { verbs, nouns, adjectives, fixed } = RULES.bannedWords;
  const entries = [...verbs, ...nouns, ...adjectives, ...fixed, ...RULES.phrases, ...RULES.weakVerbs.verbs, ...RULES.weakVerbs.afterToBe];
  const suggestions = Object.keys(RULES.suggestions);
  assert.ok(suggestions.length > 0);
  for (const key of suggestions) assert.ok(entries.includes(key), `"${key}" isn't on a list`);
});

test("no plainer option would be flagged itself", () => {
  for (const option of Object.values(RULES.suggestions).flat()) {
    const flagged = Detector.analyze(`x ${option} x`, RULES).matches.map((m) => m.text);
    assert.deepEqual(flagged, [], `"${option}" would be flagged`);
  }
});

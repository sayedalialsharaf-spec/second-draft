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

test("the ten original weights are unchanged and add up to 100", () => {
  const original = {
    bannedWords: 25, phrases: 15, dashes: 10, burstiness: 15, transitions: 8,
    contrast: 7, ruleOfThree: 7, weakVerbs: 5, contractions: 4, boldBullets: 4,
  };
  for (const [id, weight] of Object.entries(original)) assert.equal(RULES.weights[id], weight, id);
  assert.equal(Object.values(original).reduce((a, b) => a + b, 0), 100);
});

test("the newer signals add extra points on top", () => {
  for (const id of ["formalWords", "patterns", "plainWords", "chatbotLeftovers"]) assert.ok(RULES.weights[id] > 0, id);
});

// ---------- signs from Wikipedia's "Signs of AI writing" ----------

test("chatbot leftovers from Wikipedia's list are caught", () => {
  for (const text of [
    "Certainly! Here it is.", "Of course! Here it is.", "As an AI language model, I can't.",
    "As of my last knowledge update, it was open.", "Would you like me to shorten it?",
    "Is there anything else I can help with?", "Here's a revised version.", "Dear [Hiring Manager's Name],",
    "Thanks, [Your Name]", "See example.org/a?utm_source=chatgpt.com today.",
  ]) {
    assert.ok(found(text, "chatbotLeftovers").length > 0, text);
  }
});

test("stock phrases from Wikipedia's list are caught", () => {
  for (const phrase of ["stands as", "set the stage for", "sets the stage for", "setting the stage for", "nestled", "despite these challenges"]) {
    assert.deepEqual(found(`x ${phrase} x`, "phrases"), [phrase]);
  }
});

test("phrases from chatbot advice are caught", () => {
  for (const phrase of ["consult with", "carefully consider", "here are a few", "it's important to keep in mind", "it's also a good idea",
    "it's always a good idea", "it is generally", "can vary", "may vary", "can be a good", "this can help", "it is recommended"]) {
    assert.deepEqual(found(`x ${phrase} x`, "phrases"), [phrase]);
  }
});

test("more overused words from Wikipedia's list are caught", () => {
  for (const word of ["intricacies", "deep dive"]) assert.deepEqual(found(`x ${word} x`, "bannedWords"), [word]);
});

test("curly quotes don't change the score, since Word adds them for you", () => {
  const straight = "I don't think it's \"fine\" yet, but we'll see what Sam's teacher says about it tomorrow.";
  const curly = straight.replace(/'/g, "’").replace(/"([^"]*)"/g, "“$1”");
  assert.equal(Detector.analyze(curly, RULES).score, Detector.analyze(straight, RULES).score);
});

test("everyday uses of Wikipedia's newest AI words aren't flagged", () => {
  const text = "It matters to me. The plan is practical, and she quietly made steady progress.";
  assert.deepEqual(Detector.analyze(text, RULES).matches.map((m) => m.text), []);
});

test("openers that AI tools overuse are caught", () => {
  for (const word of ["Overall", "Ultimately", "Nonetheless", "Nevertheless", "Notably", "Importantly", "Firstly", "Secondly", "Lastly", "Conversely", "In essence"]) {
    assert.deepEqual(found(`${word}, we left.`, "transitions"), [word]);
  }
});

test("ordinary openers that people use just as often aren't flagged", () => {
  for (const word of ["However", "Therefore", "Finally", "For example", "Similarly", "As a result"]) {
    assert.deepEqual(found(`${word}, we left.`, "transitions"), [], word);
  }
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

// ---------- realistic writing ----------

const AI_TEXTS = { ...require("./ai-texts.js"), ...require("./check-texts.js").ai };
const HUMAN_TEXTS = require("./check-texts.js").human;
const scoreOf = (text) => Detector.analyze(text, RULES).score;

for (const [name, text] of Object.entries(AI_TEXTS)) {
  test(`realistic AI writing doesn't pass as human: ${name}`, () => {
    assert.ok(scoreOf(text) >= 30, `scored ${scoreOf(text)}`);
  });
}

test("most realistic AI writing gets 'Sounds AI'", () => {
  const scores = Object.values(AI_TEXTS).map(scoreOf);
  const caught = scores.filter((score) => score >= 60).length;
  assert.ok(caught / scores.length >= 0.6, `only ${caught} of ${scores.length}: ${scores}`);
});

for (const [name, text] of Object.entries(HUMAN_TEXTS)) {
  test(`human writing still passes: ${name}`, () => {
    assert.ok(scoreOf(text) < 30, `scored ${scoreOf(text)}`);
  });
}

test("no plainer option is a formal AI-style word itself", () => {
  const strict = { ...RULES, tuning: { ...RULES.tuning, formalWords: { ...RULES.tuning.formalWords, startAt: 0, minCount: 1 } } };
  for (const option of Object.values(RULES.suggestions).flat()) {
    const flagged = Detector.analyze(`x ${option} x`, strict).matches.map((m) => m.text);
    assert.deepEqual(flagged, [], `"${option}" would be flagged`);
  }
});

test("no word is on both word lists", () => {
  const all = (lists) => Object.values(lists).flat();
  const banned = new Set(all(RULES.bannedWords));
  for (const word of all(RULES.formalWords || {})) assert.ok(!banned.has(word), `"${word}" is on both lists`);
});

test("every suggestion belongs to a word or phrase on one of the lists", () => {
  const { verbs, nouns, adjectives, fixed } = RULES.bannedWords;
  const entries = [...verbs, ...nouns, ...adjectives, ...fixed, ...Object.values(RULES.formalWords || {}).flat(), ...RULES.phrases, ...RULES.weakVerbs.verbs, ...RULES.weakVerbs.afterToBe];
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

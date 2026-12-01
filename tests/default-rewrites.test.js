// Checks the word lists that ship in rewrites.js, using the two samples.
// If you change a list on purpose, a test here may need updating to match.

const test = require("node:test");
const assert = require("node:assert/strict");
const Detector = require("../detector.js");
const Rewriter = require("../rewriter.js");
const RULES = require("../rules.js");
const REWRITES = require("../rewrites.js");
const SAMPLES = require("../samples.js");

const { humanize, paraphrase, grammar } = REWRITES;
const abbreviations = RULES.abbreviations;
const values = (lists) => lists.flatMap((list) => Object.values(list)).flat();
const keys = (lists) => lists.flatMap((list) => Object.keys(list));
const wordLists = (tool) => [tool.verbs, tool.nouns, tool.adjectives, tool.fixed];

const humanized = (text, options = {}) =>
  Rewriter.applyEdits(text, Rewriter.humanize(text, REWRITES, { abbreviations, ...options }));
const paraphrased = (text, options = {}) =>
  Rewriter.applyEdits(text, Rewriter.paraphrase(text, REWRITES, { abbreviations, strength: 3, ...options }));

test("no suggested wording would be flagged by the checker", () => {
  const lists = [...wordLists(humanize), ...wordLists(paraphrase), humanize.starts, paraphrase.starts, humanize.toBe];
  for (const wording of values(lists).filter(Boolean)) {
    const flagged = Detector.analyze(`X ${wording} x`, RULES).matches.map((m) => m.text);
    const asOpener = Detector.analyze(`${wording} x`, RULES).matches.map((m) => m.text);
    assert.deepEqual([...flagged, ...asOpener], [], `"${wording}" would be flagged`);
  }
});

test("nothing is replaced with itself", () => {
  for (const list of [...wordLists(humanize), ...wordLists(paraphrase)]) {
    for (const [entry, options] of Object.entries(list)) {
      assert.ok(options.length > 0, `"${entry}" has no options`);
      assert.ok(!options.includes(entry), `"${entry}" is offered as its own replacement`);
    }
  }
});

test("every irregular verb has its forms listed", () => {
  const irregular = `be begin break bring build buy catch choose come cut deal do draw drive eat fall feel find
    get give go grow have hear hold keep know lead leave let lose make mean meet pay put read run say see sell send
    set show speak spend stand take teach tell think understand win write occur permit refer prefer`.split(/\s+/);
  const verbs = [humanize.verbs, paraphrase.verbs];
  const used = [...values(verbs), ...keys(verbs), ...keys([humanize.toBe])].map((phrase) => phrase.split(" ")[0]);
  for (const verb of used) {
    if (irregular.includes(verb)) assert.ok(Object.hasOwn(grammar.irregular, verb), `"${verb}" needs its forms listed`);
  }
  for (const [verb, forms] of Object.entries(grammar.irregular)) assert.equal(forms.length, 4, verb);
});

test("every word in the grammar lists matches a real entry or option", () => {
  const entries = new Set(keys([...wordLists(humanize), ...wordLists(paraphrase)]));
  const options = new Set(values([...wordLists(humanize), ...wordLists(paraphrase)]));
  const forEntries = [
    ...grammar.alsoNouns, ...grammar.needsDeterminer, ...(grammar.notPassive || ["(missing list)"]),
    ...Object.keys(grammar.notBefore), ...Object.keys(grammar.onlyBefore), ...Object.keys(grammar.notNear),
  ];
  for (const word of forEntries) assert.ok(entries.has(word), `"${word}" isn't an entry`);
  const forOptions = [
    ...grammar.needsObject, ...grammar.shortAdjectives, ...grammar.ungradable,
    ...grammar.attributiveOnly, ...grammar.uncountable,
  ];
  for (const word of forOptions) assert.ok(options.has(word), `"${word}" isn't an option`);
  const known = new Set([...entries, ...keys([humanize.starts])]);
  for (const word of [...humanize.checkFirst, ...paraphrase.checkFirst]) assert.ok(known.has(word), `"${word}" isn't an entry`);
});

test("humanizing the AI sample lowers its score a lot and removes its dashes", () => {
  const after = humanized(SAMPLES.ai);
  const before = Detector.analyze(SAMPLES.ai, RULES).score;
  const score = Detector.analyze(after, RULES).score;
  assert.ok(score <= before - 30, `${before} to ${score}`);
  assert.doesNotMatch(after, /[—–]/);
});

test("the humanizer leaves the human sample alone", () => {
  assert.equal(humanized(SAMPLES.human), SAMPLES.human);
});

test("the humanizer has nothing more to change on a second pass", () => {
  const once = humanized(SAMPLES.ai);
  assert.equal(humanized(once), once);
});

test("both tools keep numbers, names and quotes", () => {
  const text =
    'In 2019, Dr. Amina Robust found that 42% of 1,250 students "leverage important tools" every day. ' +
    "Furthermore, Foster House spent $3.5 million on a crucial problem.";
  for (const result of [humanized(text, { contractions: true }), paraphrased(text)]) {
    for (const kept of ["2019", "Dr. Amina Robust", "42%", "1,250", '"leverage important tools"', "Foster House", "$3.5 million"]) {
      assert.ok(result.includes(kept), `lost ${kept}: ${result}`);
    }
  }
});

test("paraphrasing changes ordinary writing without making it sound more like AI", () => {
  const text =
    "Many students find it difficult to choose a topic. However, it often helps to buy a big notebook. " +
    "For example, I keep important ideas in one place. The bus was late because the road was icy.";
  const after = paraphrased(text);
  const edits = Rewriter.paraphrase(text, REWRITES, { abbreviations, strength: 3 });
  assert.ok(edits.length >= 8, `only ${edits.length} changes`);
  assert.notEqual(after, text);
  assert.ok(Detector.analyze(after, RULES).score <= Detector.analyze(text, RULES).score);
});

test("words are left alone when they have a different meaning", () => {
  for (const text of ["She is fostering two young children.", "He unlocked the front door.", "We visited a foster home."]) {
    assert.equal(humanized(text), text);
  }
  assert.ok(!paraphrased("They were shown a map.").includes("revealed"));
});

test("'pave the way' still makes sense when people are doing it", () => {
  assert.doesNotMatch(humanized("We can pave the way for change."), /lead to/);
});

test("the paraphraser finds several changes in casual writing", () => {
  const edits = Rewriter.paraphrase(SAMPLES.human, REWRITES, { abbreviations, strength: 3 });
  assert.ok(edits.length >= 6, `only ${edits.length}`);
});

test("the paraphraser finds plenty to change in the AI sample", () => {
  const edits = Rewriter.paraphrase(SAMPLES.ai, REWRITES, { abbreviations, strength: 3 });
  assert.ok(edits.length >= 20, `only ${edits.length}`);
});

test("'it is important to' keeps its wording when paraphrasing", () => {
  assert.equal(paraphrased("It is important to sleep."), "It is important to sleep.");
});

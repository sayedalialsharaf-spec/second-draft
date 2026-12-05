const test = require("node:test");
const assert = require("node:assert/strict");
const Detector = require("../detector.js");
const makeRules = require("./fixture-rules.js");

// ---------- helpers ----------

const filler = (count) => Array(count).fill("word").join(" ");
// A sentence with exactly `count` words.
const sentence = (count) => "Word" + " word".repeat(count - 1) + ".";

function signal(text, id, rules = makeRules()) {
  return Detector.analyze(text, rules).signals.find((s) => s.id === id);
}
const found = (text, id) => signal(text, id).matches.map((m) => m.text);

// ---------- counting words ----------

test("counts contractions and hyphenated words as one word", () => {
  assert.equal(Detector.countWords("Don't over-think it, it’s 3.5 km."), 6);
});

test("counts zero words in blank text", () => {
  assert.equal(Detector.countWords("  \n "), 0);
});

test("counts words in other alphabets", () => {
  assert.equal(Detector.countWords("café مرحبا мир"), 3);
});

// ---------- ignoring quotes and code ----------

test("masking keeps the text the same length so highlights line up", () => {
  const text = 'A "quoted bit" and `code` here.\n```\nlet x;\n```\nEnd.';
  assert.equal(Detector.maskIgnored(text).length, text.length);
});

for (const [name, text] of [
  ["straight double quotes", 'She wrote "we delve deeper" today.'],
  ["curly double quotes", "She wrote “we delve deeper” today."],
  ["straight single quotes", "She wrote 'we delve deeper' today."],
  ["curly single quotes", "She wrote ‘we don’t delve deeper’ today."],
  ["a quote across a line wrap", 'She wrote "we delve\ndeeper" today.'],
  ["a fenced code block", "Before\n```js\ndelve();\n```\nAfter"],
  ["inline code", "Run `delve` now."],
]) {
  test(`ignores text inside ${name}`, () => {
    assert.deepEqual(found(text, "bannedWords"), []);
  });
}

test("apostrophes don't start a quote", () => {
  assert.deepEqual(found("The students' plan won't delve into the dogs' lives.", "bannedWords"), ["plan", "delve"]);
});

test("decade and slang apostrophes don't start a quote", () => {
  assert.deepEqual(found("In the '90s we delve into the kids' games.", "bannedWords"), ["delve"]);
  assert.deepEqual(found("I left 'cause we delve into the kids' games.", "bannedWords"), ["delve"]);
});

test("an unclosed quote mark doesn't hide the text after it", () => {
  assert.deepEqual(found('He said "hello.\nWe delve here. "Bye" he said.', "bannedWords"), ["delve"]);
});

test("inch marks don't hide the text between them", () => {
  assert.deepEqual(found('A 5" pipe lets us delve past a 6" pipe.', "bannedWords"), ["delve"]);
});

test("a phrase can't match across an ignored quote", () => {
  assert.deepEqual(found('We came in "so to speak" conclusion mode.', "phrases"), []);
});

test("ignored words don't count towards density", () => {
  const result = Detector.analyze(`${filler(50)} "${filler(30)}"`, makeRules());
  assert.equal(result.totalWords, 80);
  assert.equal(result.scoredWords, 50);
});

// ---------- splitting sentences ----------

const sentences = (text) => Detector.splitSentences(text, ["dr", "e.g"]).map((s) => s.text);

test("splits on full stops, question marks and exclamation marks", () => {
  assert.deepEqual(sentences("I ran. Did you? Yes!"), ["I ran.", "Did you?", "Yes!"]);
});

test("abbreviations, initials and decimals don't end a sentence", () => {
  assert.deepEqual(sentences("Dr. J. Smith ran 3.5 km, e.g. on Monday. Then he slept."), [
    "Dr. J. Smith ran 3.5 km, e.g. on Monday.",
    "Then he slept.",
  ]);
});

test("a new line starts a sentence unless it carries on in lower case", () => {
  assert.deepEqual(sentences("My title\nThis line wraps\nonto the next."), ["My title", "This line wraps\nonto the next."]);
});

test("list markers aren't part of the sentence", () => {
  assert.deepEqual(sentences("1. First thing.\n- Second thing."), ["First thing.", "Second thing."]);
});

test("a full stop inside a closing quote still ends the sentence", () => {
  const masked = Detector.maskIgnored('He said "I left." Then we ate.');
  assert.equal(Detector.splitSentences(masked, []).length, 2);
});

test("speech followed by a speech tag stays in one sentence", () => {
  const masked = Detector.maskIgnored('"Stop!" she said loudly.');
  assert.equal(Detector.splitSentences(masked, []).length, 1);
});

// ---------- 1. banned words ----------

test("matches verb forms", () => {
  assert.deepEqual(
    found("Delve delves delved delving leveraged unleashes carries carried planned planning", "bannedWords"),
    ["Delve", "delves", "delved", "delving", "leveraged", "unleashes", "carries", "carried", "planned", "planning"]
  );
});

test("matches British -ise spellings", () => {
  assert.deepEqual(found("utilise utilised utilising utilizes", "bannedWords"), ["utilise", "utilised", "utilising", "utilizes"]);
});

test("changes the first word of a multi-word verb", () => {
  assert.deepEqual(found("It aligns with ours and was aligned  with theirs.", "bannedWords"), ["aligns with", "aligned  with"]);
});

test("matches noun plurals and adverbs", () => {
  assert.deepEqual(
    found("tapestries landscapes game changers seamlessly holistically valuably", "bannedWords"),
    ["tapestries", "landscapes", "game changers", "seamlessly", "holistically", "valuably"]
  );
});

test("doesn't match unrelated words that share letters", () => {
  assert.deepEqual(found("Landscaping, fluid dynamics, planet, airplane and carriage.", "bannedWords"), []);
});

test("a match records its place in the text and why it was flagged", () => {
  const [match] = signal("We are delving in.", "bannedWords").matches;
  assert.equal(match.start, 7);
  assert.equal(match.end, 14);
  assert.match(match.reason, /delve/);
});

test("banned-word points scale with density", () => {
  // 2 in 100 words, full points at 4 per 100 = half of 10.
  assert.equal(signal(`delve delve ${filler(98)}`, "bannedWords").points, 5);
});

test("the same density scores the same in a longer text", () => {
  assert.equal(signal(`delve delve delve delve ${filler(196)}`, "bannedWords").points, 5);
});

test("points stop at the signal's maximum", () => {
  assert.equal(signal("delve ".repeat(100), "bannedWords").points, 10);
});

test("very short texts are scored as if they had 40 words", () => {
  // 1 match over 40 words = 2.5 per 100; 2.5 / 4 of 10 points = 6.25, shown as 6.3.
  assert.equal(signal("We delve.", "bannedWords").points, 6.3);
});

// ---------- 2. phrases ----------

test("matches phrases with either apostrophe, any capitals, and it's for it is", () => {
  assert.deepEqual(
    found("In today’s world, it's worth noting this. IN CONCLUSION, it is worth\nnoting.", "phrases"),
    ["In today’s world", "it's worth noting", "IN CONCLUSION", "it is worth\nnoting"]
  );
});

// ---------- 3. contrast tricks ----------

for (const [text, expected] of [
  ["We not only run but also swim.", "not only run but also"],
  ["We not only run, but we also swim.", "not only run, but we also"],
  ["It's not a job, it's a calling.", "It's not a job, it's"],
  ["This isn’t a job; it is a calling.", "This isn’t a job; it is"],
  ["They're not tools—they're partners.", "They're not tools—they're"],
  ["It was not just fast, but cheap.", "not just fast, but"],
]) {
  test(`flags the contrast in: ${text}`, () => {
    assert.deepEqual(found(text, "contrast"), [expected]);
  });
}

test("doesn't join a contrast across sentences", () => {
  assert.deepEqual(found("We not only run. They swim but also ski.", "contrast"), []);
});

test("counts one overlapping contrast once", () => {
  assert.equal(signal("It's not just a job, but a mission, it's a calling.", "contrast").matches.length, 1);
});

// ---------- 4. transitions ----------

test("flags transitions only at the start of a sentence", () => {
  assert.deepEqual(
    found("Furthermore, we ran. We furthermore swam. In addition, we ate.\n- Additionally, we slept.", "transitions"),
    ["Furthermore", "In addition", "Additionally"]
  );
});

// ---------- 5. dashes ----------

test("finds em and en dashes but not hyphens", () => {
  assert.deepEqual(found("One—two – three well-known - four", "dashes"), ["—", "–"]);
});

test("a single dash is a strong signal even in a long text", () => {
  assert.equal(signal(`${filler(1000)} — end`, "dashes").points, 6);
});

// ---------- 6. rule of three ----------

const THREES = "We like cats, dogs, and birds. We need time, hard work, and luck. Pick red, blue, or green.";

test("flags three-item lists when there are a lot of them", () => {
  assert.deepEqual(found(THREES, "ruleOfThree"), ["cats, dogs, and birds", "need time, hard work, and luck", "red, blue, or green"]);
});

test("doesn't flag just two three-item lists", () => {
  const result = signal("We like cats, dogs, and birds. Pick red, blue, or green.", "ruleOfThree");
  assert.equal(result.points, 0);
  assert.deepEqual(result.matches, []);
});

test("doesn't flag three-item lists spread thinly over a long text", () => {
  assert.equal(signal(`${THREES} ${filler(400)}`, "ruleOfThree").points, 0);
});

test("doesn't treat lists of four or more as threes", () => {
  assert.deepEqual(found("Buy eggs, milk, cheese, and bread. ".repeat(4), "ruleOfThree"), []);
});

// ---------- 7. weak verbs ----------

test("flags weak verbs and their forms", () => {
  assert.deepEqual(
    found("It serves as a hub, served as a base, was designed to last, and facilitates talks.", "weakVerbs"),
    ["serves as", "served as", "was designed to", "facilitates"]
  );
});

test("doesn't flag 'designed to' without a form of 'to be'", () => {
  assert.deepEqual(found("She designed to a tight budget.", "weakVerbs"), []);
});

// ---------- 8. burstiness ----------

test("standard deviation matches a hand-worked example", () => {
  assert.equal(Detector.standardDeviation([2, 4, 4, 4, 5, 5, 7, 9]), 2);
});

test("sentences of equal length get full burstiness points", () => {
  assert.equal(signal(Array(6).fill(sentence(8)).join(" "), "burstiness").points, 10);
});

test("varied sentence lengths get no burstiness points", () => {
  assert.equal(signal([2, 20, 3, 18, 2, 25].map(sentence).join(" "), "burstiness").points, 0);
});

test("burstiness points fall steadily between the two limits", () => {
  // Lengths 4 and 12 in equal numbers: standard deviation 4, halfway from 2 to 6.
  assert.equal(signal([4, 12, 4, 12, 4, 12].map(sentence).join(" "), "burstiness").points, 5);
});

test("too few sentences get no burstiness points", () => {
  assert.equal(signal(Array(4).fill(sentence(8)).join(" "), "burstiness").points, 0);
});

test("headings don't change the burstiness result", () => {
  const body = Array(6).fill(sentence(8)).join(" ");
  assert.equal(signal(`Short Title\n\n${body}`, "burstiness").points, 10);
});

// ---------- 9. contractions ----------

test("a long text with no contractions gets full contraction points", () => {
  assert.equal(signal(filler(100), "contractions").points, 10);
});

test("possessives don't count as contractions", () => {
  assert.equal(signal(`Sam's dog's ${filler(98)}`, "contractions").points, 10);
});

test("contraction points fall as contractions rise", () => {
  // 1 per 100 words, none left at 2 per 100 = half of 10.
  assert.equal(signal(`it’s ${filler(99)}`, "contractions").points, 5);
  assert.equal(signal(`don't we'll ${filler(98)}`, "contractions").points, 0);
});

test("short texts get no contraction points", () => {
  assert.equal(signal(filler(99), "contractions").points, 0);
});

// ---------- 10. bold-title bullets ----------

test("flags repeated title bullets in both styles", () => {
  const text = "- **Speed:** It is fast.\n* **Cost**: It is cheap.\n1. Easy Setup: It is quick.";
  assert.deepEqual(found(text, "boldBullets"), ["- **Speed:**", "* **Cost**:", "1. Easy Setup:"]);
});

test("flags bold titles that have no bullet", () => {
  assert.equal(signal("**A:** one\n**B:** two\n**C:** three", "boldBullets").matches.length, 3);
});

test("doesn't flag two title bullets, or times in a list", () => {
  assert.equal(signal("- Speed: fast\n- Cost: cheap", "boldBullets").points, 0);
  assert.deepEqual(found("- At 10:30 we ate\n- At 11:30 we ran\n- At 12:30 we slept", "boldBullets"), []);
});

// ---------- 11. formal AI-style words ----------

test("flags formal words in every form when there are enough of them", () => {
  assert.deepEqual(
    found("It resonated. Her insights were significantly better amid the noise.", "formalWords"),
    ["resonated", "insights", "significantly", "amid"]
  );
});

test("a formal word now and then isn't flagged", () => {
  // 2 in 200 words is 1 per 100, which is where points start.
  const result = signal(`Significant insight ${filler(198)}`, "formalWords");
  assert.equal(result.points, 0);
  assert.deepEqual(result.matches, []);
});

test("a formal word that keeps coming up counts once, since it's probably the topic", () => {
  const text = `Insight, insights and more insight. ${filler(95)}`;
  assert.equal(signal(text, "formalWords").points, 0);
  // Still highlighted when other formal words push the text over the line.
  const busy = `Insight, insights, significant, amid. ${filler(96)}`;
  assert.equal(signal(busy, "formalWords").points, 5);
  assert.equal(signal(busy, "formalWords").matches.length, 4);
});

test("a single formal word isn't flagged, even in a short text", () => {
  assert.deepEqual(found("A significant day.", "formalWords"), []);
});

test("formal word points rise steadily between the two limits", () => {
  // 3 per 100 words is halfway from 1 to 5.
  assert.equal(signal(`Significant insight amid ${filler(97)}`, "formalWords").points, 5);
  // 4 different ones in 80 words is 5 per 100.
  assert.equal(signal(`Significant insight amid resonated ${filler(76)}`, "formalWords").points, 10);
});

// ---------- 12. AI sentence patterns ----------

for (const [text, expected] of [
  ["It saves time, making work easier.", "making"],
  ["It saves time, thereby allowing us to rest.", "thereby allowing"],
  ["It is important to sleep.", "It is important to"],
  ["It’s also important that we sleep.", "It’s also important that"],
  ["We saw the importance of sleep.", "the importance of"],
  ["It gave me a strong sense of pride.", "a strong sense of"],
  ["Sleep plays a vital role here.", "plays a vital role"],
  ["Sleep has played a major role here.", "played a major role"],
  ["There are several reasons.", "There are several"],
]) {
  test(`flags the pattern in: ${text}`, () => assert.deepEqual(found(text, "patterns"), [expected]));
}

for (const text of [
  "She is making dinner.",
  "Baking, making and eating bread is fun.",
  "It is important work.",
  "The importance was clear.",
  "The prices range from low to high.",
  "He plays a lead role in the film.",
  "There are seven reasons.",
  "Our shop is big, making.",
]) {
  test(`doesn't flag a pattern in: ${text}`, () => assert.deepEqual(found(text, "patterns"), []));
}

test("a pattern can't run across two sentences", () => {
  assert.deepEqual(found("What is it? It is important. To sleep is good.", "patterns"), []);
});

test("an empty pattern list doesn't match anything", () => {
  const rules = makeRules();
  for (const name of Object.keys(rules.patterns)) rules.patterns[name] = [];
  assert.deepEqual(signal("It is important to sleep, making a range of  plans. There are several.", "patterns", rules).matches, []);
});

// ---------- 13. few everyday words ----------

test("a long text with no everyday words gets full points and a tip", () => {
  const result = signal(filler(120), "plainWords");
  assert.equal(result.points, 10);
  assert.notEqual(result.tip, "");
  assert.equal(result.measured, true);
});

test("points fall as everyday words rise", () => {
  // 1 per 100 words is halfway from 2 to 0.
  assert.equal(signal(`Just really ${filler(198)}`, "plainWords").points, 5);
  assert.equal(signal(`Just really just really ${filler(196)}`, "plainWords").points, 0);
});

test("everyday words aren't checked in a short text", () => {
  const result = signal(filler(119), "plainWords");
  assert.equal(result.points, 0);
  assert.equal(result.measured, false);
});

test("with no everyday words listed, nothing is measured", () => {
  const rules = makeRules();
  rules.everydayWords = [];
  assert.equal(signal(filler(150), "plainWords", rules).points, 0);
  assert.equal(signal(filler(150), "plainWords", rules).measured, false);
});

// ---------- 14. chatbot leftovers ----------

test("flags things a chatbot says to the person using it", () => {
  assert.deepEqual(found("Certainly! Here it is. As an AI language model, I can't.", "chatbotLeftovers"), [
    "Certainly!",
    "As an AI language model",
  ]);
});

test("doesn't flag the same words used normally", () => {
  assert.deepEqual(found("Certainly, we left. I study how an AI model works.", "chatbotLeftovers"), []);
});

test("flags placeholders left to fill in, but not citations or notes", () => {
  assert.deepEqual(found("Sincerely, [Your Name] from [Company Name]. See [1] and [sic].", "chatbotLeftovers"), [
    "[Your Name]",
    "[Company Name]",
  ]);
});

test("flags markdown: headings, bold and dividing lines", () => {
  const text = "## The plan\nWe like **this part** a lot.\n---\nThe end.";
  assert.deepEqual(found(text, "chatbotLeftovers"), ["## The plan", "**this part**", "---"]);
});

test("doesn't flag single asterisks, sums or a hyphen", () => {
  assert.deepEqual(found("Use *care*. 5 * 3 = 15. A well-known - and odd - fact.", "chatbotLeftovers"), []);
});

test("flags emoji at the start of a heading or list item", () => {
  assert.deepEqual(found("- ✅ Fast to set up\n- 🚀 Cheap to run", "chatbotLeftovers"), ["✅", "🚀"]);
});

test("flags tracking codes a chatbot adds to links", () => {
  assert.deepEqual(found("See https://example.org/page?utm_source=chatgpt.com for more.", "chatbotLeftovers"), [
    "utm_source=chatgpt.com",
  ]);
});

test("one leftover earns a good share of the points, even in a long text", () => {
  assert.equal(signal(`Certainly! ${filler(300)}`, "chatbotLeftovers").points, 6);
});

test("markdown inside a code block is ignored", () => {
  assert.deepEqual(found("Before\n```\n## Not a heading\n```\nAfter", "chatbotLeftovers"), []);
});

// ---------- sentences to fix first ----------

const spotsIn = (text, limit) => {
  const rules = makeRules();
  const { matches } = Detector.analyze(text, rules);
  return Detector.hotSpots(text, matches, rules.abbreviations, limit).map((s) => [s.text, s.count]);
};

test("finds the sentences with the most highlights, busiest first", () => {
  const text = "We delve into the tapestry. It is fine. Additionally, we leverage a seamless landscape.";
  // "Additionally" counts twice: it's a banned word and a transition.
  assert.deepEqual(spotsIn(text), [
    ["Additionally, we leverage a seamless landscape.", 5],
    ["We delve into the tapestry.", 2],
  ]);
});

test("a sentence with only one highlight isn't listed", () => {
  assert.deepEqual(spotsIn("We delve here. It is fine."), []);
});

test("lists three sentences unless told otherwise, in reading order when they tie", () => {
  const text = "We delve, a tapestry. I delve, a tapestry. You delve, a tapestry. They delve, a tapestry.";
  assert.deepEqual(spotsIn(text).map(([t]) => t), ["We delve, a tapestry.", "I delve, a tapestry.", "You delve, a tapestry."]);
  assert.equal(spotsIn(text, 1).length, 1);
});

test("each listed sentence knows where it is and its first highlight", () => {
  const text = "It is fine. We delve into the tapestry.";
  const rules = makeRules();
  const { matches } = Detector.analyze(text, rules);
  const [spot] = Detector.hotSpots(text, matches, rules.abbreviations);
  assert.equal(text.slice(spot.start, spot.end), "We delve into the tapestry.");
  assert.equal(spot.first.text, "delve");
});

// ---------- writing stats ----------

test("counts sentences and works out the average sentence length", () => {
  const stats = Detector.stats("I like it. You like it too.", []);
  assert.equal(stats.words, 7);
  assert.equal(stats.sentences, 2);
  assert.equal(stats.averageSentence, 3.5);
});

test("counts syllables close enough for a reading level", () => {
  assert.deepEqual(["the", "cat", "reading", "table", "make", "beautiful", "education"].map(Detector.syllables), [1, 1, 2, 2, 1, 3, 4]);
});

test("short plain sentences have a low reading level, and it never goes below 1", () => {
  assert.equal(Detector.stats("The cat sat on the mat. The dog ran to the van.", []).grade, 1);
});

test("long formal sentences have a high reading level", () => {
  const text =
    "Organizational transformation necessitates comprehensive evaluation of institutional capabilities, " +
    "particularly regarding technological infrastructure and administrative responsibilities.";
  assert.ok(Detector.stats(text, []).grade >= 16, `grade ${Detector.stats(text, []).grade}`);
});

test("quoted text isn't counted, and an empty text has no reading level", () => {
  assert.equal(Detector.stats('She said "this is a long quoted sentence here." We left.', []).words, 4);
  assert.equal(Detector.stats("   ", []).grade, null);
});

// ---------- total score and verdict ----------

test("the total is the rounded sum of the signal points", () => {
  // 1 dash in 100 words: floor of 6. No contractions in 100+ words: 10. Nothing else.
  assert.equal(Detector.analyze(`${filler(100)} —`, makeRules()).score, 16);
});

test("the total can't go above 100", () => {
  const rules = makeRules();
  rules.weights.bannedWords = 90;
  rules.weights.dashes = 90;
  assert.equal(Detector.analyze("delve — ".repeat(50), rules).score, 100);
});

test("a weight of 0 switches a signal off", () => {
  const rules = makeRules();
  rules.weights.dashes = 0;
  assert.equal(signal("One — two", "dashes", rules).points, 0);
  assert.deepEqual(signal("One — two", "dashes", rules).matches, []);
});

for (const [score, label] of [
  [0, "Sounds human"], [29, "Sounds human"],
  [30, "A few tells"], [59, "A few tells"],
  [60, "Sounds AI"], [100, "Sounds AI"],
]) {
  test(`a score of ${score} gets "${label}"`, () => {
    assert.equal(Detector.verdictFor(score, makeRules().verdicts).label, label);
  });
}

test("39 words is too short to judge and 40 is not", () => {
  assert.equal(Detector.analyze(filler(39), makeRules()).tooShort, true);
  assert.equal(Detector.analyze(filler(40), makeRules()).tooShort, false);
});

test("empty and fully quoted texts score 0", () => {
  assert.equal(Detector.analyze("", makeRules()).score, 0);
  assert.equal(Detector.analyze('"We delve — always."', makeRules()).score, 0);
});

test("analyzing doesn't change the rules", () => {
  const rules = makeRules();
  Detector.analyze("We delve — always.", rules);
  assert.deepEqual(rules, makeRules());
});

// ---------- highlight segments ----------

test("segments join back into the original text", () => {
  const text = "Additionally, we not only delve but also plan — daily.";
  const { matches } = Detector.analyze(text, makeRules());
  assert.equal(Detector.buildSegments(text, matches).map((s) => s.text).join(""), text);
});

test("overlapping matches share a segment with the shortest first", () => {
  const text = "We not only delve but also run.";
  const { matches } = Detector.analyze(text, makeRules());
  const segment = Detector.buildSegments(text, matches).find((s) => s.text === "delve");
  assert.deepEqual(segment.matches.map((m) => m.category), ["bannedWords", "contrast"]);
});

test("text with no matches is one plain segment", () => {
  assert.deepEqual(Detector.buildSegments("Hello.", []), [{ text: "Hello.", matches: [] }]);
});

// ---------- regressions ----------

test("initials with dots don't end a sentence", () => {
  assert.deepEqual(sentences("We sailed on H.M.S. Beagle. It was cold."), ["We sailed on H.M.S. Beagle.", "It was cold."]);
});

test("a three-item highlight doesn't end on a small word like 'the'", () => {
  const text = "We cut costs, raise sales, and unlock the door. ".repeat(3);
  assert.equal(found(text, "ruleOfThree")[0], "cut costs, raise sales, and unlock");
});

// ---------- plainer options and tips ----------

test("every form of a word offers the plainer options for its basic form", () => {
  const options = signal("We delve. She was delving.", "bannedWords").matches.map((m) => m.options);
  assert.deepEqual(options, [["dig", "look"], ["dig", "look"]]);
});

test("phrases and both kinds of weak verb can have plainer options", () => {
  assert.deepEqual(signal("In conclusion, we left.", "phrases").matches[0].options, ["so"]);
  assert.deepEqual(signal("It served as a base.", "weakVerbs").matches[0].options, ["is"]);
  assert.deepEqual(signal("It was designed to last.", "weakVerbs").matches[0].options, ["for"]);
});

test("a match with no plainer options has an empty list", () => {
  const rules = makeRules();
  rules.bannedWords.fixed.push("constructor");
  assert.deepEqual(signal("A seamless constructor.", "bannedWords", rules).matches.map((m) => m.options), [[], []]);
  assert.deepEqual(signal("One — two", "dashes").matches[0].options, []);
});

test("checking still works without a suggestions list", () => {
  const rules = makeRules();
  delete rules.suggestions;
  assert.deepEqual(signal("We delve.", "bannedWords", rules).matches[0].options, []);
});

test("signals with no highlights give a tip only when they add points", () => {
  assert.notEqual(signal(Array(6).fill(sentence(8)).join(" "), "burstiness").tip, "");
  assert.equal(signal([2, 20, 3, 18, 2, 25].map(sentence).join(" "), "burstiness").tip, "");
  assert.notEqual(signal(filler(100), "contractions").tip, "");
  assert.equal(signal(filler(99), "contractions").tip, "");
});

test("burstiness includes the sentence lengths for the chart, and other signals don't", () => {
  const text = [2, 20, 3, 18, 2, 25].map(sentence).join(" ");
  assert.deepEqual(signal(text, "burstiness").lengths, [2, 20, 3, 18, 2, 25]);
  assert.deepEqual(signal(sentence(4), "burstiness").lengths, []);
  assert.deepEqual(signal(text, "dashes").lengths, []);
});

// ---------- comparing two versions ----------

const equalSentences = (count) => Array(count).fill(sentence(8)).join(" ");

test("signals say whether the text was long enough to measure them", () => {
  assert.equal(signal(equalSentences(4), "burstiness").measured, false);
  assert.equal(signal(equalSentences(5), "burstiness").measured, true);
  assert.equal(signal(filler(99), "contractions").measured, false);
  assert.equal(signal(filler(100), "contractions").measured, true);
  assert.equal(signal("Hello.", "dashes").measured, true);
});

test("comparing leaves out a signal that could only be measured in one version", () => {
  const before = Detector.analyze(equalSentences(4), makeRules());
  const after = Detector.analyze(equalSentences(5), makeRules());
  assert.deepEqual([before.score, after.score], [0, 10]);
  assert.deepEqual(Detector.compare(before, after), { before: 0, after: 0, skipped: ["Similar sentence lengths"] });
});

test("comparing uses the normal scores when everything was measured in both", () => {
  const before = Detector.analyze(`${equalSentences(5)} One — two.`, makeRules());
  const after = Detector.analyze(equalSentences(5), makeRules());
  assert.deepEqual(Detector.compare(before, after), { before: before.score, after: after.score, skipped: [] });
});

test("comparing doesn't mention a skipped signal that added no points", () => {
  const before = Detector.analyze("Hello there.", makeRules());
  const after = Detector.analyze([2, 20, 3, 18, 2, 25].map(sentence).join(" "), makeRules());
  assert.deepEqual(Detector.compare(before, after).skipped, []);
});

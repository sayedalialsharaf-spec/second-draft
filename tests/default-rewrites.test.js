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
  // One formal word on its own isn't flagged, so count every one here.
  const strict = { ...RULES, tuning: { ...RULES.tuning, formalWords: { ...RULES.tuning.formalWords, startAt: 0, minCount: 1 } } };
  for (const wording of values(lists).filter(Boolean)) {
    const flagged = Detector.analyze(`X ${wording} x`, strict).matches.map((m) => m.text);
    const asOpener = Detector.analyze(`${wording} x`, strict).matches.map((m) => m.text);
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
    set show speak spend stand take teach tell think understand win write occur permit refer prefer become`.split(/\s+/);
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
    ...Object.keys(grammar.onlyNear), ...Object.keys(grammar.notAfter),
  ];
  for (const word of forEntries) assert.ok(entries.has(word), `"${word}" isn't an entry`);
  const forOptions = [
    ...grammar.needsObject, ...grammar.shortAdjectives, ...grammar.ungradable,
    ...grammar.attributiveOnly, ...grammar.uncountable, ...grammar.notAfterArticle, ...(grammar.countable || ["(missing list)"]),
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

// ---------- everyday wording for Paraphrase ----------

// One change per sentence, so the first option is the one used. Medium leaves contractions alone.
for (const [before, after] of [
  ["The food was very good.", "The food was excellent."],
  ["The test was very bad.", "The test was terrible."],
  ["It was a very big house.", "It was a huge house."],
  ["She lives in a very small town.", "She lives in a tiny town."],
  ["I was very tired after work.", "I was exhausted after work."],
  ["The book was very interesting.", "The book was fascinating."],
  ["He was very angry with me.", "He was furious with me."],
  ["They were very happy with it.", "They were delighted with it."],
  ["It was really cold outside.", "It was truly cold outside."],
  ["The kids played outside.", "The children played outside."],
  ["Each kid got a prize.", "Each child got a prize."],
  ["I decided to stay home.", "I chose to stay home."],
  ["She realized that it was late.", "She noticed that it was late."],
  ["It seems to work.", "It appears to work."],
  ["We talked to the teacher.", "We spoke to the teacher."],
  ["He came back late.", "He returned late."],
  ["We kept going until dark.", "We continued until dark."],
  ["My grades got better this year.", "My grades improved this year."],
  ["We kept putting off the visit.", "We kept postponing the visit."],
  ["The match took place in May.", "The match happened in May."],
  ["She said that it was fine.", "She stated that it was fine."],
  ["I found that it worked.", "I discovered that it worked."],
  ["Keep in mind that it closes early.", "Remember that it closes early."],
  ["I believe it will rain.", "I think it will rain."],
  ["I am happy to wait.", "I am pleased to wait."],
  ["She is afraid of dogs.", "She is scared of dogs."],
  ["I am certain that he left.", "I am sure that he left."],
  ["I left it at the shop.", "I left it at the store."],
  ["We watched a movie.", "We watched a film."],
  ["It is quite hard.", "It is fairly hard."],
  ["It was totally wrong.", "It was completely wrong."],
  ["Obviously, it failed.", "Clearly, it failed."],
  ["Suddenly the lights went out.", "All of a sudden the lights went out."],
  ["Nowadays most people have a phone.", "These days most people have a phone."],
  ["Call me right away.", "Call me immediately."],
  ["I could barely see.", "I could hardly see."],
  ["It costs a lot more.", "It costs a great deal more."],
  ["I waited a few minutes.", "I waited several minutes."],
  ["She is kind of shy.", "She is sort of shy."],
  ["We had bread as well as milk.", "We had bread along with milk."],
  ["In the end we won.", "Eventually we won."],
  ["Luckily, the car was fine.", "Fortunately, the car was fine."],
  ["Unfortunately, it rained.", "Sadly, it rained."],
  ["Actually, I was wrong.", "In fact, I was wrong."],
  ["First, open the box.", "To begin with, open the box."],
  ["We tried over and over again.", "We tried again and again."],
  ["It took an appropriate amount of time.", "It took a suitable amount of time."],
]) {
  test(`the paraphraser gets this right: ${before}`, () => assert.equal(paraphrased(before, { strength: 2 }), after));
}

for (const text of [
  "Good morning, everyone.",
  "I believe in you.",
  "Happy birthday to you.",
  "I'm afraid that we're closed.",
  "A certain person called.",
  "There is a chance of rain.",
  "Prices are subject to change.",
  "I am tired of waiting.",
  "It is nice to meet you.",
  "It is not quite ready.",
  "We shop online.",
  "They will film the scene.",
  "It seems like a good idea.",
  "We continue to grow.",
  "We decided on the red one.",
  "Once is chance, twice is luck.",
  "Two of the many days were wet.",
  "As many have said, it works.",
  "Many of them left.",
  "I was enjoying it.",
  "These books helped me relax.",
  "If it helps, I can stay.",
  "The final product was good.",
  "They share common themes.",
]) {
  test(`the paraphraser leaves this alone: ${text}`, () => assert.equal(paraphrased(text, { strength: 2 }), text));
}

test("Strong paraphrasing also uses contractions, and Medium doesn't", () => {
  assert.equal(paraphrased("We do not know where it is."), "We don't know where it is.");
  assert.equal(paraphrased("We do not know where it is.", { strength: 2 }), "We do not know where it is.");
});

test("the paraphraser changes plenty of ordinary writing at every strength", () => {
  const CHECK = require("./check-texts.js");
  for (const essay of Object.values(CHECK.human)) {
    const words = Detector.countWords(essay);
    const on = (strength) => Rewriter.paraphrase(essay, REWRITES, { abbreviations, strength }).filter((e) => e.choice >= 0).length;
    assert.ok((on(3) / words) * 100 >= 3, `only ${on(3)} changes at Strong: ${essay.slice(0, 40)}`);
    assert.ok(on(2) >= 3, `only ${on(2)} changes at Medium: ${essay.slice(0, 40)}`);
  }
  // On average, about 1 word in 20 changes at Strong.
  const rates = Object.values(CHECK.human).map(
    (essay) => (Rewriter.paraphrase(essay, REWRITES, { abbreviations, strength: 3 }).filter((e) => e.choice >= 0).length / Detector.countWords(essay)) * 100
  );
  const average = rates.reduce((a, b) => a + b, 0) / rates.length;
  assert.ok(average >= 4.5, `average ${average.toFixed(1)} changes per 100 words`);
});

test("'it is important to' keeps its wording when paraphrasing", () => {
  assert.equal(paraphrased("It is important to sleep.", { strength: 2 }), "It is important to sleep.");
});

// ---------- realistic AI-style writing ----------

const AI_TEXTS = require("./ai-texts.js");

for (const [name, text] of Object.entries(AI_TEXTS)) {
  const edits = () => Rewriter.humanize(text, REWRITES, { abbreviations }).filter((edit) => edit.choice >= 0);

  test(`the humanizer makes plenty of changes to the ${name}`, () => {
    const perHundred = (edits().length / Detector.countWords(text)) * 100;
    assert.ok(perHundred >= 6, `only ${perHundred.toFixed(1)} changes per 100 words`);
  });

  test(`the humanizer changes most sentences in the ${name}`, () => {
    const sentences = Detector.splitSentences(text, abbreviations).filter((s) => s.complete);
    const changed = sentences.filter((s) => edits().some((e) => e.start < s.end && e.end > s.start));
    assert.ok(changed.length / sentences.length >= 0.7, `only ${changed.length} of ${sentences.length}`);
  });

  test(`the humanizer keeps the numbers in the ${name}, and has nothing more to change on a second pass`, () => {
    const once = humanized(text);
    assert.deepEqual(once.match(/\d+/g), text.match(/\d+/g));
    assert.equal(humanized(once), once);
  });
}

test("humanizing doesn't swap one AI sentence ending for another", () => {
  const text = "The team merged the two parts of the model, resulting in better scores.";
  assert.doesNotMatch(humanized(text), /,\s+leading\b/);
});

test("humanizing never adds formal AI-style words or sentence patterns", () => {
  const CHECK = require("./check-texts.js");
  const texts = [SAMPLES.ai, SAMPLES.human, ...Object.values(AI_TEXTS), ...Object.values(CHECK.ai), ...Object.values(CHECK.human)];
  const strict = { ...RULES, tuning: { ...RULES.tuning, formalWords: { ...RULES.tuning.formalWords, startAt: 0, minCount: 1 } } };
  // Rewording a tell ("it is imperative that" to "it is important that") doesn't add one.
  const count = (t, category) => Detector.analyze(t, strict).matches.filter((m) => m.category === category).length;
  for (const text of texts) {
    for (const category of ["formalWords", "patterns"]) {
      const before = count(text, category);
      const after = count(humanized(text), category);
      assert.ok(after <= before, `${category} ${before} to ${after}: ${text.slice(0, 50)}`);
    }
  }
});

// ---------- words with more than one meaning ----------

for (const text of [
  "The results in Table 1 are clear.",
  "I have had the opportunity to work abroad.",
  "We met virtually.",
  "She gave an objective view.",
  "From the perspective of the teacher, it failed.",
  "The letter was addressed to me.",
  "He addressed the crowd.",
  "The company employed ten workers.",
  "The large amounts of data were lost.",
  "They established that it works.",
  "This represents a major company.",
  "I want to fulfill my dream.",
  "The key opened the door.",
  "She identifies as French.",
  "Essential oils smell nice.",
  "She has great potential.",
  "The challenge is to start.",
  "Many questions remain.",
  "We gained insight into the problem.",
  // "set" is the same in the past and present, so the right form of "lead" isn't clear.
  "This set the stage for change.",
]) {
  test(`the humanizer leaves this alone: ${text}`, () => assert.equal(humanized(text), text));
}

for (const [before, after] of [
  ["Smoking can result in illness.", "Smoking can lead to illness."],
  ["It is virtually impossible.", "It is almost impossible."],
  ["I had the opportunity to travel.", "I got to travel."],
  ["Their objectives are clear.", "Their goals are clear."],
  ["We must address the problem.", "We must deal with the problem."],
  ["The author employs humor.", "The author uses humor."],
  ["They use large amounts of data.", "They use a lot of data."],
  ["A number of the students left.", "Several of the students left."],
  ["A number of students left.", "Several students left."],
  ["The majority of the class left.", "Most of the class left."],
  ["It offers considerable flexibility.", "It offers a lot of flexibility."],
  ["It was a considerable cost.", "It was a big cost."],
  ["We made significant progress.", "We made real progress."],
  ["It is a significant cost.", "It is a big cost."],
  ["There are significant differences.", "There are big differences."],
  ["The results are significant.", "The results are important."],
  ["Costs are significantly higher.", "Costs are much higher."],
  ["Sales rose significantly.", "Sales rose greatly."],
  ["She has extensive experience.", "She has a lot of experience."],
  ["It has an extensive network.", "It has a broad network."],
  ["As a result, many individuals left.", "So, many people left."],
  ["As a result, we left.", "So we left."],
  ["Certainly! Here it is.", "Here it is."],
  ["It works. I hope this helps!", "It works."],
  ["It sets the stage for change.", "It leads to change."],
  ["The statue stands as a testament to their work.", "The statue is proof of their work."],
  ["The outcomes were good.", "The results were good."],
  ["It has implications for schools.", "It has consequences for schools."],
  ["We faced many challenges.", "We faced many problems."],
  ["They gave various reasons.", "They gave different reasons."],
  ["It has potential risks.", "It has possible risks."],
  ["The ongoing work is slow.", "The current work is slow."],
  ["The rules are complex.", "The rules are complicated."],
  ["It is particularly hard.", "It is especially hard."],
  ["It is increasingly common.", "It is more and more common."],
  ["The data reveal a gap.", "The data show a gap."],
  ["The essay reflects her views.", "The essay shows her views."],
  ["I reflected on the trip.", "I thought about the trip."],
  ["The story resonated with me.", "The story appealed to me."],
  ["We grappled with the task.", "We struggled with the task."],
  ["Sales surpassed our goal.", "Sales went beyond our goal."],
  ["She emerged as a leader.", "She became a leader."],
  ["It gave me a deeper understanding of maths.", "It gave me a better understanding of maths."],
  ["We made an informed decision.", "We made a good decision."],
]) {
  test(`the humanizer gets this right: ${before}`, () => assert.equal(humanized(before), after));
}

test("humanizing never raises the score when the two versions are compared fairly", () => {
  const paragraph =
    "Social media has become an integral part of modern life, shaping the way people communicate, learn, and form " +
    "relationships. While these platforms offer numerous benefits, they also present significant challenges that " +
    "cannot be overlooked. Understanding both sides of this issue is essential for developing a balanced perspective. " +
    "Ultimately, social media is a powerful tool that can be both beneficial and harmful depending on how it is used.";
  for (const text of [paragraph, SAMPLES.ai, SAMPLES.human, ...Object.values(AI_TEXTS)]) {
    const fair = Detector.compare(Detector.analyze(text, RULES), Detector.analyze(humanized(text), RULES));
    assert.ok(fair.after <= fair.before, `${fair.before} to ${fair.after}: ${text.slice(0, 50)}`);
  }
});

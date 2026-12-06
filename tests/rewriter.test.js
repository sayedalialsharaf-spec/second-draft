const test = require("node:test");
const assert = require("node:assert/strict");
const Rewriter = require("../rewriter.js");
const makeRewrites = require("./fixture-rewrites.js");

// ---------- helpers ----------

const humanizeEdits = (text, options = {}) => Rewriter.humanize(text, makeRewrites(), options);
const humanize = (text, options) => Rewriter.applyEdits(text, humanizeEdits(text, options));

// Every paraphrase edit on, using its first option, so the result doesn't depend on strength.
// Contractions, which only Strong adds, have their own test.
const paraphraseEdits = (text) =>
  Rewriter.paraphrase(text, makeRewrites(), { strength: 3 })
    .filter((edit) => edit.kind !== "contractions")
    .map((edit) => ({ ...edit, choice: 0 }));

test("only Strong paraphrasing adds contractions", () => {
  const kinds = (strength) => Rewriter.paraphrase("We do not know.", makeRewrites(), { strength }).map((e) => e.kind);
  assert.ok(kinds(3).includes("contractions"));
  assert.ok(!kinds(2).includes("contractions"));
  assert.ok(!kinds(1).includes("contractions"));
});
const paraphrase = (text) => Rewriter.applyEdits(text, paraphraseEdits(text));

function table(name, run, cases) {
  for (const [before, after] of cases) {
    test(`${name}: ${before}`, () => assert.equal(run(before), after));
  }
}
const unchanged = (texts) => texts.map((text) => [text, text]);

// ---------- chatbot leftovers ----------

table("removes markdown copied from a chatbot", humanize, [
  ["## The plan\nWe **really** like it.\n---\nThe end.", "The plan\nWe really like it.\nThe end."],
  ["- **Speed:** it is fast.", "- Speed: it is fast."],
]);

table("leaves other asterisks and hyphens alone", humanize, unchanged([
  "Use *care* here.",
  "Then 5 * 3 = 15.",
  "A well-known - and odd - fact.",
]));

test("removing bold counts as one change, with both pairs of asterisks", () => {
  const edits = humanizeEdits("We **really** like it.").filter((e) => e.kind === "leftovers");
  assert.equal(edits.length, 2);
  assert.equal(new Set(edits.map((e) => e.group)).size, 1);
});

// ---------- verbs ----------

table("verb forms carry over", humanize, [
  ["We leverage data. She leverages it. They leveraged it. I am leveraging it.", "We use data. She uses it. They used it. I am using it."],
  ["Leveraging data helps.", "Using data helps."],
  ["We utilised it.", "We used it."],
  ["It captivated us.", "It gripped us."],
  ["The city boasts a park.", "The city has a park."],
  ["This aligns with my goals.", "This matches my goals."],
  ["We harnessed the power of wind.", "We used wind."],
]);

table("irregular past forms fit the sentence", humanize, [
  ["The report highlighted the need.", "The report showed the need."],
  ["The need was clearly highlighted.", "The need was clearly shown."],
  ["She has highlighted the need.", "She has shown the need."],
  ["The results highlighted in Table 1 matter.", "The results shown in Table 1 matter."],
  // It could be either form here, so it uses the option where both are the same.
  ["Sam highlighted several needs.", "Sam pointed out several needs."],
]);

table("nouns and adjectives that look like verbs are left alone", humanize, unchanged([
  "It was the highlight of my trip.",
  "My highlights are here.",
  "They have leverage over us.",
  "It was a leveraged buyout.",
  "Read the highlighted text.",
]));

table("verbs are left alone when the replacement wouldn't fit", humanize, unchanged([
  "Our goals are aligned with yours.",
  "We explore, create, and share.",
  "He boasts about it.",
]));

test("a two-part verb isn't offered before a pronoun", () => {
  // "Please point out it" would be wrong.
  assert.deepEqual(humanizeEdits("Please highlight it.")[0].options.map((o) => o.text), ["show"]);
});

// ---------- adjectives, nouns and fixed phrases ----------

table("a and an are corrected", humanize, [
  ["This is an innovative idea.", "This is a new idea."],
  ["An innovative idea won.", "A new idea won."],
  ["It is a crucial step.", "It is an important step."],
  ["It is a valuable tool.", "It is a useful tool."],
  ["They are a dynamic team.", "They are an active team."],
]);

test("other options also get the right article", () => {
  assert.deepEqual(humanizeEdits("It is a crucial step.")[0].options.map((o) => o.text), ["an important", "a key"]);
});

table("adjectives fit the words around them", humanize, [
  ["It is very robust.", "It is very strong."],
  ["It is more robust now.", "It is more robust now."],
  ["It is more crucial now.", "It is more important now."],
  ["A holistic plan works.", "A whole plan works."],
  ["The plan is holistic.", "The plan is holistic."],
  ["The dynamic between them changed.", "The dynamic between them changed."],
]);

table("nouns keep their number", humanize, [
  ["We saw two realms.", "We saw two areas."],
  ["It was a game changer.", "It was a big change."],
  ["Their synergy helped.", "Their teamwork helped."],
  ["It made a synergy.", "It made a synergy."],
]);

table("fixed phrases are swapped", humanize, [
  ["It works seamlessly.", "It works smoothly."],
  ["It is a testament to effort.", "It is proof of effort."],
  ["We have cutting edge tools.", "We have modern tools."],
  ["Due to the fact that it rained, we left.", "Because it rained, we left."],
]);

table("names, quotes and code are never changed", humanize, unchanged([
  "We met Robust Systems today.",
  'She said "we leverage robust data" today.',
  "Run `leverage` now.",
]));

test("words that are often meant literally start switched off", () => {
  const [edit] = humanizeEdits("We navigate problems.");
  assert.equal(edit.choice, -1);
  assert.deepEqual(edit.options.map((o) => o.text), ["handle"]);
  assert.equal(humanize("We navigate problems."), "We navigate problems.");
});

// ---------- sentence openers and filler ----------

table("formulaic openers are cut or replaced", humanize, [
  ["Furthermore, the plan works.", "The plan works."],
  ["Furthermore the plan works.", "The plan works."],
  ["We ran. Consequently, we left.", "We ran. So we left."],
  ["In addition to food, we had water.", "In addition to food, we had water."],
  ["We furthermore ran.", "We furthermore ran."],
]);

table("filler before 'that' is cut", humanize, [
  ["It is important to note that plans fail.", "Plans fail."],
  ["It's important to note that plans fail.", "Plans fail."],
  ["Still, it is important to note that plans fail.", "Still, plans fail."],
  ["Furthermore, it is important to note that robust plans work.", "Strong plans work."],
]);

test("the next word only gets a capital when it starts the sentence", () => {
  const text = "Furthermore, it is important to note that robust plans work.";
  const edits = Rewriter.withChoice(humanizeEdits(text), humanizeEdits(text)[0].id, -1);
  assert.equal(Rewriter.applyEdits(text, edits), "Furthermore, strong plans work.");
});

test("an opener before a quote is replaced, so the quote isn't changed", () => {
  assert.equal(humanize('Furthermore, "hello" is a word.'), 'Also, "hello" is a word.');
});

test("sign-off sentences are cut", () => {
  assert.equal(humanize("Thanks for reading. I hope this helps!"), "Thanks for reading.");
});

// ---------- weak verbs ----------

table("'serves as' becomes the right form of 'to be'", humanize, [
  ["It serves as a base.", "It is a base."],
  ["They often serve as guides.", "They often are guides."],
  ["It can serve as a base.", "It can be a base."],
  ["I serve as chair.", "I am chair."],
  ["It served as a base.", "It was a base."],
  ["The halls served as homes.", "The halls were homes."],
  ["It has served as a base.", "It has been a base."],
  ["Sleep plays a key role in learning.", "Sleep is a big part of learning."],
  ...unchanged(["It does not serve as a base.", "Lunch was served as usual.", "It works by serving as a base."]),
]);

table("'is designed to' becomes a direct verb", humanize, [
  ["The app is designed to help people.", "The app helps people."],
  ["The apps are designed to try new things.", "The apps try new things."],
  ["It is designed to facilitate learning.", "It supports learning."],
  ["It is designed to be easy.", "It is easy."],
  ...unchanged(["It was designed to last.", "It is designed to quickly help people."]),
]);

// ---------- dashes ----------

table("dashes become ordinary punctuation", humanize, [
  ["We ran home — wet and cold.", "We ran home, wet and cold."],
  ["We ran home—wet and cold.", "We ran home, wet and cold."],
  ["We ran home — it was late.", "We ran home. It was late."],
  ["He had one goal — to win.", "He had one goal: to win."],
  ["Sam — my friend — laughed.", "Sam, my friend, laughed."],
  ["From 2019–2023 we ran.", "From 2019-2023 we ran."],
  ["Take the Paris–London train.", "Take the Paris-London train."],
  ['He said — "hello" to me.', 'He said, "hello" to me.'],
  ["– First item", "– First item"],
]);

test("a pair of dashes is switched on and off together", () => {
  const text = "Sam — my friend — laughed.";
  const edits = humanizeEdits(text);
  assert.equal(Rewriter.applyEdits(text, Rewriter.withChoice(edits, edits[1].id, -1)), text);
});

// ---------- contrast tricks, contractions and long sentences ----------

table("'not only … but also' becomes 'and'", humanize, [
  ["Tools are not only changing classes but also helping teachers.", "Tools are changing classes and helping teachers."],
  ["It is not only cheap, but also fast.", "It is cheap and fast."],
  ["Not only does it work but also it lasts.", "Not only does it work but also it lasts."],
]);

test("contractions are only used when asked for", () => {
  assert.equal(humanize("We do not know."), "We do not know.");
});

table("contractions", (text) => humanize(text, { contractions: true }), [
  ["It is late and we do not know what it is.", "It's late and we don't know what it is."],
  ["I cannot go. I am tired.", "I can't go. I'm tired."],
  ["She is taller than I am now.", "She's taller than I am now."],
  ["It is not here.", "It isn't here."],
]);

table("long sentences are split before a new subject", humanize, [
  [
    "We walked all the way down to the old harbour, and they were waiting for us by the boats.",
    "We walked all the way down to the old harbour. They were waiting for us by the boats.",
  ],
  [
    "We walked all the way down to the old harbour, but they were waiting for us by the boats.",
    "We walked all the way down to the old harbour. But they were waiting for us by the boats.",
  ],
  ...unchanged([
    "We walked to the old harbour, and they were there.",
    "If we walked all the way down to the old harbour, and they were waiting there by the boats, we smiled.",
  ]),
]);

// ---------- paraphrasing ----------

table("paraphrasing swaps words in the right form", paraphrase, [
  ["He chose a big house.", "He picked a large house."],
  ["Easy wins often happen.", "Simple wins frequently occur."],
  ["It happened again.", "It occurred again."],
  ["For example, we left.", "For instance, we left."],
  ["Some argue that it works.", "Some claim that it works."],
  ["We need time.", "We require time."],
  ["The results improved.", "The outcomes improved."],
  ["We improve the plan.", "We boost the plan."],
  ["However, we left.", "Even so, we left."],
  ...unchanged(["Some argue with me.", "We need to go.", "The need grew.", "It may result in delays."]),
]);

table("paraphrasing moves a clause to the end", paraphrase, [
  ["Because the road was icy, the bus was late.", "The bus was late because the road was icy."],
  ["When the rain stops, I go home.", "I go home when the rain stops."],
  ["Because the problem was big, the bus was late.", "The bus was late because the issue was large."],
]);

table("paraphrasing moves a clause to the start", paraphrase, [
  ["The bus was late because the road was icy.", "Because the road was icy, the bus was late."],
  ["I stayed home because the road was icy.", "Because the road was icy, I stayed home."],
]);

table("clauses stay put when moving them could change the meaning", paraphrase, unchanged([
  "Because Sam was late, he missed lunch.",
  "Sam missed lunch because he was late.",
  "I asked if they knew the answer.",
  "The bus was not late because the road was icy.",
  "This is because the road was icy.",
  "The bus said that it was late because the road was icy.",
  "If the rain stops, then we go home.",
]));

test("a stronger setting switches on more changes", () => {
  const text = "He chose a big house. Easy wins often happen. The problem was big. For example, it happened.";
  const on = (strength) =>
    Rewriter.paraphrase(text, makeRewrites(), { strength }).filter((edit) => edit.choice >= 0).length;
  assert.ok(on(1) > 0 && on(1) < on(2) && on(2) < on(3), `${on(1)}, ${on(2)}, ${on(3)}`);
});

test("another version gives different wording", () => {
  const text = "They chose well. We chose badly. You chose once.";
  const version = (number) =>
    Rewriter.applyEdits(text, Rewriter.paraphrase(text, makeRewrites(), { strength: 3, version: number }));
  assert.notEqual(version(0), version(1));
});

// ---------- applying edits ----------

const MIXED =
  "Furthermore, an innovative plan — it works — serves as a base. Because the problem was big, the bus was late. I hope this helps!";

test("switching every change off gives back the exact original", () => {
  for (const edits of [humanizeEdits(MIXED, { contractions: true }), paraphraseEdits(MIXED)]) {
    assert.ok(edits.length > 0);
    assert.equal(Rewriter.applyEdits(MIXED, edits.map((edit) => ({ ...edit, choice: -1 }))), MIXED);
  }
});

test("edits have unique ids and stay within the text", () => {
  const edits = humanizeEdits(MIXED);
  assert.equal(new Set(edits.map((edit) => edit.id)).size, edits.length);
  for (const { start, end, before } of edits) assert.equal(MIXED.slice(start, end), before);
});

test("every edit appears in the rendered pieces, even when it removes text", () => {
  for (const edits of [humanizeEdits(MIXED), paraphraseEdits(MIXED)]) {
    const shown = new Set(Rewriter.render(MIXED, edits).map((piece) => piece.id).filter(Boolean));
    assert.deepEqual([...shown].sort(), edits.map((edit) => edit.id).sort());
  }
});

test("choosing an option doesn't change the original list", () => {
  const edits = humanizeEdits("It is a crucial step.");
  const next = Rewriter.withChoice(edits, edits[0].id, 1);
  assert.equal(Rewriter.applyEdits("It is a crucial step.", next), "It is a key step.");
  assert.equal(edits[0].choice, 0);
});

test("empty text has no edits", () => {
  assert.deepEqual(humanizeEdits(""), []);
  assert.deepEqual(paraphraseEdits(""), []);
});

test("rewriting doesn't change the rules", () => {
  const rewrites = makeRewrites();
  Rewriter.humanize(MIXED, rewrites, { contractions: true });
  Rewriter.paraphrase(MIXED, rewrites, { strength: 3 });
  assert.deepEqual(rewrites, makeRewrites());
});

// ---------- regressions ----------

table("verbs after 'that' or a plural noun are recognised", humanize, [
  ["It was a plan that leveraged data.", "It was a plan that used data."],
  ["It is a tool that highlights errors.", "It is a tool that shows errors."],
  ["These projects highlight my skills.", "These projects show my skills."],
]);

test("some verbs are left alone when something is done to the subject", () => {
  assert.equal(humanize("They were captivated."), "They were captivated.");
});

test("long sentences aren't split when the lengths already vary", () => {
  const text =
    "We ran. They sat. It rained. We walked all the way down to the old harbour, and they were waiting for us by the boats. Sam slept.";
  assert.equal(humanize(text), text);
});

test("rewriting still works if the grammar lists are missing", () => {
  const rewrites = { ...makeRewrites(), grammar: undefined };
  const text = "We utilize a robust plan.";
  assert.equal(Rewriter.applyEdits(text, Rewriter.humanize(text, rewrites)), "We use a strong plan.");
});

table("paraphrasing also uses the humanizer's words, but doesn't cut anything", paraphrase, [
  ["We utilize an innovative plan.", "We use a new plan."],
  ["Furthermore, the plan works.", "Also, the plan works."],
  ["It is important to note that plans fail.", "It is important to note that plans fail."],
]);

test("words the humanizer leaves off also start off when paraphrasing", () => {
  const [edit] = Rewriter.paraphrase("We navigate problems.", makeRewrites(), { strength: 3 });
  assert.equal(edit.choice, -1);
});

// ---------- wider humanizing ----------

table("'While' and 'Although' openers become 'but'", humanize, [
  ["While these tools offer benefits, they also cause problems.", "These tools offer benefits, but they also cause problems."],
  ["Although the plan was late, the team won.", "The plan was late, but the team won."],
  ["Even though the plan was late, we won the game.", "The plan was late, but we won the game."],
  ...unchanged([
    "While we ate our lunch, they played the piano.",
    "While walking home that night, we also saw a fox.",
    "Although many cats like food, toys, and naps, they also like boxes.",
    "Although the plan was late, the team won but lost money.",
    "Although tired, we also won the game.",
  ]),
]);

test("the two halves of a 'but' change are switched on and off together", () => {
  const text = "Although the plan was late, the team won.";
  const edits = humanizeEdits(text);
  assert.equal(edits.length, 2);
  assert.equal(Rewriter.applyEdits(text, Rewriter.withChoice(edits, edits[0].id, -1)), text);
});

table("endings such as ', shaping' become a new sentence", humanize, [
  ["Phones have become a part of modern life, shaping how people talk and learn.", "Phones have become a part of modern life. This shapes how people talk and learn."],
  ["The new app can sort all of your photos, making it easier to find them.", "The new app can sort all of your photos. This makes it easier to find them."],
  ["The new app can sort all of your photos, facilitating better use of the space.", "The new app can sort all of your photos. This supports better use of the space."],
  ...unchanged([
    "We have always enjoyed reading, making crafts, and painting at home.",
    "The large group of new students, making good progress, left early today.",
    "We can shop, making it fun for all of us here.",
    "When the new app can sort all of your photos, making it easier is the goal.",
  ]),
]);

table("', which' can become a new sentence", humanize, [
  ["I learned to use many new tools at work, which helped me to make better choices.", "I learned to use many new tools at work. This helped me to make better choices."],
  ...unchanged([
    "I learned to use many new tools at work, which help me to make better choices.",
    "The tools, which helped me at work, were new.",
  ]),
]);

test("a sentence is only split once", () => {
  const text = "The new app can sort all of your photos, which helped me to save time, making it easier to find them.";
  assert.equal(humanizeEdits(text).filter((edit) => edit.options[0].text.startsWith(". ")).length, 1);
});

table("'the burning of' becomes 'burning'", humanize, [
  ["The burning of coal is bad.", "Burning coal is bad."],
  ["It is caused by the burning of coal.", "It is caused by burning coal."],
  ...unchanged(["It was the beginning of the end."]),
]);

table("'However' is only replaced when it has a comma", humanize, [
  ["However, the plan failed.", "But the plan failed."],
  ["However hard we try, the plan fails.", "However hard we try, the plan fails."],
]);

table("phrases that start with 'I' can change in the middle of a sentence", humanize, [
  ["At work I am confident that we can win.", "At work I believe we can win."],
]);

table("more words are left alone when the new one wouldn't fit", humanize, [
  ["Many individuals agree.", "Many people agree."],
  ["They protect individuals' rights.", "They protect individuals' rights."],
  ["It made a significant change.", "It made a big change."],
  ["It was statistically significant data.", "It was statistically significant data."],
  ["We have sufficient time.", "We have enough time."],
  ["It is a sufficient reason.", "It is a sufficient reason."],
  ["It enables us to win.", "It helps us to win."],
  ["It enables the feature.", "It enables the feature."],
]);

test("new kinds of change come with labels for the page", () => {
  for (const text of [
    "Although the plan was late, the team won.",
    "The new app can sort all of your photos, making it easier to find them.",
    "I learned to use many new tools at work, which helped me to make better choices.",
  ]) {
    for (const edit of humanizeEdits(text)) {
      assert.equal(edit.kind, "structure");
      assert.ok(edit.labels.on && edit.labels.off, text);
    }
  }
});

test("a word straight after 'often' is treated as a verb", () => {
  assert.equal(humanize("Teachers often highlight errors."), "Teachers often show errors.");
});

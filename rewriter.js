// The humanizer and paraphraser. Every function here is pure: text and rules in, plain data out.
// The word lists are in rewrites.js.
//
// Both tools return a list of edits. Nothing is changed until the edits are applied, and each
// edit can be switched off or given a different option:
//   { id, start, end, before, options: [{ text, cap }], choice, kind, reason, group, swap }
//   choice  the option in use, or -1 to keep the original
//   cap     the next word needs a capital
//   group   edits that are switched on and off together
//   swap    set when two halves of a sentence change places
// When a word could be wrong in its sentence, the code leaves it alone.

const Rewriter = ((Detector) => {
  const MASK = ""; // What Detector.maskIgnored puts in place of quotes and code.
  const set = (words) => new Set(words.split(" "));

  // ---------- kinds of words ----------

  const ARTICLES = set("a an the my your his her its our their this that these those");
  const NOUN_BEFORE = new Set([
    ...ARTICLES,
    ...set("some any many several each every no another one two three main key final first positive negative"),
  ]);
  const SUBJECTS = set("i you he she it we they who which");
  const PLURAL_SUBJECTS = set("you we they these those");
  const OBJECT_PRONOUNS = set("it him her them us me you");
  const BE = set("am is are was were be been being isn't aren't wasn't weren't it's that's he's she's they're we're you're i'm");
  const HAVE = set("has have had having hasn't haven't hadn't i've we've they've you've");
  const DO = set("do does did don't doesn't didn't not");
  const MODALS = set(
    "can could will would shall should may might must cannot can't couldn't won't wouldn't shouldn't to i'll we'll they'll you'll it'll"
  );
  const VERB_BEFORE = new Set([
    ...MODALS,
    ...DO,
    ...set("i you we they please let's often always never usually sometimes rarely frequently"),
  ]);
  const AFTER_PARTICIPLE = set("by in during within above below here throughout");
  const QUESTION_WORDS = set("how why what that when where");
  const SKIPPED_ADVERBS = set("also often always never sometimes usually still both all now then just even already not");
  const PARTICLES = set("out up down off away back together");
  const PREPOSITIONS = set("at into with for of on to about from in through over under by");
  // If one of these comes straight after a verb, the verb has no object.
  const NOT_AN_OBJECT = new Set([
    ...PREPOSITIONS,
    ...set("and or but so because when while if as than after before since until then also too here there again more less"),
  ]);
  const DEGREE = set("more most less least very so too quite extremely highly as how not rather fairly really");
  const NOUN_USE_AFTER = set("between of in with that is was are were");
  const FUNCTION_WORDS = new Set([...NOT_AN_OBJECT, ...set("that is are was were has have had will can")]);
  const SUBORDINATORS = set(
    "if when while because although though that which who whose whether unless since until after before where whereas"
  );
  const LEFT_ALONE_BEFORE_BECAUSE = set(
    "is was are were be it's that's only just not mainly partly simply largely mostly probably perhaps even"
  );
  // Words that can safely lose their capital when they're no longer first in a sentence.
  const SAFE_TO_LOWER = set(
    "the a an my our your his her its their this these those we you he she it they there some many most all people students"
  );
  const UNCLEAR_SUBJECTS = set("he she it they this these that those his her its their him them such then");

  // ---------- small helpers ----------

  const isI = (word) => /^i(?:$|')/.test(word);
  const upperFirst = (text) => text.replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, lead, letter) => lead + letter.toUpperCase());
  const lowerFirst = (text) =>
    /^I(?:$|[\s'’])/.test(text) ? text : text.replace(/^\p{L}/u, (letter) => letter.toLowerCase());
  const startsUpper = (text) => /^\p{Lu}/u.test(text);
  const normalize = (text) => text.toLowerCase().replace(/’/g, "'").replace(/‑/g, "-");

  function matchCase(before, after) {
    if (before.length > 1 && before === before.toUpperCase() && /\p{L}{2}/u.test(before)) return after.toUpperCase();
    return startsUpper(before) ? upperFirst(after) : after;
  }

  // Goes by sound: "a useful idea", "an hour".
  function articleFor(words) {
    if (/^(?:hour|honest|honou?r|heir)/i.test(words)) return "an";
    if (/^(?:uni(?!n|m)|use|usual|usu|eu|one\b|once\b)/i.test(words)) return "a";
    return /^[aeiou]/i.test(words) ? "an" : "a";
  }

  // ---------- word forms ----------

  const addS = (word) => {
    if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
    return /(?:s|x|z|ch|sh|[^aeiou]o)$/.test(word) ? `${word}es` : `${word}s`;
  };

  // Forms to write. Irregular verbs, and longer ones that double a letter, come from the rules.
  function verbForms(verb, irregular) {
    if (Object.hasOwn(irregular, verb)) {
      const [s, past, pp, ing] = irregular[verb];
      return { base: verb, s, past, pp, ing };
    }
    const s = addS(verb);
    if (/[^aeiou]y$/.test(verb)) {
      const past = `${verb.slice(0, -1)}ied`;
      return { base: verb, s, past, pp: past, ing: `${verb}ing` };
    }
    if (/[^eoy]e$/.test(verb)) return { base: verb, s, past: `${verb}d`, pp: `${verb}d`, ing: `${verb.slice(0, -1)}ing` };
    if (/e$/.test(verb)) return { base: verb, s, past: `${verb}d`, pp: `${verb}d`, ing: `${verb}ing` };
    // grip -> gripped
    const stem = /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(verb) ? verb + verb.at(-1) : verb;
    return { base: verb, s, past: `${stem}ed`, pp: `${stem}ed`, ing: `${stem}ing` };
  }

  // Forms to look for, as [slot, phrase]. "ed" means it could be the past tense or the participle.
  function verbEntryForms(entry, irregular) {
    const [first, ...rest] = entry.split(" ");
    const spellings = first.endsWith("ize") ? [first, first.replace(/ize$/, "ise")] : [first];
    return spellings.flatMap((verb) => {
      const forms = verbForms(verb, irregular);
      const past = forms.past === forms.pp ? [["ed", forms.past]] : [["past", forms.past], ["pp", forms.pp]];
      return [["base", forms.base], ["s", forms.s], ...past, ["ing", forms.ing]].map(([slot, form]) => [
        slot,
        [form, ...rest].join(" "),
      ]);
    });
  }

  function pluralOf(phrase) {
    const words = phrase.split(" ");
    return [...words.slice(0, -1), addS(words.at(-1))].join(" ");
  }

  // ---------- reading the text ----------

  function readText(text, abbreviations) {
    const masked = Detector.maskIgnored(text);
    const sentences = Detector.splitSentences(masked, abbreviations);
    const starts = new Set(sentences.map((sentence) => sentence.start));
    const tokens = [...masked.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’‑-][\p{L}\p{M}\p{N}]+)*/gu)].map((m) => ({
      text: m[0],
      norm: normalize(m[0]),
      start: m.index,
      end: m.index + m[0].length,
      first: starts.has(m.index),
    }));

    // True when only spaces or one line wrap come between token i and the next one.
    const joined = (i) =>
      i >= 0 &&
      i + 1 < tokens.length &&
      /^(?:[^\S\n]+|[^\S\n]*\n[^\S\n]*)$/.test(masked.slice(tokens[i].end, tokens[i + 1].start));
    const before = (i) => (joined(i - 1) ? tokens[i - 1].norm : "");
    const after = (i) => (joined(i) ? tokens[i + 1].norm : "");
    // The word before, ignoring adverbs: "was clearly shown" gives "was".
    const beforeAdverbs = (i) => {
      let at = i - 1;
      while (joined(at) && (SKIPPED_ADVERBS.has(tokens[at].norm) || /ly$/.test(tokens[at].norm))) at--;
      return joined(at) ? tokens[at].norm : "";
    };
    return { text, masked, sentences, tokens, joined, before, after, beforeAdverbs };
  }

  // Finds phrases quickly by their first word. Longer phrases are tried first.
  function makeLookup() {
    const byFirstWord = new Map();
    return {
      add(phrase, item) {
        const spellings = phrase.includes("-") ? [phrase, phrase.replace(/-/g, " ")] : [phrase];
        for (const spelling of spellings) {
          const words = normalize(spelling).split(/\s+/);
          const list = byFirstWord.get(words[0]) || [];
          list.push({ ...item, words });
          list.sort((a, b) => b.words.length - a.words.length);
          byFirstWord.set(words[0], list);
        }
      },
      // Returns every item that matches at token i.
      at({ tokens, joined }, i) {
        return (byFirstWord.get(tokens[i].norm) || []).filter(({ words }) =>
          words.every((word, n) => n === 0 || (joined(i + n - 1) && tokens[i + n].norm === word))
        );
      },
    };
  }

  const option = (text, cap = false) => (cap ? { text, cap } : { text });

  // ---------- swapping words ----------

  // Decides whether an -ed form is the past tense or the participle. Returns null if it isn't clear.
  function pastOrParticiple(doc, first, last) {
    const previous = doc.beforeAdverbs(first);
    const next = doc.after(last);
    if (HAVE.has(previous) || BE.has(previous)) return "pp";
    if (AFTER_PARTICIPLE.has(next)) return "pp";
    if (SUBJECTS.has(previous) || ARTICLES.has(next) || QUESTION_WORDS.has(next)) return "past";
    return null;
  }

  function verbOptions(doc, item, first, last, grammar) {
    const { entry, slot } = item;
    const previous = doc.before(first);
    const next = doc.after(last);

    // "that" usually comes before a verb here: "a plan that leveraged data".
    const afterArticle = ARTICLES.has(previous) && previous !== "that";
    // "the highlighted text" or "a leveraged buyout"
    if (!["base", "s"].includes(slot) && afterArticle) return [];
    if (grammar.alsoNouns.includes(entry)) {
      // "These projects highlight my skills."
      const pluralSubject = /[^s]s$/.test(previous) && ARTICLES.has(next);
      if (slot === "base" && !VERB_BEFORE.has(previous) && !pluralSubject) return [];
      const isVerb =
        SUBJECTS.has(previous) || previous === "that" || ARTICLES.has(next) || QUESTION_WORDS.has(next);
      if (slot === "s" && (afterArticle || !isVerb)) return [];
    }
    const passive = ["ed", "pp"].includes(slot) && BE.has(doc.beforeAdverbs(first));
    if (passive && (item.words.length > 1 || grammar.notPassive.includes(entry))) return [];

    const form = slot === "ed" ? pastOrParticiple(doc, first, last) : slot;
    // ", leading to" is a stock AI ending too, so another option is used after a comma.
    const afterComma = first > 0 && /^,\s+$/.test(doc.masked.slice(doc.tokens[first - 1].end, doc.tokens[first].start));
    const hasObject = next !== "" && !NOT_AN_OBJECT.has(next) && !/ly$/.test(next);

    return item.options.flatMap((phrase) => {
      const [head, ...rest] = phrase.split(" ");
      const forms = verbForms(head, grammar.irregular);
      const verb = form ? forms[form] : forms.past === forms.pp ? forms.past : null;
      if (!verb) return [];

      const lastWord = rest.at(-1);
      const endsInPreposition = PREPOSITIONS.has(lastWord);
      if (PARTICLES.has(lastWord) && OBJECT_PRONOUNS.has(next)) return []; // "point out it"
      if (passive && endsInPreposition) return []; // "was looked at by"
      // An entry such as "align with" already ends in its own preposition.
      const needsObject = endsInPreposition || grammar.needsObject.includes(phrase);
      if (needsObject && form !== "pp" && !hasObject) return [];
      if (form === "ing" && afterComma && grammar.notAfterComma.includes(head)) return [];
      return [[verb, ...rest].join(" ")];
    });
  }

  const isPlural = (word) => /[^sui]s$/.test(word) || ["people", "children", "men", "women"].includes(word);

  function adjectiveOptions(doc, item, first, last, grammar) {
    const previous = doc.before(first);
    const next = doc.after(last);
    // "the dynamic between them" is a noun.
    if (ARTICLES.has(previous) && (next === "" || NOUN_USE_AFTER.has(next))) return [];
    return item.options.filter((words) => {
      if (ARTICLES.has(previous) && grammar.notAfterArticle.includes(words)) return false; // "an enough"
      if (grammar.countable.includes(words) && !["a", "an"].includes(previous) && !isPlural(next)) return false; // "big progress"
      if (DEGREE.has(previous) && grammar.ungradable.includes(words)) return false; // "very key"
      if (["more", "most"].includes(previous) && grammar.shortAdjectives.includes(words)) return false; // "more strong"
      if (grammar.attributiveOnly.includes(words) && (next === "" || FUNCTION_WORDS.has(next))) return false; // "is whole"
      return true;
    });
  }

  function nounOptions(doc, item, first, last, grammar) {
    const previous = doc.before(first);
    if (grammar.needsDeterminer.includes(item.entry) && !NOUN_BEFORE.has(previous)) return [];
    const plural = item.slot === "plural";
    return item.options
      .filter((words) => !grammar.uncountable.includes(words) || !(plural || ["a", "an"].includes(previous)))
      .map((words) => (plural ? pluralOf(words) : words));
  }

  const OPTIONS_FOR = {
    verb: verbOptions,
    adjective: adjectiveOptions,
    noun: nounOptions,
    fixed: (doc, item) => item.options,
  };

  function wordLookup(lists, grammar) {
    const lookup = makeLookup();
    const add = (entries, type, formsOf) => {
      for (const [entry, options] of Object.entries(entries || {})) {
        for (const [slot, phrase] of formsOf(entry)) lookup.add(phrase, { type, slot, entry, options });
      }
    };
    add(lists.verbs, "verb", (entry) => verbEntryForms(entry, grammar.irregular));
    add(lists.nouns, "noun", (entry) => [["single", entry], ["plural", pluralOf(entry)]]);
    add(lists.adjectives, "adjective", (entry) => [["only", entry]]);
    add(lists.fixed, "fixed", (entry) => [["only", entry]]);
    return lookup;
  }

  function wordEdit(doc, item, first, grammar, kind) {
    const { tokens, text } = doc;
    const last = first + item.words.length - 1;
    const next = doc.after(last);
    // A capital in the middle of a sentence is usually a name, except for "I".
    if (startsUpper(tokens[first].text) && !tokens[first].first && !isI(tokens[first].norm)) return null;
    // "individuals' rights"
    if (/['’]/.test(doc.masked[tokens[last].end] || "")) return null;

    const listed = (list) => (Object.hasOwn(list || {}, item.entry) ? list[item.entry] : null);
    if (listed(grammar.notBefore)?.includes(next)) return null;
    if (listed(grammar.onlyBefore) && !listed(grammar.onlyBefore).includes(next)) return null;
    if (listed(grammar.notAfter)?.includes(doc.before(first))) return null;
    const nearby = tokens.slice(last + 1, last + 5).map((token) => token.norm);
    if (listed(grammar.notNear)?.some((word) => nearby.slice(0, 3).includes(word))) return null;
    if (listed(grammar.onlyNear) && !listed(grammar.onlyNear).some((word) => nearby.includes(word))) return null;

    let options = OPTIONS_FOR[item.type](doc, item, first, last, grammar);
    if (!options.length) return null;

    // Include "a" or "an" in the edit when it has to change.
    let { start } = tokens[first];
    const article = doc.before(first);
    if (item.type !== "verb" && ["a", "an"].includes(article) && options.some((o) => articleFor(o) !== article)) {
      start = tokens[first - 1].start;
      options = options.map((words) => `${articleFor(words)} ${words}`);
    }
    const { end } = tokens[last];
    const before = text.slice(start, end);
    return {
      start,
      end,
      kind,
      reason: `Instead of “${item.entry}”.`,
      entry: item.entry,
      // "A" on its own is a capital letter, not a word in capitals.
      options: options.map((words) => option(matchCase(before, words))),
    };
  }

  function findWordEdits(doc, lists, grammar, kindFor) {
    const lookup = wordLookup(lists, grammar);
    const edits = [];
    for (let i = 0; i < doc.tokens.length; i++) {
      for (const item of lookup.at(doc, i)) {
        const edit = wordEdit(doc, item, i, grammar, kindFor(item));
        if (edit) {
          edits.push(edit);
          break;
        }
      }
    }
    return edits;
  }

  // ---------- openers and filler ----------

  function phraseLookup(phrases) {
    const lookup = makeLookup();
    for (const entry of phrases) {
      lookup.add(entry, { entry });
      if (entry.startsWith("it is ")) lookup.add(entry.replace("it is ", "it's "), { entry });
    }
    return lookup;
  }

  // "So many people left" doesn't mean the same as "So, many people left".
  const CHANGES_SO = set("many much few little far long often numerous");

  // "Furthermore, the plan" -> "The plan"
  function findStarts(doc, starts, needsComma = []) {
    const lookup = phraseLookup(Object.keys(starts));
    return doc.tokens.flatMap((token, i) => {
      const item = token.first && lookup.at(doc, i)[0];
      if (!item) return [];
      const last = i + item.words.length - 1;
      if (["to", "of"].includes(doc.after(last))) return []; // "In addition to food"
      const gap = doc.masked.slice(doc.tokens[last].end).match(/^,?(?:[^\S\n]+|[^\S\n]*\n(?!\s*\n))/);
      if (!gap) return [];
      if (needsComma.includes(item.entry) && !gap[0].startsWith(",")) return []; // "However hard we try"

      const end = doc.tokens[last].end + gap[0].length;
      const capital = startsUpper(token.text);
      const canCut = /^\p{L}/u.test(doc.masked.slice(end));
      const options = starts[item.entry]
        .filter((words) => words || canCut) // Cutting would change the capital inside a quote.
        .map((words) => (words === "so" && CHANGES_SO.has(doc.tokens[last + 1]?.norm) ? "so," : words))
        .map((words) => (words ? option(`${matchCase(token.text, words)} `) : option("", capital)));
      if (!options.length) return [];
      return [
        { start: token.start, end, options, entry: item.entry, kind: "openers", reason: "A formulaic way to start a sentence." },
      ];
    });
  }

  // "It is important to note that plans fail" -> "Plans fail"
  function findFillerBeforeThat(doc, phrases) {
    const lookup = phraseLookup(phrases);
    return doc.tokens.flatMap((token, i) => {
      const item = lookup.at(doc, i)[0];
      if (!item) return [];
      const that = i + item.words.length;
      if (doc.after(that - 1) !== "that" || !doc.joined(that)) return [];
      return [
        {
          start: token.start,
          end: doc.tokens[that + 1].start,
          options: [option("", startsUpper(token.text))],
          entry: item.entry,
          kind: "phrases",
          reason: "Filler. The point works without it.",
        },
      ];
    });
  }

  // Cuts a whole sentence, such as "I hope this helps!"
  function findSentenceCuts(doc, phrases) {
    const letters = (text) => normalize(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const wanted = new Set(phrases.map(letters));
    return doc.sentences
      .filter((sentence) => wanted.has(letters(sentence.text)))
      .map(({ start, end, text }) => {
        // Mid-line, take the space before it. At the start of a line, take the space after it instead.
        const before = doc.masked.slice(0, start);
        const atLineStart = /(?:^|\n)[^\S\n]*$/.test(before);
        const after = atLineStart ? doc.masked.slice(end).match(/^[^\S\n]*/)[0].length : 0;
        return { start: atLineStart ? start : start - before.match(/[^\S\n]*$/)[0].length, end: end + after, text };
      })
      .map(({ start, end, text }) => ({
        start,
        end,
        options: [option("")],
        entry: letters(text),
        kind: "phrases",
        reason: "A stock sign-off.",
      }));
  }

  // ---------- chatbot leftovers ----------

  // Markdown that comes along when text is copied from a chatbot: **bold**, # headings and --- lines.
  function findMarkdown(doc) {
    const reason = "Markdown copied from a chatbot. It shows up as symbols in a normal document.";
    const edits = [];
    for (const hit of doc.masked.matchAll(/\*\*(?=\S)[^*\n]{1,80}?(?<=\S)\*\*/g)) {
      const close = hit.index + hit[0].length - 2;
      const shared = {
        kind: "leftovers", entry: "**", reason, group: `bold-${hit.index}`,
        labels: { on: "Remove the asterisks", off: "Keep the asterisks" },
      };
      edits.push({ ...shared, start: hit.index, end: hit.index + 2, options: [option("")] });
      edits.push({ ...shared, start: close, end: close + 2, options: [option("")] });
    }
    for (const hit of doc.masked.matchAll(/^([^\S\n]*#{1,6}[^\S\n]+)(?=\S)/gm)) {
      edits.push({
        start: hit.index, end: hit.index + hit[1].length, options: [option("")], kind: "leftovers", entry: "#", reason,
        labels: { on: "Remove the # marks", off: "Keep the # marks" },
      });
    }
    for (const hit of doc.masked.matchAll(/^[^\S\n]*(?:-{3,}|\*{3,}|_{3,})[^\S\n]*(?:\n|$)/gm)) {
      edits.push({
        start: hit.index, end: hit.index + hit[0].length, options: [option("")], kind: "leftovers", entry: "---", reason,
        labels: { on: "Remove the line", off: "Keep the line" },
      });
    }
    return edits;
  }

  // ---------- weak verbs ----------

  // The form of "to be" that fits, or null if it isn't clear.
  function beFor(doc, slot, i) {
    const previous = doc.beforeAdverbs(i);
    const direct = doc.before(i);
    if (slot === "s") return "is";
    if (slot === "ing" || DO.has(direct) || ["and", "or", "both", "then"].includes(previous)) return null;
    if (slot === "base") {
      if (MODALS.has(previous)) return "be";
      if (DO.has(previous)) return null;
      return previous === "i" ? "am" : "are";
    }
    if (HAVE.has(previous)) return "been";
    if (BE.has(previous)) return null; // "Lunch was served as usual."
    if (PLURAL_SUBJECTS.has(previous)) return "were";
    if (SUBJECTS.has(previous)) return "was";
    return /[^sui]s$/.test(previous) ? "were" : "was";
  }

  function findToBe(doc, toBe, grammar) {
    const lookup = makeLookup();
    for (const entry of Object.keys(toBe)) {
      for (const [slot, phrase] of verbEntryForms(entry, grammar.irregular)) lookup.add(phrase, { entry, slot });
    }
    return doc.tokens.flatMap((token, i) => {
      const item = lookup.at(doc, i)[0];
      const be = item && beFor(doc, item.slot, i);
      if (!be || (startsUpper(token.text) && !token.first)) return [];
      return [
        {
          start: token.start,
          end: doc.tokens[i + item.words.length - 1].end,
          options: [option(matchCase(token.text, `${be} ${toBe[item.entry]}`.trim()))],
          entry: item.entry,
          kind: "direct",
          reason: `A plainer way to say “${item.entry}”.`,
        },
      ];
    });
  }

  // "is designed to help" -> "helps"
  function findDirectVerbs(doc, phrases, verbs, grammar) {
    const lookup = phraseLookup(phrases);
    return doc.tokens.flatMap((token, i) => {
      if (!["is", "are"].includes(token.norm) || !doc.joined(i)) return [];
      const item = lookup.at(doc, i + 1)[0];
      if (!item) return [];
      const at = i + 1 + item.words.length;
      const verb = doc.after(at - 1);
      if (!/^[a-z]+$/.test(verb) || /ly$/.test(verb) || doc.tokens[at].text !== verb) return [];

      const spelling = verb.replace(/ise$/, "ize");
      const known = [verb, spelling].find((word) => Object.hasOwn(verbs || {}, word));
      const plain = known ? verbs[known][0] : verb;
      const [head, ...rest] = plain.split(" ");
      const forms = verbForms(head, grammar.irregular);
      const direct = head === "be" ? token.norm : token.norm === "is" ? forms.s : head;
      return [
        {
          start: token.start,
          end: doc.tokens[at].end,
          options: [option(matchCase(token.text, [direct, ...rest].join(" ")))],
          entry: item.entry,
          kind: "direct",
          reason: "Says what it does directly.",
        },
      ];
    });
  }

  // ---------- dashes ----------

  const CLAUSE_STARTS = set("i he she it we they you there it's i'm that's they're we're he's she's you're there's i've we've");

  function findDashes(doc) {
    const { masked, sentences } = doc;
    const reason = "Uses ordinary punctuation instead of a dash.";
    const edits = [];
    const breaks = [];

    for (const hit of masked.matchAll(/([^\S\n]*)([—–])([^\S\n]*)/g)) {
      const start = hit.index;
      const end = start + hit[0].length;
      const before = masked[start - 1] || "\n";
      const after = masked[end] || "\n";
      const spaced = hit[1] !== "" || hit[3] !== "";
      const edit = { start, end, kind: "dashes", entry: hit[2], reason };

      if (/\p{N}/u.test(before) && /\p{N}/u.test(after)) {
        edits.push({ ...edit, options: spaced ? [option(" to ")] : [option("-"), option(" to ")] });
      } else if (hit[2] === "–" && !spaced && /\p{L}/u.test(before) && /\p{L}/u.test(after)) {
        edits.push({ ...edit, options: [option("-")] });
      } else if (new RegExp(`[\\p{L}\\p{N})\\]${MASK}]`, "u").test(before) && /\S/.test(after)) {
        breaks.push(edit);
      }
    }

    for (const edit of breaks) {
      const sentence = sentences.find((s) => s.start <= edit.start && edit.end <= s.end);
      const partners = sentence ? breaks.filter((b) => sentence.start <= b.start && b.end <= sentence.end) : [edit];
      if (partners.length === 2) {
        edits.push({ ...edit, options: [option(", ")], group: `dashes-${sentence.start}` });
        continue;
      }
      const next = normalize((masked.slice(edit.end).match(/^[\p{L}'’]+/u) || [""])[0]);
      const canCapitalize = /^\p{L}/u.test(masked.slice(edit.end));
      let options = [option(", "), option(": ")];
      if (CLAUSE_STARTS.has(next)) options = [option(". ", true), option("; "), option(", ")];
      else if (ARTICLES.has(next) || next === "to") options = [option(": "), option(", ")];
      edits.push({ ...edit, options: options.filter((o) => !o.cap || canCapitalize) });
    }
    return edits;
  }

  // ---------- contrast tricks, contractions and long sentences ----------

  // "not only X but also Y" -> "X and Y"
  function findContrasts(doc) {
    const helpers = "(?:do|does|did|is|are|was|were|has|have|had|can|could|will|would|should)";
    const pattern = new RegExp(
      `(?<![\\p{L}'’])(not\\s+only\\s+)(?!${helpers}\\b)((?:(?!\\n\\s*\\n)[^.!?;]){1,160}?)(,?\\s+but\\s+also)(?=\\s+[\\p{L}])`,
      "gu"
    );
    return [...doc.masked.matchAll(pattern)].flatMap((hit) => {
      const first = doc.tokens.findIndex((token) => token.start === hit.index);
      if (first < 0 || doc.tokens[first].first || DO.has(doc.before(first))) return [];
      const shared = {
        kind: "contrast",
        entry: "not only … but also",
        reason: "A common contrast pattern. “And” says the same thing.",
        group: `contrast-${hit.index}`,
      };
      const second = hit.index + hit[1].length + hit[2].length;
      return [
        { ...shared, start: hit.index, end: hit.index + hit[1].length, options: [option("")] },
        { ...shared, start: second, end: second + hit[3].length, options: [option(" and")] },
      ];
    });
  }

  const NOT_CONTRACTIONS = {
    "do not": "don't", "does not": "doesn't", "did not": "didn't", "is not": "isn't", "are not": "aren't",
    "was not": "wasn't", "were not": "weren't", "cannot": "can't", "could not": "couldn't",
    "would not": "wouldn't", "should not": "shouldn't", "will not": "won't", "has not": "hasn't",
    "have not": "haven't", "had not": "hadn't",
  };
  const OTHER_CONTRACTIONS = {
    "i am": "I'm", "i will": "I'll", "you are": "you're", "you will": "you'll", "we are": "we're",
    "we will": "we'll", "they are": "they're", "they will": "they'll", "he is": "he's", "she is": "she's",
    "it is": "it's", "there is": "there's",
  };

  function findContractions(doc) {
    const lookup = makeLookup();
    for (const [entry, short] of Object.entries(NOT_CONTRACTIONS)) lookup.add(entry, { entry, short, anywhere: true });
    for (const [entry, short] of Object.entries(OTHER_CONTRACTIONS)) lookup.add(entry, { entry, short });
    const notAfter = set("than as what where who how whatever wherever when that");
    const notBefore = set("and or but because when if so though although that than as");

    return doc.tokens.flatMap((token, i) => {
      const item = lookup.at(doc, i)[0];
      if (!item) return [];
      const last = i + item.words.length - 1;
      const next = doc.after(last);
      // "what it is" and "taller than I am" can't be shortened.
      if (!item.anywhere && (!next || notBefore.has(next) || notAfter.has(doc.before(i)))) return [];
      const short = startsUpper(token.text) ? upperFirst(item.short) : item.short;
      return [
        {
          start: token.start,
          end: doc.tokens[last].end,
          options: [option(short)],
          entry: item.entry,
          kind: "contractions",
          reason: "Less formal, and closer to how people talk.",
        },
      ];
    });
  }

  // ", and they" -> ". They", in long sentences with two clear halves.
  // Leaves the text alone if its sentence lengths already vary enough.
  function findLongSentences(doc, { longSentence = Infinity, variedEnough = Infinity }) {
    const pronouns = set("i we they he she it you there");
    const lengths = doc.sentences.filter((sentence) => sentence.complete).map((sentence) => sentence.words);
    if (lengths.length >= 5 && Detector.standardDeviation(lengths) >= variedEnough) return [];
    return doc.sentences.flatMap((sentence) => {
      if (!sentence.complete || sentence.words < longSentence) return [];
      const from = doc.tokens.findIndex((token) => token.start >= sentence.start);
      const inside = doc.tokens.filter((token) => token.start >= sentence.start && token.end <= sentence.end);

      for (let n = 6; n < inside.length - 6; n++) {
        const joiner = inside[n];
        if (SUBORDINATORS.has(inside[n - 1].norm) || inside.slice(0, n).some((t) => SUBORDINATORS.has(t.norm))) return [];
        const gap = doc.masked.slice(inside[n - 1].end, joiner.start);
        if (!["and", "but", "so"].includes(joiner.norm) || !/^,\s+$/.test(gap)) continue;
        if (!pronouns.has(doc.after(from + n))) continue;
        const start = inside[n - 1].end;
        const end = joiner.norm === "and" ? inside[n + 1].start : joiner.end;
        const newStart = joiner.norm === "and" ? option(". ", true) : option(`. ${upperFirst(joiner.norm)}`);
        return [
          {
            start,
            end,
            options: [newStart],
            entry: joiner.norm,
            kind: "rhythm",
            reason: "Splits a long sentence, so the lengths vary more.",
          },
        ];
      }
      return [];
    });
  }

  // ---------- sentence patterns ----------

  const wordsOf = (doc, sentence) =>
    doc.tokens.filter((token) => token.start >= sentence.start && token.end <= sentence.end);
  const CLAUSE_SUBJECTS = new Set([...SUBJECTS, ...ARTICLES, ...set("there many some most")]);
  const NEW_SENTENCE = { on: "Start a new sentence", off: "Keep it as one sentence" };

  // "Although X, Y" -> "X, but Y". "While" only counts when "also" shows that it means "although".
  function findConcessions(doc) {
    return doc.sentences.flatMap((sentence) => {
      const words = wordsOf(doc, sentence);
      if (!sentence.complete || /\?$/.test(sentence.text) || words[0]?.start !== sentence.start) return [];
      const opener = words[0].norm === "even" && words[1]?.norm === "though" ? 2 : 1;
      if (!["although", "though", "while"].includes(words[opener - 1].norm)) return [];
      if (words.some((word) => ["but", "however", "yet", "still"].includes(word.norm))) return [];

      const comma = sentence.start + sentence.text.search(/,\s/);
      if (comma < sentence.start) return [];
      const x = words.slice(opener).filter((word) => word.end <= comma);
      const y = words.filter((word) => word.start > comma);
      if (x.length < 3 || y.length < 3 || !CLAUSE_SUBJECTS.has(y[0].norm)) return [];
      // "While walking home" has no subject of its own.
      if (/(?:ing|ed)$/.test(x[0].norm) || PREPOSITIONS.has(x[0].norm) || x[0].norm === "not") return [];
      if (words[opener - 1].norm === "while" && !y.slice(0, 4).some((word) => word.norm === "also")) return [];
      if (words[0].norm === "while" && BE.has(x[0].norm)) return [];

      const shared = {
        kind: "structure",
        entry: words[opener - 1].norm,
        reason: "A very common pattern. “But” is simpler.",
        group: `but-${sentence.start}`,
        labels: { on: "Use “but” instead", off: `Keep “${sentence.text.slice(0, words[opener - 1].end - sentence.start)}”` },
      };
      return [
        { ...shared, start: sentence.start, end: x[0].start, options: [option("", startsUpper(words[0].text))] },
        { ...shared, start: comma, end: comma + 1, options: [option(", but")] },
      ];
    });
  }

  // True if the words before a comma look like a full statement, such as "The app can sort photos".
  function isStatement(words) {
    const hasVerb = words.some(({ norm }) => norm !== "to" && (BE.has(norm) || HAVE.has(norm) || MODALS.has(norm)));
    return words.length >= 5 && hasVerb && !words.some(({ norm }) => ["such", "including", "like"].includes(norm));
  }

  // "..., shaping how people talk." -> "... . This shapes how people talk."
  function findTrailing(doc, lists, grammar) {
    const verbs = new Map((lists.trailing || []).map((verb) => [verbForms(verb, grammar.irregular).ing, verb]));
    return doc.sentences.flatMap((sentence) => {
      const words = wordsOf(doc, sentence);
      if (!sentence.complete || words.length < 12) return [];
      const at = words.findIndex(
        (word, n) => n > 0 && verbs.has(word.norm) && /^,\s+$/.test(doc.masked.slice(words[n - 1].end, word.start))
      );
      if (at < 0 || words.length - at < 4) return [];
      const before = words.slice(0, at);
      const opensWithClause = SUBORDINATORS.has(words[0].norm) && !doc.masked.slice(sentence.start, words[at - 1].end).includes(",");
      if (!isStatement(before) || opensWithClause || /ing$/.test(words[at - 1].norm)) return [];
      // After it, only a list such as "a, b, and c" may have commas. Otherwise the main sentence could carry on.
      const rest = doc.masked.slice(words[at].end, sentence.end);
      if (rest.includes(",") && !/,\s+(?:and|or)\s[^,]*$/.test(rest)) return [];

      const verb = verbs.get(words[at].norm);
      const plain = Object.hasOwn(lists.verbs || {}, verb) ? lists.verbs[verb][0] : verb;
      const [head, ...others] = plain.split(" ");
      const text = [verbForms(head, grammar.irregular).s, ...others].join(" ");
      return [
        {
          start: words[at - 1].end,
          end: words[at].end,
          options: [option(`. This ${text}`)],
          entry: verb,
          kind: "structure",
          reason: "AI tools often end sentences like this.",
          labels: NEW_SENTENCE,
        },
      ];
    });
  }

  // "..., which helped me." -> "... . This helped me."
  function findWhich(doc, whichVerbs = []) {
    return doc.sentences.flatMap((sentence) => {
      const words = wordsOf(doc, sentence);
      if (!sentence.complete || words.length < 14) return [];
      const at = words.findIndex((word) => word.norm === "which");
      if (at < 6 || words.length - at < 5 || !whichVerbs.includes(words[at + 1].norm)) return [];
      if (!/^,\s+$/.test(doc.masked.slice(words[at - 1].end, words[at].start))) return [];
      if (SUBORDINATORS.has(words[0].norm)) return [];
      return [
        {
          start: words[at - 1].end,
          end: words[at].end,
          options: [option(". This")],
          entry: "which",
          kind: "structure",
          reason: "Splits a long sentence, so it's easier to follow.",
          labels: NEW_SENTENCE,
        },
      ];
    });
  }

  // Splitting a sentence more than once makes it choppy, so only the first kind found is used.
  function oneSplitEach(doc, ...kinds) {
    const used = new Set();
    return kinds.flat().filter((edit) => {
      const sentence = doc.sentences.find((s) => s.start <= edit.start && edit.start < s.end);
      if (used.has(sentence)) return false;
      used.add(sentence);
      return true;
    });
  }

  // "the burning of coal" -> "burning coal"
  function findGerunds(doc, gerunds = []) {
    return doc.tokens.flatMap((token, i) => {
      if (token.norm !== "the" || !gerunds.includes(doc.after(i)) || doc.after(i + 1) !== "of" || !doc.joined(i + 2)) return [];
      return [
        {
          start: token.start,
          end: doc.tokens[i + 2].end,
          options: [option(matchCase(token.text, doc.after(i)))],
          entry: `the ${doc.after(i)} of`,
          kind: "phrases",
          reason: "Says the same thing in fewer words.",
        },
      ];
    });
  }

  // ---------- moving clauses ----------

  function findSwaps(doc, lists) {
    const toEnd = new Set(lists.moveToEnd || []);
    const toStart = new Set(lists.moveToStart || []);
    const reason = "Changes the order of the sentence.";

    return doc.sentences.flatMap((sentence) => {
      const { start, end, text, complete } = sentence;
      if (!complete || !/[.!]$/.test(text) || /[;:—–()?\n]/.test(text) || text.includes(MASK)) return [];
      const stop = end - text.match(/[.!]+$/)[0].length;
      const tokens = doc.tokens.filter((token) => token.start >= start && token.end <= stop);
      const joiners = tokens.filter((token) => SUBORDINATORS.has(token.norm));
      const commas = [...text.matchAll(/,/g)].map((m) => start + m.index);
      if (joiners.length !== 1 || tokens[0].start !== start) return [];

      const [joiner] = joiners;
      const wordsIn = (from, to) => tokens.filter((token) => token.start >= from && token.end <= to);
      const make = (x, y, moveToEnd) => [
        {
          start,
          end: stop,
          kind: "order",
          entry: joiner.norm,
          reason,
          options: [option(moveToEnd ? "Moved to the end" : "Moved to the start")],
          swap: { joiner: [joiner.start, joiner.end], x, y, moveToEnd },
        },
      ];

      // "Because X, Y." -> "Y because X."
      if (joiner === tokens[0] && toEnd.has(joiner.norm) && commas.length === 1) {
        const x = [tokens[1].start, commas[0]];
        const rest = tokens.find((token) => token.start > commas[0]);
        if (!rest) return [];
        const y = [rest.start, stop];
        const clear = !UNCLEAR_SUBJECTS.has(rest.norm) && !wordsIn(...y).some((t) => /^not$|n't$/.test(t.norm));
        return clear && wordsIn(...x).length >= 3 && wordsIn(...y).length >= 3 ? make(x, y, true) : [];
      }

      // "Y because X." -> "Because X, Y."
      const n = tokens.indexOf(joiner);
      if (n >= 3 && toStart.has(joiner.norm) && !commas.length && tokens.length - n > 3) {
        const y = [start, tokens[n - 1].end];
        const x = [tokens[n + 1].start, stop];
        const first = tokens[0].norm;
        const blocked =
          LEFT_ALONE_BEFORE_BECAUSE.has(tokens[n - 1].norm) ||
          tokens.slice(0, n).some((t) => /^(?:not|than|but)$|n't$/.test(t.norm));
        return !blocked && (first === "i" || SAFE_TO_LOWER.has(first)) ? make(x, y, false) : [];
      }
      return [];
    });
  }

  // Keeps a swap only if every word edit inside it sits fully in one half.
  function fitSwaps(swaps, edits) {
    const within = (edit, [from, to]) => edit.start >= from && edit.end <= to;
    return swaps.filter(({ start, end, swap }) =>
      edits
        .filter((edit) => edit.start < end && start < edit.end)
        .every((edit) => within(edit, swap.x) || within(edit, swap.y))
    );
  }

  // ---------- putting it together ----------

  // Where edits overlap, keeps the longest. Edits in a group are kept or dropped together.
  function tidy(edits, text) {
    const longestFirst = [...edits].sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
    const kept = [];
    for (const edit of longestFirst) {
      if (!kept.some((other) => edit.start < other.end && other.start < edit.end)) kept.push(edit);
    }
    const complete = (edit) =>
      !edit.group || edits.filter((e) => e.group === edit.group).every((e) => kept.includes(e));
    return kept
      .filter(complete)
      .map((edit) => ({ ...edit, before: text.slice(edit.start, edit.end) }))
      .filter((edit) => edit.options.length);
  }

  // Fills in any grammar list that's missing from the rules.
  const readGrammar = (grammar) => ({
    irregular: {}, alsoNouns: [], needsDeterminer: [], notPassive: [], notBefore: {}, onlyBefore: {}, notNear: {},
    onlyNear: {}, notAfter: {}, notAfterArticle: [], countable: [], notAfterComma: [],
    needsObject: [], shortAdjectives: [], ungradable: [], attributiveOnly: [], uncountable: [],
    ...grammar,
  });

  const inOrder = (edits) =>
    [...edits].sort((a, b) => a.start - b.start || a.end - b.end).map((edit, i) => ({ ...edit, id: `edit-${i + 1}` }));

  function humanize(text, rewrites, { contractions = false, abbreviations = [] } = {}) {
    const lists = rewrites.humanize;
    const grammar = readGrammar(rewrites.grammar);
    const doc = readText(text, abbreviations);
    const found = [
      ...findWordEdits(doc, lists, grammar, (item) => (item.type === "fixed" && item.words.length > 1 ? "phrases" : "words")),
      ...findStarts(doc, lists.starts || {}, lists.needsComma),
      ...findFillerBeforeThat(doc, lists.cutBeforeThat || []),
      ...findSentenceCuts(doc, lists.cutSentences || []),
      ...findToBe(doc, lists.toBe || {}, grammar),
      ...findDirectVerbs(doc, lists.directVerb || [], lists.verbs, grammar),
      ...findMarkdown(doc),
      ...findDashes(doc),
      ...findContrasts(doc),
      ...(contractions ? findContractions(doc) : []),
      ...findConcessions(doc),
      ...findGerunds(doc, lists.gerunds),
      ...oneSplitEach(
        doc,
        findTrailing(doc, lists, grammar),
        findWhich(doc, lists.whichVerbs),
        findLongSentences(doc, lists)
      ),
    ];
    return inOrder(tidy(found, text)).map((edit) => ({
      ...edit,
      choice: (lists.checkFirst || []).includes(edit.entry) ? -1 : 0,
    }));
  }

  // The paraphraser's own lists come first, then the humanizer's. It replaces things but never cuts them.
  function paraphraseLists({ humanize = {}, paraphrase }) {
    const merged = { ...paraphrase };
    for (const name of ["verbs", "nouns", "adjectives", "fixed"]) merged[name] = { ...humanize[name], ...paraphrase[name] };
    const openers = Object.entries(humanize.starts || {})
      .map(([entry, options]) => [entry, options.filter(Boolean)])
      .filter(([, options]) => options.length);
    merged.starts = { ...Object.fromEntries(openers), ...paraphrase.starts };
    merged.needsComma = [...(humanize.needsComma || []), ...(paraphrase.needsComma || [])];
    merged.checkFirst = [...(humanize.checkFirst || []), ...(paraphrase.checkFirst || [])];
    return merged;
  }

  // strength: 1 to 3. version: any whole number from 0, where each gives different wording.
  function paraphrase(text, rewrites, { strength = 2, version = 0, abbreviations = [] } = {}) {
    const lists = paraphraseLists(rewrites);
    const grammar = readGrammar(rewrites.grammar);
    const doc = readText(text, abbreviations);
    const words = tidy(
      [
        ...findWordEdits(doc, lists, grammar, (item) => (item.words.length > 1 ? "phrases" : "words")),
        ...findStarts(doc, lists.starts || {}, lists.needsComma),
        // Contractions make writing less formal, so only Strong uses them.
        ...(strength === 3 ? findContractions(doc) : []),
      ],
      text
    );
    const swaps = fitSwaps(findSwaps(doc, lists), words).map((edit) => ({
      ...edit,
      before: text.slice(edit.start, edit.end),
    }));

    const share = [0.4, 0.7, 1][strength - 1];
    const choices = new Map();
    words
      .sort((a, b) => a.start - b.start)
      .forEach((edit, i) => {
        const on = ((i * 7 + version * 3) % 10) / 10 < share && !(lists.checkFirst || []).includes(edit.entry);
        choices.set(edit, on ? (i + version) % edit.options.length : -1);
      });
    swaps.forEach((edit, i) => {
      const on = strength === 3 || (strength === 2 && (i + version) % 2 === 0);
      choices.set(edit, on ? 0 : -1);
    });
    return inOrder([...words, ...swaps].map((edit) => ({ ...edit, choice: choices.get(edit) })));
  }

  // ---------- applying edits ----------

  // Returns the result as pieces: { text, id, on }. Pieces with no id are unchanged text.
  // Text that was cut is an empty piece, so the page can still show that something was there.
  function render(text, edits) {
    const pieces = [];
    let nextCase = null; // "upper" or "lower": what the next letter needs to be.

    const push = (value, edit) => {
      let shown = value;
      if (nextCase && shown) {
        shown = nextCase === "upper" ? upperFirst(shown) : lowerFirst(shown);
        nextCase = null;
      }
      if (edit) pieces.push({ text: shown, id: edit.id, on: edit.choice >= 0 });
      else if (shown) pieces.push({ text: shown });
    };

    const words = edits.filter((edit) => !edit.swap).sort((a, b) => a.start - b.start);
    const pushRange = (from, to) => {
      let at = from;
      for (const edit of words) {
        if (edit.start < from || edit.end > to) continue;
        push(text.slice(at, edit.start));
        const chosen = edit.options[edit.choice];
        push(chosen ? chosen.text : edit.before, edit);
        if (chosen?.cap) nextCase = "upper";
        at = edit.end;
      }
      push(text.slice(at, to));
    };

    let at = 0;
    for (const edit of edits.filter((e) => e.swap).sort((a, b) => a.start - b.start)) {
      const { joiner, x, y, moveToEnd } = edit.swap;
      const word = text.slice(...joiner);
      pushRange(at, edit.start);
      if (edit.choice < 0) {
        pushRange(edit.start, joiner[0]);
        push(word, edit);
        pushRange(joiner[1], edit.end);
      } else if (moveToEnd) {
        nextCase = "upper";
        pushRange(...y);
        push(" ");
        push(word.toLowerCase(), edit);
        push(" ");
        pushRange(...x);
      } else {
        push(upperFirst(word), edit);
        push(" ");
        pushRange(...x);
        push(", ");
        nextCase = "lower";
        pushRange(...y);
      }
      at = edit.end;
    }
    pushRange(at, text.length);
    return pieces;
  }

  const applyEdits = (text, edits) => render(text, edits).map((piece) => piece.text).join("");

  // Returns a new list with one edit changed. Edits in the same group go on and off together.
  function withChoice(edits, id, choice) {
    const { group } = edits.find((edit) => edit.id === id);
    return edits.map((edit) => {
      if (edit.id !== id && (!group || edit.group !== group)) return edit;
      return { ...edit, choice: Math.min(choice, edit.options.length - 1) };
    });
  }

  return { humanize, paraphrase, render, applyEdits, withChoice, verbForms, articleFor };
})(typeof module !== "undefined" ? require("./detector.js") : Detector);

if (typeof module !== "undefined") module.exports = Rewriter;

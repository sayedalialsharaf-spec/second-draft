// Scoring logic. Every function here is pure: text and rules in, plain data out.
// Word lists, weights and thresholds live in rules.js.

const Detector = (() => {
  // Stands in for ignored characters. It isn't a letter or a space, so nothing matches across it.
  const MASK = "";
  // Spaces, or a single line wrap. Never a blank line.
  const SPACE = "(?:[^\\S\\n]+|[^\\S\\n]*\\n[^\\S\\n]*)";
  const WORD_START = "(?<![\\p{L}\\p{M}\\p{N}_])";
  const WORD_END = "(?![\\p{L}\\p{M}\\p{N}_])";
  const WORD = /[\p{L}\p{M}\p{N}]+(?:(?:['’‑-]|(?<=\p{N})[.,](?=\p{N}))[\p{L}\p{M}\p{N}]+)*/gu;

  // ---------- small helpers ----------

  const countWords = (text) => (text.match(WORD) || []).length;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const round1 = (value) => Math.round(value * 10) / 10;
  const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

  function standardDeviation(numbers) {
    if (!numbers.length) return 0;
    const mean = numbers.reduce((a, b) => a + b, 0) / numbers.length;
    return Math.sqrt(numbers.reduce((sum, n) => sum + (n - mean) ** 2, 0) / numbers.length);
  }

  // ---------- preparing the text ----------

  // Blanks out code and quotations, keeping the length so match positions still fit the original.
  function maskIgnored(text) {
    const hide = (part) => MASK.repeat(part.length);
    // Keeps the full stop in "I left." so the sentence still ends there.
    const hideQuote = (quote) =>
      quote.replace(/^([\s\S]*?)([.!?]?)(.)$/u, (_, body, stop, close) => hide(body) + stop + hide(close));

    const noBlankLine = "(?!\\n[^\\S\\n]*\\n)";
    const opener = "(?<![\\p{L}\\p{N}])";
    const closer = "(?![\\p{L}\\p{N}])";
    const insideDouble = `(?=\\S)(?:${noBlankLine}[^"])+(?<=\\S)`;
    // Single quotes may contain apostrophes, as in 'we don't know'.
    const insideSingle = `(?=\\S)(?:${noBlankLine}[^'’]|(?<=\\p{L})['’](?=\\p{L}))+(?<=\\S)`;
    // '90s and 'cause start with an apostrophe, not a quote mark.
    const notElision = "(?!\\p{N}|(?:cause|em|til|tis|twas|bout|round)(?!\\p{L}))";

    return text
      .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, hide)
      .replace(/`[^`\n]+`/g, hide)
      .replace(new RegExp(`“(?:${noBlankLine}[^“”])+”`, "gu"), hideQuote)
      .replace(new RegExp(`${opener}"${insideDouble}"${closer}`, "gu"), hideQuote)
      .replace(new RegExp(`${opener}‘${notElision}${insideSingle}’${closer}`, "giu"), hideQuote)
      .replace(new RegExp(`${opener}'${notElision}${insideSingle}'${closer}`, "giu"), hideQuote);
  }

  // Returns [{ start, end, text, words, complete }]. "complete" means it ends in . ! ? or …
  function splitSentences(text, abbreviations = []) {
    const known = new Set(abbreviations.map((a) => a.toLowerCase()));
    const sentences = [];
    let from = 0;

    const push = (end, complete) => {
      const raw = text.slice(from, end);
      // Skip spaces, list markers, heading marks and opening brackets.
      const lead = raw.match(/^(?:\s|[-*•+#>–—_"“'‘([]|\d+[.)](?=\s))*/u)[0].length;
      const body = raw.slice(lead).trimEnd();
      const words = countWords(body);
      if (words) sentences.push({ start: from + lead, end: from + lead + body.length, text: body, words, complete });
      from = end;
    };

    for (const hit of text.matchAll(/([.!?…]+)([)\]"'”’*_]*)(?=\s|$)|\n/gu)) {
      const end = hit.index + hit[0].length;
      const next = text.slice(end, end + 80);

      if (hit[0] === "\n") {
        // A wrapped line carries on in lower case. Anything else is a new line of its own.
        if (!/^[^\S\n]*\p{Ll}/u.test(next)) push(end, false);
        continue;
      }
      if (hit[1] === "." && !hit[2]) {
        const before = text.slice(Math.max(from, hit.index - 20), hit.index);
        const token = (before.match(/[\p{L}.]+$/u) || [""])[0];
        // J. or H.M.S.
        const isInitial = /^(?:\p{L}\.)*\p{Lu}$/u.test(token) && token !== "I";
        const isListNumber = /^\s*\d+$/.test(text.slice(from, hit.index));
        if (known.has(token.toLowerCase()) || isInitial || isListNumber) continue;
      }
      // "Stop!" she said. / Wait… what?
      const carriesOn = /^[^\S\n]+\p{Ll}/u.test(next);
      if (carriesOn && (hit[2] || /…|\.{2,}/.test(hit[1]))) continue;
      push(end, true);
    }
    push(text.length, false);
    return sentences;
  }

  // ---------- word forms ----------

  const addS = (word) => (/(?:s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`);
  const endsInConsonantY = (word) => /[^aeiou]y$/.test(word);

  // delve -> delve, delves, delved, delving. Only the first word of an entry changes.
  function verbForms(entry) {
    const [first, ...rest] = entry.split(" ");
    const formsOf = (verb) => {
      const stem = verb.slice(0, -1);
      if (endsInConsonantY(verb)) return [verb, `${stem}ies`, `${stem}ied`, `${verb}ing`];
      if (verb.endsWith("e")) return [verb, `${verb}s`, `${verb}d`, `${stem}ing`];
      const forms = [verb, addS(verb), `${verb}ed`, `${verb}ing`];
      // plan -> planned, planning
      if (/[^aeiou][aeiou][^aeiouwxy]$/.test(verb)) {
        forms.push(`${verb}${verb.at(-1)}ed`, `${verb}${verb.at(-1)}ing`);
      }
      return forms;
    };
    const spellings = first.endsWith("ize") ? [first, first.replace(/ize$/, "ise")] : [first];
    return spellings.flatMap(formsOf).map((form) => [form, ...rest].join(" "));
  }

  const nounForms = (noun) => [noun, endsInConsonantY(noun) ? `${noun.slice(0, -1)}ies` : addS(noun)];

  function adjectiveForms(adjective) {
    if (/ic$/.test(adjective)) return [adjective, `${adjective}ally`];
    if (/[^aeiou]le$/.test(adjective)) return [adjective, adjective.replace(/e$/, "y")];
    if (/y$/.test(adjective)) return [adjective, adjective.replace(/y$/, "ily")];
    return [adjective, `${adjective}ly`];
  }

  // ---------- matching ----------

  // Turns a plain phrase into a pattern: any spacing, either apostrophe, hyphen or space.
  function toPattern(phrase) {
    return phrase
      .trim()
      .split(/\s+/)
      .map((word) =>
        escapeRegex(word)
          .replace(/['’]/g, "['’]")
          .replace(/-/g, () => `(?:[\\-‑]|${SPACE})`)
      )
      .join(SPACE);
  }

  function wholeWords(patterns, flags = "giu") {
    const longestFirst = [...patterns].sort((a, b) => b.length - a.length);
    return new RegExp(`${WORD_START}(?:${longestFirst.join("|")})${WORD_END}`, flags);
  }

  function findAll(text, regex, reason) {
    return [...text.matchAll(regex)].map((m) => ({ start: m.index, end: m.index + m[0].length, reason }));
  }

  const longestWord = (text) =>
    (text.toLowerCase().match(/\p{L}+/gu) || [""]).reduce((a, b) => (b.length > a.length ? b : a));

  // Finds any form of one entry from rules.js, and adds its plainer options.
  function findEntry({ masked, lower }, rules, { entry, forms, reason, prefix = "" }) {
    // The full search is slow, so leave out forms whose longest word isn't in the text.
    const possible = forms.filter((form) => lower.includes(longestWord(form)));
    if (!possible.length) return [];
    // Object.hasOwn stops a word like "constructor" from finding JavaScript's built-in one.
    const options = Object.hasOwn(rules.suggestions || {}, entry) ? rules.suggestions[entry] : [];
    const regex = wholeWords(possible.map((form) => prefix + toPattern(form)));
    return findAll(masked, regex, reason).map((match) => ({ ...match, options }));
  }

  // Where matches overlap, keeps the longest. Returns them in reading order.
  function dropOverlaps(matches) {
    const kept = [];
    const longestFirst = [...matches].sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
    for (const match of longestFirst) {
      if (!kept.some((k) => match.start < k.end && k.start < match.end)) kept.push(match);
    }
    return kept.sort((a, b) => a.start - b.start);
  }

  // ---------- one finder per signal ----------

  // Finds every form of the words in one set of lists. `explain` writes the reason for an entry.
  function findWords(context, rules, lists, explain) {
    const { verbs = [], nouns = [], adjectives = [], fixed = [] } = lists;
    const groups = [
      [verbs, verbForms],
      [nouns, nounForms],
      [adjectives, adjectiveForms],
      [fixed, (word) => [word]],
    ];
    return groups.flatMap(([entries, formsOf]) =>
      entries.flatMap((entry) =>
        findEntry(context, rules, { entry, forms: formsOf(entry), reason: explain(entry) }).map((m) => ({ ...m, entry }))
      )
    );
  }

  const findBannedWords = (context, rules) =>
    findWords(context, rules, rules.bannedWords, (entry) => `“${entry}” is on the list of words AI tools overuse.`);

  const findFormalWords = (context, rules) =>
    findWords(
      context,
      rules,
      rules.formalWords,
      (entry) => `“${entry}” is fine now and then, but AI tools use a lot of words like this. Try a plainer one.`
    );

  // Each one is built from the list of the same name under "patterns" in rules.js.
  const PATTERNS = {
    // The next word can't be "and" or "or", so "baking, making and eating" is left alone.
    afterComma: [
      (words) =>
        `(?<=,${SPACE})(?:(?:thereby|thus|further|often|ultimately|effectively)${SPACE})?${words}(?=${SPACE}(?!(?:and|or)${WORD_END})\\S)`,
      "AI tools often add an -ing phrase like this after a comma. Try a new sentence, or cut it.",
    ],
    itIs: [
      (words) => `it(?:['’]s|${SPACE}is)${SPACE}(?:(?:also|therefore)${SPACE})?${words}${SPACE}(?:to|that)`,
      "A common AI way to lead into a point. Try just saying it.",
    ],
    theOf: [
      (words) => `the${SPACE}${words}${SPACE}of`,
      "A vague phrase AI tools use a lot. Try saying what you mean directly.",
    ],
    aOf: [
      (words) => `an?${SPACE}(?:[\\p{L}-]+${SPACE})?${words}${SPACE}of`,
      "A vague phrase AI tools use a lot. Try naming the real things.",
    ],
    playsRole: [
      (words) => `play(?:s|ed|ing)?${SPACE}an?${SPACE}${words}${SPACE}role`,
      "A stock AI phrase. Try saying what it does.",
    ],
    thereAre: [
      (words) => `there${SPACE}are${SPACE}${words}`,
      "A common AI way to start a list. Try going straight to the first point.",
    ],
  };

  function findPatterns({ masked }, rules) {
    return Object.entries(PATTERNS).flatMap(([name, [build, reason]]) => {
      const words = rules.patterns[name] || [];
      if (!words.length) return [];
      const regex = wholeWords([build(`(?:${words.map(toPattern).join("|")})`)]);
      return findAll(masked, regex, reason);
    });
  }

  function findPhrases(context, rules) {
    return rules.phrases.flatMap((entry) => {
      const forms = [entry];
      if (/^it is /i.test(entry)) forms.push(entry.replace(/^it is /i, "it's "));
      return findEntry(context, rules, { entry, forms, reason: `“${entry}” is a stock phrase. Try cutting it.` });
    });
  }

  const CONTRASTS = (() => {
    // Up to `max` characters in the same sentence.
    const gap = (max) => `(?:(?!\\n[^\\S\\n]*\\n)[^.!?]){1,${max}}?`;
    const be = "(?:(?:it|this|that|he|she)(?:['’]s|\\s+is)|(?:they|we|you)(?:['’]re|\\s+are))";
    const beNot = `(?:${be}\\s+not|(?:it|this|that|he|she)\\s+isn['’]t|(?:they|we|you)\\s+aren['’]t)`;
    return [
      ["not only … but also", `not\\s+only${WORD_END}${gap(160)}${WORD_START}but(?:\\s+[\\p{L}'’]+){0,3}?\\s+also`],
      ["it's not X, it's Y", `${beNot}${WORD_END}${gap(160)}(?:[,;:—–]|\\s-)\\s*${be}`],
      ["not just X, but Y", `not\\s+(?:just|merely|simply)${WORD_END}${gap(80)}${WORD_START}but`],
    ].map(([name, pattern]) => [name, new RegExp(`${WORD_START}${pattern}${WORD_END}`, "giu")]);
  })();

  function findContrasts({ masked }) {
    return CONTRASTS.flatMap(([name, regex]) =>
      findAll(masked, regex, `This follows the “${name}” pattern. Try just making the point.`)
    );
  }

  function findTransitions({ sentences }, rules) {
    if (!rules.transitions.length) return [];
    const regex = wholeWords(rules.transitions.map(toPattern), "iu");
    return sentences.flatMap(({ start, text }) => {
      const hit = text.match(regex);
      if (!hit || hit.index !== 0) return [];
      const reason = "A formulaic way to start a sentence. It often reads fine without it.";
      return [{ start, end: start + hit[0].length, reason }];
    });
  }

  function findDashes({ masked }) {
    return [
      ...findAll(masked, /—/g, "An em dash. AI tools use dashes a lot, so any dash adds points."),
      ...findAll(masked, /–/g, "An en dash. AI tools use dashes a lot, so any dash adds points."),
    ];
  }

  function findThrees({ masked }) {
    const word = "\\p{L}[\\p{L}\\p{M}\\p{N}'’\\u2011\\-]*";
    // Finds ", middle item, and ". The items on each side are worked out from there.
    const middle = new RegExp(
      `,\\s+(?!(?:and|or|but|so|which|who)\\s)((?:${word}\\s+){0,2}${word}),\\s+(?:and|or)\\s+(?=\\p{L})`,
      "giu"
    );
    return [...masked.matchAll(middle)].flatMap((hit) => {
      const size = countWords(hit[1]);
      const before = masked.slice(Math.max(0, hit.index - 160), hit.index);
      const firstPart = before.match(/[^.,;:!?()\n—–]*$/u)[0];
      const firstWords = [...firstPart.matchAll(WORD)];
      if (!firstWords.length) return [];

      // A short item with a comma in front of it means the list has four or more items.
      const charBefore = before[before.length - firstPart.length - 1];
      if (charBefore === "," && firstWords.length <= 3) return [];

      const firstWord = firstWords[firstWords.length - Math.min(size, firstWords.length)];
      const start = hit.index - firstPart.length + firstWord.index;
      const lastStart = hit.index + hit[0].length;
      const last = masked
        .slice(lastStart, lastStart + 160)
        .match(new RegExp(`^${word}(?:[^\\S\\n]+${word}){0,${size - 1}}`, "u"))[0]
        // The item's length is a guess, so don't let it stop on a small word.
        .replace(/(?:\s+(?:the|a|an|of|to|in|on|for|with|and|or))+$/i, "");
      const reason = "One of many three-item lists. Try two items, or just the best one.";
      return [{ start, end: lastStart + last.length, reason }];
    });
  }

  function findWeakVerbs(context, rules) {
    const { verbs = [], afterToBe = [] } = rules.weakVerbs;
    const toBe = `(?:is|are|was|were|be|been|being)${SPACE}`;
    return [
      ...verbs.flatMap((entry) => {
        const reason = `“${entry}” is weak here. Try a more direct verb.`;
        return findEntry(context, rules, { entry, forms: verbForms(entry), reason });
      }),
      ...afterToBe.flatMap((entry) => {
        const reason = `“${entry}” is weak here. Say what it does instead.`;
        return findEntry(context, rules, { entry, forms: [entry], reason, prefix: toBe });
      }),
    ];
  }

  // Things people almost never leave in their own writing, but often paste from a chatbot.
  function findLeftovers({ masked }, rules) {
    const { phrases = [], placeholders = [], traces = [] } = rules.chatbotLeftovers || {};
    const lineStart = "(?<=^[^\\S\\n]*)";
    const markdown = "Markdown copied from a chatbot. It shows up as symbols in a normal document, so take it out.";
    const found = [
      ...findAll(masked, new RegExp(`${lineStart}#{1,6}[^\\S\\n]+[^\\n]*\\S`, "gmu"), markdown),
      ...findAll(masked, /\*\*(?=\S)[^*\n]{1,80}?(?<=\S)\*\*/gu, markdown),
      ...findAll(masked, new RegExp(`${lineStart}(?:-{3,}|\\*{3,}|_{3,})(?=[^\\S\\n]*$)`, "gmu"), markdown),
      ...findAll(
        masked,
        new RegExp(`(?<=^[^\\S\\n]*(?:[-*•+][^\\S\\n]+|#{1,6}[^\\S\\n]+)?)\\p{Extended_Pictographic}`, "gmu"),
        "Chatbots often start a line with an emoji. Try taking it out."
      ),
    ];
    if (phrases.length) {
      found.push(...findAll(masked, wholeWords(phrases.map(toPattern)), "Something a chatbot says to the person using it. Take it out."));
    }
    if (placeholders.length) {
      const words = placeholders.map(toPattern).join("|");
      const regex = new RegExp(`\\[[^\\S\\n]*(?:${words})[^\\]\\n]{0,40}\\]`, "giu");
      found.push(...findAll(masked, regex, "A placeholder left to fill in. Put in the real detail."));
    }
    if (traces.length) {
      found.push(...findAll(masked, wholeWords(traces.map(toPattern)), "A tracking code that chatbots add to links. Take it out of the link."));
    }
    return found;
  }

  function findTitleBullets({ masked }) {
    const indent = "(?<=^[^\\S\\n]*)";
    const marker = "(?:[\\-*•+–]|\\d+[.)])[^\\S\\n]+";
    const boldTitle = `${indent}(?:${marker})?\\*\\*[^*\\n]{1,60}?(?::\\*\\*|\\*\\*:)(?=[^\\S\\n]*\\S)`;
    const plainTitle = `${indent}${marker}\\p{Lu}[^\\s:]*(?:[^\\S\\n]+[^\\s:]+){0,4}:(?=[^\\S\\n]+\\S)`;
    const reason = "One of several “Title: text” lines. Try plain sentences.";
    return [boldTitle, plainTitle].flatMap((pattern) => findAll(masked, new RegExp(pattern, "gmu"), reason));
  }

  // ---------- scoring ----------

  // Turns a finder into a signal scored on matches per 100 words,
  // so a longer text isn't punished for its length.
  // With onePerEntry, a word that keeps coming up counts once. It's probably the topic.
  const byDensity = (find, { onePerEntry = false } = {}) => (context, rules, max, tuning) => {
    const { fullAt, startAt = 0, floor = 0, minCount = 1, minDensity = 0 } = tuning;
    const matches = dropOverlaps(find(context, rules));
    const count = onePerEntry ? new Set(matches.map((m) => m.entry)).size : matches.length;
    const perHundred = (count / context.densityWords) * 100;
    const found = count === matches.length ? `${count} found` : `${matches.length} found, ${count} different`;

    if (!count) return { points: 0, matches: [], detail: "None found." };
    if (count < minCount || perHundred < minDensity || perHundred <= startAt) {
      return { points: 0, matches: [], detail: `${found}, which isn't enough to count.` };
    }
    return {
      points: max * clamp(Math.max(floor, (perHundred - startAt) / (fullAt - startAt)), 0, 1),
      matches,
      detail: `${found}, or ${round1(perHundred)} per 100 words.`,
    };
  };

  function scoreBurstiness({ sentences }, rules, max, { fullAtStdDev, zeroAtStdDev, minSentences }) {
    // Headings and list fragments would make the rhythm look more varied than it is.
    const lengths = sentences.filter((s) => s.complete).map((s) => s.words);
    if (lengths.length < minSentences) {
      const detail = `Needs at least ${minSentences} full sentences. This text has ${lengths.length}.`;
      return { points: 0, matches: [], detail, measured: false };
    }
    const deviation = standardDeviation(lengths);
    return {
      points: max * clamp((zeroAtStdDev - deviation) / (zeroAtStdDev - fullAtStdDev), 0, 1),
      matches: [],
      detail: `Standard deviation is ${round1(deviation)} words. Below ${zeroAtStdDev} adds points.`,
      lengths,
      tip: "Try mixing short and long sentences.",
    };
  }

  function scoreContractions({ masked, scoredWords }, rules, max, { minWords, enoughAt }) {
    if (scoredWords < minWords) {
      return { points: 0, matches: [], detail: `Only checked in texts of ${minWords} words or more.`, measured: false };
    }
    const owners = rules.contractionWords.map(toPattern).join("|") || "(?!)";
    const contraction = `\\p{L}+(?:n['’]t|['’](?:re|ve|ll|m|d))|(?:${owners})['’]s`;
    const count = [...masked.matchAll(wholeWords([contraction]))].length;
    return {
      points: max * clamp(1 - ((count / scoredWords) * 100) / enoughAt, 0, 1),
      matches: [],
      detail: `${count} found in ${scoredWords} words. Fewer than ${enoughAt} per 100 words adds points.`,
      tip: "This is normal in formal writing, so don't add contractions just to lower the score.",
    };
  }

  function scorePlainWords({ masked, scoredWords }, rules, max, { minWords, enoughAt, fullAt }) {
    const words = rules.everydayWords;
    if (!words.length || scoredWords < minWords) {
      const detail = words.length ? `Only checked in texts of ${minWords} words or more.` : "No everyday words are listed.";
      return { points: 0, matches: [], detail, measured: false };
    }
    const count = [...masked.matchAll(wholeWords(words.map(toPattern)))].length;
    const perHundred = (count / scoredWords) * 100;
    return {
      points: max * clamp((enoughAt - perHundred) / (enoughAt - fullAt), 0, 1),
      matches: [],
      detail: `${count} found in ${scoredWords} words. Fewer than ${enoughAt} per 100 words adds points.`,
      tip: "These are words like “really”, “just” and “so”. Formal writing has few of them too, so don't add them just to lower the score.",
    };
  }

  const SIGNALS = [
    ["bannedWords", "Overused AI words", byDensity(findBannedWords)],
    ["formalWords", "Formal AI-style words", byDensity(findFormalWords, { onePerEntry: true })],
    ["patterns", "AI sentence patterns", byDensity(findPatterns)],
    ["phrases", "Stock phrases", byDensity(findPhrases)],
    ["burstiness", "Similar sentence lengths", scoreBurstiness],
    ["dashes", "Em and en dashes", byDensity(findDashes)],
    ["transitions", "Formulaic transitions", byDensity(findTransitions)],
    ["contrast", "Contrast tricks", byDensity(findContrasts)],
    ["ruleOfThree", "Rule of three", byDensity(findThrees)],
    ["weakVerbs", "Weak verbs", byDensity(findWeakVerbs)],
    ["contractions", "Few contractions", scoreContractions],
    ["boldBullets", "Title bullets", byDensity(findTitleBullets)],
    ["chatbotLeftovers", "Chatbot leftovers", byDensity(findLeftovers)],
    ["plainWords", "Few everyday words", scorePlainWords],
  ];

  function verdictFor(score, verdicts) {
    return verdicts.filter((verdict) => score >= verdict.from).at(-1);
  }

  const totalScore = (signals) => clamp(Math.round(signals.reduce((sum, s) => sum + s.points, 0)), 0, 100);

  // Compares two results using only the signals that could be measured in both. Otherwise, splitting
  // one sentence could raise the score just by making the text long enough for another signal.
  // "skipped" lists the signals this leaves out, if they added any points.
  function compare(before, after) {
    const pairs = before.signals.map((signal, i) => [signal, after.signals[i]]);
    const fair = pairs.filter(([a, b]) => a.measured === b.measured);
    return {
      before: totalScore(fair.map(([a]) => a)),
      after: totalScore(fair.map(([, b]) => b)),
      skipped: pairs.filter(([a, b]) => a.measured !== b.measured && a.points + b.points > 0).map(([a]) => a.label),
    };
  }

  function analyze(text, rules) {
    const masked = maskIgnored(text);
    const scoredWords = countWords(masked);
    const context = {
      masked,
      lower: masked.toLowerCase(),
      scoredWords,
      densityWords: Math.max(scoredWords, rules.shortTextWords),
      sentences: splitSentences(masked, rules.abbreviations),
    };

    const signals = SIGNALS.map(([id, label, scoreSignal]) => {
      const max = rules.weights[id];
      if (!max) return { id, label, max: 0, points: 0, matches: [], detail: "Switched off.", tip: "", lengths: [], measured: true };
      const { points, matches, detail, tip = "", lengths = [], measured = true } = scoreSignal(context, rules, max, rules.tuning[id]);
      return {
        id,
        label,
        max,
        points: round1(points),
        matches: matches.map((m) => ({ options: [], ...m, category: id, label, text: text.slice(m.start, m.end) })),
        detail,
        tip: round1(points) > 0 ? tip : "",
        lengths,
        measured,
      };
    });

    const score = totalScore(signals);
    return {
      score,
      verdict: verdictFor(score, rules.verdicts),
      tooShort: scoredWords < rules.shortTextWords,
      totalWords: countWords(text),
      scoredWords,
      signals,
      matches: signals.flatMap((s) => s.matches).sort((a, b) => a.start - b.start),
    };
  }

  // Cuts the text wherever a match starts or ends, so overlapping highlights can be drawn.
  // Each piece lists the matches that cover it, shortest first.
  function buildSegments(text, matches) {
    const edges = matches.flatMap((m) => [m.start, m.end]);
    const cuts = [...new Set([0, text.length, ...edges])].sort((a, b) => a - b);
    return cuts.slice(1).map((end, i) => ({
      text: text.slice(cuts[i], end),
      matches: matches
        .filter((m) => m.start <= cuts[i] && m.end >= end)
        .sort((a, b) => a.end - a.start - (b.end - b.start)),
    }));
  }

  // ---------- writing stats ----------

  // Close enough for a reading level: each run of vowels is a syllable, and a silent "e" isn't.
  function syllables(word) {
    const letters = word.toLowerCase().replace(/[^a-z]/g, "");
    if (!letters) return 0;
    if (letters.length <= 3) return 1;
    const trimmed = letters.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
    return Math.max(1, (trimmed.match(/[aeiouy]+/g) || []).length);
  }

  // Sentence count, average sentence length and the Flesch-Kincaid grade, a common reading level.
  // These are for information. They don't change the score.
  function stats(text, abbreviations = []) {
    const masked = maskIgnored(text);
    const words = masked.match(WORD) || [];
    const sentences = splitSentences(masked, abbreviations).length;
    if (!words.length) return { words: 0, sentences: 0, averageSentence: 0, grade: null };
    const perSentence = words.length / Math.max(1, sentences);
    const perWord = words.reduce((sum, word) => sum + syllables(word), 0) / words.length;
    const grade = 0.39 * perSentence + 11.8 * perWord - 15.59;
    return { words: words.length, sentences, averageSentence: round1(perSentence), grade: clamp(Math.round(grade), 1, 18) };
  }

  // The sentences with the most highlights, so you know where to start. Each needs two or more.
  // Ties stay in reading order.
  function hotSpots(text, matches, abbreviations = [], limit = 3) {
    return splitSentences(maskIgnored(text), abbreviations)
      .map(({ start, end }) => {
        const inside = matches.filter((m) => m.start >= start && m.start < end).sort((a, b) => a.start - b.start);
        return { start, end, text: text.slice(start, end), count: inside.length, first: inside[0] };
      })
      .filter((sentence) => sentence.count >= 2)
      .sort((a, b) => b.count - a.count || a.start - b.start)
      .slice(0, limit);
  }

  return {
    analyze, buildSegments, compare, countWords, hotSpots, maskIgnored, splitSentences, standardDeviation, stats, syllables, verdictFor,
  };
})();

if (typeof module !== "undefined") module.exports = Detector;

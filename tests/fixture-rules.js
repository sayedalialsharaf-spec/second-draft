// A small fixed config for detector.test.js, so editing rules.js can't break those tests.
// Every weight is 10, which makes the expected points easy to work out by hand.

module.exports = function makeRules() {
  return {
    weights: {
      bannedWords: 10, phrases: 10, dashes: 10, burstiness: 10, transitions: 10,
      contrast: 10, ruleOfThree: 10, weakVerbs: 10, contractions: 10, boldBullets: 10,
      formalWords: 10, patterns: 10, plainWords: 10, chatbotLeftovers: 10,
    },
    tuning: {
      bannedWords: { fullAt: 4 },
      phrases: { fullAt: 2 },
      dashes: { fullAt: 2, floor: 0.6 },
      burstiness: { fullAtStdDev: 2, zeroAtStdDev: 6, minSentences: 5 },
      transitions: { fullAt: 2 },
      contrast: { fullAt: 2 },
      ruleOfThree: { fullAt: 6, minCount: 3, minDensity: 2 },
      weakVerbs: { fullAt: 2 },
      contractions: { minWords: 100, enoughAt: 2 },
      boldBullets: { fullAt: 6, minCount: 3 },
      formalWords: { startAt: 1, fullAt: 5, minCount: 2 },
      patterns: { fullAt: 2 },
      plainWords: { minWords: 120, enoughAt: 2, fullAt: 0 },
      chatbotLeftovers: { fullAt: 2, floor: 0.6 },
    },
    shortTextWords: 40,
    verdicts: [
      { from: 0, id: "human", label: "Sounds human" },
      { from: 30, id: "mixed", label: "A few tells" },
      { from: 60, id: "ai", label: "Sounds AI" },
    ],
    bannedWords: {
      verbs: ["delve", "leverage", "unleash", "utilize", "carry", "plan", "align with"],
      nouns: ["tapestry", "landscape", "game-changer"],
      adjectives: ["seamless", "holistic", "valuable", "dynamic"],
      fixed: ["additionally", "cutting-edge"],
    },
    formalWords: {
      verbs: ["resonate"],
      nouns: ["insight"],
      adjectives: ["significant"],
      fixed: ["amid"],
    },
    patterns: {
      afterComma: ["making", "allowing"],
      itIs: ["important"],
      theOf: ["importance"],
      aOf: ["range", "sense"],
      playsRole: ["major", "vital"],
      thereAre: ["several"],
    },
    everydayWords: ["just", "really"],
    chatbotLeftovers: {
      phrases: ["certainly!", "as an ai language model"],
      placeholders: ["your", "company"],
      traces: ["utm_source=chatgpt.com"],
    },
    phrases: ["in today's world", "it is worth noting", "in conclusion"],
    transitions: ["furthermore", "additionally", "in addition"],
    weakVerbs: { verbs: ["serve as", "facilitate"], afterToBe: ["designed to"] },
    suggestions: { delve: ["dig", "look"], "in conclusion": ["so"], "serve as": ["is"], "designed to": ["for"] },
    contractionWords: ["it", "that"],
    abbreviations: ["dr", "e.g"],
  };
};

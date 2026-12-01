// Everything you can tune lives in this file.
// Edit it, save it, then reload index.html.

const RULES = {
  // Most points each signal can add. The defaults add up to 100.
  // Set a weight to 0 to switch that signal off.
  weights: {
    bannedWords: 25,
    phrases: 15,
    dashes: 10,
    burstiness: 15,
    transitions: 8,
    contrast: 7,
    ruleOfThree: 7,
    weakVerbs: 5,
    contractions: 4,
    boldBullets: 4,
  },

  // How quickly each signal reaches its full weight.
  // fullAt = matches per 100 words that earn every point. Lower is stricter.
  tuning: {
    bannedWords: { fullAt: 5 },
    phrases: { fullAt: 1.5 },
    // floor = share of the points that a single dash earns, in a text of any length.
    dashes: { fullAt: 1, floor: 0.6 },
    // Measured in words. Full points at or below fullAtStdDev, none at or above zeroAtStdDev.
    burstiness: { fullAtStdDev: 3, zeroAtStdDev: 8, minSentences: 5 },
    transitions: { fullAt: 1.5 },
    contrast: { fullAt: 1 },
    // Only flagged when there are at least minCount lists AND minDensity lists per 100 words.
    ruleOfThree: { fullAt: 2.5, minCount: 3, minDensity: 1 },
    weakVerbs: { fullAt: 1.5 },
    // Only checked from minWords up. No points once there are enoughAt contractions per 100 words.
    contractions: { minWords: 150, enoughAt: 0.75 },
    boldBullets: { fullAt: 2, minCount: 3 },
  },

  // Below this, the page says "Too short to judge well". It is also the smallest
  // length used for density, so one match in a tiny text can't max out a signal.
  shortTextWords: 40,

  // A score gets the last verdict whose "from" it reaches. Keep these in order.
  verdicts: [
    { from: 0, id: "human", label: "Sounds human" },
    { from: 30, id: "mixed", label: "A few tells" },
    { from: 60, id: "ai", label: "Sounds AI" },
  ],

  // Put a word in the group that fits, in its basic form. Its other forms are matched for you.
  // A hyphen also matches a space, so "cutting-edge" finds "cutting edge".
  bannedWords: {
    // delve -> delves, delved, delving. With several words, the first one changes.
    // Words ending in -ize also match the -ise spelling.
    verbs: [
      "align with", "boast", "bolster", "captivate", "commence", "delve",
      "embark", "emphasize", "empower", "enhance", "explore", "foster",
      "garner", "harness", "highlight", "leverage", "navigate",
      "pave the way", "showcase", "spearhead", "streamline", "underscore",
      "unleash", "unlock", "unpack", "utilize",
    ],
    // tapestry -> tapestries
    nouns: [
      "beacon", "framework", "game-changer", "interplay", "landscape",
      "realm", "synergy", "tapestry", "testament",
    ],
    // seamless -> seamlessly
    adjectives: [
      "commendable", "comprehensive", "crucial", "dynamic", "enduring",
      "groundbreaking", "holistic", "innovative", "intricate", "meticulous",
      "multifaceted", "noteworthy", "paramount", "pivotal", "revolutionary",
      "robust", "seamless", "transformative", "valuable", "vibrant",
    ],
    // Matched exactly as written.
    fixed: ["additionally", "cutting-edge", "ever-evolving"],
  },

  // Matched as written, ignoring capitals. "it is" also matches "it's".
  phrases: [
    "in today's fast-paced world",
    "in today's world",
    "in the ever-evolving landscape",
    "in recent years",
    "now more than ever",
    "first and foremost",
    "it is worth noting",
    "it is important to note",
    "needless to say",
    "it goes without saying",
    "in conclusion",
    "in summary",
    "to sum up",
    "all in all",
    "at the end of the day",
    "unlock the potential",
    "harness the power of",
    "take it to the next level",
    "embark on a journey",
    "drive meaningful impact",
    "bridging the gap",
    "i hope this helps",
  ],

  // Only flagged at the start of a sentence.
  transitions: [
    "furthermore", "moreover", "additionally", "subsequently",
    "in addition", "consequently", "as mentioned",
  ],

  weakVerbs: {
    // Other forms are matched too: serve as -> serves as, served as, serving as.
    verbs: ["serve as", "act as", "facilitate"],
    // Matched after is, are, was, were, be, been or being.
    afterToBe: ["designed to", "positioned to"],
  },

  // Plainer options shown when you hover over a highlight. They don't affect the score.
  // Write each word or phrase exactly as it appears in the lists above. Any you leave out
  // are still flagged, just without options.
  suggestions: {
    "align with": ["match", "fit"],
    "boast": ["have"],
    "bolster": ["support", "strengthen"],
    "captivate": ["interest", "grip"],
    "commence": ["start", "begin"],
    "delve": ["dig", "look"],
    "embark": ["start", "set out"],
    "emphasize": ["stress", "point out"],
    "empower": ["help", "let"],
    "enhance": ["improve"],
    "explore": ["look at", "study"],
    "foster": ["encourage", "build"],
    "garner": ["get", "earn"],
    "harness": ["use"],
    "highlight": ["show", "point out"],
    "leverage": ["use"],
    "navigate": ["handle", "find a way through"],
    "pave the way": ["make room", "prepare"],
    "showcase": ["show"],
    "spearhead": ["lead"],
    "streamline": ["simplify", "speed up"],
    "underscore": ["show", "stress"],
    "unleash": ["release", "set off"],
    "unlock": ["open up", "make possible"],
    "unpack": ["explain", "break down"],
    "utilize": ["use"],

    "beacon": ["guide", "example"],
    "framework": ["structure", "plan"],
    "game-changer": ["big change"],
    "interplay": ["link", "connection"],
    "landscape": ["field", "situation"],
    "realm": ["area", "field"],
    "synergy": ["teamwork"],
    "tapestry": ["mix"],
    "testament": ["proof", "sign"],

    "commendable": ["good", "impressive"],
    "comprehensive": ["full", "thorough"],
    "crucial": ["key", "important"],
    "dynamic": ["active", "changing"],
    "enduring": ["lasting"],
    "groundbreaking": ["new", "original"],
    "holistic": ["whole", "overall"],
    "innovative": ["new", "original"],
    "intricate": ["complex", "detailed"],
    "meticulous": ["careful"],
    "multifaceted": ["complex", "varied"],
    "noteworthy": ["important", "unusual"],
    "paramount": ["most important"],
    "pivotal": ["key", "important"],
    "revolutionary": ["new", "major"],
    "robust": ["strong", "reliable"],
    "seamless": ["smooth"],
    "transformative": ["major"],
    "valuable": ["useful"],
    "vibrant": ["lively"],

    "additionally": ["also"],
    "cutting-edge": ["latest", "modern"],
    "ever-evolving": ["changing"],

    "serve as": ["is", "was"],
    "act as": ["is", "was"],
    "facilitate": ["help", "run"],
  },

  // Words whose 's is a contraction ("it's"), not ownership ("Sam's").
  contractionWords: [
    "it", "that", "he", "she", "there", "here", "what", "who", "where",
    "when", "how", "let",
  ],

  // A full stop after one of these doesn't end a sentence. Leave off the last full stop.
  abbreviations: [
    "mr", "mrs", "ms", "dr", "prof", "st", "vs", "etc", "e.g", "i.e",
    "u.s", "u.k", "a.m", "p.m", "fig", "al", "jr", "sr",
  ],
};

if (typeof module !== "undefined") module.exports = RULES;

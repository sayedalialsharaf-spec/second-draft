// Everything you can tune lives in this file.
// Edit it, save it, then reload index.html.

const RULES = {
  // Most points each signal can add. Together they can pass 100, but the score stops there.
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

    // Extra points on top of the 100 above, tested on real AI and human writing.
    formalWords: 45,
    patterns: 20,
    plainWords: 6,
    chatbotLeftovers: 45,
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
    // startAt = matches per 100 words before points begin. People use these words too, just less often.
    formalWords: { startAt: 1, fullAt: 2.5, minCount: 2 },
    patterns: { fullAt: 2 },
    // Only checked from minWords up. Full points at fullAt everyday words per 100 or fewer,
    // and none from enoughAt up.
    plainWords: { minWords: 80, enoughAt: 1, fullAt: 0.2 },
    // One leftover earns floor x the weight (about 15 points), in a text of any length.
    chatbotLeftovers: { fullAt: 2, floor: 0.34 },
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
    fixed: ["additionally", "cutting-edge", "ever-evolving", "intricacies", "deep dive"],
  },

  // Normal words that AI tools use far more than people do. A few are fine, so they only
  // count when there are a lot of them. Grouped and matched like the words above.
  formalWords: {
    verbs: [
      "amplify", "cultivate", "demonstrate", "embody", "emerge", "encompass",
      "encourage", "engage", "ensure", "evoke", "evolve", "exemplify",
      "grapple", "hone", "illuminate", "instill", "maintain", "mitigate",
      "nurture", "prioritize", "promote", "redefine", "reflect", "remain",
      "resonate", "reveal", "strive", "surpass", "uncover",
    ],
    nouns: [
      "advancement", "challenge", "collaboration", "commitment", "complexity",
      "dedication", "discourse", "diversity", "dynamics", "essence", "growth",
      "impact", "implication", "importance", "individual", "insight",
      "myriad", "outcome", "plethora", "range", "resilience", "significance",
      "well-being",
    ],
    adjectives: [
      "captivating", "collective", "compelling", "complex", "considerable",
      "deeper", "diverse", "essential", "evolving", "exceptional",
      "heightened", "informed", "invaluable", "key", "notable", "nuanced",
      "ongoing", "overall", "poignant", "potential", "profound", "relevant",
      "renowned", "significant", "stark", "substantial", "unparalleled",
      "unwavering", "various", "vital",
    ],
    fixed: [
      "a sense of", "amid", "amidst", "deeply", "increasingly",
      "particularly", "the need for", "ultimately",
    ],
  },

  // Sentence patterns AI tools repeat. Each list fills in the … in the example above it.
  patterns: {
    // "It saves time, … work easier."
    afterComma: [
      "adding", "allowing", "contributing", "creating", "demonstrating",
      "driving", "emphasizing", "enabling", "encouraging", "enhancing",
      "ensuring", "fostering", "giving", "helping", "highlighting",
      "illustrating", "improving", "increasing", "leading", "making",
      "marking", "offering", "paving", "promoting", "prompting", "providing",
      "raising", "reducing", "reflecting", "reinforcing", "resulting",
      "revealing", "shaping", "showcasing", "signaling", "suggesting",
      "underlining", "underscoring",
    ],
    // "It is … to", "it's also … that"
    itIs: [
      "important", "essential", "crucial", "vital", "imperative",
      "necessary", "advisable", "a good idea",
    ],
    // "the … of"
    theOf: [
      "importance", "significance", "power", "impact", "complexities",
      "potential", "nuances", "implications",
    ],
    // "a … of", with or without another word first: "a wide range of"
    aOf: ["sense", "range", "variety", "wealth", "blend", "combination", "array"],
    // "plays a … role"
    playsRole: [
      "crucial", "key", "major", "vital", "important", "significant",
      "central", "pivotal", "critical", "essential", "big",
    ],
    // "There are …"
    thereAre: ["several", "various", "numerous", "a number of"],
  },

  // People use these a lot and AI tools rarely do. Very few of them adds a few points.
  everydayWords: [
    "very", "really", "just", "so", "quite", "actually", "pretty", "maybe",
    "got", "get", "gets", "getting", "thing", "things", "lot", "lots",
    "even", "still", "then",
  ],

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

    // From Wikipedia's "Signs of AI writing", kept because they passed testing on real writing.
    "stands as",
    "set the stage for",
    "sets the stage for",
    "setting the stage for",
    "nestled",
    "despite these challenges",

    // Typical of chatbot advice. None of these turned up in 500 human texts tested.
    "consult with",
    "carefully consider",
    "here are a few",
    "it's important to keep in mind",
    "it's also a good idea",
    "it's always a good idea",
    "it is generally",
    "can vary",
    "may vary",
    "can be a good",
    "this can help",
    "it is recommended",
  ],

  // From Wikipedia's "Signs of AI writing". People almost never leave these in their own work.
  // Markdown (# headings, **bold**, --- lines) and emoji at the start of a line are found for you.
  chatbotLeftovers: {
    // Matched as written, ignoring capitals.
    phrases: [
      "certainly!", "of course!", "great question!", "you're absolutely right",
      "i hope this helps", "would you like me to", "is there anything else i can",
      "here's a revised", "here is a revised", "here's an improved", "here is an improved",
      "here's a polished", "here is a polished", "here's a more", "here is a more",
      "as an ai language model", "as a large language model", "as an ai,",
      "my knowledge cutoff", "as of my last knowledge update", "as of my last training update",
      "up to my last training update", "i don't have personal opinions", "i don't have personal experiences",
    ],
    // Square brackets that start with one of these are a placeholder: [Your Name], [Company Name].
    placeholders: [
      "your", "insert", "company", "recipient", "hiring", "job title", "position", "date",
      "name", "address", "phone", "email", "school", "university", "city", "industry", "specific",
    ],
    // Bits of links and citations that chatbots leave behind.
    traces: [
      "utm_source=chatgpt.com", "utm_source=openai", "utm_source=copilot.com", "referrer=grok.com",
      "oaicite", "contentreference", "turn0search", "†source",
    ],
  },

  // Only flagged at the start of a sentence.
  transitions: [
    "furthermore", "moreover", "additionally", "subsequently",
    "in addition", "consequently", "as mentioned",
    "overall", "ultimately", "nonetheless", "nevertheless", "notably",
    "importantly", "firstly", "secondly", "lastly", "conversely",
    "in essence",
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
    "foster": ["build", "support"],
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
    "crucial": ["important", "main"],
    "dynamic": ["active", "changing"],
    "enduring": ["lasting"],
    "groundbreaking": ["new", "original"],
    "holistic": ["whole", "complete"],
    "innovative": ["new", "original"],
    "intricate": ["detailed", "complicated"],
    "meticulous": ["careful"],
    "multifaceted": ["varied", "complicated"],
    "noteworthy": ["important", "unusual"],
    "paramount": ["most important"],
    "pivotal": ["important", "main"],
    "revolutionary": ["new", "major"],
    "robust": ["strong", "reliable"],
    "seamless": ["smooth"],
    "transformative": ["major"],
    "valuable": ["useful"],
    "vibrant": ["lively"],

    "additionally": ["also"],
    "cutting-edge": ["latest", "modern"],
    "ever-evolving": ["changing"],
    "intricacies": ["details"],
    "deep dive": ["close look"],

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

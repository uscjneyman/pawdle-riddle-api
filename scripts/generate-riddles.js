const fs = require("fs");
const path = require("path");

const OUTPUT_PATH = path.join(__dirname, "..", "data", "riddles.json");

const LENGTHS = [4, 5, 6, 7, 8];
const PER_LENGTH = 50;
const DIFFICULTY_SPLIT = [
  { key: "easy", count: 17 },
  { key: "medium", count: 17 },
  { key: "hard", count: 16 }
];

const CATEGORY_CONFIG = {
  animals: {
    prompts: [
      "animal", "wildlife", "mammal", "bird", "reptile", "insect", "amphibian", "ocean animal", "pet", "predator"
    ],
    imagery: ["tracks in mud", "river spray", "night calls", "sunlit grass", "salt air"]
  },
  mystery: {
    prompts: [
      "mystery", "detective", "clue", "secret", "crime", "cipher", "investigation", "evidence", "spy", "enigma"
    ],
    imagery: ["a locked drawer", "footsteps in rain", "a torn note", "powder on glass", "a midnight corridor"]
  },
  science: {
    prompts: [
      "science", "physics", "chemistry", "biology", "astronomy", "genetics", "laboratory", "technology", "medicine", "engineering"
    ],
    imagery: ["chalk dust", "cold steel", "starlight", "a glowing screen", "a lab bench"]
  }
};

const RESERVE_WORDS = {};

const BANNED = new Set([
  "the", "and", "for", "you", "are", "its", "this", "that", "with", "from", "into", "onto", "they", "them",
  "then", "than", "your", "ours", "mine", "ours", "zon"
]);

const BAD_DEFINITION_PATTERNS = [
  /alternative form/i,
  /alternative spelling/i,
  /abbreviation/i,
  /acronym/i,
  /synonym of/i,
  /ellipsis of/i,
  /obsolete/i,
  /archaic/i,
  /surname/i,
  /given name/i,
  /initialism/i,
  /internet/i,
  /plural of/i,
  /past tense of/i,
  /present participle of/i,
  /variant of/i,
  /taxonomic/i,
  /genus of/i,
  /species of/i
];

const QUESTION_ENDINGS = [
  "What am I?",
  "Name me.",
  "Who am I?",
  "What is my one-word name?",
  "Can you name me?"
];

const OPENERS = [
  "I speak without saying my name.",
  "I hide in plain sight.",
  "I am easier to notice than to define.",
  "You know me by my work, not my face.",
  "Find me by meaning, not by letters.",
  "I stand in the room, unnamed and certain.",
  "I leave traces before I leave answers.",
  "I arrive quietly and change the scene.",
  "If you watch closely, I give myself away.",
  "Listen to the clue, not the noise."
];

const BRIDGES = [
  "In this scene,",
  "When the moment turns,",
  "If you follow the hint,",
  "In one breath,",
  "At the center of it all,",
  "In the middle of the story,",
  "When the lights dim,",
  "Under careful eyes,",
  "As the puzzle tightens,",
  "In plain daylight,"
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(arr, seed) {
  return arr[hash(seed) % arr.length];
}

function sanitizeWord(word) {
  return String(word || "").toLowerCase().replace(/[^a-z]/g, "").trim();
}

function cleanDefinition(def) {
  return String(def || "")
    .replace(/^to\s+/i, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.;:,]+$/g, "")
    .trim();
}

function definitionChunks(def) {
  const cleaned = cleanDefinition(def);
  if (!cleaned) return [];
  if (BAD_DEFINITION_PATTERNS.some((rx) => rx.test(cleaned))) return [];

  return cleaned
    .split(/;|,\s+or\s+|,\s+and\s+|\s+or\s+|\s+and\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10)
    .filter((s) => !BAD_DEFINITION_PATTERNS.some((rx) => rx.test(s)));
}

function grammarFix(s) {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,?.!])/g, "$1")
    .replace(/\bi am is\b/gi, "I am")
    .trim();
}

async function fetchPrompt(prompt) {
  const url = `https://api.datamuse.com/words?ml=${encodeURIComponent(prompt)}&md=dfp&max=1000`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Datamuse ${prompt} failed with ${response.status}`);
  }

  const rows = await response.json();
  return rows.map((row) => {
    const tags = row.tags || [];
    const defs = row.defs || [];
    const freqTag = tags.find((t) => t.startsWith("f:"));

    return {
      word: sanitizeWord(row.word),
      tags,
      defs: defs.map((d) => d.split("\t").slice(1).join(" ")),
      freq: freqTag ? Number(freqTag.slice(2)) : 0
    };
  });
}

function candidateOk(entry, length) {
  if (!entry.word || entry.word.length !== length) return false;
  if (!/^[a-z]+$/.test(entry.word)) return false;
  if (BANNED.has(entry.word)) return false;
  const minFreq = length <= 6 ? 1.0 : length <= 8 ? 0.6 : 0.25;
  if (entry.freq < minFreq) return false;

  const pos = new Set(entry.tags.filter((t) => ["n", "adj"].includes(t)));
  if (!pos.has("n") && !pos.has("adj")) return false;

  const chunks = entry.defs.flatMap(definitionChunks);
  if (chunks.length === 0) return false;

  if (/([a-z])\1\1/.test(entry.word)) return false;
  if (/[qxz]{2,}/.test(entry.word)) return false;

  return true;
}

function buildRiddle(category, difficulty, answer, chunks, used) {
  const categoryImage = pick(CATEGORY_CONFIG[category].imagery, `${answer}-img`);

  const chunkA = pick(chunks, `${answer}-a`);
  const chunkB = pick(chunks, `${answer}-b`);
  const chunkC = pick(chunks, `${answer}-c`);

  const framesEasy = [
    () => `${pick(OPENERS, answer + "-o1")} ${pick(BRIDGES, answer + "-b1")} I am ${chunkA}. ${pick(QUESTION_ENDINGS, answer + "-q1")}`,
    () => `Picture ${categoryImage}. I am ${chunkA}. ${pick(QUESTION_ENDINGS, answer + "-q2")}`,
    () => `I belong where you might notice ${categoryImage}. I am ${chunkA}, and sometimes ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q3")}`,
    () => `Here is my clue: ${chunkA}. If that is not enough, I can also be ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q4")}`,
    () => `${pick(BRIDGES, answer + "-b2")} think of something that is ${chunkA}. ${pick(QUESTION_ENDINGS, answer + "-q5")}`
  ];

  const framesMedium = [
    () => `${pick(OPENERS, answer + "-o2")} Near ${categoryImage}, I am ${chunkA}. At times I am also ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q6")}`,
    () => `I leave this trace: ${chunkA}. Then I shift and become ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q7")}`,
    () => `Do not chase letters. Chase meaning: ${chunkA}; in another light, ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q8")}`,
    () => `In the same story, I can be ${chunkA} and ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q9")}`,
    () => `One clue stands by ${categoryImage}: ${chunkA}. Another clue says ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q10")}`
  ];

  const framesHard = [
    () => `${pick(OPENERS, answer + "-o3")} ${pick(BRIDGES, answer + "-b3")} I am ${chunkA}; elsewhere I am ${chunkB}; in silence I am ${chunkC}. ${pick(QUESTION_ENDINGS, answer + "-q11")}`,
    () => `I am not named, only described: ${chunkA}, ${chunkB}, sometimes ${chunkC}. ${pick(QUESTION_ENDINGS, answer + "-q12")}`,
    () => `You will find me between ${categoryImage} and thought itself: ${chunkA}. Then ${chunkB}. ${pick(QUESTION_ENDINGS, answer + "-q13")}`,
    () => `Three shadows, one answer: ${chunkA}; ${chunkB}; ${chunkC}. ${pick(QUESTION_ENDINGS, answer + "-q14")}`,
    () => `If you can hold paradox, keep this: I am ${chunkA}, yet also ${chunkB}. In some corners, ${chunkC}. ${pick(QUESTION_ENDINGS, answer + "-q15")}`
  ];

  const frameGroups = difficulty === "easy" ? framesEasy : difficulty === "medium" ? framesMedium : framesHard;

  for (let i = 0; i < frameGroups.length; i += 1) {
    const frame = frameGroups[(hash(answer + difficulty + String(i)) + i) % frameGroups.length];
    const text = grammarFix(frame());
    if (!used.has(text)) {
      used.add(text);
      return text;
    }
  }

  // Last-resort unique variant if all frame outputs clash.
  const fallback = grammarFix(
    `${pick(OPENERS, answer + "-of")} ${pick(BRIDGES, answer + "-bf")} I am ${chunkA}. ${pick(QUESTION_ENDINGS, answer + "-qf")} [${hash(answer + difficulty).toString(36).slice(0, 3)}]`
  );
  used.add(fallback);
  return fallback;
}

async function gatherCategoryPool(category) {
  const prompts = CATEGORY_CONFIG[category].prompts;
  const byWord = new Map();

  for (const prompt of prompts) {
    const rows = await fetchPrompt(prompt);
    for (const row of rows) {
      if (!row.word) continue;

      if (!byWord.has(row.word)) {
        byWord.set(row.word, {
          word: row.word,
          tags: new Set(),
          defs: new Set(),
          freq: 0,
          hits: 0
        });
      }

      const entry = byWord.get(row.word);
      row.tags.forEach((t) => entry.tags.add(t));
      row.defs.forEach((d) => {
        const chunks = definitionChunks(d);
        chunks.forEach((c) => entry.defs.add(c));
      });
      entry.freq = Math.max(entry.freq, row.freq);
      entry.hits += 1;
    }
    console.log(`[seed] ${category}: fetched "${prompt}"`);
  }

  return [...byWord.values()].map((e) => ({
    word: e.word,
    tags: [...e.tags],
    defs: [...e.defs],
    freq: e.freq,
    hits: e.hits
  }));
}

function pickLengthRows(category, pool, length) {
  const candidates = pool
    .filter((entry) => candidateOk(entry, length))
    .sort((a, b) => {
      if (b.hits !== a.hits) return b.hits - a.hits;
      if (b.freq !== a.freq) return b.freq - a.freq;
      return a.word.localeCompare(b.word);
    });

  if (candidates.length < PER_LENGTH) {
    const reserves = (RESERVE_WORDS[category] && RESERVE_WORDS[category][length]) || [];
    for (const reserve of reserves) {
      const word = sanitizeWord(reserve.word);
      if (!word || word.length !== length) continue;
      if (candidates.some((c) => c.word === word)) continue;
      candidates.push({
        word,
        tags: ["n"],
        defs: [reserve.clue],
        freq: 2,
        hits: 1
      });
      if (candidates.length >= PER_LENGTH) break;
    }
  }

  if (candidates.length < PER_LENGTH) {
    throw new Error(`${category} length ${length} has ${candidates.length} usable candidates, need ${PER_LENGTH}`);
  }

  return candidates.slice(0, PER_LENGTH);
}

function assignDifficulties(rows) {
  const difficulties = [];
  for (const split of DIFFICULTY_SPLIT) {
    for (let i = 0; i < split.count; i += 1) difficulties.push(split.key);
  }
  return rows.map((row, i) => ({ ...row, difficulty: difficulties[i] }));
}

function validate(dataset) {
  const expectedPerCategory = LENGTHS.length * PER_LENGTH;

  for (const category of Object.keys(CATEGORY_CONFIG)) {
    const cat = dataset.filter((x) => x.category === category);
    if (cat.length !== expectedPerCategory) {
      throw new Error(`${category} count mismatch: ${cat.length}`);
    }

    for (const length of LENGTHS) {
      const bucket = cat.filter((x) => x.length === length);
      if (bucket.length !== PER_LENGTH) {
        throw new Error(`${category}/${length} mismatch`);
      }

      const uniqueAnswers = new Set(bucket.map((x) => x.answer));
      if (uniqueAnswers.size !== PER_LENGTH) {
        throw new Error(`${category}/${length} has duplicate answers`);
      }

      const byDiff = { easy: 0, medium: 0, hard: 0 };
      for (const row of bucket) byDiff[row.difficulty] += 1;
      if (byDiff.easy !== 17 || byDiff.medium !== 17 || byDiff.hard !== 16) {
        throw new Error(`${category}/${length} difficulty split mismatch`);
      }
    }
  }

  const uniqueRiddleTexts = new Set(dataset.map((x) => x.riddle));
  if (uniqueRiddleTexts.size !== dataset.length) {
    throw new Error("Duplicate riddle texts detected");
  }
}

async function main() {
  const dataset = [];
  const usedRiddleTexts = new Set();
  let id = 1;

  for (const category of Object.keys(CATEGORY_CONFIG)) {
    const pool = await gatherCategoryPool(category);

    for (const length of LENGTHS) {
      const rows = pickLengthRows(category, pool, length);
      const withDifficulty = assignDifficulties(rows);

      for (const row of withDifficulty) {
        const riddle = buildRiddle(category, row.difficulty, row.word, row.defs, usedRiddleTexts);
        dataset.push({
          id,
          category,
          length,
          difficulty: row.difficulty,
          riddle,
          answer: row.word
        });
        id += 1;
      }

      console.log(`[seed] ${category} length ${length}: built ${withDifficulty.length}`);
    }
  }

  validate(dataset);
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(dataset, null, 2));
  console.log(`[seed] wrote ${dataset.length} riddles to ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});

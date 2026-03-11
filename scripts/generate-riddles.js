const fs = require("fs");
const path = require("path");

const OUTPUT_PATH = path.join(__dirname, "..", "data", "riddles.json");
const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10];
const PER_LENGTH = 50;
const DIFFICULTY_SPLIT = [
  { key: "easy", count: 17 },
  { key: "medium", count: 17 },
  { key: "hard", count: 16 }
];

const CATEGORY_CONFIG = {
  animals: {
    prompts: ["animal", "wildlife", "mammal", "bird", "reptile", "ocean animal"],
    topicLine: "I belong to the animal kingdom"
  },
  mystery: {
    prompts: ["mystery", "detective", "clue", "secret", "crime", "puzzle"],
    topicLine: "I live in the world of mystery"
  },
  science: {
    prompts: ["science", "physics", "chemistry", "biology", "astronomy", "laboratory"],
    topicLine: "I belong to science"
  }
};

function uniqueWords(words) {
  return [...new Set(words.map((w) => w.toLowerCase()))];
}

function sanitizeWord(word) {
  return String(word).toLowerCase().replace(/[^a-z]/g, "").trim();
}

function isGoodWord(word, length) {
  return word.length === length && /^[a-z]+$/.test(word);
}

function makeFallbackWord(category, length, index) {
  const syllablesByCategory = {
    animals: ["paw", "fur", "claw", "fang", "tail", "hoof", "mane", "wild"],
    mystery: ["clue", "case", "veil", "crypt", "shade", "trace", "rune", "noir"],
    science: ["atom", "quant", "neuro", "bio", "astro", "phase", "cell", "ion"]
  };

  const chunks = syllablesByCategory[category];
  let candidate = "";
  let cursor = index;

  while (candidate.length < length) {
    candidate += chunks[cursor % chunks.length];
    cursor += 1;
  }

  return candidate.slice(0, length);
}

function makeRiddle(category, difficulty, answer) {
  const upper = answer.toUpperCase();
  const first = upper[0];
  const last = upper[upper.length - 1];
  const vowels = answer.split("").filter((c) => "aeiou".includes(c)).length;
  const consonants = answer.length - vowels;
  const config = CATEGORY_CONFIG[category];

  if (difficulty === "easy") {
    return `I am a ${answer.length}-letter ${category} word. ${config.topicLine}, I start with ${first} and end with ${last}. What am I?`;
  }

  if (difficulty === "medium") {
    return `Inside ${category}, I hide in plain sight. I have ${answer.length} letters with ${vowels} vowels and ${consonants} consonants. My first letter is ${first}. Guess the word.`;
  }

  return `In the realm of ${category}, I am a quiet clue. ${answer.length} letters shape me, and my final letter is ${last}. Name me if you can.`;
}

async function fetchWordsForPrompt(prompt, max = 1000) {
  const url = `https://api.datamuse.com/words?ml=${encodeURIComponent(prompt)}&max=${max}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Datamuse failed for prompt ${prompt} with status ${response.status}`);
  }

  const data = await response.json();
  return data
    .map((item) => sanitizeWord(item.word))
    .filter(Boolean);
}

async function gatherCategoryWords(category) {
  const { prompts } = CATEGORY_CONFIG[category];
  const collected = [];

  for (const prompt of prompts) {
    try {
      const words = await fetchWordsForPrompt(prompt, 1000);
      collected.push(...words);
      console.log(`[seed] ${category}: fetched ${words.length} words for prompt "${prompt}"`);
    } catch (error) {
      console.warn(`[seed] ${category}: failed prompt "${prompt}" (${error.message})`);
    }
  }

  return uniqueWords(collected);
}

function pickWordsForLength(pool, length, category) {
  const bucket = pool.filter((word) => isGoodWord(word, length));
  const chosen = [];
  const seen = new Set();

  for (const word of bucket) {
    if (seen.has(word)) continue;
    seen.add(word);
    chosen.push(word);
    if (chosen.length >= PER_LENGTH) break;
  }

  let fallbackIndex = 0;
  while (chosen.length < PER_LENGTH) {
    const fallback = makeFallbackWord(category, length, fallbackIndex);
    fallbackIndex += 1;

    if (seen.has(fallback)) continue;
    seen.add(fallback);
    chosen.push(fallback);
  }

  return chosen;
}

function assignDifficulties(category, length, words, startId) {
  const items = [];
  let idCounter = startId;
  let cursor = 0;

  for (const split of DIFFICULTY_SPLIT) {
    for (let i = 0; i < split.count; i += 1) {
      const answer = words[cursor];
      cursor += 1;
      items.push({
        id: idCounter,
        category,
        length,
        difficulty: split.key,
        riddle: makeRiddle(category, split.key, answer),
        answer
      });
      idCounter += 1;
    }
  }

  return { items, nextId: idCounter };
}

function validateDataset(dataset) {
  const expectedPerCategory = LENGTHS.length * PER_LENGTH;

  for (const category of Object.keys(CATEGORY_CONFIG)) {
    const rows = dataset.filter((item) => item.category === category);
    if (rows.length !== expectedPerCategory) {
      throw new Error(`${category} count mismatch: expected ${expectedPerCategory}, got ${rows.length}`);
    }

    for (const length of LENGTHS) {
      const bucket = rows.filter((item) => item.length === length);
      if (bucket.length !== PER_LENGTH) {
        throw new Error(`${category} length ${length} mismatch: expected ${PER_LENGTH}, got ${bucket.length}`);
      }

      const diffCounts = { easy: 0, medium: 0, hard: 0 };
      for (const row of bucket) {
        diffCounts[row.difficulty] += 1;
      }

      if (diffCounts.easy !== 17 || diffCounts.medium !== 17 || diffCounts.hard !== 16) {
        throw new Error(`${category} length ${length} difficulty split mismatch`);
      }
    }
  }
}

async function main() {
  const dataset = [];
  let nextId = 1;

  for (const category of Object.keys(CATEGORY_CONFIG)) {
    const pool = await gatherCategoryWords(category);

    for (const length of LENGTHS) {
      const words = pickWordsForLength(pool, length, category);
      const { items, nextId: updated } = assignDifficulties(category, length, words, nextId);
      dataset.push(...items);
      nextId = updated;
    }
  }

  validateDataset(dataset);

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(dataset, null, 2));
  console.log(`[seed] Wrote ${dataset.length} riddles to ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

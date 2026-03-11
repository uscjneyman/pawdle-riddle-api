const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3001;
const DATA_PATH = path.join(__dirname, "data", "riddles.json");

app.use(cors());
app.use(express.json());

function loadDataset() {
  if (!fs.existsSync(DATA_PATH)) {
    return [];
  }

  const raw = fs.readFileSync(DATA_PATH, "utf8");
  return JSON.parse(raw);
}

let riddles = loadDataset();

function filterRiddles(query) {
  const category = query.category ? String(query.category).toLowerCase() : null;
  const difficulty = query.difficulty ? String(query.difficulty).toLowerCase() : null;
  const length = query.length ? Number(query.length) : null;

  return riddles.filter((item) => {
    if (category && item.category !== category) return false;
    if (difficulty && item.difficulty !== difficulty) return false;
    if (length && item.length !== length) return false;
    return true;
  });
}

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    total: riddles.length,
    categories: ["animals", "mystery", "science"],
    lengths: [3, 4, 5, 6, 7, 8, 9, 10],
    difficulties: ["easy", "medium", "hard"]
  });
});

app.get("/api/meta", (_req, res) => {
  const counts = {};

  for (const item of riddles) {
    counts[item.category] = counts[item.category] || { total: 0, byLength: {}, byDifficulty: {} };
    counts[item.category].total += 1;
    counts[item.category].byLength[item.length] = (counts[item.category].byLength[item.length] || 0) + 1;
    counts[item.category].byDifficulty[item.difficulty] = (counts[item.category].byDifficulty[item.difficulty] || 0) + 1;
  }

  res.json({
    total: riddles.length,
    counts
  });
});

app.get("/api/riddles", (req, res) => {
  const filtered = filterRiddles(req.query);
  const limit = Math.max(1, Math.min(Number(req.query.limit) || 25, 200));

  res.json({
    total: filtered.length,
    items: filtered.slice(0, limit)
  });
});

app.get("/api/riddles/random", (req, res) => {
  const filtered = filterRiddles(req.query);

  if (filtered.length === 0) {
    return res.status(404).json({
      error: "No riddles found for the given filters"
    });
  }

  const pick = filtered[Math.floor(Math.random() * filtered.length)];
  return res.json(pick);
});

app.post("/api/reload", (_req, res) => {
  riddles = loadDataset();
  res.json({ ok: true, total: riddles.length });
});

app.listen(PORT, () => {
  console.log(`Pawdle Riddle API running on port ${PORT}`);
  console.log(`Loaded ${riddles.length} riddles from ${DATA_PATH}`);
});

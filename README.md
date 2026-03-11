# Pawdle Riddle API

Custom riddle API for Pawdle, designed to run on Heroku.

## Dataset rules implemented

- Categories: `animals`, `mystery`, `science`
- Word lengths: `3,4,5,6,7,8,9,10` (8 lengths)
- Riddles per category per length: `50`
- Total per category: `400`
- Total overall: `1200`
- Difficulty split per category+length bucket: `17 easy`, `17 medium`, `16 hard`

This keeps difficulty as even as possible while preserving exactly 50 entries per bucket.

## Local setup

```bash
npm install
npm run seed
npm start
```

Server runs on `http://localhost:3001` by default.

## API endpoints

- `GET /health`
- `GET /api/meta`
- `GET /api/riddles?category=animals&length=5&difficulty=medium&limit=25`
- `GET /api/riddles/random?category=science&length=7&difficulty=hard`
- `POST /api/reload` (reloads `data/riddles.json` from disk)

## Heroku deploy

```bash
heroku create pawdle-riddle-api
heroku git:remote -a pawdle-riddle-api
git add .
git commit -m "Initial Pawdle Riddle API"
git push heroku main
```

Heroku uses `Procfile`:

```txt
web: npm start
```

## Regenerate dataset

If you want a fresh riddle set:

```bash
npm run seed
```

This rewrites `data/riddles.json`.

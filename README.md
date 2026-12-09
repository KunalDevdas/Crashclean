# DevMate — PromptWars 2026 (Challenge 4: Developer Tools & AI Engineering)

DevMate is a lightweight, Gemini-style developer assistant that inspects uploaded files, project folders, diffs, logs, or git history and provides 4 focused workflows:

1. **Plain-English Log & Crash Explainer** — Pinpoints file & line number, explains root cause in plain English, and suggests a safe first check.
2. **One-Click Test & Edge-Case Catcher** — Generates runnable Vitest/Jest or pytest suites covering empty lists, time zones, nulls, and malformed formats.
3. **Stale-Branch & "Who Touched This?" Helper** — Flags stale/merged branches with a safe cleanup plan and surfaces inline context.
4. **Automatic Release & Standup Summarizer** — Turns commits, PRs, or changelogs into daily standup, manager, and release note updates.

## Local Development

```bash
npm install
npm run dev
```

## Run Tests & Build

```bash
npm test
npm run build
```

## Deploy

- **Vercel / Netlify**: Connect the repo; `vercel.json` and `netlify.toml` are preconfigured.
- **Google Cloud Run**:
  ```bash
  gcloud run deploy devmate --source . --port 8080 --allow-unauthenticated
  ```

# DevMate

**DevMate** is a lightweight, Gemini-style AI developer assistant built for **Challenge 4 (Developer Tools & AI Engineering)**. It inspects uploaded files, project folders, diffs, logs, or git history and provides 4 focused workflows plus a follow-up chatbot with direct Gemini handoff.

---

## Key Functions

1. **Plain-English Log & Crash Explainer**
   - Parses raw stack traces and server logs (Node/JS/TS, Python, Go, Java).
   - Pinpoints the likely file and line number.
   - Explains the root cause in plain human language and provides a safe first check (e.g., env vars, null/undefined guards, connection URLs).
2. **One-Click Test & Edge-Case Catcher**
   - Inspects uploaded code or diffs and extracts function signatures.
   - Generates runnable Vitest/Jest or pytest suites covering empty lists, `null`/`None`/`undefined`, time zone boundaries, and malformed inputs.
3. **Stale-Branch & "Who Touched This?" Helper**
   - Analyzes branch lists, commit logs, or code comments (`TODO`/`FIXME`/`HACK`).
   - Flags stale/merged branches with a safe `git` cleanup plan and surfaces inline context.
4. **Automatic Release & Standup Summarizer**
   - Summarizes commits, PRs, or changelogs into Daily Standup updates, Manager/Non-Technical summaries, and Draft Release Notes.
5. **Follow-Up Chat + Direct Gemini Handoff**
   - Answers quick questions locally in the chat stream.
   - For deeper questions, provides a one-click **Continue in Gemini →** button that opens Gemini with your full context and question pre-loaded (no manual copy-paste).

---

## How to Launch

### Local Development
```bash
npm install
npm run dev
```
Open the local URL printed in your terminal (e.g., `http://localhost:5173`).

### Run Tests & Production Build
```bash
npm test
npm run build
npm run preview
```

### Deploy to Vercel
```bash
npx vercel --prod
```
Or connect your GitHub repository in [vercel.com](https://vercel.com) — [vercel.json](vercel.json) is preconfigured (`npm run build` → `dist`).

### Deploy to Google Cloud Run
```bash
gcloud run deploy devmate --source . --port 8080 --allow-unauthenticated
```

---

## Judging Standards & Google Services Alignment

| Criterion | How DevMate Meets It |
| :--- | :--- |
| **01. Code Quality** | Modular TypeScript architecture (`src/types/`, `src/utils/`, `src/App.tsx`) with strict typing, clear naming, and zero-bloat CSS. |
| **02. Security** | Zero hardcoded API keys or secrets; environment-based config (`.env.example`), file size/type validation, and automatic skipping of `.git`/`node_modules`/binaries. |
| **03. Efficiency** | Lightweight Vite + React bundle (~77 kB gzipped JS), zero heavy UI frameworks, and fast client-side parsing. |
| **04. Testing** | Automated Vitest unit/integration suite (`src/utils/__tests__/devmate.test.ts`) covering file parsing and all 4 analysis engines. |
| **05. Accessibility** | Semantic HTML (`<aside>`, `<main>`, `<header>`, `<nav>`), ARIA labels, keyboard focus indicators, and high-contrast `#17161B` text on light/lavender surfaces. |
| **06. Problem Statement Alignment** | Focused strictly on Developer Tools & AI Engineering: crash explanation, edge-case testing, branch cleanup, and release/standup summaries. |
| **07. Use of Google Services** | Direct **Gemini** handoff (`https://gemini.google.com/app?q=...`), optional `VITE_GEMINI_API_KEY` support, and **Google Cloud Run** container deployment (`Dockerfile`). |

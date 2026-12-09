# DevMate

**DevMate** is a lightweight, Gemini-style AI developer assistant built with **Google Antigravity** for **PromptWars 2026 — Challenge 4 (Developer Tools & AI Engineering)**. It inspects uploaded files, project folders, diffs, logs, or git history and provides 4 focused developer workflows, dark/light theme modes, persistent user sessions, and a follow-up chat with direct Gemini handoff.

- **Live App (Vercel):** https://crashclean.vercel.app
- **GitHub Repository:** `https://github.com/KunalDevdas/Crashclean.git`

---

## Key Functions

1. **Plain-English Code, Folder & Crash Explainer**
   - Explains how uploaded code or any specific folder (e.g., `src/utils` or `api/`) works in plain English (purpose, data flow, key functions/exports, and file interactions).
   - Parses raw stack traces and server logs (Node/JS/TS, Python, Go, Java), pinpoints `file:line`, explains root cause in plain human language, and provides a safe first check.
2. **One-Click Test & Edge-Case Catcher**
   - Inspects uploaded code or diffs and extracts function signatures.
   - Generates runnable Vitest/Jest or pytest suites covering empty lists, `null`/`None`/`undefined`, time zone boundaries, and malformed inputs.
3. **Stale-Branch & "Who Touched This?" Helper**
   - Analyzes branch lists, commit logs, or code comments (`TODO`/`FIXME`/`HACK`).
   - Flags stale/merged branches with a safe `git` cleanup plan and surfaces inline context.
4. **Automatic Release & Standup Summarizer**
   - Summarizes commits, PRs, or changelogs into Daily Standup updates, Manager/Non-Technical summaries, and Draft Release Notes.
5. **Follow-Up Chat + Direct Gemini Handoff**
   - Answers quick questions locally in the chat stream (including *"how does `<folder>` work?"*).
   - For deeper questions, provides a one-click **Continue in Gemini →** button that opens Gemini with your full context and question pre-loaded (no manual copy-paste).
6. **Dark & Light Mode + User Sessions**
   - Accessible Dark (`#17161B`) and Light mode toggle persisted in `localStorage`.
   - Sign Up, Sign In (SHA-256 hashed credentials), and **Continue as Guest**, with saved session history scoped to the active user.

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
| **02. Security** | Zero hardcoded API keys or secrets; environment-based config (`.env.example`), SHA-256 auth hashing, file size/type validation, and automatic skipping of `.git`/`node_modules`/binaries. |
| **03. Efficiency** | Lightweight Vite + React bundle with dynamic `@google/genai` code-splitting, zero heavy UI frameworks, and fast client-side parsing. |
| **04. Testing** | Automated Vitest unit/integration suite (`src/utils/__tests__/devmate.test.ts`) covering file parsing, all 4 analyzers, Gemini fallback, theme persistence, and auth scoping. |
| **05. Accessibility** | Semantic HTML (`<aside>`, `<main>`, `<header>`, `<nav>`), ARIA labels, keyboard focus indicators, and high-contrast `#17161B` / `#F4F4FA` surfaces. |
| **06. Problem Statement Alignment** | Focused strictly on Challenge 4 (Developer Tools & AI Engineering): crash & folder explanation, edge-case testing, branch cleanup, and release/standup summaries. |
| **07. Use of Google Services** | Built with **Google Antigravity**, powered by `@google/genai` (`VITE_GEMINI_API_KEY`) + direct **Gemini** handoff (`https://gemini.google.com/app?q=...`), and **Google Cloud Run** container deployment (`Dockerfile`). |

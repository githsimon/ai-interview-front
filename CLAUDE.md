# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

`ai-interview-front` is a Vue 3 + TypeScript + Vite MVP frontend for an AI mock interview assistant. The current app covers email-code login, resume/question-bank upload entry points, interview session setup, browser speech recognition, transcript editing, quick-answer generation, and fallback demo answers when the backend is unavailable.

The matching backend is usually in the sibling repository `../ai-interview-server`. When changing API calls, verify backend controllers/DTOs there instead of guessing request or response shapes.

## Common Commands

```bash
npm run dev
```

Starts the Vite dev server bound to `127.0.0.1`. API calls under `/api` are proxied to `http://localhost:9080` by `vite.config.ts`.

```bash
npm run build
```

Runs `vue-tsc -b` and then `vite build`; use this as the main type-check and production build verification command.

```bash
npm run preview
```

Serves the built app locally on `127.0.0.1`.

There are currently no lint, unit-test, or single-test scripts in `package.json`.

## Architecture Notes

- `src/main.ts` is the only application entry; it mounts `src/App.vue` and imports `src/style.css` globally.
- `src/App.vue` currently contains the app state, TypeScript models, API helpers, speech-recognition flow, interview transcript logic, and all rendered views in one single-file component.
- `src/style.css` contains the global visual system, responsive layouts, dark “gitee-night” theme variables, workspace layout, interview room layout, modal styles, and breakpoints.
- There is no Vue Router, Pinia/Vuex, component library, or test framework configured yet. Do not introduce these unless the feature scope clearly needs them.

## Data and Flow

- Login state is held in `userEmail` and persisted in `localStorage` with the key `miaoshangan_user_email`.
- Auth endpoints are centralized in `authEndpoints`:
  - `POST /api/auth/login`
  - `POST /api/auth/email-code/send`
- Interview answer generation uses `POST /api/interview-sessions/{sessionId}/answer` through `interviewEndpoints.answer(sessionId)`.
- `requestJson` posts JSON, accepts backend envelopes with `success`, `code`, `message`, `msg`, `error`, and `data`, and treats non-`0`/`200`/`success` codes as business errors.
- If login fetch fails with a network `TypeError`, the app enters local demo mode. If answer generation fails, it creates a local fallback answer via `buildFallbackAnswer`.
- Resume and question-bank uploads are client-side simulated only: accepted extensions are `pdf`, `doc`, and `docx`, with a 10 MB max size.
- Interview text comes from manual input or Web Speech API results, becomes `interviewLines`, is synced into `chatLog`, and question-like lines are detected using punctuation plus `promptWords`.
- Quick answer requests send `sessionId`, `question`, `rawChatText`, `source`, `mode`, `audioMode`, and optional uploaded file names.

## Development Guidance

- Preserve the current Composition API style when editing `src/App.vue`; keep new state, computed values, and functions grouped near related logic.
- User-facing copy is Chinese; keep validation and error messages specific and actionable.
- Before modifying frontend API integration, confirm backend field names and error envelopes in the sibling backend repo.
- For UI changes, check responsive behavior at mobile and desktop widths because the app has separate workspace and interview-room layouts.
- Treat existing uncommitted changes as user work; do not revert unrelated edits.

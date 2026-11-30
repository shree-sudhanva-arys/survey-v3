# arys-survey-v3

Typeform-style rider survey (React + Vite) backed by Vercel Serverless Functions and MongoDB.

- Survey: `/`   Admin: `/#/admin` (passcode verified server-side via `ADMIN_PASS`, default `arys`)
- Wording and default settings: `src/config.js`
- Serverless endpoints: `api/health.js`, `api/survey/*`, `api/admin/*`
- Frontend API client: `src/lib/api.js`

## Setup

1. Copy `.env.example` to `.env` and set `MONGODB_URI`, `MONGODB_DB`, and `ADMIN_PASS`.
2. Install and run locally: `npm install && npm run dev` (Vite dev middleware runs `api/*` locally) or `vercel dev`.
3. On Vercel, add `MONGODB_URI`, `MONGODB_DB`, and `ADMIN_PASS` in Project Settings -> Environment Variables.

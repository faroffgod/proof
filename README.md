# Proof

Proof is a responsive accountability app for Android and Mac browsers. It is built with React, TypeScript, Vite, Tailwind CSS, and Supabase.

## Local setup

1. Run `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Apply `supabase/migrations/202612200001_initial_schema.sql` to the Supabase project.
4. Run `npm run dev`.

The publishable key is intended for browser use. Never put a Supabase secret or service-role key in a `VITE_` variable. The migration enables row-level security and creates a private evidence bucket.

## Deploy to Vercel

The project is a Vite single-page app. Vercel detects the build command and `dist` output; `vercel.json` sends deep links back to the app shell. Import the project from a Git provider or run the Vercel CLI from this directory. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Project Settings → Environment Variables, then redeploy. Add the production Vercel URL to Supabase Auth's Site URL and allowed redirect URLs.

## Current features

- Email/password sign-in, registration, and reset-link request
- User-scoped tasks, daily and weekly occurrences, live camera-only evidence capture, private evidence gallery, and daily reflection
- Streak counts and a yearly contribution heatmap
- Installable PWA manifest and service worker

Push notifications are not implemented yet. The current service worker handles PWA caching/update only. Notification preferences and subscription tables exist in the migration, but there is no subscription UI, VAPID sender, or scheduled Edge Function yet.

Evidence is captured through the browser camera rather than selected from the device gallery. This keeps the normal app flow focused on a fresh capture, but does not independently verify a photo's authenticity.

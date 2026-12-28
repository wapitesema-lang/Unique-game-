# SKY1 Bingo — Complete Project Handoff

**Last Updated:** 2026-12-28  
**App Name:** SKY1 (`metadata.json`)  
**Purpose:** Full-stack 75-ball Bingo game caller, cartela management system, financial ledger, and multi-shop Manager Back Office — supporting online cloud hosting (Express + PostgreSQL + optional Firebase Cloud Sync), installable PWA, and downloadable standalone offline/online packages.

---

## 1. Environments, URLs & Identifiers

| Item | Value |
| --- | --- |
| Development URL | `https://ais-dev-nbz54u3dzcnqdavu5wio2n-232706805038.europe-west3.run.app` |
| Shared Preview URL | `https://ais-pre-nbz54u3dzcnqdavu5wio2n-232706805038.europe-west3.run.app` |
| Published Custom URL | `https://sky1-studio.ai.studio` |
| GCP / Firebase Project | `valiant-firefly-fds98` |
| Firestore Database ID | `ai-studio-sky1-d428093c-2f95-4cfd-bfe5-7c8684b1394e` |
| Admin Google Email | `wapitesema@gmail.com` |
| Cloud SQL Instance | `ai-studio-d428093c` (`europe-west2`, PostgreSQL) |
| Server Port | `3000` (binds `0.0.0.0`, configurable via `PORT`) |

---

## 2. Tech Stack & Scripts

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `qrcode`, `vite-plugin-pwa`
- **Backend:** Express 4, `tsx`, Node.js built-ins (`crypto`, `zlib`, `fs/promises`)
- **Database:** PostgreSQL (`pg`) + Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **Optional Cloud Sync:** Firebase Auth (Google popup) + Cloud Firestore (`firebase`, `firebase-admin`)
- **Offline Build:** Dedicated Vite config (`vite.offline.config.ts`) + `scripts/build-offline.mjs` producing a single self-contained HTML file with inline CSS/JS, 800 seed cartelas, and 76 base64-encoded MP3 voice clips

### `package.json` Scripts
| Command | Action |
| --- | --- |
| `npm run dev` | Starts Express + Vite dev middleware (`tsx server.ts`) |
| `npm start` | Starts Express server (`tsx server.ts`; set `NODE_ENV=production` to serve `dist/`) |
| `npm run build` | Builds production frontend bundle (`vite build` → `dist/`) |
| `npm run build:offline` | Builds standalone single-file offline app (`offline-dist/SKY1-Bingo-Offline.html`) |
| `npm run preview` | Previews static Vite build |
| `npm run lint` | Runs TypeScript check (`tsc --noEmit`) |
| `npm run clean` | Removes `dist` and `server.js` |

---

## 3. Repository & File Map

```text
/
├── index.html                        # Online SPA entry (loads Google Fonts incl. Roboto Slab)
├── offline.html                      # Offline HTML shell (zero external requests, inline SVG icon)
├── package.json                      # Dependencies & scripts
├── package-lock.json
├── tsconfig.json                     # TS config (noEmit; excludes dist)
├── vite.config.ts                    # Online Vite + VitePWA config + /manager & /cards HTML transforms
├── vite.offline.config.ts            # Single-bundle offline build config (aliases Firebase to stubs)
├── eslint.config.js
├── metadata.json                     # App name/description/capabilities
├── .env.example                      # Environment variable template (no secrets)
├── README.md
├── PROJECT_HANDOFF.md                # This file
├── sky-cartelas-seed.json            # 800 default 5x5 cartelas (~392 KB, 33,603 lines)
├── firebase-applet-config.json       # Public Firebase client config
├── firebase-blueprint.json           # Firestore schema blueprint
├── firestore.rules                   # Firestore security rules
├── server.ts                         # Express backend (exports createApiApp()) + Vite/static hosting
├── vercel.json                       # Vercel rewrites (/api/* -> serverless, SPA routes -> index.html)
├── api/
│   └── index.ts                      # Vercel serverless Express entrypoint
├── scripts/
│   └── build-offline.mjs             # Inlines CSS/JS + 76 MP3s + seed cartelas into single HTML
├── offline-dist/
│   └── SKY1-Bingo-Offline.html       # Prebuilt ~6.88 MB standalone offline HTML (with markers)
├── public/
│   ├── *.png, *.svg                  # PWA icons (main, manager, cards)
│   ├── manager.webmanifest
│   ├── cards.webmanifest
│   └── assets/aistudio/*.mp3         # 76 caller audio clips (75 ball calls + 1 winner clip, ~4.4 MB)
└── src/
    ├── main.tsx                      # Online entry (registers SW + ErrorBoundary)
    ├── offline-main.tsx              # Offline entry (installs fetch shim, skips SW)
    ├── App.tsx                       # Root router (/, /m, /cards + hashchange listener) & operator app
    ├── index.css                     # Tailwind v4 + Play Bingo grid/card styling rules
    ├── components/
    │   ├── AccountManagerApp.tsx     # Back Office (/m, /manager, #/manager) + 6-tile Settings hub
    │   ├── AddCardView.tsx           # Create new cartelas
    │   ├── CardListView.tsx          # Browse/search/delete/share cartelas
    │   ├── CardsPlayerApp.tsx        # Public player card viewer (/cards, #/cards)
    │   ├── DashboardView.tsx         # Operator balance, KPIs, analytics, daily/total charts
    │   ├── ErrorBoundary.tsx         # Crash screen with Reload & Clear Cache buttons
    │   ├── GameBoardView.tsx         # Live 1-75 caller board, fullscreen, night/day, voice controls
    │   ├── OfflineIndicator.tsx      # Offline status badge (auto-hidden inside offline HTML)
    │   ├── PlayBingoView.tsx         # Setup screen: stake, house cut, card selection grid
    │   ├── PWAInstallButton.tsx      # Install prompt helper
    │   ├── SettingView.tsx           # Operator settings + Offline ZIP / Single .html download
    │   ├── ShareCardsAppModal.tsx    # Shareable cards app modal & QR code
    │   └── Sidebar.tsx               # Black auto-collapsing navigation drawer
    ├── db/
    │   ├── index.ts                  # pg Pool + Drizzle db instance
    │   ├── schema.ts                 # 12 PostgreSQL tables
    │   ├── bingoStore.ts             # Atomic DB transactions, unique 12-char ID allocator, copy cards
    │   ├── users.ts                  # Firebase-linked SQL user helpers
    │   └── drizzle.config.ts         # drizzle-kit config
    ├── hooks/
    │   ├── useOnlineStatus.ts
    │   └── usePWAInstall.ts
    ├── lib/
    │   ├── firebase-admin.ts         # Firebase Admin SDK helper
    │   └── zipBuilder.ts             # Pure Node.js PKZIP (DEFLATE + CRC32) archive generator
    ├── middleware/
    │   └── auth.ts                   # Auth middleware helper
    ├── offline/
    │   ├── offlineFetchShim.ts       # Full localStorage-backed /api/* simulator (game + manager + cards)
    │   ├── firebaseStub.ts           # Zero-network stub aliased in offline build
    │   ├── firebaseAuthStub.ts       # Zero-network firebase/auth stub
    │   └── cloudLedgerStub.ts        # Zero-network cloudLedger stub
    ├── types/
    │   ├── bingo.ts
    │   └── manager.ts
    └── utils/
        ├── activeGameStorage.ts
        ├── ballAudioMap.ts           # Ball 1-75 MP3 path map + offline base64 hook
        ├── bingo.ts
        ├── bingoDb.ts                # IndexedDB wrapper
        ├── callerAudio.ts            # Web Audio API playback + data-URI decoder + winner audio hook
        ├── cartelaStorage.ts         # Local + server cartela sync & BroadcastChannel
        ├── cloudLedger.ts            # Optional Firestore operator/ledger sync
        ├── firebase.ts               # Firebase client init (guarded against restricted contexts)
        ├── ledgerStorage.ts          # History, daily ledger & settings sync
        ├── patterns.ts               # Winning pattern definitions & previews
        ├── sound.ts
        └── standaloneCardsApp.ts     # Player-only offline card HTML generator
```

> **Asset Hygiene Note:** `public/assets/aistudio/` also holds 16 old uploaded screenshots/videos (~14.5 MB) used during design iterations. The `/api/manager/online-full-zip` bundler automatically skips non-MP3 files in `public/assets/aistudio/` and keeps only the 76 required `.mp3` files.

---

## 4. Environment Variables

Variables actually read by the codebase:

| Variable | Required | Where Read | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | Prod: yes | `server.ts` | Must be `production` on external hosts so Express serves `dist/` instead of Vite dev middleware |
| `PORT` | Optional | `server.ts` | Defaults to `3000` |
| `DATABASE_URL` | Alt to `SQL_*` | `src/db/index.ts`, `src/db/drizzle.config.ts` | Single Postgres URI for Vercel / Neon / Supabase / Render (SSL enabled by default unless `SQL_SSL=false`) |
| `SQL_HOST` | If no `DATABASE_URL` | `src/db/index.ts`, `src/db/drizzle.config.ts` | PostgreSQL hostname |
| `SQL_DB_NAME` | If no `DATABASE_URL` | `src/db/index.ts`, `src/db/drizzle.config.ts` | Database name |
| `SQL_USER` | If no `DATABASE_URL` | `src/db/index.ts` | App runtime DB username |
| `SQL_PASSWORD` | If no `DATABASE_URL` | `src/db/index.ts` | App runtime DB password |
| `SQL_SSL` | Optional | `src/db/index.ts`, `src/db/drizzle.config.ts` | Set `true` for SSL with `SQL_HOST`, or `false` to disable SSL on `DATABASE_URL` |
| `SQL_ADMIN_USER` | Schema push | `src/db/drizzle.config.ts` | Optional (falls back to `SQL_USER` or `DATABASE_URL`) |
| `SQL_ADMIN_PASSWORD` | Schema push | `src/db/drizzle.config.ts` | Optional (falls back to `SQL_PASSWORD` or `DATABASE_URL`) |
| `SESSION_SECRET` | Optional | `server.ts` | Recommended on serverless; if omitted, server persists a generated secret in `app_secrets` |

---

## 5. Database Schema (PostgreSQL + Drizzle)

Defined in `src/db/schema.ts` (**12 tables**):

1. `users` — Linked Firebase Auth accounts (`id`, `uid`, `email`, `created_at`).
2. `manager_auth` — Single-row (`id = 1`) Manager scrypt password hash & salt.
3. `managed_users` — Operator accounts (`id` = unique 12-char alphanumeric ID, `username`, `display_name`, scrypt hash/salt, `balance`, `status`, `total_credited`, `total_deducted`, `total_game_fees`, `total_bet_handled`, `games_count`, timestamps).
4. `account_transactions` — Immutable financial ledger (`credit`, `deduct`, `game_fee`).
5. `game_control` — Single-row (`id = 1`) global lock & notice banner.
6. `cartelas` — PK `(username, id)`; stores `card_number` and 5×5 `columns` JSONB (`0` = FREE center).
7. `cartelas_meta` — Tracks per-operator seed initialization and `seed_version`.
8. `cartelas_deleted` — PK `(username, card_id)`; tombstones preventing deleted cards from re-syncing.
9. `game_history` — PK `(username, id)`; round records (`played_at`, `cartela_count`, `stake_amount`, `commission_percent`, `called_count`, `winner_card_number`).
10. `daily_ledger` — PK `(username, date_key)`; non-decreasing daily accounting totals.
11. `user_settings` — Per-username JSONB settings (plus global defaults row via `GLOBAL_SETTINGS_KEY`).
12. `app_secrets` — Persistent server key/value store (session signing secret).

### Persistence Layers
- **Primary (Authoritative):** PostgreSQL via Drizzle ORM (`server.ts` + `src/db/bingoStore.ts`).
- **Optional Cloud Sync:** Firebase Auth (Google) + Firestore (`ai-studio-sky1-d428093c-2f95-4cfd-bfe5-7c8684b1394e`) for permanent cross-device operator balance/ledger sync.
- **Browser Cache:** `localStorage` + IndexedDB (`src/utils/bingoDb.ts`) for instant load and offline caching.

---

## 6. Complete Backend API Reference (`server.ts`)

### Operator Auth & Round Control
- `GET /api/operator/status` — Returns `{ accountsRequired, globalLocked, notice }`
- `POST /api/operator/login` — Operator username/password login (issues signed token/cookie)
- `POST /api/operator/logout` — Clears session
- `GET /api/operator/me` — Validates active operator session & returns user + gameControl
- `POST /api/operator/start-round` — Atomically checks block/lock/balance and charges round fee

### Operator Data (`requireOperatorAuth`)
- `GET /api/cartelas`
- `POST /api/cartelas`
- `POST /api/cartelas/sync`
- `DELETE /api/cartelas/:id`
- `GET /api/history`
- `POST /api/history`
- `PATCH /api/history/:id`
- `POST /api/history/sync`
- `GET /api/settings`
- `PUT /api/settings`

### Public Endpoints
- `GET /api/public/cards/:username` — Public cartela list for `/cards` viewer
- `GET /api/offline-html` — Downloads standalone single-file offline HTML (personalizes with operator's live cartelas & profile if authenticated; otherwise base seed)
- `GET /api/offline-zip` — Downloads extractable `SKY1-Bingo-Offline.zip` (`SKY1-Bingo-Offline.html`, `Start-SKY1-Offline.bat`, `README.txt`)

### Manager Auth & Back Office
- `GET /api/manager/auth/status`
- `POST /api/manager/auth/setup` — One-time initial manager password setup
- `POST /api/manager/auth/login`
- `PATCH /api/manager/auth/password` (`requireManagerAuth`)
- `GET /api/manager/overview` (`requireManagerAuth`) — All users, transactions, history, summary, gameControl
- `POST /api/manager/users` (`requireManagerAuth`) — Create shop/operator with unique 12-char alphanumeric ID
- `POST /api/manager/users/:id/balance` (`requireManagerAuth`) — Credit/deduct Birr + transaction log
- `PATCH /api/manager/users/:id/status` (`requireManagerAuth`) — Set `active` / `blocked`
- `PATCH /api/manager/users/:id/password` (`requireManagerAuth`) — Reset operator password
- `DELETE /api/manager/users/:id` (`requireManagerAuth`)
- `POST /api/manager/copy-cartelas` (`requireManagerAuth`) — Copy cartelas between users (`merge` | `replace`)
- `PATCH /api/manager/control` (`requireManagerAuth`) — Global lock, notice, broadcast settings
- `GET /api/manager/backup` (`requireManagerAuth`) — Full JSON backup (includes password hashes/salts for exact restore)
- `POST /api/manager/restore` (`requireManagerAuth`) — Restores full JSON backup
- `GET /api/manager/offline-full-html` (`requireManagerAuth`) — Full offline HTML (Game + Manager + Cards + all users/cartelas/history/settings, **no password hashes**)
- `GET /api/manager/offline-full-zip` (`requireManagerAuth`) — Full offline ZIP (`SKY1-Bingo-Full.html`, `Start-Game.bat`, `Start-Manager.bat`, `Start-Cards.bat`, `README.txt`)
- `GET /api/manager/online-full-zip` (`requireManagerAuth`) — Full deployable online project ZIP (source code, `api/`, `vercel.json`, DB schema, 76 MP3s, 800 seed cartelas, prebuilt offline HTML, `manager-backup.json`, `Start-Online-Server.bat`, `README-DEPLOY.txt`; skips non-MP3 chat media & secrets)
- `GET /api/manager/project-handoff` (`requireManagerAuth`) — Downloads this `PROJECT_HANDOFF.md` file

### SPA HTML Routes
- `/`, `/*` — Main Bingo Game
- `/manager`, `/manager/*`, `/m`, `/m/*`, `#/manager`, `#/m` — Account Manager Back Office
- `/cards`, `/cards/*`, `#/cards` — Public Cards Viewer

---

## 7. Key Product & UI Specifications (Do Not Regress)

- **Operator Login Screen:** Dark midnight-navy radial gradient card, warm cream-gold `SKY1 BINGO` title, white `Username:` / `Password:` inputs, bright cyan `Login` button (`#20bff6`), subtle `Save login on this device` checkbox, quiet `Google Cloud Sync` & `PC App` below card (Cloud button auto-hidden in offline HTML).
- **Balance Visibility:** Displayed **only on Dashboard**, with enlarged bold `User` & `Balance` typography and scaled-up dashboard metrics/tables.
- **Sidebar Menu:** Pure black background (`bg-black`), white/blue contrast items, red `LOG OUT`, **auto-collapses on all screen sizes** after any click.
- **Play Bingo Setup Header:** Compact `h-[46px]` bar showing only `[☰] Your User ID: <id> [Copy]`.
- **Play Bingo Card Selection Grid:** 21 columns (`>= 768px`), 87% width, exact 6 visible rows with bottom margin, white card container (`border: 1.5px solid #cbd5e1`), flat borderless unselected tiles (`bg-[#eaecf0] text-[#1e293b]`, `border-radius: 7px`), selected blue (`#2563eb`), `Roboto Slab` font at `font-weight: 1000` (renders at native max `900`), `5px–7px` gaps.
- **House Commission Options:** `[10, 15, 20, 25, 30, 40]` in both `PlayBingoView.tsx` and `SettingView.tsx` (`0%` removed).
- **Counters:**
  - Setup screen `Games Played:` = **daily-only** counter (tracks local dateKey across midnight).
  - Active Game Board `BINGO GAME #` = **cumulative all-time** counter across all days.
- **Active Game Board:** Outer app header hidden; single-row top bar with `[☰]` | bold uppercase operator display name | `[Voice Mute]` `[Voice Select]` `[Fullscreen]` `[Night/Day Theme Toggle]`. Large bold 1–75 board tiles.
- **Manager Back Office (`/m`):** Dark navy header (`#0d1633`), collapsible drawer (7 items: `Dashboard`, `Weekly Reports`, `Shops`, `Admin PKG`, `Transactions`, `Settings`, `Sign Out`), and 6-tile **Settings hub** (`User control`, `Create`, `Copy Cards`, `Shop ID`, `Game Analytics`, `Download App`).
- **Download App Panel (Manager → Settings → Download App):** Side-by-side cards:
  - Left: **Offline Full App** (`Offline Full (ZIP)` + `Single .html`)
  - Right: **Online Full App** (`Online Full (ZIP)`)
  - Below: **Project Handoff** (`Download Handoff (.md)`)
- **Operator Offline Download (Game → Setting):** `Download Offline ZIP` (primary) + `Single .html` (secondary), hidden when already running inside offline HTML.
- **Unique User IDs:** Always server-generated 12-character mixed alphanumeric IDs (`allocateUniqueUserId`); client `userId` patches are ignored/stripped.

---

## 8. Offline Standalone HTML Architecture

Built via `npm run build:offline` (`scripts/build-offline.mjs` + `vite.offline.config.ts`):
- Aliases `firebase/auth`, `src/utils/firebase.ts`, and `src/utils/cloudLedger.ts` to zero-network stubs (`src/offline/*.ts`).
- Embeds all 76 MP3s as base64 data URIs in `window.__SKY1_OFFLINE_AUDIO__`.
  - `ballAudioMap.ts` returns embedded data URIs when present.
  - `callerAudio.ts` decodes `data:` URIs via `atob` directly into Web Audio `ArrayBuffer` (no `fetch()` / no `file://` CORS failures).
- Uses `src/offline/offlineFetchShim.ts` to intercept `/api/*` requests and persist per-user state in `localStorage` (`sky1_offline_full_store_v2`), supporting multi-user creation in `#/manager`, `Copy Cards`, balance/status/password management, and `#/cards`.
- Contains comment markers replaced on the fly by `server.ts` during personalized/full downloads:
  - `/*SKY1_FULL_MODE_START*/.../*SKY1_FULL_MODE_END*/`
  - `/*SKY1_FULL_DATA_START*/.../*SKY1_FULL_DATA_END*/`
  - `/*SKY1_PROFILE_START*/.../*SKY1_PROFILE_END*/`
  - `/*SKY1_CARTELAS_START*/.../*SKY1_CARTELAS_END*/`
- Kept **outside** `public/` so `vite-plugin-pwa` does not attempt to precache the 6.88 MB file.
- Run `npm run build:offline` after any frontend or offline shim changes to refresh `offline-dist/SKY1-Bingo-Offline.html`.

---

## 9. Deployment Guide (Vercel / Render / VPS / Local Server)

### A. Vercel (Game + `/m` Manager + `/cards` Together)
The project ships with `vercel.json` and `api/index.ts` (wraps `createApiApp()` from `server.ts`).
1. **Push or Upload Code:** Push to GitHub and import into Vercel (or extract `SKY1-Bingo-Online-Full.zip`).
2. **Provision PostgreSQL:** Attach Neon / Supabase / Vercel Postgres / Render Postgres / Cloud SQL.
3. **Add Vercel Environment Variables:**
   - Either `DATABASE_URL` (SSL enabled automatically unless `SQL_SSL=false`) **or** `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_SSL=true`.
   - Recommended: `SESSION_SECRET` (long random string).
4. **Push Database Schema (once):**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
5. **Deploy & Restore Data:**
   - Vercel runs `npm run build`, serves `dist/` (including `/`, `/m`, `/manager`, `/cards`), and routes `/api/*` to `api/index.ts` (bundling `sky-cartelas-seed.json`, `offline-dist/SKY1-Bingo-Offline.html`, and `PROJECT_HANDOFF.md`).
   - Open `https://<your-app>.vercel.app/m`, set your Manager password, then go to **Settings → User control → Restore** and upload `manager-backup.json` to migrate users, balances, cartelas, and history.
6. **Firebase Authorized Domains (if using Google Cloud Sync):** Add `<your-app>.vercel.app` under Firebase Console → Authentication → Settings → **Authorized domains**.

### B. Render / VPS / Local Server
1. **Get Full Source:** Push via GitHub **or** extract `SKY1-Bingo-Online-Full.zip` downloaded from `/m` → **Settings → Download App → Online Full (ZIP)**.
2. **Provision PostgreSQL:** Create a Postgres database (Render Postgres, Cloud SQL, Neon, Supabase, or local).
3. **SSL Configuration:** Set `SQL_SSL=true` when using `SQL_HOST` with an SSL-enforced Postgres instance (or pass `DATABASE_URL`, which enables SSL automatically unless `SQL_SSL=false`).
4. **Render Web Service Settings:**
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Env Vars:** `NODE_ENV=production`, `DATABASE_URL` (or `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_SSL=true`), optional `SESSION_SECRET`, `PORT`
5. **Push Database Schema:**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
6. **Restore Existing Data (Users, Passwords, Balances, Cartelas, History):**
   - Open `https://<your-domain>/m`, set the Manager password, go to **Settings → User control → Restore**, and select `manager-backup.json`.
7. **Firebase Authorized Domains (if using Google Cloud Sync):**
   - Add your live hosting domain (e.g. `your-app.onrender.com`) in Firebase Console → Authentication → Settings → **Authorized domains**.
8. **Static Host Warning:** Do **not** deploy this full-stack app to GitHub Pages (static hosting cannot run Express/PostgreSQL). Keep `vite.config.ts` `base` at `/` (not a repo subpath).

---

## 10. Security Notes & Known Caveats

- Passwords in PostgreSQL are hashed with per-user salted `scrypt` (`server.ts`).
- `GET /api/manager/backup` and `manager-backup.json` inside `/api/manager/online-full-zip` include password hashes/salts exclusively behind `requireManagerAuth` so accounts restore identically.
- `GET /api/manager/offline-full-html` and `/api/manager/offline-full-zip` strip password hashes/salts completely (exported users can be assigned new local passwords inside offline `#/manager`).
- Do **not** leave `NODE_ENV` unset/development in production on non-Vercel Node hosts (Express will try to start Vite dev middleware).
- `src/db/index.ts` and `src/db/drizzle.config.ts` default to SSL enabled when `DATABASE_URL` is set (override with `SQL_SSL=false`), and SSL disabled when using `SQL_HOST` unless `SQL_SSL=true`.
- `vite.offline.config.ts` uses `__dirname` and `inlineDynamicImports`, which currently emit harmless Vite 8 deprecation warnings during `npm run build:offline` (build succeeds cleanly in ~4s).

# SKY1 Bingo

Full-stack Bingo caller, Cartela manager, and Back Office Manager application built with **React + TypeScript + Vite + Express + PostgreSQL (Drizzle ORM)**.

> **Important:** Because this app includes a Node.js backend (`server.ts`) and a PostgreSQL database, it **cannot** run on static-only hosts like GitHub Pages. Run it locally or deploy it on a Node.js + PostgreSQL host (e.g. Render, Railway, Fly.io, Cloud Run, or a VPS).

## 1. Install Dependencies

```bash
npm install
```

## 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your PostgreSQL database credentials:

```bash
cp .env.example .env
```

Required variables:
- `SQL_HOST`
- `SQL_DB_NAME`
- `SQL_USER`
- `SQL_PASSWORD`
- `PORT` (defaults to `3000`)
- `APP_URL`

Optional (for pushing the schema with Drizzle Kit):
- `SQL_ADMIN_USER`
- `SQL_ADMIN_PASSWORD`

## 3. Push the Database Schema

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

## 4. Run in Development

```bash
npm run dev
```

Open `http://localhost:3000` (Game), `http://localhost:3000/m` (Manager), or `http://localhost:3000/cards` (Public Card List).

## 5. Build & Run in Production

```bash
npm run build
NODE_ENV=production npm start
```

# VoiceBridge AI — Frontend

React + TypeScript + Vite + Tailwind CSS + Zustand + LiveKit React SDK frontend for **VoiceBridge AI** (real-time two-way Tamil/Tanglish ↔ English voice translation meetings).

## Local Development

```bash
npm install
npm run dev
```

By default, `vite.config.ts` proxies `/api` and `/ws` to `http://localhost:8000`.

## Production Build

```bash
npm run build
```

## Deploy to Vercel

1. Push this `frontend` folder to its own GitHub repository.
2. In Vercel → **Add New Project** → import the repository.
3. Framework preset: **Vite** (Root Directory: `./`).
4. Add Environment Variables:
   - `VITE_API_BASE_URL` = `https://<your-backend>.onrender.com`
   - `VITE_WS_BASE_URL` = `wss://<your-backend>.onrender.com`
5. Click **Deploy**. (`vercel.json` handles React Router SPA fallback automatically.)

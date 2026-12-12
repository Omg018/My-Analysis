# Deploying for Mobile Access (all free tier)

## Can I just upload it to Render and be done?

Almost – Render can host **both** the frontend and the backend for free, but it can't do it with zero input:

- Render deploys from a **GitHub repository**, not a folder upload.
- The app needs a **database** – Render can create a free Postgres for you (the repo's `render.yaml` does this).
- Two values must be filled once: the **frontend URL** and the **API URL**.

Everything else is automated by the Blueprint file in this repo.

---

## Option A (recommended): one Render Blueprint

`render.yaml` in the repo root already defines all three resources:

| Resource | What it is |
|---|---|
| `omniverse-db` | Free Postgres database |
| `omniverse-api` | Express backend (free web service) |
| `omniverse-web` | React frontend (static site) |

### Steps

1. Push this project to a GitHub repository.
2. In Render: **New → Blueprint** → connect the repo → **Apply**.
3. When prompted, enter:
   - **CORS_ORIGIN** = your frontend URL, e.g. `https://omniverse-web.onrender.com`
   - **VITE_API_URL** = your API URL + `/api`, e.g. `https://omniverse-api.onrender.com/api`
4. Wait for the deploy. Open the frontend URL on your phone and sign in with
   `owner@omniverselogix.com` / `admin123` (change it as soon as possible).

> If Render appends a suffix to the service names (e.g. `omniverse-api-1`), use the actual URLs shown in the dashboard for the two values.

### Free-tier limits
- The API **sleeps after ~15 min idle** – the first request afterwards takes ~30 s.
- Uploaded files (client documents, logo) live on a temporary disk and are **lost on redeploy**.
- Render's free Postgres has storage/time limits – if it expires, create a free [Neon](https://neon.tech) database and change `DATABASE_URL` to its connection string.

### Optional: load demo data
After the first deploy, open the API service **Shell** on Render and run:
```bash
npx tsx prisma/seed.ts
```

---

## Option B: Firebase Hosting (frontend) + Render (backend) + Neon (database)

Use this if you specifically want Firebase for the UI.

1. **Neon** – create a project at https://neon.tech and copy the connection string.
2. **Render** – create a Web Service from the repo with root dir `backend`:
   - Build: `npm install && node scripts/use-postgres-schema.mjs && node node_modules/prisma/build/index.js generate --schema prisma/schema.postgres.prisma && node node_modules/typescript/bin/tsc`
   - Start: `node node_modules/prisma/build/index.js db push --schema prisma/schema.postgres.prisma && node dist/server.js`
   - Env: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN=https://<your-firebase-project>.web.app`
3. **Firebase**:
   ```powershell
   cd frontend
   npm install -g firebase-tools
   firebase login
   # set your project id in .firebaserc, then:
   $env:VITE_API_URL="https://<service-name>.onrender.com/api"
   npm run build
   firebase deploy --only hosting
   ```

---

## Local mobile preview (no accounts, fastest)

```powershell
# backend
cd backend; npm run dev

# frontend (second terminal)
cd frontend; npm run dev -- --host
```

Open `http://<your-PC-LAN-IP>:5173` on your phone (same Wi-Fi).

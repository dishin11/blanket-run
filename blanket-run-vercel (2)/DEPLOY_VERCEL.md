# Deploying Blanket Run to Vercel

All project files are at the root of this zip (`package.json`, `vercel.json`, `index.html`, `src/`, `api/`).

## Option 1: Deploy directly with Vercel CLI
1. Unzip this archive into a folder and open a terminal inside it.
2. Run:
   ```bash
   npm install --include=dev --legacy-peer-deps
   npx vercel --prod
   ```

## Option 2: Deploy from GitHub
1. Push all files from this archive directly to your GitHub repository root.
2. In Vercel, click **Add New → Project**, import your repository, and click **Deploy**.
   - **Install Command**: `npm install --include=dev --legacy-peer-deps`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`

> **Tip:** If you previously uploaded the older zip that had a nested `blanket-run/` folder, set **Root Directory** to `blanket-run` in Vercel **Project Settings → General**, or replace the repo files with this flat-root zip.

## Required Step for Google Sign-In
After deployment gives you a `https://<your-app>.vercel.app` domain:
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Add `<your-app>.vercel.app`.

# ZEROBOTS — Internal Employee Dashboard

Internal company dashboard built with **Next.js (App Router)**, **React**, **Auth.js (NextAuth v5)**, **Google Authenticator (TOTP 2FA)**, and **Cloud Firestore** (with local SQLite fallback for offline development).

## Live Dashboard Link

- **Open Dashboard:** [https://zerobots-dashboard--zerobots-website.us-east4.hosted.app](https://zerobots-dashboard--zerobots-website.us-east4.hosted.app)
- **Firebase Console:** [https://console.firebase.google.com/project/zerobots-website/apphosting](https://console.firebase.google.com/project/zerobots-website/apphosting)

### Give It a Clean Company Link (e.g. `dashboard.zerobots.com`)
1. Open **[Firebase Console → App Hosting → `zerobots-dashboard`](https://console.firebase.google.com/project/zerobots-website/apphosting)**.
2. Go to **Settings → Domains → Add custom domain** and enter `dashboard.zerobots.com` (or `portal.zerobots.com`).
3. Add the DNS TXT/A/CNAME record shown by Firebase in your domain registrar—Firebase provisions free SSL automatically.

---

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Locally, `.env.local` enables **Demo Preview Login** (`ENABLE_DEMO_LOGIN="true"`) and stores data in `data/zerobots.db` (`node:sqlite`).

---

## Free Employee Login Setup (Google Workspace / Microsoft 365)

1. **Google Workspace / Google OAuth:**
   - Go to [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) and create an **OAuth Client ID** (Web application).
   - Authorized redirect URI:
     - Local: `http://localhost:3000/api/auth/callback/google`
     - Live: `https://zerobots-dashboard--zerobots-website.us-east4.hosted.app/api/auth/callback/google`
   - Store keys with `npx.cmd -y firebase-tools@latest apphosting:secrets:set`:
     - `AUTH_GOOGLE_ID`
     - `AUTH_GOOGLE_SECRET`
2. **Restrict to `@zerobots.com`:**
   - Set `ALLOWED_EMAIL_DOMAIN="zerobots.com"` and `ENABLE_DEMO_LOGIN="false"` in `apphosting.yaml`, then redeploy:
     ```bash
     npx.cmd -y firebase-tools@latest deploy --only apphosting
     ```

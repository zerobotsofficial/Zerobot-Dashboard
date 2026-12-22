# Company Hub — Next.js + React Dashboard

Internal company dashboard built with **Next.js (App Router)**, **React**, and **Auth.js (NextAuth v5)** for **free unlimited employee login**.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. By default, `.env.local` enables **Demo Preview Login** (`ENABLE_DEMO_LOGIN="true"`) so you can test employee, manager, and admin views right away.

---

## Free Employee Login Setup (Unlimited Employees)

Auth.js is open-source and free. You only connect a free OAuth app from your company's existing email provider and restrict login to your domain:

1. **Google Workspace / Google OAuth (Free):**
   - Go to [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) and create an **OAuth Client ID** (Web application).
   - Authorized redirect URI:
     - Local: `http://localhost:3000/api/auth/callback/google`
     - Production: `https://your-domain.com/api/auth/callback/google`
   - Put `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` in `.env.local` (or your hosting provider's environment variables).
2. **Microsoft 365 / Entra ID (Free):**
   - Register an app in [Microsoft Entra](https://entra.microsoft.com) with redirect URI `https://your-domain.com/api/auth/callback/microsoft-entra-id`.
   - Put `AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`, and `AUTH_MICROSOFT_ENTRA_ID_ISSUER` in your environment variables.
3. **Restrict Access to Your Company Domain:**
   - Set `ALLOWED_EMAIL_DOMAIN="yourcompany.com"` (e.g., `zerobots.com`).
   - `src/auth.ts` automatically rejects anyone whose verified email does not end in `@yourcompany.com`.
   - Set `ENABLE_DEMO_LOGIN="false"` and generate a strong `AUTH_SECRET` (`npx auth secret`) before deploying.

---

## Free Hosting Options for Next.js

1. **Cloudflare Workers / Pages (Free Tier):** Supports full-stack Next.js via `@opennextjs/cloudflare`. Plus **Cloudflare Zero Trust Access** is free for up to **50 users** if you want an extra network-level gate.
2. **Netlify (Free Starter Plan):** Supports Next.js App Router SSR + Auth.js API routes out of the box from GitHub.
3. **Vercel (Hobby Plan):** Free for personal/non-commercial testing & hobby deployments (note: commercial company apps require Pro on Vercel, whereas Cloudflare / Netlify / self-hosted Docker or Render allow broader use—check each provider's terms for your company).
4. **Firebase App Hosting / Google Cloud Run:** Generous free monthly quota for containerized or Next.js apps.

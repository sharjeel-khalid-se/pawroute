# PawRoute — Solo Mobile Pet Grooming Booking & Automation System

Lightweight booking, missed-call text-back, zip-code route gatekeeper, coat-photo matting buffer, and 1-click `$50` no-show protection built for **1-van US mobile pet groomers** on a **$0 starter stack** (Next.js 16 + Supabase + Stripe Test Mode + Google Calendar + Twilio + local n8n).

---

## Routes & Screens

| Route | Who Uses It | Purpose |
|---|---|---|
| `/` (`/?preset=desert-dogs-boise`) | Cold DM Prospects | Personalized 45-second interactive demo + Grand Slam Offer |
| `/book/[slug]` | Pet Parents | 30-sec mobile booking: zip route check, coat photo upload, matting buffer, Stripe card-on-file & A2P SMS opt-in |
| `/van/[slug]?key=<token>` | Groomer (inside van) | 1-screen daily route schedule, coat photos, tap-to-map/call, `Mark Done`, `1-Click No-Show ($50)` |
| `/onboarding` | Agency / Groomer | 10-minute setup sheet generating live `/book`, `/van`, `.ics` feed, and carrier call-forwarding codes |
| `/operator` | You (Agency) | Protected by `OPERATOR_PASSCODE`: Pilot ROI proof, 13-lead Cold DM tracker, A2P controls, integration health |
| `/privacy` & `/terms` | Twilio A2P Reviewers | Compliance pages linked in booking footer |

---

## Local Setup (Windows PowerShell)

Use `npm.cmd` and `n8n.cmd` in PowerShell if execution policy blocks `.ps1` shims.

```powershell
cd "D:\Business Research\pawroute\pawroute"
npm.cmd install
npm.cmd run dev
```

Open:
- `http://localhost:3000/?preset=desert-dogs-boise` — Cold DM Demo
- `http://localhost:3000/book/am-grooms` — Real Booking Portal
- `http://localhost:3000/onboarding` — 10-Min Van Setup Sheet
- `http://localhost:3000/operator` — Agency Operator Console

---

## Optional Live Integrations (Add to `.env.local`)

1. **Stripe Card-on-File (`$0` Test Mode):** Set `STRIPE_SECRET_KEY=sk_test_...` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...`.
2. **Day-1 Email Alerts (`$0`):** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (e.g., Gmail App Password or Resend SMTP).
3. **Google Calendar (`$0`):** Create OAuth Web credentials in Google Cloud Console with redirect URI `https://YOUR_DOMAIN/api/integrations/google/callback` and set `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`.
4. **Twilio Missed-Call Text-Back (`~$1.15/mo` when live):** Set `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN`, point Voice webhook to `/api/webhooks/twilio/voice` and Messaging webhook to `/api/webhooks/twilio/sms`, and start with `a2p_status = day1_email_fallback` until A2P 10DLC approves.
5. **n8n Workflows (`$0` local via `n8n.cmd start`):** Import the 4 JSON files in [`n8n/`](./n8n) and set `N8N_WEBHOOK_BASE_URL=http://127.0.0.1:5678/webhook`.

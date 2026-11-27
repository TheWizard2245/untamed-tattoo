# VTS INK — web app

Next.js (React) version of the biomechanical VTS INK site: landing page,
portfolio, and a five-step booking flow that emails each request to Ben with
the client's photos and signature attached. Installable on phones ("Add to
Home Screen").

Includes an **owner dashboard at `/admin`** (password login) where the owner can,
without touching code:

- **Bookings**: see every request from the booking form, set a date/time and
  accept, decline, cancel or mark done, track deposits, keep private notes, add
  phone/walk-in bookings, and view everything on a month calendar. Accepted
  bookings go onto his **Google Calendar**, and busy days on that calendar grey
  out on the public booking form.
- **Sales pop-ups**: create sales (badge, headline, message, picture, button),
  schedule start/end dates, switch them on and off, preview them live.
- **Artist profile**: change the profile photo, name, tagline and bio.
- **Portfolio**: add photos (many at once), replace, caption, hide, delete,
  and drag to reorder.

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Without email settings, submitted bookings are printed in the terminal
instead of emailed, so you can test freely. To try the dashboard locally, put
`ADMIN_PASSWORD=anything` in `.env.local` and open http://localhost:3000/admin.
Without storage connected, dashboard data is saved under `.data/` (git-ignored).

## Go live (Vercel, free tier)

1. Push this repo to GitHub, then at [vercel.com](https://vercel.com) → **Add New Project** →
   import the repo and set **Root Directory** to `vts-ink-app`.
2. Make a free [Resend](https://resend.com) account → **API Keys** → create one.
3. In Vercel → Project → **Settings → Environment Variables**, add (see `.env.example`):
   - `RESEND_API_KEY` — the key from step 2
   - `BOOKING_EMAIL_TO` — Ben's email
   - `BOOKING_EMAIL_FROM` — leave as `VTS INK Bookings <onboarding@resend.dev>` to start.
     Resend's test sender can only deliver to the email you signed up with, so sign
     up with Ben's email, or verify a domain in Resend and use an address on it.
4. Redeploy. Bookings now land in Ben's inbox; replying goes straight to the client.

### Turn on the owner dashboard

1. Vercel → Project → **Settings → Environment Variables**: add `ADMIN_PASSWORD`
   (and optionally `ADMIN_SESSION_SECRET`, any long random string).
2. Vercel → **Storage → Create → Blob**, access **Public**, connect it to this
   project. (This adds `BLOB_STORE_ID`.) Site photos, sales and the
   portfolio are saved here.
3. Vercel → **Storage → Create → Blob** again, access **Private**, connect it
   with the environment variable prefix **`BOOKINGS`** (this adds
   `BOOKINGS_STORE_ID`). Bookings hold personal and medical
   details, so they're kept in this private store and only shown to the
   logged-in owner.
4. Redeploy, then go to `https://www.vtsink.com/admin`.

The 45 portfolio photos in `public/images` are the starting point. Once the
owner changes the portfolio in the dashboard, the dashboard's list is what shows.

## Where things live

| Path | What |
|---|---|
| `lib/config.ts` | Settings: studio/address, work days, booking window, deposit policy, Instagram |
| `lib/booking.ts` | Questions, validation (runs in the browser **and** on the server), email summary |
| `app/page.tsx` | Home: logo, Ben, book button |
| `app/portfolio/` + `components/Gallery.tsx` | Portfolio — every image in `public/images/portfolio` (thumbnail of the same name in `public/images/thumbs`) |
| `app/book/` + `components/booking/` | Booking flow: calendar, uploads (shrunk in the browser), signature pad, review |
| `app/api/book/route.ts` | Receives a booking, re-validates it, emails it via Resend |
| `app/api/availability/route.ts` | Calendar hook (see below) |
| `app/globals.css` | Biomech theme (+ sale pop-up styles) |
| `app/admin/` | Owner dashboard: login, bookings, sales, profile, portfolio; `actions.ts` / `bookings-actions.ts` do the saving |
| `components/admin/` | Dashboard screens |
| `components/SalePopup.tsx` | The public sale pop-up |
| `lib/content.ts` | Saves/loads sales, profile and portfolio (Vercel Blob, or `.data/` locally) |
| `lib/bookings-store.ts` | Saves/loads bookings + their photos (private Blob store) |
| `lib/gcal.ts` | Google Calendar (events + busy days) |
| `lib/auth.ts` | Dashboard password login |

## Google Calendar

Uses a Google Cloud **service account** (no sign-in pop-ups, nothing for the owner
to re-connect).

1. In [Google Cloud Console](https://console.cloud.google.com/): create a project,
   then **APIs & Services → Library → Google Calendar API → Enable**.
2. **IAM & Admin → Service Accounts → Create service account** (no roles needed).
   Open it → **Keys → Add key → JSON**. A `.json` file downloads.
3. In Google Calendar (signed in as VTSmade@gmail.com): **Settings → the calendar →
   Share with specific people → add the service account's email** with
   **"Make changes to events"**.
4. In Vercel add:
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`: `client_email` from the JSON file
   - `GOOGLE_PRIVATE_KEY`: `private_key` from the JSON file (paste it all,
     including `-----BEGIN PRIVATE KEY-----`)
   - `GOOGLE_CALENDAR_ID`: `VTSmade@gmail.com`
5. Redeploy. In the dashboard's Bookings tab, click **Test connection**.

What it does:
- **Accept** a booking → event "Tattoo: *client name*" with contact details,
  the idea, deposit status and a link back to the booking. Changing the time
  updates the event; cancelling or declining removes it.
- Any **busy** event on that calendar (all-day or timed) greys out that day on the
  public booking calendar. Events marked "Free" don't. Accepted bookings in the
  dashboard also block their day, even before Google is connected.
- The service account can't send Google invites to clients (that needs a
  Workspace account), so confirm with the client by text/email from the
  booking page.

# Shows

A personal live music app for Albany, NY. Open it on your phone and add it to your home screen.

- **For you:** shows ranked by your Spotify listening (top artists, follows, recent plays, genres)
- **Walkable:** within about 1.5 miles of Albany Med (Lark Hall, The Egg, Empire Live, the Palace…)
- **Nearby:** everything in the Capital Region, by date
- **Road trips:** your favorite artists touring within the distance you set
- **Saved:** shows you starred. Every show also has Tickets and Add to calendar.

## How it works

- `scripts/fetch-events.mjs` runs every morning in GitHub Actions (`.github/workflows/refresh-events.yml`).
  It pulls Ticketmaster events within 60 miles and reads event data from local venue pages
  (Lark Hall and Empire Live on AXS, Bandsintown Albany, Upstate Concerts), then writes `data/events.json`.
  To add a venue, add its calendar URL to `SCRAPE_SOURCES` in `scripts/venues.mjs`.
- The app is plain HTML/JS hosted on GitHub Pages. There's no build step and no server.
- Spotify sign-in happens on your phone (PKCE flow). Your taste and keys stay in the phone's browser storage.

## One-time setup

1. **GitHub Pages:** repo Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/`.
   (Pages on a private repo needs GitHub Pro. Otherwise make the repo public. It holds no secrets.)
2. **Ticketmaster key** (free): create an app at https://developer.ticketmaster.com and copy the Consumer Key.
   Add it as a repo secret named `TM_API_KEY` (Settings → Secrets and variables → Actions).
   Then run Actions → "Refresh listings" → Run workflow once.
3. **Spotify app:** at https://developer.spotify.com/dashboard, create an app, choose "Web API",
   and set the Redirect URI to your Pages address exactly, e.g. `https://YOURNAME.github.io/live-music/`.
   Put the Client ID in `config.js` (it is not secret), or paste it in the app's Settings.
4. On your phone, open the Pages address. Tap ⚙︎ → Connect Spotify and paste the Ticketmaster key for road trips.
   Then add it to your home screen (Safari: Share → Add to Home Screen; Chrome: ⋮ → Add to Home screen).

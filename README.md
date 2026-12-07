# Homebase

A browser extension for you and your partner to save rental listings to one
shared database with a single click. Supports **Craigslist**, **Facebook
Marketplace**, and **REW** (rew.ca, rentals + sales); adding more sites is one
small adapter each.

## How it works

```
 Listing page ──click──▶ Extension popup ──▶ Supabase (Postgres + Auth)
      │                        │
  content script          editable preview
  reads the DOM           you confirm/tweak
  (per-site adapter)      then save
```

- **No server to run.** The extension talks directly to Supabase's auto-generated
  REST API and Auth endpoints. (Vercel is only needed if you later want a web
  dashboard to browse listings; Fly.io isn't needed at all.)
- **No build step.** Plain ES modules + `fetch`. Load the folder and go.
- **Per-site adapters.** Each site is an object with `match()` + `extract()` in
  `extension/src/content/extract.js`. Add a site = add an adapter.

## Setup

### 1. Database (once)
In your Supabase project → **SQL Editor**, paste and run
[`supabase/schema.sql`](supabase/schema.sql). It creates the `listings` table,
a dedupe index, and Row Level Security that lets any signed-in user read/write.

### 2. Accounts (once each)
Create a Supabase Auth user for each of you (Dashboard → **Authentication → Users
→ Add user**, or enable email sign-up). You'll sign in with those in the popup.

### 3. Configure the extension
```bash
cp extension/src/config.example.js extension/src/config.js
```
Edit `config.js` with your project URL and **anon** key (Dashboard → Project
Settings → API). The anon key is meant to be public — RLS is what protects the
data — so this is safe to share between the two of you.

### 4. Load it in Chrome
> Don't have the code locally? [Download the repo as a zip](https://github.com/bernk/homebase/archive/refs/heads/main.zip)
> and unzip it — the extension is the `extension/` folder. (The dashboard also
> has a **download extension** link in its header.)
1. Go to `chrome://extensions`, turn on **Developer mode**.
2. **Load unpacked** → select the `extension/` folder.
3. Pin it, open a Craigslist or FB Marketplace listing, click the button, sign in.

**Keyboard shortcut:** `Ctrl+Shift+H` (`Control+Shift+H` on Mac) opens the popup
and saves the current listing. Rebind it at `chrome://extensions/shortcuts`.

## Data captured

`source`, `source_id` (dedupe), `url`, `title`, `price`, `location`, `beds`,
`baths`, `sqft`, `image_url`, `description`, `status` (new/interested/toured/
passed), `notes`, `saved_by`, timestamps. Re-saving the same listing **updates**
the existing row rather than duplicating it.

## Dashboard

A static browsing UI lives in [`docs/`](docs/) — cards with photo,
price, specs and a link back to the listing, plus status/notes editing and
filter/sort. It talks straight to Supabase from the browser (no server), so it
can be:

- **opened locally** — just open `docs/index.html` in a browser, or
- **hosted on GitHub Pages / Vercel / Netlify** — it's only static files.

For GitHub Pages: **Settings → Pages → Branch `main`, Folder `/docs`**. Pages
serves the `docs/` contents at the site root, so the dashboard lands at
`https://<user>.github.io/homebase/`. (The folder is named `docs` only because
Pages' branch deploy accepts just `/` or `/docs` — it's the dashboard app.)

On first load it asks for your Supabase URL + anon key and keeps them in the
browser's `localStorage`, so **no keys are committed to the repo** even when the
page is hosted publicly. Your data stays protected by Row Level Security — a
visitor sees nothing until they sign in with a valid account.

## Adding a new site

In `extension/src/content/extract.js`, add to `ADAPTERS`:

```js
const zillow = {
  id: "zillow",
  match: (host) => /zillow\.com$/.test(host),
  extract: () => ({ source: "zillow", url: location.href, title: /* … */ })
};
```
Then add its host to `host_permissions` in `manifest.json`. Prefer JSON-LD /
`og:` metadata where a site provides it — it's far more stable than CSS classes.

## Known limitations

- **Facebook Marketplace is fragile.** It's login-gated, JS-rendered, and uses
  obfuscated classes. The adapter leans on `og:`/JSON-LD metadata, but expect it
  to need occasional upkeep. Craigslist (static HTML) is rock-solid.
- Toolbar icons aren't included yet — add PNGs under `extension/icons/` and an
  `"icons"` block to the manifest when you want them.

## Roadmap ideas

- Context-menu "Save listing" (right-click) in addition to the popup.
- ~~A web dashboard to browse/filter/compare saved listings~~ — done (`docs/`).
- Firefox packaging (minor manifest tweaks).
- Image upload to Supabase Storage instead of hotlinking.

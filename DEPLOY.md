# Deploying the portfolio (password protected)

Last updated: 2026-12-07 (public preview with case-study openings, sign-in on scroll)

Hosting: Cloudflare Workers (free), code in a private GitHub repo.
Only the `v2-figma` folder is published (see `wrangler.jsonc`). `worker/index.js`
shows a branded, password-only login page before any page or image loads, and remembers a
signed-in visitor for 30 days (signed cookie). Either password works. Older Basic Auth
logins and older cookies still work. Signed-out visitors to the home page (`/`) see a public preview: the
home intro, featured cards and work list, and the opening of each case study (title, intro, key
facts and hero art, everything above its first section heading). The rest of every case study (apart from its
section titles, kept hidden so the sidebar outline still shows), the documentation overlays and their templates are removed by the worker before the page is sent.
Links work (email, LinkedIn and GitHub included); scrolling inside a case study, or "Sign in to keep
reading", slides the sign-in card over the page, and "Go back" just closes it. Only the
files the preview needs are public (`TEASER_ASSETS` and `img/art-*.svg` in `worker/index.js`, plus
`robots.txt`); anything new the preview uses must be added there. Every other page still shows the full login page. Login attempts are
limited to 10 per minute per IP. "Request access" opens the visitor's email app, addressed
to nikola.pejcic.to@gmail.com.

## One-time setup (about 10 minutes)

### 1. Put the code on GitHub (private)
1. github.com → New repository → name `portfolio` → **Private** → Create.
   Don't add a README or .gitignore (the repo already has them).
2. In Terminal:
   ```
   cd ~/Projects/portfolio
   git remote add origin https://github.com/<your-username>/portfolio.git
   git push -u origin main
   ```

### 2. Connect Cloudflare (Workers)
1. dash.cloudflare.com → Workers & Pages → Create → Import a repository → `portfolio`.
2. Build command: *(leave empty)*. Deploy command: `npx wrangler deploy` (default).
3. Deploy. The first visit shows "Site login is not configured" until step 3.

### 3. Add the password
Project → Settings → Variables and Secrets → Add → type **Secret**:
- `SITE_PASS` = main password *(not stored in this repo)*
- `SITE_PASS_2` = optional second password
- `SESSION_SECRET` = a long random string (signs the login cookie; if missing, `SITE_PASS` is used)

`SITE_USER` (guest) in `wrangler.jsonc` only keeps older cookies and Basic Auth logins working.
Local testing: put test values for the same three names in `.dev.vars` (git-ignored), then `npx wrangler dev`.
When the free daily limit (100,000 requests) is used up, the site stops serving; it never opens without the login.

### 4. Check it
- Open the site address in a private window: it should show the login page.
- Wrong password → error message. Right one → site loads, images too.

## Day to day
- Edit, then `git add -A && git commit -m "…" && git push`. Cloudflare redeploys in about a minute.
- Change the password: Cloudflare → project → Settings → Variables and Secrets → edit `SITE_PASS` or `SITE_PASS_2`. People already signed in stay signed in; to sign everyone out, change `SESSION_SECRET`.
- Optional: add your own domain under Custom domains.

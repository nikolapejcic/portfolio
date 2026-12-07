// Login gate for the whole site (Cloudflare Workers).
// Secrets live only in Cloudflare (Settings → Variables and Secrets), never in code:
//   SITE_PASS       main password (the one on sent resumes)
//   SITE_PASS_2     optional second password
//   SESSION_SECRET  signs the session cookie (falls back to SITE_PASS if missing)
// SITE_USER (wrangler.jsonc) is only kept so older cookies and Basic Auth logins still work.
// Signed-out visitors to the home page get a public preview: the home intro and the opening
// of each case study, with the sign-in card sliding over once they scroll a case study (see teaserPage). Any other page gets a branded,
// password-only login page. The
// "Request access" form opens the visitor's own email app, addressed to Nikola.

const COOKIE = "pf_session";
const LEGACY_COOKIE = "pf_auth";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const PUBLIC_PATHS = new Set(["/robots.txt"]);
const CONTACT = "nikola.pejcic.to@gmail.com";
const LINKEDIN = "https://www.linkedin.com/in/nikolapejcic";

const enc = new TextEncoder();

function safeEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Old cookie from the username + password page: HMAC of the username, keyed by SITE_PASS.
const legacyToken = (user, pass) => hmac(pass, user + ":v1");

// Session cookie: "<expiry>.<HMAC(SESSION_SECRET, v2.<expiry>)>". Rotating
// SESSION_SECRET signs everyone out.
async function makeSession(secret) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${exp}.${await hmac(secret, "v2." + exp)}`;
}

async function validSession(secret, value) {
  const [exp, sig] = String(value || "").split(".");
  if (!/^\d+$/.test(exp || "") || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmac(secret, "v2." + exp));
}

// Checks every configured password (no early exit).
function passwordOk(env, given) {
  let ok = false;
  for (const p of [env.SITE_PASS, env.SITE_PASS_2]) if (p && safeEqual(given, p)) ok = true;
  return ok;
}

// Old links and scripts may still send Basic Auth: any username, any valid password.
function basicAuthOk(request, env) {
  const [scheme, encoded] = (request.headers.get("Authorization") || "").split(" ");
  if (scheme !== "Basic" || !encoded) return null;
  let decoded;
  try { decoded = atob(encoded); } catch { return false; }
  const i = decoded.indexOf(":");
  return i >= 0 && passwordOk(env, decoded.slice(i + 1));
}

// Free-plan rate limit (binding in wrangler.jsonc). Returns true when blocked.
async function limited(env, request) {
  if (!env.LOGIN_LIMITER) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const { success } = await env.LOGIN_LIMITER.limit({ key: ip });
  return !success;
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return "";
}

function safeNext(next) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") &&
    !next.startsWith("/__login") ? next : "/";
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const LOGO = `<svg class="logo" viewBox="0 0 118.5 56.875" role="img" aria-label="Nikola Pejcic"><path d="M51.5 0V56.875H37.8281L17.7109 21.4844V56.875H4V0H17.7109L37.8281 35.3906V0H51.5Z" fill="#1B1F26" fill-opacity="0.72"/><rect x="59.5" y="43.875" width="13" height="13" fill="#FF29A9"/><rect x="80.5" y="43.875" width="13" height="13" fill="#FF29A9" fill-opacity="0.5"/><rect x="101.5" y="43.875" width="13" height="13" fill="#FF29A9" fill-opacity="0.2"/></svg>`;
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">`;

// Sign-in, request-access and sent cards. Styles are scoped to .lg so they can sit on top of the
// real home page (the public preview) without clashing with its own styles.
const LOGIN_CSS = `
  .lg { --ink: #1b1f26; --pink: #ff29a9; --grey: #808080; width: 100%; max-width: 420px;
        font: 400 16px/24px "IBM Plex Sans", system-ui, sans-serif; color: var(--ink); text-align: left; }
  .lg * { box-sizing: border-box; }
  .lg .logo { display: block; width: 56px; height: auto; margin: 0 0 28px; }
  .lg .card { background: #fff; border: 1px solid #ececee; border-radius: 10px; padding: 32px; }
  .lg .tag { font: 500 12px/16px "IBM Plex Mono", monospace; letter-spacing: .06em; text-transform: uppercase; color: var(--pink); margin: 0 0 8px; }
  .lg h1 { font: 600 26px/34px "IBM Plex Sans", sans-serif; margin: 0 0 8px; color: var(--ink); }
  .lg .lead { color: #555; margin: 0 0 24px; font-size: 16px; line-height: 24px; }
  .lg label { display: block; font: 500 14px/20px "IBM Plex Sans", sans-serif; margin: 0 0 6px; }
  .lg .opt { color: var(--grey); font-weight: 400; }
  .lg input, .lg textarea { width: 100%; font: inherit; color: var(--ink); padding: 10px 12px; border: 1px solid #d4d4d8;
         border-radius: 6px; background: #fff; margin: 0 0 18px; }
  .lg textarea { min-height: 112px; resize: vertical; }
  .lg input:focus, .lg textarea:focus { outline: 2px solid rgba(255,41,169,.35); outline-offset: 1px; border-color: var(--pink); }
  .lg button.primary { width: 100%; font: 600 16px/24px "IBM Plex Sans", sans-serif; color: #fff; background: var(--ink);
         border: 0; border-radius: 6px; padding: 11px 16px; cursor: pointer; }
  .lg button.primary:hover { background: #000; }
  .lg .switch { margin: 24px 0 0; padding-top: 20px; border-top: 1px solid #f0f0f2; font-size: 15px; color: #555; }
  .lg .switch.split { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
  .lg .link { color: var(--pink); text-decoration: none; border-bottom: 1px solid rgba(255,41,169,.35); cursor: pointer; background: none; border-top: 0; border-left: 0; border-right: 0; padding: 0; font: inherit; }
  .lg .back { display: inline-block; margin: 20px 0 0; font-size: 15px; }
  .lg .error { font-size: 14px; line-height: 20px; color: #bb3f31; background: #fcedec; border-radius: 6px; padding: 8px 12px; margin: 0 0 18px; }
  .lg .done-mark { width: 40px; height: 40px; border-radius: 50%; background: #edf7ef; display: grid; place-items: center; margin: 0 0 16px; }
  .lg .small { font-size: 14px; line-height: 20px; color: var(--grey); margin: 0; }
  .lg .small a { color: var(--grey); }
  .lg .foot { font-size: 13px; color: var(--grey); margin: 24px 0 0; text-align: center; }
  .lg .foot a { color: var(--grey); }
  .lg [hidden] { display: none !important; }
`;

function loginCards({ next = "/", error = "", autofocus = true, goBack = false, lead = "This portfolio is shared by invitation. Enter the password you were given." } = {}) {
  return `
  <section class="card" id="lg-signin">
    ${LOGO}
    <h1>Welcome</h1>
    <p class="lead">${lead}</p>
    ${error === "wrong" ? `<p class="error" role="alert">That password didn’t work. Check the email or resume I sent you, or request access below.</p>` : ""}
    ${error === "limit" ? `<p class="error" role="alert">Too many attempts. Please wait a minute and try again.</p>` : ""}
    <form method="post" action="/__login">
      <input type="hidden" name="next" value="${esc(next)}">
      <input type="hidden" name="username" value="guest" autocomplete="username">
      <label for="lg-p">Password</label>
      <input id="lg-p" name="password" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required${autofocus ? " autofocus" : ""}>
      <button class="primary" type="submit">Sign in</button>
    </form>
    ${goBack
      ? `<p class="switch split"><button class="link" type="button" data-lg-show="lg-request">Request access</button><button class="link gate-back" type="button">Go back</button></p>`
      : `<p class="switch">Don’t have the password? <button class="link" type="button" data-lg-show="lg-request">Request access</button></p>`}
  </section>

  <section class="card" id="lg-request" hidden>
    ${LOGO}
    <h1>Get the password</h1>
    <p class="lead">Leave your email and a short note, and I’ll send you the password.</p>
    <form id="lg-reqForm">
      <label for="lg-e">Work email</label>
      <input id="lg-e" type="email" autocomplete="email" placeholder="you@company.com" required>
      <label for="lg-m">Message <span class="opt">(optional)</span></label>
      <textarea id="lg-m" placeholder="Who you are and the role you’re hiring for"></textarea>
      <button class="primary" type="submit">Send request</button>
    </form>
    <button class="link back" type="button" data-lg-show="lg-signin">← Back</button>
  </section>

  <section class="card" id="lg-sent" hidden>
    ${LOGO}
    <div class="done-mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#418b4e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>Almost there</h1>
    <p class="lead">Your email app should open with the request. Send it, and I’ll email the password to <b id="lg-sentTo"></b>.</p>
    <p class="small">Nothing opened? Email me at <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
    <button class="link back" type="button" data-lg-show="lg-signin">← Back</button>
  </section>

  <p class="foot">Nikola Pejcic · Design leader · <a href="${LINKEDIN}" target="_blank" rel="noopener">LinkedIn</a></p>`;
}

const LOGIN_JS = `
(function () {
  function show(id) { ["lg-signin", "lg-request", "lg-sent"].forEach(function (s) { document.getElementById(s).hidden = s !== id; }); }
  document.querySelectorAll("[data-lg-show]").forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.lgShow); }); });
  document.getElementById("lg-reqForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = document.getElementById("lg-e").value.trim();
    var msg = document.getElementById("lg-m").value.trim();
    var body = "Hi Nikola,\\n\\nI'd like access to your portfolio.\\n\\nEmail: " + email + (msg ? "\\n\\n" + msg : "") + "\\n";
    document.getElementById("lg-sentTo").textContent = email;
    show("lg-sent");
    window.location.href = "mailto:${CONTACT}?subject=" + encodeURIComponent("Portfolio access request") + "&body=" + encodeURIComponent(body);
  });
})();
`;

function loginPage({ next = "/", error = "" } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Nikola Pejcic — Portfolio</title>
${FONTS}
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 40px 20px; background: #fafafa; }
${LOGIN_CSS}
</style>
</head>
<body>
<main class="lg">${loginCards({ next, error })}
</main>
<script>${LOGIN_JS}</script>
</body>
</html>`;
}

// ---- Public preview ---------------------------------------------------------------------
// Signed-out visitors to / get the real site, trimmed on the server before it is sent: the home
// intro, featured cards and work list, and for each case study only its opening (title, intro,
// key facts and hero art, everything above its first section heading). The rest of every case
// study (apart from its section titles, kept hidden for the sidebar outline), the documentation
// overlays and their templates never reach the browser. Links work, so
// visitors can open a case study and read its opening; once they scroll inside a case study (or
// press "Sign in to keep reading") the sign-in card slides over the page. "Go back" closes it and
// leaves the visitor where they were. Only the files the preview needs are public (teaserAsset).
const TEASER_PATHS = new Set(["/", "/index.html"]);
const TEASER_ASSETS = new Set([
  "/css/home.css", "/js/home.js", "/favicon.svg", "/img/logo.svg", "/img/bullet.svg", "/img/nulogy-mark.png",
  "/img/hero-group1.svg", "/img/hero-group2.svg", "/img/hero-group3.svg", "/img/cubes.svg", "/img/cubes-pair.svg",
]);
// Case-study hero art (img/art-*.svg) sits in each case study's opening, so it is public too.
const teaserAsset = (path) => TEASER_ASSETS.has(path) || /^\/img\/art-[\w-]+\.svg$/.test(path);

const GATE_CSS = `
  .gate { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; padding: 40px 20px; overflow-y: auto;
          background: rgba(250,250,250,.7); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
          opacity: 0; visibility: hidden; transition: opacity .35s ease, visibility 0s linear .35s; }
  .gate.on { opacity: 1; visibility: visible; transition: opacity .35s ease; }
  .gate .lg { transform: translateY(16px); transition: transform .35s ease; }
  .gate.on .lg { transform: none; }
  .gate .card { box-shadow: 0 12px 40px rgba(27,31,38,.12); }
  html.gated, html.gated body, html.gated .scroll { overflow: hidden !important; }
  .article .gate-stub { display: none !important; }
  .article .gate-more { margin: 40px 0 0; padding: 32px 0 0; border-top: 1px solid #ececee; }
  .article .gate-more button { font: 600 16px/24px "IBM Plex Sans", sans-serif; color: #fff; background: #1b1f26;
          border: 0; border-radius: 6px; padding: 11px 20px; cursor: pointer; }
  .article .gate-more button:hover { background: #000; }
  @media (prefers-reduced-motion: reduce) { .gate, .gate .lg { transition: none; } }
${LOGIN_CSS}
`;

const GATE_JS = `
(function () {
  var gate = document.getElementById("gate"), root = document.documentElement, body = document.body,
      opened = false, armed = true;
  function open() {
    if (opened || !armed) return;
    opened = true;
    gate.querySelector('input[name="next"]').value = location.pathname + location.search + location.hash;
    [].forEach.call(body.children, function (el) { if (el !== gate) el.inert = true; });
    gate.inert = false;
    gate.removeAttribute("aria-hidden");
    root.classList.add("gated");
    gate.classList.add("on");
    setTimeout(function () { document.getElementById("lg-p").focus({ preventScroll: true }); }, 350);
  }
  // "Go back", Escape or a click on the blurred page closes the card; the next scroll brings it back
  // (after a short pause, so a scroll still coasting doesn't reopen it at once).
  function close() {
    if (!opened) return;
    opened = false;
    armed = false;
    gate.classList.remove("on");
    gate.setAttribute("aria-hidden", "true");
    gate.inert = true;
    root.classList.remove("gated");
    [].forEach.call(body.children, function (el) { if (el !== gate) el.inert = false; });
    // Hand focus back to the page without a focus ring (the site's .quiet-focus style), so
    // keyboard scrolling keeps working and the ring returns once focus moves on.
    var back = document.querySelector(".article.on") || document.querySelector(".main");
    if (back) {
      if (!back.hasAttribute("tabindex")) back.setAttribute("tabindex", "-1");
      back.classList.add("quiet-focus");
      back.addEventListener("blur", function () { back.classList.remove("quiet-focus"); }, { once: true });
      back.focus({ preventScroll: true, focusVisible: false });
    }
    setTimeout(function () { armed = true; }, 800);
  }
  gate.inert = true;
  // "Go back" just closes the card; the visitor stays where they are.
  gate.querySelector(".gate-back").addEventListener("click", close);
  gate.addEventListener("click", function (e) { if (e.target === gate) close(); });
  window.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

  // Scrolling inside a case study opens sign-in. The home page scrolls freely.
  var reading = function () { return body.classList.contains("reading"); };
  ["wheel", "touchmove"].forEach(function (t) {
    window.addEventListener(t, function (e) { if (reading() && e.target.closest && e.target.closest(".article")) open(); }, { passive: true, capture: true });
  });
  document.addEventListener("scroll", function (e) {
    var el = e.target;
    if (reading() && el.classList && el.classList.contains("article") && el.scrollTop > 24) open();
  }, { passive: true, capture: true });
  window.addEventListener("keydown", function (e) {
    if (reading() && !opened && ["ArrowDown", "PageDown", "End", " ", "Spacebar"].indexOf(e.key) > -1 && !gate.contains(e.target)) {
      e.preventDefault(); open();
    }
  });
  // "Sign in to keep reading", or any section in the sidebar outline, opens sign-in.
  document.addEventListener("click", function (e) {
    if (e.target.closest(".gate-open, .toc-sub a")) { e.preventDefault(); armed = true; open(); }
  });
})();
`;

async function teaserPage(env, url) {
  const res = await env.ASSETS.fetch(new Request(url.origin + "/"));
  const gate = `<div class="gate" id="gate" role="dialog" aria-modal="true" aria-label="Sign in" aria-hidden="true">
<div class="lg">${loginCards({ autofocus: false, goBack: true, lead: "The full portfolio is shared by invitation. Enter the password you were given to keep reading." })}</div>
</div>
<noscript><style>.gate { opacity: 1; visibility: visible; } .gate .lg { transform: none; }</style></noscript>
<script>${LOGIN_JS}${GATE_JS}</script>`;
  // Inside each case study, drop everything from its first section heading onwards.
  let cut = false;
  const out = new HTMLRewriter()
    .on("head", { element(e) { e.append(`${FONTS}<meta name="robots" content="noindex, nofollow"><style>${GATE_CSS}</style>`, { html: true }); } })
    .on("article", { element() { cut = false; } })
    .on("article .article-inner > *", { element(e) {
      if (e.tagName === "h2") cut = true;
      if (!cut) return;
      // Section titles stay (hidden) so the sidebar can still list the case study's outline;
      // everything else after the opening is dropped.
      const cls = e.getAttribute("class") || "";
      const heading = (e.tagName === "h2" && !/\brelated-title\b/.test(cls)) || (e.tagName === "h3" && /\bsub\b/.test(cls));
      if (heading) e.setAttribute("class", (cls + " gate-stub").trim());
      else e.remove();
    } })
    .on("article .article-inner", { element(e) { e.append(`<p class="gate-more"><button class="gate-open" type="button">Sign in to keep reading</button></p>`, { html: true }); } })
    .on("template", { element(e) { e.remove(); } })
    .on(".doczoom", { element(e) { e.remove(); } })
    .on("script", { element(e) {
      const src = e.getAttribute("src") || "";
      if (!src.includes("cloudflareinsights.com") && src !== "js/home.js") e.remove();
    } })
    .on("body", { element(e) { e.append(gate, { html: true }); } })
    .transform(res);
  return html(await out.text());
}

function html(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      ...extra,
    },
  });
}

export default {
  async fetch(request, env) {
    if (!env.SITE_PASS) return new Response("Site login is not configured.", { status: 503 });

    const url = new URL(request.url);
    const secret = env.SESSION_SECRET || env.SITE_PASS;
    const secure = url.protocol === "https:" ? "; Secure" : ""; // plain http only in local dev

    // robots.txt stays public so crawlers can read "Disallow: /"
    if (PUBLIC_PATHS.has(url.pathname)) return withHeaders(await env.ASSETS.fetch(request));

    // Sign-in form submission
    if (url.pathname === "/__login" && request.method === "POST") {
      const form = await request.formData();
      const next = safeNext(form.get("next"));
      if (await limited(env, request)) return html(loginPage({ next, error: "limit" }), 429, { "Retry-After": "60" });
      if (!passwordOk(env, String(form.get("password") || "").trim())) return html(loginPage({ next, error: "wrong" }), 401);
      return new Response(null, {
        status: 303,
        headers: [
          ["Location", next],
          ["Set-Cookie", `${COOKIE}=${await makeSession(secret)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly${secure}; SameSite=Lax`],
          ["Set-Cookie", `${LEGACY_COOKIE}=; Path=/; Max-Age=0; HttpOnly${secure}; SameSite=Lax`],
          ["Cache-Control", "no-store"],
        ],
      });
    }
    if (url.pathname === "/__login") return Response.redirect(url.origin + "/", 303);

    // Signed in? New cookie, an older cookie, or a Basic Auth header.
    let ok = await validSession(secret, getCookie(request, COOKIE));
    if (!ok && env.SITE_USER && getCookie(request, LEGACY_COOKIE)) {
      ok = safeEqual(getCookie(request, LEGACY_COOKIE), await legacyToken(env.SITE_USER, env.SITE_PASS));
    }
    if (!ok) {
      const basic = basicAuthOk(request, env);
      if (basic === false && (await limited(env, request))) return new Response("Too many attempts.", { status: 429 });
      ok = basic === true;
    }
    if (!ok) {
      const read = request.method === "GET" || request.method === "HEAD";
      if (read && TEASER_PATHS.has(url.pathname)) return teaserPage(env, url);
      if (read && teaserAsset(url.pathname)) return withHeaders(await env.ASSETS.fetch(request));
      return html(loginPage({ next: url.pathname + url.search }), 401);
    }

    return withHeaders(await env.ASSETS.fetch(request));
  },
};

function withHeaders(res) {
  const out = new Response(res.body, res);
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  out.headers.set("Cache-Control", "private, no-store");
  return out;
}

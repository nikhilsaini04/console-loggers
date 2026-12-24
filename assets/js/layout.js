// Shared header and footer for every page.
import { onUser, signOut, mode, contests } from "./store.js";
import { canJoin } from "./contest-core.js";
import { CLUB } from "./config.js";
import { backToTop } from "./fx.js";

const PAGES = [
  ["index.html", "Home"], ["dsa.html", "DSA sheet"], ["practice.html", "Practice"], ["tech.html", "Tech map"],
  ["interview.html", "Interview guide"], ["contests.html", "Contests"], ["dashboard.html", "Dashboard"]
];

export function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
export function initials(name) { return (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join(""); }

function here() { const p = location.pathname.split("/").pop(); return p === "" ? "index.html" : p; }

export function mountLayout() {
  const cur = here();
  const header = document.createElement("header");
  header.className = "topbar";
  header.innerHTML = `
    <div class="wrap">
      <a class="logo" href="index.html" aria-label="${esc(CLUB.name)} home">
        <picture><source srcset="assets/img/logo-160.webp" type="image/webp"><img class="logo-mark" src="assets/img/logo-160.png" alt="" width="40" height="40"></picture>
        <span class="logo-text">The Console Loggers<small>${esc(CLUB.short)} coding club</small></span>
      </a>
      <button class="menu-btn" aria-expanded="false" aria-controls="nav">Menu</button>
      <nav class="nav" id="nav" aria-label="Main">
        ${PAGES.map(([href, label]) => `<a href="${href}"${href === cur ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
        <span class="auth-slot" id="authSlot"></span>
      </nav>
    </div>`;
  document.body.prepend(header);

  if (mode === "demo") {
    const b = document.createElement("div");
    b.className = "demo-banner";
    b.innerHTML = `<div class="wrap"><b>Demo mode</b><span>Logins and progress are saved only in this browser until Firebase is connected. See README.md.</span></div>`;
    header.after(b);
  }

  const btn = header.querySelector(".menu-btn"), nav = header.querySelector(".nav");
  btn.addEventListener("click", () => { const o = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", o); });

  const footer = document.createElement("footer");
  footer.className = "site";
  footer.innerHTML = `<div class="wrap">
      <div><b>${esc(CLUB.name)}</b>${esc(CLUB.university)}<br>T&amp;P × SET Department</div>
      <nav aria-label="Footer">${PAGES.map(([href, label]) => `<a href="${href}">${label}</a>`).join("")}</nav>
    </div>`;
  document.body.append(footer);

  backToTop();
  const slot = header.querySelector("#authSlot");
  onUser(u => {
    // Remind logged-in students who haven't verified their email; progress isn't saved until they do.
    const old = document.getElementById("verifyBanner"); if (old) old.remove();
    if (u && (u.needsVerify || u.noProfile) && cur !== "login.html") {
      const b = document.createElement("div"); b.id = "verifyBanner"; b.className = "verify-banner"; b.setAttribute("role", "status");
      b.innerHTML = u.noProfile ? `<span>Finish signing up to start saving your progress.</span><a class="btn btn-primary btn-sm" href="login.html?next=${cur}">Finish signing up</a>`
                                : `<span>Verify your email (${esc(u.email)}) to start saving your progress.</span><a class="btn btn-primary btn-sm" href="login.html?next=${cur}">Verify email</a>`;
      header.after(b);
    }
    if (!u) { slot.innerHTML = cur === "login.html" ? "" : `<a class="btn btn-primary btn-sm" href="login.html">Log in</a>`; return; }
    slot.innerHTML = `<a class="avatar" href="dashboard.html" title="${esc(u.name)}">${esc(initials(u.name))}</a>
                      <button class="btn btn-ghost btn-sm" id="logoutBtn">Log out</button>`;
    if (u.verified && !u.noProfile && !u.isInstructor && cur !== "contests.html" && cur !== "login.html") contestNotice(u, header);
    slot.querySelector("#logoutBtn").addEventListener("click", async () => { await signOut(); location.href = "index.html"; });
  });
}

// Tells students about a contest they can join that is on now or starts today or tomorrow.
async function contestNotice(u, header) {
  let list;
  try { list = await (await contests()).current(); } catch (e) { return; }   // contest rules not published, or offline
  document.getElementById("contestNotice")?.remove();
  const day = t => new Date(t).setHours(0, 0, 0, 0), tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const mine = list.filter(c => canJoin(c, u.uid, u.year) && day(c.startAt) <= day(tomorrow)).sort((a, b) => a.startAt - b.startAt);
  if (!mine.length) return;
  const time = t => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const b = document.createElement("div"); b.id = "contestNotice"; b.className = "contest-notice"; b.setAttribute("role", "status");
  b.innerHTML = mine.map(c => `<div><span>${c.startAt <= Date.now() ? "Contest on now, until " + time(c.endAt) : `Contest ${day(c.startAt) === day(Date.now()) ? "today" : "tomorrow"} at ${time(c.startAt)}`}: <b>${esc(c.title)}</b></span><a href="contests.html?id=${esc(c.id)}">Open contest</a></div>`).join("");
  header.after(b);
}

export function svgStar() { return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>'; }
export function svgNote() { return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/></svg>'; }
export function svgExt() { return '<svg class="ext" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>'; }
export function svgChev() { return '<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>'; }

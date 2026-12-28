// Contests page: the list, and the contest room students use. The instructor's screens are in contest-admin.js.
import { mountLayout, esc } from "./layout.js";
import { onUser, contests } from "./store.js";
import { toast } from "./fx.js";
import { DIFF, recentSubmissions, questionUrl, checkStudent, rank, minutes, studentTopics, canJoin } from "./contest-core.js";

mountLayout();
const $ = id => document.getElementById(id);
const main = $("contests");
const params = new URLSearchParams(location.search), id = params.get("id");

export const when = t => new Date(t).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const clock = t => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export const stateOf = c => Date.now() < c.startAt ? "upcoming" : Date.now() <= c.endAt ? "live" : "over";
export const length = c => { const m = Math.round((c.endAt - c.startAt) / 60000), h = Math.floor(m / 60); return [h && `${h} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(" "); };
export const audience = c => c.invited?.length ? `${c.invited.length} selected student${c.invited.length === 1 ? "" : "s"}` : c.years.join(", ");
const left = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), p = n => String(n).padStart(2, "0"); return (d ? d + "d " : "") + `${p(Math.floor(s % 86400 / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`; };

const HIDDEN = "LeetCode isn't showing your recent submissions, so they can't be counted. Check the privacy settings on your LeetCode account, and tell your instructor if this message stays.";

let shownFor;
onUser(async u => {
  const key = u ? u.uid + u.needsVerify + u.noProfile : "";
  if (key === shownFor) return; shownFor = key;
  if (!u) { main.innerHTML = signedOut(); return; }
  if (u.needsVerify || (u.noProfile && !u.isInstructor)) { location.replace("login.html?next=" + encodeURIComponent("contests.html" + (id ? "?id=" + id : ""))); return; }
  try {
    if (u.isInstructor && (id || params.has("new"))) await (await import("./contest-admin.js")).open(main, id, params.has("edit") || params.has("new"));
    else if (id) await room(u);
    else await list(u);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="page-head"><h1>Contests</h1></div><div class="alert err">${e.code === "permission-denied"
      ? (u.isInstructor ? "Contests aren't switched on in Firebase yet. Publish the contest rules from firestore.rules first. The README has the steps." : "Contests aren't open yet. Check with your instructor.")
      : "Couldn't load contests. Check your internet connection and reload."}</div>`;
  }
});

const head = lede => `<div class="page-head with-art"><div><h1>Contests</h1><p class="lede">${lede}</p></div><img src="assets/img/art/contest.svg" width="270" height="150" alt=""></div>`;
const signedOut = () => head("Timed coding tests for club members. You solve the questions on LeetCode, and your marks and rank show up here.")
  + `<div class="notice"><span>Log in to see and join contests.</span><a class="btn btn-primary btn-sm" href="login.html?next=${encodeURIComponent("contests.html" + (id && /^[A-Za-z0-9]+$/.test(id) ? "?id=" + id : ""))}">Log in</a></div>`;

/* ───────── List ───────── */
async function list(u) {
  const all = (await (await contests()).list()).filter(c => u.isInstructor || canJoin(c, u.uid, u.year));
  const row = c => `<a class="sheet" href="contests.html?id=${esc(c.id)}"><h3>${esc(c.title)}</h3>
    <p>${when(c.startAt)}, ${length(c)}<br>${esc(audience(c))}</p><span class="count">${c.questionCount} question${c.questionCount === 1 ? "" : "s"}<br>${c.totalMarks} marks</span></a>`;
  const part = (title, list) => list.length ? `<section class="block"><h2>${title}</h2><div class="sheets">${list.map(row).join("")}</div></section>` : "";
  main.innerHTML = head(u.isInstructor ? "Set up a contest from LeetCode questions, then collect marks, ranks and a report." : "Solve the questions on LeetCode within the time. Your marks and rank show up here.")
    + (u.isInstructor ? `<div class="toolrow"><a class="btn btn-primary" href="contests.html?new">New contest</a></div>` : "")
    + part("On now", all.filter(c => stateOf(c) === "live")) + part("Coming up", all.filter(c => stateOf(c) === "upcoming").reverse()) + part("Finished", all.filter(c => stateOf(c) === "over"))
    + (all.length ? "" : `<p class="empty">${u.isInstructor ? "You haven't set up a contest yet." : "No contests yet. When your instructor sets one up, it will be listed here."}</p>`);
}

/* ───────── Contest room ───────── */
async function room(u) {
  const db = await contests(), c = await db.get(id);
  if (!c) { main.innerHTML = `<div class="page-head"><h1>Contest not found</h1><p><a href="contests.html">See all contests</a></p></div>`; return; }
  document.title = c.title + " · The Console Loggers";
  if (!canJoin(c, u.uid, u.year)) {
    main.innerHTML = `<div class="page-head"><p><a href="contests.html">All contests</a></p><h1>${esc(c.title)}</h1></div><div class="alert warn">${c.invited?.length ? "Only students picked by the instructor can join this contest, and you aren't on the list. If that's a mistake, tell your instructor." : `This contest is for ${c.years.map(esc).join(" and ")} students.`}</div>`;
    return;
  }
  let entry = await db.myEntry(id), hidden = false, questions = [], standings = { rows: [], checkedAt: 0 }, state = stateOf(c), checking = false, message = null, lastCheck = 0;

  main.innerHTML = `<div class="page-head"><p><a href="contests.html">All contests</a></p><h1>${esc(c.title)}</h1>
      <p class="lede">${when(c.startAt)} to ${clock(c.endAt)} · ${c.questionCount} question${c.questionCount === 1 ? "" : "s"} · ${c.totalMarks} marks</p>${c.note ? `<p class="contest-note">${esc(c.note)}</p>` : ""}</div>
    <div class="contest-clock"><span id="clockLabel"></span><b id="clock" role="timer"></b></div>
    <div id="mine"></div><div id="questions"></div><div id="standings"></div>`;

  const loadQuestions = async () => {
    for (let tries = 0; ; tries++) {
      try { questions = await db.questions(id); return; }
      catch (e) {
        // The server's clock decides when questions open, so a fast computer clock can be early.
        if (e.code !== "permission-denied" || tries > 24) throw e;
        $("questions").innerHTML = `<p class="empty">Opening the questions…</p>`;
        await new Promise(r => setTimeout(r, 5000));
      }
    }
  };
  const loadStandings = async () => { standings = await db.standings(id); };

  const drawMine = () => {
    if (!entry) {
      $("mine").innerHTML = state === "over" ? `<p class="empty">This contest has ended and you didn't join it.</p>`
        : `<section class="block"><div class="sec-head"><h2>Join this contest</h2><p class="muted">Enter the LeetCode account you'll submit from. Check the spelling, because you can't change it after joining.</p></div>
          <form id="join" class="contest-join"><div class="fl"><label for="handle">LeetCode username</label><input id="handle" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(u.coding?.handles?.leetcode || "")}" required></div>
          <button class="btn btn-primary">Join contest</button></form><div id="joinMsg" role="status"></div></section>`;
      if ($("join")) $("join").onsubmit = join;
      return;
    }
    if (state === "upcoming") $("mine").innerHTML = `<div class="alert ok">You've joined as <b>${esc(entry.handle)}</b>. The questions open here when the contest starts. Log in to LeetCode before then.</div>${message ? `<p class="alert ${message.kind}" style="margin-top:12px">${esc(message.text)}</p>` : ""}`;
    else if (state === "live") {
      $("mine").innerHTML = `<div class="notice"><span>Submit on LeetCode as <b>${esc(entry.handle)}</b>, then come back and check.</span><button class="btn btn-primary btn-sm" id="check"${checking ? " disabled" : ""}>${checking ? "Checking…" : "Check my submissions"}</button></div>
        <div role="status">${message ? `<p class="alert ${message.kind}" style="margin-top:12px">${esc(message.text)}</p>` : ""}</div>`;
      $("check").onclick = check;
    } else $("mine").innerHTML = result();
  };

  const result = () => {
    const ranked = rank(standings.rows, questions), me = ranked.find(r => r.uid === u.uid);
    if (!me) return `<div class="alert warn">The contest is over. Your marks will show here once your instructor has checked everyone's submissions.</div>`;
    const topics = studentTopics(me, questions).filter(t => t.done < t.total);
    return `<section class="block" style="padding-bottom:0"><div class="sec-head"><h2>Your result</h2>${c.final ? "" : `<p class="muted">These marks aren't final yet. Your instructor is still checking.</p>`}</div>
      <div class="kpis"><div class="kpi"><span>Rank</span><b>${me.solved ? me.rank : "—"}</b><span>of ${ranked.length}</span></div>
        <div class="kpi"><span>Marks</span><b>${me.marks}</b><span>of ${c.totalMarks}</span></div>
        <div class="kpi"><span>Solved</span><b>${me.solved}</b><span>of ${questions.length}</span></div>
        <div class="kpi"><span>Ahead of</span><b>${ranked.length > 1 ? Math.round(ranked.filter(r => r.marks < me.marks).length / (ranked.length - 1) * 100) : 0}%</b><span>of the others</span></div></div>
      ${topics.length ? `<p><b>Practise next:</b> ${topics.slice(0, 5).map(t => esc(t.name)).join(", ")}.</p>` : "<p>You solved every question.</p>"}</section>`;
  };

  const drawQuestions = () => {
    if (state === "upcoming") { $("questions").innerHTML = ""; return; }
    const row = standings.rows.find(r => r.uid === u.uid), counted = row ? rank([row], questions)[0].final : {}, found = entry?.claims || {};
    $("questions").innerHTML = `<section class="block"><h2>Questions</h2><div class="table-wrap"><table class="data contest-q"><thead><tr><th>#</th><th>Question</th><th>Level</th><th>Marks</th><th>Your status</th></tr></thead><tbody>
      ${questions.map((q, i) => { const t = counted[q.slug] || (c.final ? 0 : found[q.slug]);
        return `<tr><td>${i + 1}</td><td><a href="${questionUrl(q.slug)}" target="_blank" rel="noopener">${esc(q.title)}</a></td><td><span class="pill ${q.d}">${DIFF[q.d]}</span></td><td>${q.marks}</td>
          <td>${t ? `<span class="tag ok">Accepted, ${minutes(t, c)} min</span>` : '<span class="muted">Not solved</span>'}</td></tr>`; }).join("")}</tbody></table></div>
      ${state === "live" ? `<p class="fine">Only submissions accepted between ${clock(c.startAt)} and ${clock(c.endAt)} count. If you've solved a question before, submit it again during the contest.</p>` : ""}</section>`;
  };
  const drawStandings = () => { $("standings").innerHTML = state === "upcoming" ? "" : standingsTable(); };
  const standingsTable = () => `<section class="block"><div class="sec-head"><h2>Standings</h2><p class="muted">${standings.checkedAt ? `${c.final ? "Final" : "Not final"}. Last checked ${when(standings.checkedAt)}.` : "Standings show up after your instructor's first check."} Equal marks are split by who finished earlier.</p></div>
    ${standings.rows.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Rank</th><th>Name</th><th>Year</th>${questions.map((q, i) => `<th title="${esc(q.title)}">Q${i + 1}</th>`).join("")}<th>Marks</th></tr></thead><tbody>
      ${rank(standings.rows, questions).map(r => `<tr class="${r.uid === u.uid ? "me" : ""}"><td>${r.solved ? r.rank : "—"}</td><td>${esc(r.name)}</td><td>${esc(r.year)}</td>${questions.map(q => `<td>${r.final[q.slug] ? minutes(r.final[q.slug], c) + " min" : "—"}</td>`).join("")}<td><b>${r.marks}</b></td></tr>`).join("")}</tbody></table></div>` : ""}</section>`;
  const drawAll = () => { drawMine(); drawQuestions(); drawStandings(); };

  async function join(e) {
    e.preventDefault();
    const handle = $("handle").value.trim().replace(/^@/, ""), btn = e.target.querySelector("button"), msg = (kind, text) => { $("joinMsg").innerHTML = `<p class="alert ${kind}">${esc(text)}</p>`; };
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(handle)) return msg("err", "Enter only your username, not the profile link.");
    btn.disabled = true; btn.textContent = "Checking username…";
    try { await recentSubmissions(handle); }
    catch (err) {
      if (err.kind === "nouser") { btn.disabled = false; btn.textContent = "Join contest"; return msg("err", err.message + " Check the spelling."); }
      hidden = err.kind === "hidden";
      // Checker busy or down: let them in. The instructor can correct a wrong username.
    }
    try { await db.join(id, handle); entry = await db.myEntry(id); if (hidden) message = { kind: "warn", text: HIDDEN }; drawAll(); toast("You've joined the contest"); }
    catch (err) { console.error(err); btn.disabled = false; btn.textContent = "Join contest"; msg("err", "Couldn't join. The contest may have ended. Reload and try again."); }
  }

  async function check() {
    if (Date.now() - lastCheck < 20000) { message = { kind: "warn", text: "You just checked. Wait a few seconds and try again." }; return drawMine(); }
    lastCheck = Date.now(); checking = true; message = null; drawMine();
    try {
      const old = entry.claims, { solves: claims, newest, outside } = await checkStudent(entry.handle, old, c, questions);
      const fresh = Object.keys(claims).filter(slug => !old[slug]).length;
      if (fresh || Object.keys(old).some(slug => claims[slug] !== old[slug])) { await db.saveClaims(id, claims); entry.claims = claims; }
      message = fresh ? { kind: "ok", text: `Found ${fresh} new accepted submission${fresh === 1 ? "" : "s"}.` } : { kind: "warn", text: `Nothing new yet. ${newest ? `The latest accepted submission LeetCode shows for "${entry.handle}" is ${newest.slug}, ${when(newest.t)}.` : `LeetCode shows no accepted submissions for "${entry.handle}".`} ${Object.keys(outside).length ? `Accepted outside the contest time, so not counted: ${Object.keys(outside).join(", ")}. Submit again during the contest.` : "If you've just had one accepted, wait a minute and check again. If you used another account, tell your instructor."}` };
    } catch (e) {
      console.error(e);
      message = { kind: "warn", text: e.kind === "hidden" ? HIDDEN : e.kind === "nouser" ? e.message + " Tell your instructor so they can correct it." : "The checker is busy right now. Your accepted submissions are safe on LeetCode, and your instructor's check will still count them." };
    }
    checking = false; if (state === "live") { drawMine(); drawQuestions(); }
  }

  const enter = async () => {
    if (state !== "upcoming") { await loadQuestions(); await loadStandings(); }
    drawAll();
  };
  const tick = () => {
    $("clockLabel").textContent = { upcoming: "Starts in", live: "Time left", over: "Contest over" }[state];
    $("clock").textContent = state === "over" ? "" : left((state === "upcoming" ? c.startAt : c.endAt) - Date.now());
    if (stateOf(c) !== state) { state = stateOf(c); message = null; tick(); enter().catch(e => { console.error(e); $("questions").innerHTML = `<div class="alert err">Couldn't load the questions. Reload the page.</div>`; }); }
  };
  tick(); setInterval(tick, 1000);
  await enter();
  setInterval(async () => { if (state === "live" && !document.hidden && questions.length) { try { await loadStandings(); drawQuestions(); drawStandings(); } catch (e) { console.error(e); } } }, 120000);
}

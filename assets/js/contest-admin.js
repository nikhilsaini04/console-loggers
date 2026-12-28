// Instructor's side of contests: set one up, check submissions, download marks and the analysis report.
import { esc } from "./layout.js";
import { contests, listStudents } from "./store.js";
import { LEETCODE_API, INSTRUCTOR_EMAILS } from "./config.js";
import { toast } from "./fx.js";
import { STEPS } from "./data-dsa.js";
import { when, clock, stateOf, length, audience } from "./contests.js";
import { DIFF, DEFAULT_MARKS, checkStudent, questionDetails, slugFrom, questionUrl, rank, minutes, studentTopics, analyse, csv, canJoin } from "./contest-core.js";

const $ = id => document.getElementById(id);
const YEARS = ["1st year", "2nd year", "3rd year"];
const MAX_QUESTIONS = 10;
const SHARED_CHECKER = LEETCODE_API.includes("alfa-leetcode-api");   // the default service, about 120 requests an hour
let main, db;
const loadStudents = async () => (await listStudents()).filter(s => !s.example && !INSTRUCTOR_EMAILS.includes(s.email)).sort((a, b) => a.name.localeCompare(b.name));

export async function open(el, id, editing) {
  main = el; db = await contests();
  const c = id ? await db.get(id) : null;
  if (id && !c) { main.innerHTML = `<div class="page-head"><h1>Contest not found</h1><p><a href="contests.html">See all contests</a></p></div>`; return; }
  const questions = id ? await db.questions(id) : [];
  return editing ? form(c, questions) : manage(c, questions);
}

/* ───────── Set up or edit ───────── */
function form(c, saved) {
  const questions = saved.map(q => ({ ...q }));
  const sheet = new Map();
  STEPS.forEach(s => s.i.forEach(([title, slug, d]) => { if (title !== "#" && slug && !sheet.has(slug)) sheet.set(slug, { slug, title, d, topics: [s.n] }); }));
  const local = t => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const start = c ? c.startAt : Math.ceil((Date.now() + 86400000) / 3600000) * 3600000;

  main.innerHTML = `<div class="page-head"><p><a href="contests.html${c ? "?id=" + esc(c.id) : ""}">${c ? "Back to the contest" : "All contests"}</a></p><h1>${c ? "Edit contest" : "New contest"}</h1></div>
    <form id="cf" class="stack contest-form" novalidate>
      <div class="fl"><label for="cTitle">Contest name</label><input id="cTitle" maxlength="100" value="${esc(c?.title || "")}"></div>
      <div class="fl"><label for="cNote">Instructions for students (optional)</label><textarea id="cNote" class="note" maxlength="1000">${esc(c?.note || "")}</textarea></div>
      <div class="row2"><div class="fl"><label for="cStart">Starts at</label><input id="cStart" type="datetime-local" value="${local(start)}"></div>
        <div class="fl"><label for="cLen">Length in minutes</label><input id="cLen" type="number" min="5" max="1440" value="${c ? Math.round((c.endAt - c.startAt) / 60000) : 90}"></div></div>
      <fieldset class="contest-years"><legend>Who can join</legend>
        <label class="remember"><input type="radio" name="who" value="years"${c?.invited?.length ? "" : " checked"}>Everyone in a year</label>
        <label class="remember"><input type="radio" name="who" value="picked"${c?.invited?.length ? " checked" : ""}>Only students I select</label></fieldset>
      <div id="byYear" class="contest-years">${YEARS.map(y => `<label class="remember"><input type="checkbox" value="${y}"${!c || c.years.includes(y) ? " checked" : ""}>${y}</label>`).join("")}</div>
      <div id="byStudent" class="contest-pick"><div class="toolrow"><input id="pq" type="search" placeholder="Search name or roll number" aria-label="Search students"><select id="py" aria-label="Filter by year"><option value="">All years</option>${YEARS.map(y => `<option>${y}</option>`).join("")}</select>
        <button type="button" class="linkbtn" id="pAll">Select all shown</button><button type="button" class="linkbtn" id="pNone">Clear all</button></div>
        <div id="pList" class="pick-list"><p class="muted">Loading students…</p></div><p class="fine" id="pCount" role="status"></p></div>
      <div class="fl"><label for="qAdd">Questions</label><div class="contest-add"><input id="qAdd" list="qSheet" placeholder="Paste a LeetCode link, or search the DSA sheet" autocomplete="off"><button type="button" class="btn btn-ghost" id="qBtn">Add</button></div>
        <datalist id="qSheet">${[...sheet.values()].map(q => `<option value="${esc(q.title)}">${DIFF[q.d]}</option>`).join("")}</datalist>
        <span class="fl-hint">Up to ${MAX_QUESTIONS} questions. Students can't see them until the start time.</span></div>
      <div id="qList"></div><div id="cMsg" role="alert"></div>
      <div class="cp-actions"><button class="btn btn-primary">${c ? "Save changes" : "Create contest"}</button><a class="btn btn-ghost" href="contests.html${c ? "?id=" + esc(c.id) : ""}">Cancel</a></div>
    </form>`;
  const msg = t => { $("cMsg").innerHTML = t ? `<p class="alert err">${esc(t)}</p>` : ""; };

  // Student picker
  const picked = new Set(c?.invited || []);
  let students = null;
  const picking = () => main.querySelector("[name=who]:checked").value === "picked";
  const shown = () => { const q = $("pq").value.trim().toLowerCase(), y = $("py").value; return (students || []).filter(s => (!y || s.year === y) && (!q || `${s.name} ${s.roll}`.toLowerCase().includes(q))); };
  const countPicked = () => { $("pCount").textContent = `${picked.size} selected`; };
  const drawPick = () => {
    $("byYear").hidden = picking(); $("byStudent").hidden = !picking();
    if (!students) return;
    $("pList").innerHTML = shown().map(s => `<label><input type="checkbox" value="${esc(s.uid)}"${picked.has(s.uid) ? " checked" : ""}><span>${esc(s.name)}${s.verified === false ? '<span class="tag-unv" title="They must verify their email before they can join">not verified</span>' : ""}</span><span class="muted">${esc(s.roll)}</span><span class="muted">${esc(s.year)}</span></label>`).join("") || `<p class="muted">${students.length ? "No students match." : "No students have signed up yet."}</p>`;
    countPicked();
  };
  main.querySelectorAll("[name=who]").forEach(r => { r.onchange = drawPick; });
  $("pq").oninput = $("py").onchange = drawPick;
  $("pq").onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  $("pList").onchange = e => { picked[e.target.checked ? "add" : "delete"](e.target.value); countPicked(); msg(""); };
  $("pAll").onclick = () => { shown().forEach(s => picked.add(s.uid)); drawPick(); };
  $("pNone").onclick = () => { picked.clear(); drawPick(); };
  drawPick();
  loadStudents().then(list => {
    students = list;
    [...picked].forEach(uid => { if (!list.some(s => s.uid === uid)) picked.delete(uid); });   // removed from the club
    drawPick();
  }).catch(e => { console.error(e); $("pList").innerHTML = `<p class="alert err">Couldn't load students. Reload the page to try again.</p>`; });

  const draw = () => {
    $("qList").innerHTML = questions.length ? `<div class="table-wrap"><table class="data contest-edit"><thead><tr><th>#</th><th>Question</th><th>Level</th><th>Topics, separated by commas</th><th>Marks</th><th></th></tr></thead><tbody>
      ${questions.map((q, i) => `<tr data-i="${i}"><td>${i + 1}</td><td><input data-k="title" aria-label="Title of question ${i + 1}" value="${esc(q.title)}"><a class="fine" href="${questionUrl(q.slug)}" target="_blank" rel="noopener">${esc(q.slug)}</a>${q.paid ? '<span class="tag-unv">needs LeetCode Premium</span>' : ""}</td>
        <td><select data-k="d" aria-label="Level of question ${i + 1}">${Object.entries(DIFF).map(([k, v]) => `<option value="${k}"${q.d === k ? " selected" : ""}>${v}</option>`).join("")}</select></td>
        <td><input data-k="topics" aria-label="Topics of question ${i + 1}" value="${esc(q.topics.join(", "))}"></td>
        <td><input data-k="marks" type="number" min="1" max="1000" aria-label="Marks for question ${i + 1}" value="${q.marks}"></td>
        <td><button type="button" class="linkbtn" data-remove>Remove</button></td></tr>`).join("")}</tbody></table></div>
      <p class="fine">Total: <b id="qTotal"></b> marks</p>` : "";
    total();
  };
  const total = () => { if ($("qTotal")) $("qTotal").textContent = questions.reduce((a, q) => a + (q.marks || 0), 0); };
  $("qList").oninput = e => {
    const k = e.target.dataset.k; if (!k) return;
    const q = questions[e.target.closest("tr").dataset.i], v = e.target.value; q.touched = true;
    q[k] = k === "marks" ? Math.round(Number(v)) || 0 : k === "topics" ? v.split(",").map(x => x.trim()).filter(Boolean).slice(0, 6) : v;
    total();
  };
  $("qList").onclick = e => { if (e.target.dataset.remove !== undefined) { questions.splice(e.target.closest("tr").dataset.i, 1); draw(); } };

  const add = () => {
    const text = $("qAdd").value.trim(); if (!text) return;
    const named = [...sheet.values()].find(q => q.title.toLowerCase() === text.toLowerCase()), slug = named?.slug || slugFrom(text);
    if (!slug) return msg("That isn't a LeetCode question link. It should look like https://leetcode.com/problems/two-sum/");
    if (questions.some(q => q.slug === slug)) return msg("That question is already in the contest.");
    if (questions.length >= MAX_QUESTIONS) return msg(`A contest can have up to ${MAX_QUESTIONS} questions.`);
    msg("");
    const known = sheet.get(slug), d = known?.d || "M";
    const q = { slug, title: known?.title || slug.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" "), d, topics: known?.topics || [], marks: DEFAULT_MARKS[d] };
    questions.push(q); $("qAdd").value = ""; draw();
    // Not on the DSA sheet: fill in the real title, level and topics when LeetCode answers, unless they've been edited.
    if (!known) questionDetails(slug).then(x => { if (!q.touched && questions.includes(q)) { Object.assign(q, x, { slug, marks: DEFAULT_MARKS[x.d] }); draw(); } }).catch(() => toast("Couldn't look that question up. Set its level and topics yourself."));
  };
  $("qBtn").onclick = add;
  $("qAdd").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } };
  draw();

  $("cf").onsubmit = async e => {
    e.preventDefault();
    const title = $("cTitle").value.trim(), startAt = new Date($("cStart").value).getTime(), len = Math.round(Number($("cLen").value));
    const invited = picking() ? [...picked] : [], years = picking() ? YEARS : [...main.querySelectorAll("#byYear input:checked")].map(x => x.value);
    const problem = !title ? "Give the contest a name." : !startAt ? "Choose a start date and time." : !(len >= 5 && len <= 1440) ? "The length must be between 5 minutes and 24 hours."
      : picking() && !students ? "Wait for the student list to load." : picking() && !invited.length ? "Select at least one student." : !years.length ? "Choose at least one year." : !questions.length ? "Add at least one question." : questions.some(q => !q.title.trim() || !(q.marks >= 1)) ? "Every question needs a title and at least 1 mark."
      : !c && startAt + len * 60000 < Date.now() ? "That time has already passed." : "";
    if (problem) return msg(problem);
    const btn = e.submitter || e.target.querySelector("button.btn-primary"); btn.disabled = true;
    const list = questions.map(({ slug, title, d, topics, marks }) => ({ slug, title: title.trim(), d, topics, marks }));
    try {
      const id = await db.save(c?.id, { title, note: $("cNote").value.trim(), years, invited, startAt, endAt: startAt + len * 60000, questionCount: list.length, totalMarks: list.reduce((a, q) => a + q.marks, 0), final: c?.final || false }, list);
      location.href = "contests.html?id=" + id;
    } catch (err) {
      console.error(err); btn.disabled = false;
      msg(err.code === "permission-denied" ? "Firebase refused the save. Publish the contest rules from firestore.rules first. The README has the steps." : "Couldn't save. Check your internet connection and try again.");
    }
  };
}

/* ───────── Manage ───────── */
async function manage(c, questions) {
  document.title = c.title + " · The Console Loggers";
  let [entries, standings, students] = await Promise.all([db.entries(c.id), db.standings(c.id), loadStudents().catch(() => [])]);
  const allowed = list => list.filter(e => canJoin(c, e.uid, e.year));   // leaves out anyone taken off the list after joining
  entries = allowed(entries);
  const profile = uid => students.find(s => s.uid === uid) || {};
  let running = false, status = "", timer = null;

  // One row per joined student, keeping what earlier checks found.
  const sync = () => { standings.rows = entries.map(e => {
    const old = standings.rows.find(r => r.uid === e.uid && r.handle === e.handle);
    return { solves: {}, fixes: {}, checkedAt: 0, issue: "", ...old, uid: e.uid, name: e.name, year: e.year, handle: e.handle }; }); };
  sync();
  const save = () => db.saveStandings(c.id, { rows: standings.rows, checkedAt: standings.checkedAt });
  const doneWith = r => r.checkedAt > c.endAt + 60000;   // checked after the end, so nothing more can arrive

  main.innerHTML = `<div class="page-head no-print"><p><a href="contests.html">All contests</a></p><h1>${esc(c.title)}</h1>
      <p class="lede">${when(c.startAt)} to ${clock(c.endAt)} · ${length(c)} · ${esc(audience(c))}</p>
      <div class="cp-actions"><button class="btn btn-ghost btn-sm" id="link">Copy student link</button><a class="btn btn-ghost btn-sm" href="contests.html?id=${esc(c.id)}&edit">Edit</a><button class="linkbtn" id="del">Delete contest</button></div></div>
    <div id="notify" class="no-print"></div><div id="body"></div>`;
  drawNotify();
  $("link").onclick = async () => { const url = new URL("contests.html?id=" + c.id, location.href).href; try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (e) { prompt("Copy this link", url); } };
  $("del").onclick = async () => {
    if (!confirm(`Delete "${c.title}" with all its marks? This can't be undone.`)) return;
    try { await db.remove(c.id); location.href = "contests.html"; } catch (e) { console.error(e); toast("Couldn't delete the contest. Try again."); }
  };

  // Emails go out from the instructor's own Gmail, which opens with everything filled in.
  function drawNotify() {
    if (stateOf(c) === "over") return;
    const people = students.filter(s => canJoin(c, s.uid, s.year) && s.email), url = new URL("contests.html?id=" + c.id, location.href).href;
    if (!people.length) return;
    const text = `You're invited to a coding contest by The Console Loggers.\n\n${c.title}\nStarts: ${when(c.startAt)}\nLength: ${length(c)}\nQuestions: ${c.questionCount}, ${c.totalMarks} marks\n\nOpen this link, log in with your club account and join with your LeetCode username before it starts:\n${url}${c.note ? "\n\n" + c.note : ""}`;
    const groups = []; for (let i = 0; i < people.length; i += 80) groups.push(people.slice(i, i + 80));   // keeps the Gmail link short enough to open
    const gmail = g => "https://mail.google.com/mail/?" + new URLSearchParams({ view: "cm", fs: "1", bcc: g.map(s => s.email).join(","), su: `Coding contest: ${c.title}, ${when(c.startAt)}`, body: text });
    $("notify").innerHTML = `<section class="block"><div class="sec-head"><h2>Tell students</h2>
        <p class="muted">${people.length} student${people.length === 1 ? "" : "s"} can join. They see a notice on the website from the day before. To email them too, open the message in Gmail and press Send.</p></div>
      <div class="cp-actions">${groups.map((g, i) => `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(gmail(g))}">${groups.length > 1 ? `Email students ${i * 80 + 1} to ${i * 80 + g.length}` : "Email them in Gmail"}</a>`).join("")}
        <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">Share on WhatsApp</a>
        <button class="linkbtn" id="copyMails">Copy email addresses</button><button class="linkbtn" id="copyText">Copy message</button></div></section>`;
    const copy = async (t, done) => { try { await navigator.clipboard.writeText(t); toast(done); } catch (e) { prompt("Copy this", t); } };
    $("copyMails").onclick = () => copy(people.map(s => s.email).join(", "), "Email addresses copied");
    $("copyText").onclick = () => copy(text, "Message copied");
  }

  function draw() {
    const state = stateOf(c), rows = rank(standings.rows, questions), waiting = standings.rows.filter(r => !doneWith(r)).length;
    const handles = entries.map(e => e.handle.toLowerCase()), twice = h => handles.filter(x => x === h.toLowerCase()).length > 1;
    if (state === "upcoming") {
      $("body").innerHTML = `<div class="alert ok">${entries.length} student${entries.length === 1 ? " has" : "s have"} joined so far. The questions open to students at the start time.</div>
        ${questionList()}${entries.length ? `<section class="block"><h2>Joined</h2><div class="table-wrap"><table class="data"><thead><tr><th>Name</th><th>Roll no.</th><th>Year</th><th>LeetCode</th></tr></thead><tbody>${entries.map(e => `<tr data-uid="${esc(e.uid)}"><td>${esc(e.name)}</td><td>${esc(profile(e.uid).roll)}</td><td>${esc(e.year)}</td><td>${handleCell(e, twice(e.handle))}</td></tr>`).join("")}</tbody></table></div></section>` : ""}`;
      wire(); return;
    }
    $("body").innerHTML = `<section class="block no-print" style="padding-top:0"><div class="sec-head"><h2>Marks</h2>
        <p class="muted">${state === "live" ? "The contest is on. Check now for live standings, and once more after it ends." : waiting ? `${waiting} of ${rows.length} students still need a check after the end. Do this soon, because LeetCode only shows a student's latest 20 accepted submissions.` : rows.length ? "Everyone has been checked." : "Nobody joined this contest."}</p></div>
      <div class="toolrow"><button class="btn btn-primary btn-sm" id="run"${running || !rows.length ? " disabled" : ""}>${running ? "Checking…" : state === "over" && waiting && waiting < rows.length ? "Check the remaining " + waiting : "Check submissions"}</button>
        <button class="btn btn-ghost btn-sm" id="csv"${rows.length ? "" : " disabled"}>Download marks (CSV)</button>
        <button class="btn btn-ghost btn-sm" id="print"${rows.length ? "" : " disabled"}>Print or save report as PDF</button>
        ${state === "over" ? `<button class="btn btn-ghost btn-sm" id="final"${running || !rows.length ? " disabled" : ""}>${c.final ? "Mark as not final" : "Publish final results"}</button>` : ""}
        ${state === "live" && !SHARED_CHECKER ? `<label class="remember"><input type="checkbox" id="auto"${timer ? " checked" : ""}>Check every 3 minutes while this page is open</label>` : ""}</div>
      <p class="save-state" id="status" role="status">${esc(status || (standings.checkedAt ? "Last checked " + when(standings.checkedAt) : ""))}</p>
      ${SHARED_CHECKER && rows.length > 50 ? `<div class="alert warn">The free checker allows about 120 requests an hour, shared by everyone on the same Wi-Fi. For this many, set up your own checker. The README has the steps.</div>` : ""}
      ${rows.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Rank</th><th>Name</th><th>Roll no.</th><th>Year</th><th>LeetCode</th>${questions.map((q, i) => `<th title="${esc(q.title)}">Q${i + 1} (${q.marks})</th>`).join("")}<th>Marks</th></tr></thead><tbody>
        ${rows.map(r => { const claims = entries.find(e => e.uid === r.uid)?.claims || {};
          return `<tr data-uid="${esc(r.uid)}"><td>${r.solved ? r.rank : "—"}</td><td>${esc(r.name)}${issueTag(r)}</td><td>${esc(profile(r.uid).roll)}</td><td>${esc(r.year)}</td><td>${handleCell(r, twice(r.handle))}${newestSeen(r)}</td>
            ${questions.map((q, i) => { const t = r.final[q.slug], fixed = q.slug in (r.fixes || {});
              return `<td><button class="linkbtn mark-cell" data-slug="${esc(q.slug)}"${running ? " disabled" : ""} aria-label="Question ${i + 1} for ${esc(r.name)}: ${t ? "solved" : "not solved"}. Change">${t ? minutes(t, c) + " min" : r.outside?.[q.slug] ? "outside time" : claims[q.slug] ? "reported" : "—"}${fixed ? "*" : ""}</button></td>`; }).join("")}<td><b>${r.marks}</b></td></tr>`; }).join("")}</tbody></table></div>
      <p class="fine">Times are minutes from the start. Equal marks are ranked by who finished earlier. Click a question cell to give or take away its marks yourself; those are marked with *. “Reported” means the student's own page found it but your check hasn't yet, so it carries no marks. “Outside time” means LeetCode accepted it, but before the start or after the end.</p>` : ""}</section>
      ${rows.length ? report(rows) : questionList()}`;
    wire();
  }
  const issueTag = r => ({ nouser: '<span class="tag-unv">username not found</span>', hidden: '<span class="tag-unv" title="This account has solved questions, but LeetCode isn\'t showing its recent submissions">submissions hidden</span>', cut: '<span class="tag-unv" title="This student has 20 or more newer accepted submissions, so LeetCode may be hiding earlier ones">may be incomplete</span>' })[r.issue] || (r.checkedAt ? "" : '<span class="tag-unv">not checked</span>');
  // What the last check saw on LeetCode, so an empty row can be explained.
  const newestSeen = r => !r.checkedAt || r.newest === undefined || r.issue === "nouser" || r.issue === "hidden" ? "" : `<br><span class="fine">${r.newest ? `Latest accepted: ${esc(r.newest.slug)}, ${when(r.newest.t)}` : "No accepted submissions on this account"}</span>`;
  const handleCell = (r, twice) => `<a href="https://leetcode.com/u/${encodeURIComponent(r.handle)}/" target="_blank" rel="noopener">${esc(r.handle)}</a> <button class="linkbtn fine" data-handle${running ? " disabled" : ""}>Change</button>${twice ? '<span class="tag-unv">used twice</span>' : ""}`;
  const questionList = () => `<section class="block"><h2>Questions</h2><div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Question</th><th>Level</th><th>Topics</th><th>Marks</th></tr></thead><tbody>
    ${questions.map((q, i) => `<tr><td>${i + 1}</td><td><a href="${questionUrl(q.slug)}" target="_blank" rel="noopener">${esc(q.title)}</a></td><td><span class="pill ${q.d}">${DIFF[q.d]}</span></td><td>${esc(q.topics.join(", "))}</td><td>${q.marks}</td></tr>`).join("")}</tbody></table></div></section>`;

  function wire() {
    if ($("run")) $("run").onclick = () => check();
    if ($("csv")) $("csv").onclick = download;
    if ($("print")) $("print").onclick = () => { const t = document.title; document.title = c.title + " report"; print(); document.title = t; };
    if ($("auto")) $("auto").onchange = e => { clearInterval(timer); timer = null; if (e.target.checked) { timer = setInterval(() => { if (stateOf(c) === "live") check(); else { clearInterval(timer); timer = null; draw(); } }, 180000); check(); } };
    if ($("final")) $("final").onclick = async () => {
      const waiting = standings.rows.filter(r => !doneWith(r)).length;
      if (!c.final && waiting && !confirm(`${waiting} student${waiting === 1 ? " hasn't" : "s haven't"} been checked since the contest ended, so their marks may be too low. Publish anyway?`)) return;
      try { await save(); await db.setFinal(c.id, !c.final); c.final = !c.final; toast(c.final ? "Results published" : "Results marked as not final"); draw(); }
      catch (e) { console.error(e); toast("Couldn't publish. Try again."); }
    };
    $("body").onclick = async e => {
      const uid = e.target.closest("tr[data-uid]")?.dataset.uid; if (!uid || running) return;
      const row = standings.rows.find(r => r.uid === uid);
      if (e.target.dataset.handle !== undefined) {
        const h = (prompt(`LeetCode username for ${row.name}`, row.handle) || "").trim();
        if (!h || h === row.handle) return;
        if (!/^[A-Za-z0-9_.-]{1,40}$/.test(h)) return toast("That isn't a valid LeetCode username.");
        try { await db.setHandle(c.id, uid, h); entries.find(x => x.uid === uid).handle = h; sync(); await save(); draw(); toast("Username changed. Check submissions again."); }
        catch (err) { console.error(err); toast("Couldn't save. Try again."); }
      }
      const slug = e.target.dataset.slug;
      if (slug) {
        const q = questions.find(x => x.slug === slug), byHand = slug in (row.fixes || {}), found = row.solves[slug];
        if (!confirm(byHand ? `Undo your change to "${q.title}" for ${row.name}? ${found ? `The check found an accepted submission, so it will get ${q.marks} marks.` : "The check found no accepted submission, so it will get no marks."}`
          : found ? `Take away ${q.marks} marks from ${row.name} for "${q.title}"? LeetCode shows an accepted submission.`
          : `Give ${row.name} ${q.marks} marks for "${q.title}" by hand? No accepted submission has been found by your check.`)) return;
        row.fixes = { ...row.fixes };
        if (slug in row.fixes) delete row.fixes[slug];
        else row.fixes[slug] = row.solves[slug] ? 0 : entries.find(x => x.uid === uid).claims[slug] || Math.min(Date.now(), c.endAt);
        draw(); try { await save(); } catch (err) { console.error(err); toast("Couldn't save. Try again."); }
      }
    };
  }

  async function check() {
    if (running) return; running = true; status = "Checking…"; draw();
    let done = 0, down = 0, limited = false, saved = true;
    try { entries = allowed(await db.entries(c.id)); sync(); } catch (e) { console.error(e); }
    const remaining = standings.rows.filter(r => !doneWith(r));
    // Longest-waiting first, so a check cut short by the hourly limit carries on where it stopped.
    const queue = (remaining.length ? remaining : [...standings.rows]).sort((a, b) => a.checkedAt - b.checkedAt), total = queue.length;
    const one = async row => {
      try {
        const { solves, cut, newest, outside } = await checkStudent(row.handle, row.solves, c, questions);
        Object.assign(row, { solves, newest, outside, issue: cut ? "cut" : "" }); row.checkedAt = Date.now(); standings.checkedAt = Date.now(); done++;
      } catch (e) {
        if (e.kind === "limit") limited = true;
        else if (e.kind === "nouser" || e.kind === "hidden") { Object.assign(row, { issue: e.kind, newest: null, outside: {} }); row.checkedAt = Date.now(); standings.checkedAt = Date.now(); done++; }
        else { down++; console.error(e); }
      }
      if ($("status")) $("status").textContent = `Checked ${done} of ${total}`;
    };
    const lane = async () => { while (queue.length && !limited && down < 5) await one(queue.shift()); };
    await Promise.all([lane(), lane(), lane()]);
    try { await save(); } catch (e) { console.error(e); saved = false; }
    running = false;
    status = !saved ? "Checked, but the marks couldn't be saved. Check your internet connection and check again."
      : limited ? `Checked ${done} of ${total}. The checker reached its hourly limit. Come back in an hour and check again to finish the rest.`
      : down ? `Checked ${done} of ${total}. LeetCode's checker didn't answer for the rest. Try again in a minute.` : `Checked ${done} of ${total} at ${clock(Date.now())}.`;
    draw();
  }

  const absent = () => students.filter(s => canJoin(c, s.uid, s.year) && !entries.some(e => e.uid === s.uid));

  function download() {
    const rows = rank(standings.rows, questions), a = document.createElement("a");
    const table = [["Rank", "Name", "Roll number", "Year", "Email", "LeetCode username", "Marks", "Out of", "Percent", "Solved", ...questions.map((q, i) => `Q${i + 1} ${q.title} (${q.marks})`), "Finished after (min)", "Status"],
      ...rows.map(r => { const p = profile(r.uid); return [r.solved ? r.rank : "", r.name, p.roll, r.year, p.email, r.handle, r.marks, c.totalMarks, Math.round(r.marks / c.totalMarks * 100), r.solved, ...questions.map(q => r.final[q.slug] ? q.marks : 0), r.last ? minutes(r.last, c) : "",
        r.issue === "nouser" ? "LeetCode username not found" : r.issue === "hidden" ? "Submissions hidden on LeetCode" : r.issue === "cut" ? "May be incomplete" : r.checkedAt ? "Checked" : "Not checked"]; }),
      ...absent().map(s => ["", s.name, s.roll, s.year, s.email, "", "", c.totalMarks, "", "", ...questions.map(() => ""), "", "Did not join"])];
    a.href = URL.createObjectURL(new Blob([csv(table)], { type: "text/csv;charset=utf-8" }));
    a.download = (c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "contest") + "-marks.csv";
    document.body.append(a); a.click(); a.remove(); toast("Marks downloaded");
  }

  /* ───────── Report ───────── */
  function report(rows) {
    const a = analyse(c, questions, rows), away = absent(), unchecked = rows.filter(r => !r.checkedAt).length;
    const bar = (name, value, max, label) => `<div class="bar-row"><span>${esc(name)}</span><span class="track"><i style="width:${max ? value / max * 100 : 0}%"></i></span><span class="v">${label}</span></div>`;
    const people = n => `${n} student${n === 1 ? "" : "s"}`;
    const hardest = [...a.perQuestion].sort((x, y) => x.solved - y.solved)[0], easiest = [...a.perQuestion].sort((x, y) => y.solved - x.solved)[0];
    const weak = a.perTopic.filter(t => t.rate < 50).slice(0, 3), none = a.joined - a.scored, top = rows.filter(r => r.solved && r.rank <= 3);
    const points = a.scored ? [
      top.length && `Top of the class: ${top.map(r => `${esc(r.name)} (${r.marks})`).join(", ")}.`,
      questions.length > 1 && hardest.solved !== easiest.solved && `Most solved: ${esc(easiest.q.title)}, by ${people(easiest.solved)}. Least solved: ${esc(hardest.q.title)}, by ${hardest.solved || "nobody"}${hardest.solved ? ` student${hardest.solved === 1 ? "" : "s"}` : ""}.`,
      weak.length && `Topics to teach again: ${weak.map(t => `${esc(t.name)} (${Math.round(t.rate)}% solved)`).join(", ")}.`,
      none && `${people(none)} joined but didn't solve anything.`,
      away.length && `${people(away.length)} who could have joined didn't.`] : ["No accepted submissions have been found yet."];
    return `<article class="report" id="report"><div class="page-head"><h2>Analysis report</h2><p class="print-only"><b>${esc(c.title)}</b>, The Console Loggers, Noida International University</p>
        <p class="muted">${when(c.startAt)}, ${length(c)}. ${c.final ? "Final results." : "Results aren't final."}${unchecked ? ` ${people(unchecked)} not checked yet.` : ""}</p></div>
      <div class="kpis"><div class="kpi"><span>Joined</span><b>${a.joined}</b><span>${a.scored} scored marks</span></div><div class="kpi"><span>Average</span><b>${a.avg}</b><span>of ${a.total}</span></div>
        <div class="kpi"><span>Middle score</span><b>${a.median}</b><span>half scored more, half less</span></div><div class="kpi"><span>Highest</span><b>${a.highest}</b><span>of ${a.total}</span></div></div>
      <section class="block"><h3>What stands out</h3><ul class="plain-list">${points.filter(Boolean).map(p => `<li>${p}</li>`).join("")}</ul></section>
      <section class="block"><div class="grid g2"><div class="card"><h3>Students by marks</h3><div class="bars">${a.bands.map(b => bar(b.name, b.count, a.joined, b.count)).join("")}</div></div>
        <div class="card"><h3>Solved by topic</h3><div class="bars">${a.perTopic.map(t => bar(t.name, t.rate, 100, Math.round(t.rate) + "%")).join("")}</div></div></div></section>
      <section class="block"><h3>Question by question</h3><div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Question</th><th>Level</th><th>Solved by</th><th>Average time</th><th>First to solve</th></tr></thead><tbody>
        ${a.perQuestion.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.q.title)}</td><td>${DIFF[x.q.d]}</td><td>${x.solved} (${Math.round(x.rate)}%)</td><td>${x.avgMin === null ? "—" : x.avgMin + " min"}</td><td>${esc(x.first || "—")}</td></tr>`).join("")}</tbody></table></div></section>
      ${a.perYear.length > 1 ? `<section class="block"><h3>By year</h3><div class="table-wrap"><table class="data"><thead><tr><th>Year</th><th>Joined</th><th>Average marks</th><th>Highest</th></tr></thead><tbody>${a.perYear.map(y => `<tr><td>${esc(y.year)}</td><td>${y.count}</td><td>${y.avg}</td><td>${y.top}</td></tr>`).join("")}</tbody></table></div></section>` : ""}
      <section class="block"><h3>Student by student</h3><div class="table-wrap"><table class="data"><thead><tr><th>Rank</th><th>Name</th><th>Roll no.</th><th>Marks</th><th>Solved</th><th>Needs practice in</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td>${r.solved ? r.rank : "—"}</td><td>${esc(r.name)}</td><td>${esc(profile(r.uid).roll)}</td><td>${r.marks}</td><td>${r.solved} of ${questions.length}</td><td>${studentTopics(r, questions).filter(t => t.done < t.total).slice(0, 3).map(t => esc(t.name)).join(", ") || "Solved everything"}</td></tr>`).join("")}</tbody></table></div></section>
      ${away.length ? `<section class="block"><h3>Did not join</h3><p>${away.map(s => `${esc(s.name)} (${esc(s.roll)})`).join(", ")}</p></section>` : ""}</article>`;
  }
  draw();
  if (stateOf(c) !== "over") { const was = stateOf(c), wait = setInterval(() => { if (stateOf(c) !== was && !running) { clearInterval(wait); manage(c, questions); } }, 5000); }
}

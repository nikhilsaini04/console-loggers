// Contest logic with no page code: reading LeetCode, marking, ranking and the analysis figures.
import { LEETCODE_API } from "./config.js";

export const DIFF = { E: "Easy", M: "Medium", H: "Hard" };
export const DEFAULT_MARKS = { E: 10, M: 20, H: 30 };
export const RECENT_LIMIT = 20;   // LeetCode shows only a user's latest 20 accepted submissions

// "invited" holds the chosen students' IDs. When it's empty, everyone in the contest's years can join.
export const canJoin = (contest, uid, year) => contest.years.includes(year) && (!contest.invited?.length || contest.invited.includes(uid));

/* ───────── LeetCode ───────── */
// Errors carry a kind: "limit" (too many requests), "nouser", "hidden" or "down".
const fail = (kind, message) => Object.assign(new Error(message), { kind });

async function call(path) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 45000);   // a sleeping free server needs up to a minute
  try {
    const r = await fetch(LEETCODE_API.replace(/\/$/, "") + path, { signal: ctl.signal, cache: "no-store" });
    if (r.status === 429) throw fail("limit", "The LeetCode checker has reached its hourly limit.");
    if (!r.ok) throw fail("down", "The LeetCode checker isn't answering.");
    return await r.json();
  } catch (e) { throw e.kind ? e : fail("down", "The LeetCode checker isn't answering."); }
  finally { clearTimeout(timer); }
}

// A user's latest submissions: [{ slug, t, accepted }] with t in milliseconds. The checker is asked for accepted ones
// only, but each one's own status is read too, so nothing else can earn marks.
export async function recentSubmissions(handle, list = "acSubmission") {
  const d = await call(`/${encodeURIComponent(handle)}/${list}?limit=${RECENT_LIMIT}`);
  if (!Array.isArray(d?.submission)) throw fail("down", "The LeetCode checker isn't answering.");
  if (!d.submission.length) await explainEmpty(handle);
  if (d.submission.some(s => !s.statusDisplay)) throw fail("down", "The LeetCode checker doesn't say whether submissions were accepted. If it's your own, deploy the latest tools/leetcode-worker.js.");
  return d.submission.map(s => ({ slug: s.titleSlug, t: Number(s.timestamp) * 1000, accepted: s.statusDisplay === "Accepted" })).filter(s => s.slug && s.t);
}

// LeetCode returns the same empty list for a wrong username, a hidden profile and an account with nothing solved.
async function explainEmpty(handle) {
  const d = await call(`/${encodeURIComponent(handle)}/solved`);
  if (d?.errors?.some(e => /not exist/i.test(e.message || ""))) throw fail("nouser", `LeetCode has no user called "${handle}".`);
  if (d?.solvedProblem == null) throw fail("down", "The LeetCode checker isn't answering.");
  if (d.solvedProblem > 0) throw fail("hidden", `LeetCode isn't showing any recent submissions for "${handle}".`);
}

export async function questionDetails(slug) {
  const d = await call(`/select?titleSlug=${encodeURIComponent(slug)}`);
  if (!d?.questionTitle) throw fail("down", "Couldn't look up that question.");
  return { slug: d.titleSlug, title: d.questionTitle, d: (d.difficulty || "M")[0], topics: (d.topicTags || []).map(t => t.name).slice(0, 4), paid: !!d.isPaidOnly };
}

export function slugFrom(text) {
  const s = String(text).trim();
  const m = s.match(/leetcode\.(?:com|cn)\/(?:.*\/)?problems\/([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) ? s : null;
}
export const questionUrl = slug => `https://leetcode.com/problems/${encodeURIComponent(slug)}/`;

/* ───────── Marking ───────── */
// Keeps contest questions accepted inside the contest time. Returns { slug: earliest time }.
export function solvesInWindow(subs, contest, questions) {
  const wanted = new Set(questions.map(q => q.slug)), out = {};
  subs.forEach(({ slug, t, accepted }) => {
    if (accepted && wanted.has(slug) && t >= contest.startAt && t <= contest.endAt && (!out[slug] || t < out[slug])) out[slug] = t;
  });
  return out;
}
// If all 20 submissions LeetCode returned are newer than the start, earlier ones may have dropped off the list.
export const mayBeCut = (subs, contest) => subs.length >= RECENT_LIMIT && Math.min(...subs.map(s => s.t)) > contest.startAt;

// Adds what this check found to what earlier checks found, keeping the earliest time. An earlier solve is dropped if
// LeetCode's list goes back far enough to show it but has no accepted submission for it.
export function updateSolves(old, subs, contest, questions) {
  const from = subs.length >= RECENT_LIMIT ? Math.min(...subs.map(s => s.t)) : -Infinity, out = solvesInWindow(subs, contest, questions);
  Object.entries(old).forEach(([slug, t]) => {
    if (t < from || subs.some(s => s.accepted && s.slug === slug && s.t >= t)) out[slug] = Math.min(t, out[slug] || t);
  });
  return out;
}

// Checks one student. Returns their solves, whether the list may be cut short, their latest accepted submission, and
// contest questions accepted only outside the contest time, so the pages can say why something wasn't counted.
export async function checkStudent(handle, old, contest, questions) {
  const subs = await recentSubmissions(handle), solves = updateSolves(old, subs, contest, questions);
  // The accepted list shows only the latest acceptance of each question. If a question was accepted again after the
  // contest, the one made during it is hidden there, so look for it in the list of all submissions.
  const again = subs.filter(s => s.accepted && s.t > contest.endAt && !solves[s.slug] && questions.some(q => q.slug === s.slug));
  if (again.length) Object.assign(solves, solvesInWindow(await recentSubmissions(handle, "submission"), contest, again));
  const accepted = subs.filter(s => s.accepted).sort((a, b) => b.t - a.t), outside = {};
  questions.forEach(q => { const s = accepted.find(x => x.slug === q.slug); if (s && !solves[q.slug]) outside[q.slug] = s.t; });
  return { solves, cut: mayBeCut(subs, contest), newest: accepted.length ? { slug: accepted[0].slug, t: accepted[0].t } : null, outside };
}

// Solves from the instructor's checks count, and the instructor's own corrections win over them.
export function finalSolves(row) {
  const out = { ...row.solves };
  Object.entries(row.fixes || {}).forEach(([slug, t]) => { if (t) out[slug] = t; else delete out[slug]; });
  return out;
}

// Highest marks first. Equal marks: whoever got their last question accepted earlier. Still equal: same rank.
export function rank(rows, questions) {
  const list = rows.map(r => {
    const s = finalSolves(r), done = questions.filter(q => s[q.slug]);
    return { ...r, final: s, solved: done.length, marks: done.reduce((a, q) => a + q.marks, 0), last: done.length ? Math.max(...done.map(q => s[q.slug])) : 0 };
  }).sort((a, b) => b.marks - a.marks || a.last - b.last || a.name.localeCompare(b.name));
  list.forEach((r, i) => { const p = list[i - 1]; r.rank = p && p.marks === r.marks && p.last === r.last ? p.rank : i + 1; });
  return list;
}

/* ───────── Analysis ───────── */
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const round1 = n => Math.round(n * 10) / 10;
export const minutes = (t, contest) => Math.max(0, Math.round((t - contest.startAt) / 60000));
export const topicsOf = q => q.topics?.length ? q.topics : ["Other"];

// Share of each topic's questions a student solved, weakest first.
export function studentTopics(row, questions) {
  const m = new Map();
  questions.forEach(q => topicsOf(q).forEach(t => { const x = m.get(t) || { name: t, total: 0, done: 0 }; x.total++; if (row.final[q.slug]) x.done++; m.set(t, x); }));
  return [...m.values()].sort((a, b) => a.done / a.total - b.done / b.total || a.name.localeCompare(b.name));
}

export function analyse(contest, questions, ranked) {
  const total = questions.reduce((a, q) => a + q.marks, 0), marks = ranked.map(r => r.marks), n = ranked.length;
  const pct = r => total ? r.marks / total * 100 : 0;
  const bands = [["No marks", p => p === 0], ["Up to 25%", p => p > 0 && p <= 25], ["26 to 50%", p => p > 25 && p <= 50], ["51 to 75%", p => p > 50 && p <= 75], ["Above 75%", p => p > 75]]
    .map(([name, test]) => ({ name, count: ranked.filter(r => test(pct(r))).length }));
  const perQuestion = questions.map(q => {
    const by = ranked.filter(r => r.final[q.slug]);
    return { q, solved: by.length, rate: n ? by.length / n * 100 : 0, avgMin: by.length ? Math.round(mean(by.map(r => minutes(r.final[q.slug], contest)))) : null,
             first: by.length ? by.reduce((a, b) => b.final[q.slug] < a.final[q.slug] ? b : a).name : null };
  });
  const topics = new Map();
  perQuestion.forEach(x => topicsOf(x.q).forEach(t => { const y = topics.get(t) || { name: t, questions: 0, solved: 0 }; y.questions++; y.solved += x.solved; topics.set(t, y); }));
  const perTopic = [...topics.values()].map(t => ({ ...t, rate: n ? t.solved / (t.questions * n) * 100 : 0 })).sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name));
  const perYear = [...new Set(ranked.map(r => r.year))].sort().map(year => {
    const m = ranked.filter(r => r.year === year);
    return { year, count: m.length, avg: round1(mean(m.map(r => r.marks))), top: Math.max(...m.map(r => r.marks)) };
  });
  return { total, joined: n, scored: ranked.filter(r => r.solved).length, avg: round1(mean(marks)), median: round1(median(marks)), highest: n ? Math.max(...marks) : 0, bands, perQuestion, perTopic, perYear };
}

/* ───────── CSV ───────── */
export function csv(rows) {
  // A leading =, +, - or @ would run as a formula in Excel, and names come from students.
  const cell = v => { let s = String(v ?? ""); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
}

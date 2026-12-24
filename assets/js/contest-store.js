// Reads and writes for contests. store.js picks the Firebase or the demo version.
//
// contests/{id}                    title, note, years, invited, startAt, endAt, questionCount, totalMarks, final
// contests/{id}/private/questions  list: [{ slug, title, d, marks, topics }], unreadable for students before the start
// contests/{id}/entries/{uid}      name, year, handle, claims, joinedAt
// contests/{id}/public/standings   rows: [{ uid, name, year, handle, solves, ... }], checkedAt. Only the instructor writes it.
// All times handed to the pages are in milliseconds.

const newestFirst = (a, b) => b.startAt - a.startAt;

export function firebaseContests(db, F, getProfile) {
  const contestRef = id => F.doc(db, "contests", id);
  const questionsRef = id => F.doc(db, "contests", id, "private", "questions");
  const standingsRef = id => F.doc(db, "contests", id, "public", "standings");
  const entryRef = (id, uid) => F.doc(db, "contests", id, "entries", uid);
  const ms = t => t && t.toMillis ? t.toMillis() : 0;
  const read = d => ({ ...d.data(), id: d.id, startAt: ms(d.data().startAt), endAt: ms(d.data().endAt) });
  const readEntry = d => ({ ...d.data(), uid: d.id, joinedAt: ms(d.data().joinedAt) });

  return {
    async list() { return (await F.getDocs(F.collection(db, "contests"))).docs.map(read).sort(newestFirst); },
    // Contests that haven't ended, for the notice shown on every page.
    async current() { return (await F.getDocs(F.query(F.collection(db, "contests"), F.where("endAt", ">", F.Timestamp.now())))).docs.map(read); },
    async get(id) { const d = await F.getDoc(contestRef(id)); return d.exists() ? read(d) : null; },
    async questions(id) { const d = await F.getDoc(questionsRef(id)); return d.exists() ? d.data().list : []; },
    async save(id, contest, questions) {
      const ref = id ? contestRef(id) : F.doc(F.collection(db, "contests"));
      const batch = F.writeBatch(db);
      batch.set(ref, { ...contest, startAt: F.Timestamp.fromMillis(contest.startAt), endAt: F.Timestamp.fromMillis(contest.endAt) }, { merge: true });
      batch.set(questionsRef(ref.id), { list: questions });
      await batch.commit();
      return ref.id;
    },
    async setFinal(id, final) { await F.updateDoc(contestRef(id), { final }); },
    async remove(id) {
      const entries = await F.getDocs(F.collection(db, "contests", id, "entries"));
      const refs = [...entries.docs.map(d => d.ref), questionsRef(id), standingsRef(id), contestRef(id)];
      for (let i = 0; i < refs.length; i += 400) {   // a batch holds at most 500 writes
        const batch = F.writeBatch(db); refs.slice(i, i + 400).forEach(r => batch.delete(r)); await batch.commit();
      }
    },
    async myEntry(id) { const d = await F.getDoc(entryRef(id, getProfile().uid)); return d.exists() ? readEntry(d) : null; },
    async join(id, handle) {
      const p = getProfile();
      await F.setDoc(entryRef(id, p.uid), { name: p.name, year: p.year, handle, claims: {}, joinedAt: F.serverTimestamp() });
    },
    async saveClaims(id, claims) { await F.updateDoc(entryRef(id, getProfile().uid), { claims }); },
    async entries(id) { return (await F.getDocs(F.collection(db, "contests", id, "entries"))).docs.map(readEntry); },
    async setHandle(id, uid, handle) { await F.updateDoc(entryRef(id, uid), { handle }); },
    async standings(id) { const d = await F.getDoc(standingsRef(id)); return d.exists() ? d.data() : { rows: [], checkedAt: 0 }; },
    async saveStandings(id, standings) { await F.setDoc(standingsRef(id), standings); }
  };
}

export function demoContests(get, put, getUser) {
  const KEY = "cl-demo-contests";
  const all = () => get(KEY, {});
  const edit = (id, fn) => { const m = all(); if (!m[id]) return; fn(m[id]); put(KEY, m); };
  return {
    async list() { return Object.values(all()).map(x => x.contest).sort(newestFirst); },
    async current() { return Object.values(all()).map(x => x.contest).filter(c => c.endAt > Date.now()); },
    async get(id) { return all()[id]?.contest || null; },
    async questions(id) {
      const x = all()[id];
      if (!x || (!getUser()?.isInstructor && Date.now() < x.contest.startAt)) throw Object.assign(new Error("Not started"), { code: "permission-denied" });
      return x.questions;
    },
    async save(id, contest, questions) {
      const m = all(); id = id || "c" + Date.now().toString(36);
      const old = m[id] || { entries: {}, standings: { rows: [], checkedAt: 0 } };
      m[id] = { ...old, contest: { ...old.contest, ...contest, id }, questions }; put(KEY, m);
      return id;
    },
    async setFinal(id, final) { edit(id, x => { x.contest.final = final; }); },
    async remove(id) { const m = all(); delete m[id]; put(KEY, m); },
    async myEntry(id) { return all()[id]?.entries[getUser().uid] || null; },
    async join(id, handle) { const u = getUser(); edit(id, x => { x.entries[u.uid] = { uid: u.uid, name: u.name, year: u.year, handle, claims: {}, joinedAt: Date.now() }; }); },
    async saveClaims(id, claims) { edit(id, x => { x.entries[getUser().uid].claims = claims; }); },
    async entries(id) { return Object.values(all()[id]?.entries || {}); },
    async setHandle(id, uid, handle) { edit(id, x => { x.entries[uid].handle = handle; }); },
    async standings(id) { return all()[id]?.standings || { rows: [], checkedAt: 0 }; },
    async saveStandings(id, standings) { edit(id, x => { x.standings = standings; }); }
  };
}

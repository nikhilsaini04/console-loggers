// Optional: your own LeetCode checker for contests, on Cloudflare's free plan. Setup steps are in README.md.
// It answers the four requests the website makes, in the same format as the default service:
//   /USERNAME/acSubmission        latest 20 accepted submissions
//   /USERNAME/submission          latest 20 submissions of any status
//   /USERNAME/solved              how many questions the account has solved
//   /select?titleSlug=two-sum     title, difficulty and topics of a question

// Only this website may use the checker from a browser. Change it if the site moves.
const SITE = "https://nikhilsaini04.github.io";

const ACCEPTED = `query ($username: String!, $limit: Int) {
  recentAcSubmissionList(username: $username, limit: $limit) { title titleSlug timestamp statusDisplay }
}`;
const ALL = ACCEPTED.replace("recentAcSubmissionList", "recentSubmissionList");
const SOLVED = `query ($username: String!) {
  matchedUser(username: $username) { submitStats { acSubmissionNum { count } } }
}`;
const QUESTION = `query ($titleSlug: String!) {
  question(titleSlug: $titleSlug) { title titleSlug difficulty isPaidOnly topicTags { name } }
}`;

async function leetcode(query, variables) {
  const r = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://leetcode.com" },
    body: JSON.stringify({ query, variables })
  });
  if (!r.ok) throw new Error("LeetCode answered " + r.status);
  return r.json();
}

export default {
  async fetch(request) {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": SITE, "Cache-Control": "no-store" }
    });
    if (request.method !== "GET") return reply({ error: "Only GET is supported" }, 405);
    const url = new URL(request.url);
    try {
      const user = url.pathname.match(/^\/([A-Za-z0-9_.-]{1,40})\/(acSubmission|submission)$/);
      if (user) {
        const d = await leetcode(user[2] === "submission" ? ALL : ACCEPTED, { username: user[1], limit: 20 });
        if (d.errors) return reply({ errors: d.errors });
        const submission = d.data.recentAcSubmissionList || d.data.recentSubmissionList || [];
        return reply({ count: submission.length, submission });
      }
      const solved = url.pathname.match(/^\/([A-Za-z0-9_.-]{1,40})\/solved$/);
      if (solved) {
        const d = await leetcode(SOLVED, { username: solved[1] });
        if (d.errors) return reply({ errors: d.errors });
        return reply({ solvedProblem: d.data.matchedUser.submitStats.acSubmissionNum[0].count });
      }
      const slug = url.searchParams.get("titleSlug") || "";
      if (url.pathname === "/select" && /^[a-z0-9-]{1,120}$/.test(slug)) {
        const q = (await leetcode(QUESTION, { titleSlug: slug })).data?.question;
        if (!q) return reply({ error: "Question not found" }, 404);
        return reply({ titleSlug: q.titleSlug, questionTitle: q.title, difficulty: q.difficulty, isPaidOnly: q.isPaidOnly, topicTags: q.topicTags });
      }
      return reply({ error: "Not found" }, 404);
    } catch (e) { return reply({ error: String(e.message || e) }, 502); }
  }
};

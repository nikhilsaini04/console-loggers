// The list of sheets on the home page. Logged-in members see how far they've got in each one.
import { esc } from "./layout.js";
import { onUser } from "./store.js";
import { DSA_ALL, LANGS } from "./progress.js";

const groupIds = g => LANGS.filter(L => L.group === g).flatMap(L => L.list.map(i => i.id));
const sheetIds = ids => LANGS.filter(L => ids.includes(L.id)).flatMap(L => L.list.map(i => i.id));

const PROGRAMS = [
  { title: "DSA sheet", href: "dsa.html", src: "dsa", unit: "problems",
    blurb: "21 steps from the basics to segment trees. If you only do one thing here, do this.",
    ids: () => DSA_ALL.map(i => i.id) },
  { title: "Programming languages", href: "practice.html#java", src: "practice", unit: "exercises",
    blurb: "Java, Python, C++, JavaScript, SQL, Go, Rust and others, 13 in all.",
    ids: () => groupIds("Languages") },
  { title: "Java full stack", href: "practice.html#java8", src: "practice", unit: "questions",
    blurb: "Java 8+, Collections, JDBC, Servlets, JSP, Hibernate and Spring Boot.",
    ids: () => groupIds("Java stack") },
  { title: "CS fundamentals", href: "practice.html#os", src: "practice", unit: "questions",
    blurb: "Operating systems, DBMS, computer networks and cloud computing.",
    ids: () => groupIds("CS fundamentals") },
  { title: "Tech domains", href: "practice.html#mern", src: "practice", unit: "topics",
    blurb: "MERN, data science, data analysis, ML, AI, DevOps and cyber security.",
    ids: () => groupIds("Domains") },
  { title: "Aptitude and reasoning", href: "practice.html#apt-quant", src: "practice", unit: "questions",
    blurb: "Quantitative, logical, verbal and pseudocode questions, all with answers.",
    ids: () => groupIds("Aptitude") },
  { title: "Interview questions", href: "practice.html#oops", src: "practice", unit: "questions",
    blurb: "OOPs, HR and system design questions that companies ask.",
    ids: () => sheetIds(["oops", "hr", "sysdesign"]) },
  { title: "Interview guide", href: "interview.html", note: "10 sections",
    blurb: "What happens in each round, how to answer, and what to wear." },
  { title: "Tech map", href: "tech.html", note: "12 areas",
    blurb: "What to learn in each field, from front-end to AI, and in what order." }
];

export function mountPrograms(el) {
  onUser(u => {
    el.innerHTML = PROGRAMS.map(p => {
      let count = p.note;
      if (p.ids) {
        const ids = p.ids(), ticked = u ? u.progress[p.src].d : {};
        const done = ids.filter(id => ticked[id]).length;
        count = done ? `${done} of ${ids.length} done` : `${ids.length.toLocaleString("en-US")} ${p.unit}`;
      }
      return `<a class="sheet" href="${p.href}"><h3>${esc(p.title)}</h3><p>${esc(p.blurb)}</p><span class="count">${count}</span></a>`;
    }).join("");
  });
}

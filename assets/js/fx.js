// Small extras: the back-to-top button, short messages, and confetti for finishing a step.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function backToTop() {
  const b = document.createElement("button");
  b.className = "back-top"; b.setAttribute("aria-label", "Back to top");
  b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 15l6-6 6 6"/></svg>';
  b.onclick = () => scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  document.body.append(b);
  addEventListener("scroll", () => b.classList.toggle("show", scrollY > 700), { passive: true });
}

export function toast(text) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text;
  document.body.append(t); setTimeout(() => t.remove(), 3200);
}

// Gold-and-green confetti burst, used when a step or language sheet is completed.
export function confetti() {
  if (reduce) return;
  const cv = document.createElement("canvas"); cv.className = "confetti"; document.body.append(cv);
  const ctx = cv.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const cols = ["#d9ac4a", "#b48224", "#17603a", "#62c28a", "#f4e7c4"];
  const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 12 - 4,
    r: 4 + Math.random() * 5, c: cols[(Math.random() * cols.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3 }));
  let t = 0;
  const f = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ps.forEach(p => { p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
    if (++t < 150) requestAnimationFrame(f); else cv.remove();
  };
  f();
}

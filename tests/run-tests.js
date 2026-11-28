/* Run: node tests/run-tests.js  — independent hand-calculated expectations, no UI. */
const E = require("../js/engine.js"), S = require("../js/stats.js"), V = require("../js/validation.js");
let pass = 0, fail = 0;
const close = (x, y, tol = 1e-9) => Math.abs(x - y) <= tol;
function t(name, fn) { try { fn(); pass++; console.log("  ok   " + name); } catch (e) { fail++; console.log("  FAIL " + name + " -> " + e.message); } }
function eq(x, y, label, tol) { if (!close(x, y, tol)) throw new Error(`${label}: got ${x}, expected ${y}`); }
const A = (id, preds, a, m, b) => ({ id, name: id, preds, a, m, b });
const sim = (f, lo, hi, n = 200000) => { const h = (hi - lo) / n; let s = f(lo) + f(hi); for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };

console.log("Normal distribution");
t("Phi known values", () => { eq(S.cdf(0), 0.5, "0"); eq(S.cdf(1), 0.8413447460685429, "1", 1e-14); eq(S.cdf(1.96), 0.9750021048517795, "1.96", 1e-14); eq(S.cdf(-3), 0.0013498980316301, "-3", 1e-14); eq(S.cdf(4), 0.9999683287581669, "4", 1e-14); });
t("Phi vs numerical integration", () => { const z = 1.2909944487358056; eq(S.cdf(z), 0.5 + sim(S.pdf, 0, z), "z", 1e-10); });
t("erfc series/continued-fraction seam at x=2.5", () => { eq(S.erfc(2.5 - 1e-12), S.erfc(2.5 + 1e-12), "seam", 1e-14); eq(S.erfc(3), 2.209049699858544e-5, "erfc(3)", 1e-18); });
t("inverse round trip", () => { [0.001, 0.01, 0.05, 0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.99, 0.999].forEach(p => eq(S.cdf(S.inv(p)), p, "p=" + p, 1e-13)); eq(S.inv(0.975), 1.959963984540054, "z975", 1e-12); eq(S.inv(0.5), 0, "z50", 1e-14); });

console.log("Reference project A-E");
const ref = [A("A", [], 2, 3, 4), A("B", ["A"], 3, 5, 7), A("C", ["A"], 2, 4, 8), A("D", ["B", "C"], 4, 6, 10), A("E", ["D"], 1, 2, 3)];
t("expected time / sd / variance", () => {
  const exp = { A: [3, 2 / 6], B: [5, 4 / 6], C: [26 / 6, 1], D: [38 / 6, 1], E: [2, 2 / 6] };
  const s = E.schedule(ref); s.activities.forEach(a => { eq(a.te, exp[a.id][0], "te " + a.id); eq(a.sd, exp[a.id][1], "sd " + a.id); eq(a.variance, exp[a.id][1] ** 2, "var " + a.id); });
});
t("ES/EF/LS/LF/slack", () => {
  const s = E.schedule(ref), g = id => s.activities.find(a => a.id === id);
  const D = 3 + 5 + 38 / 6 + 2; eq(s.duration, D, "duration");
  const ex = { A: [0, 3, 0, 3, 0, 0], B: [3, 8, 3, 8, 0, 0], C: [3, 3 + 26 / 6, 3 + 2 / 3, 8, 2 / 3, 2 / 3], D: [8, 8 + 38 / 6, 8, 8 + 38 / 6, 0, 0], E: [8 + 38 / 6, D, 8 + 38 / 6, D, 0, 0] };
  Object.entries(ex).forEach(([id, v]) => { const a = g(id); ["ES", "EF", "LS", "LF", "totalSlack", "freeSlack"].forEach((k, i) => eq(a[k], v[i], id + "." + k)); eq(a.totalSlack, a.totalSlackCheck, id + " slack check"); });
  if (s.criticalIds.join() !== "A,B,D,E") throw new Error("critical " + s.criticalIds);
  if (s.criticalPaths.length !== 1) throw new Error("paths");
});
t("project statistics + probability", () => {
  const r = E.analyze({ activities: ref, target: 18, unit: "days" });
  eq(r.mu, 3 + 5 + 38 / 6 + 2, "mu"); eq(r.variance, 2 / 6 * 2 / 6 + 4 / 6 * 4 / 6 + 1 + 2 / 6 * 2 / 6, "var"); eq(r.sigma, Math.sqrt(15 / 9), "sigma");
  const z = (18 - r.mu) / Math.sqrt(15 / 9); eq(r.prob.z, z, "z"); eq(r.prob.pLE, 0.5 + sim(S.pdf, 0, z), "P", 1e-10); eq(r.prob.pLE + r.prob.pGT, 1, "sum", 1e-14);
  eq(r.confidence.find(c => c.level === 95).duration, r.mu + 1.6448536269514722 * r.sigma, "95%", 1e-9);
  eq(r.confidence.find(c => c.level === 50).duration, r.mu, "50%", 1e-12);
});
console.log("Structural cases");
t("single activity", () => { const s = E.schedule([A("X", [], 1, 2, 3)]); eq(s.duration, 2, "d"); eq(s.activities[0].totalSlack, 0, "s"); eq(s.criticalPaths.length, 1, "p"); });
t("sequential", () => { const s = E.schedule([A("A", [], 1, 1, 1), A("B", ["A"], 2, 2, 2), A("C", ["B"], 3, 3, 3)]); eq(s.duration, 6, "d"); if (s.criticalIds.length !== 3) throw new Error("crit"); });
t("parallel", () => { const s = E.schedule([A("A", [], 5, 5, 5), A("B", [], 3, 3, 3)]); eq(s.duration, 5, "d"); eq(s.activities.find(a => a.id === "B").totalSlack, 2, "slack"); });
t("multiple successors", () => { const s = E.schedule([A("A", [], 2, 2, 2), A("B", ["A"], 4, 4, 4), A("C", ["A"], 1, 1, 1)]); eq(s.activities[0].LF, 2, "LF A"); eq(s.activities.find(a => a.id === "C").freeSlack, 3, "free C"); });
t("multiple critical paths", () => { const s = E.schedule([A("A", [], 1, 1, 1), A("B", ["A"], 2, 2, 2), A("C", ["A"], 2, 2, 2), A("D", ["B", "C"], 1, 1, 1)]); eq(s.criticalPaths.length, 2, "paths"); eq(s.duration, 4, "d"); });
t("zero-duration activity", () => { const s = E.schedule([A("A", [], 0, 0, 0), A("B", ["A"], 2, 2, 2)]); eq(s.duration, 2, "d"); eq(s.activities[0].te, 0, "te"); });
t("disconnected activities", () => { const s = E.schedule([A("A", [], 3, 3, 3), A("B", ["A"], 3, 3, 3), A("C", [], 1, 1, 1)]); eq(s.duration, 6, "d"); eq(s.activities.find(a => a.id === "C").totalSlack, 5, "slack"); eq(s.criticalPaths.length, 1, "paths"); });
t("multiple terminal activities", () => { const s = E.schedule([A("A", [], 1, 1, 1), A("B", ["A"], 5, 5, 5), A("C", ["A"], 2, 2, 2)]); eq(s.duration, 6, "d"); eq(s.activities.find(a => a.id === "C").LF, 6, "LF C"); eq(s.activities.find(a => a.id === "C").freeSlack, 3, "free C"); });
t("zero sigma -> step probability", () => { const r = E.analyze({ activities: [A("A", [], 2, 2, 2)], target: 2 }); eq(r.prob.pLE, 1, "p"); const r2 = E.analyze({ activities: [A("A", [], 2, 2, 2)], target: 1.5 }); eq(r2.prob.pLE, 0, "p2"); });
console.log("Validation");
const bad = (acts, frag) => { const v = V.validateActivities(acts); if (v.valid || !v.errors.some(e => e.message.includes(frag))) throw new Error("expected error containing: " + frag + " got " + JSON.stringify(v.errors)); };
t("a>m rejected", () => bad([A("A", [], 5, 3, 7)], "Optimistic"));
t("m>b rejected", () => bad([A("A", [], 1, 8, 7)], "Most likely"));
t("negative rejected", () => bad([A("A", [], -1, 3, 7)], "negative"));
t("non-numeric rejected", () => bad([A("A", [], "x", 3, 7)], "number"));
t("self dependency", () => bad([A("A", ["A"], 1, 2, 3)], "itself"));
t("missing predecessor", () => bad([A("A", ["Z"], 1, 2, 3)], "does not exist"));
t("duplicate ID", () => bad([A("A", [], 1, 2, 3), A("A", [], 1, 2, 3)], "Duplicate"));
t("circular dependency", () => bad([A("A", ["B"], 1, 2, 3), A("B", ["A"], 1, 2, 3)], "Circular"));
t("schedule throws on invalid", () => { let th = false; try { E.schedule([A("A", ["B"], 1, 2, 3), A("B", ["A"], 1, 2, 3)]); } catch (e) { th = true; } if (!th) throw new Error("no throw"); });
t("bands", () => { const b = p => E.interpretationBand(p).label; if (b(0.49) !== "Very Low Confidence" || b(0.5) !== "Low Confidence" || b(0.70) !== "Moderate Confidence" || b(0.85) !== "High Confidence" || b(0.95) !== "Very High Confidence") throw new Error("band edges"); });
t("large network (2000 activities) is fast", () => { const acts = []; for (let i = 0; i < 2000; i++) acts.push(A("T" + i, i ? ["T" + (i - 1)] : [], 1, 2, 3)); const t0 = Date.now(); const s = E.schedule(acts); eq(s.duration, 4000, "d"); if (Date.now() - t0 > 2000) throw new Error("slow"); });
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

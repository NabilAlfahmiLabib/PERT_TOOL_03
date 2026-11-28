/* Calculation engine (no DOM). PERT three-point estimates, CPM forward/backward pass, slack,
 * critical paths, project statistics, completion probability, confidence durations, scenarios. */
(function (root) {
  const isNode = typeof module !== "undefined" && module.exports;
  const stats = isNode ? require("./stats.js") : root.PERT.stats;
  const validation = isNode ? require("./validation.js") : root.PERT.validation;
  const TOL = 1e-9, MAX_PATHS = 500;

  /** Three-point estimates. te=(a+4m+b)/6, sigma=(b-a)/6, variance=sigma^2 */
  function estimate(a, m, b) {
    a = Number(a); m = Number(m); b = Number(b);
    const te = (a + 4 * m + b) / 6, sd = (b - a) / 6;
    return { te, sd, variance: sd * sd };
  }

  /** Full schedule. Throws if input is invalid. */
  function schedule(inputActs, tol = TOL) {
    const v = validation.validateActivities(inputActs);
    if (!v.valid) { const e = new Error(v.errors[0].message); e.errors = v.errors; throw e; }
    const acts = inputActs.map(x => Object.assign({ id: x.id, name: x.name || "", preds: [...(x.preds || [])] }, estimate(x.a, x.m, x.b), { a: +x.a, m: +x.m, b: +x.b }));
    const byId = new Map(acts.map(a => [a.id, a]));
    acts.forEach(a => { a.succs = []; });
    acts.forEach(a => a.preds.forEach(p => byId.get(p).succs.push(a.id)));

    // Topological order (Kahn), stable w.r.t. input order
    const indeg = new Map(acts.map(a => [a.id, a.preds.length])), order = [], queue = acts.filter(a => a.preds.length === 0).map(a => a.id);
    while (queue.length) { const u = queue.shift(); order.push(u); byId.get(u).succs.forEach(s => { indeg.set(s, indeg.get(s) - 1); if (indeg.get(s) === 0) queue.push(s); }); }

    // Forward pass: ES = max EF(pred) (0 if none); EF = ES + te
    order.forEach(id => { const a = byId.get(id); a.ES = a.preds.length ? Math.max(...a.preds.map(p => byId.get(p).EF)) : 0; a.EF = a.ES + a.te; });
    const duration = acts.length ? Math.max(...acts.map(a => a.EF)) : 0;
    // Backward pass: LF = min LS(succ) (project duration if terminal); LS = LF - te
    [...order].reverse().forEach(id => { const a = byId.get(id); a.LF = a.succs.length ? Math.min(...a.succs.map(s => byId.get(s).LS)) : duration; a.LS = a.LF - a.te; });
    acts.forEach(a => {
      a.totalSlack = a.LS - a.ES; a.totalSlackCheck = a.LF - a.EF;
      a.freeSlack = (a.succs.length ? Math.min(...a.succs.map(s => byId.get(s).ES)) : duration) - a.EF;
      if (Math.abs(a.totalSlack) < tol) a.totalSlack = 0; if (Math.abs(a.freeSlack) < tol) a.freeSlack = 0;
      a.critical = Math.abs(a.LS - a.ES) < tol;
    });

    // Critical paths: chains of critical activities linked by zero-gap edges (EF(u) == ES(v))
    const paths = []; let truncated = false;
    const starts = acts.filter(a => a.critical && Math.abs(a.ES) < tol).map(a => a.id);
    const walk = (id, trail) => {
      if (paths.length >= MAX_PATHS) { truncated = true; return; }
      const a = byId.get(id), next = a.succs.filter(s => byId.get(s).critical && Math.abs(byId.get(s).ES - a.EF) < tol);
      if (!a.succs.length) { if (Math.abs(a.EF - duration) < tol) paths.push([...trail]); return; }
      next.forEach(s => { trail.push(s); walk(s, trail); trail.pop(); });
    };
    starts.forEach(s => walk(s, [s]));
    const criticalPaths = paths.map(ids => ({ ids, mean: ids.reduce((s, i) => s + byId.get(i).te, 0), variance: ids.reduce((s, i) => s + byId.get(i).variance, 0) }))
      .map(p => Object.assign(p, { sd: Math.sqrt(p.variance) }));
    return { activities: order.map(id => byId.get(id)), inputOrder: acts, order, duration, criticalPaths, pathsTruncated: truncated,
      criticalIds: acts.filter(a => a.critical).map(a => a.id) };
  }

  /** Pick a critical path for the statistics: explicit index, else the one with the largest variance (conservative). */
  function selectPath(sched, index) {
    const ps = sched.criticalPaths; if (!ps.length) return null;
    if (Number.isInteger(index) && ps[index]) return { index, ...ps[index] };
    let best = 0; ps.forEach((p, i) => { if (p.variance > ps[best].variance + TOL) best = i; });
    return { index: best, ...ps[best] };
  }

  /** P(X <= T) under N(mu, sigma^2). Degenerate sigma = 0 -> step function. */
  function probability(mu, sigma, T) {
    if (!(sigma > 0)) { const p = T >= mu - TOL ? 1 : 0; return { z: T === mu ? 0 : (T > mu ? Infinity : -Infinity), pLE: p, pGT: 1 - p, degenerate: true }; }
    const z = (T - mu) / sigma, pLE = stats.cdf(z);
    return { z, pLE, pGT: stats.cdf(-z), degenerate: false }; // 1-Phi(z) = Phi(-z), accurate in tails
  }
  /** Required duration for confidence level p: T = mu + z_p * sigma */
  function durationForConfidence(mu, sigma, p) { return mu + stats.inv(p) * sigma; }

  const DEFAULT_BANDS = [50, 70, 85, 95];
  const BAND_LABELS = ["Very Low Confidence", "Low Confidence", "Moderate Confidence", "High Confidence", "Very High Confidence"];
  /** thresholds: ascending lower bounds in percent (4 values) */
  function interpretationBand(pLE, thresholds = DEFAULT_BANDS) {
    const pct = pLE * 100; let i = 0; thresholds.forEach((t, k) => { if (pct >= t - 1e-12) i = k + 1; });
    return { index: i, label: BAND_LABELS[i] };
  }

  /** Full analysis for one project object. Returns {ok, errors, ...}. */
  function analyze(project) {
    const acts = project.activities || [];
    if (!acts.length) return { ok: false, empty: true, errors: [] };
    const v = validation.validateActivities(acts);
    if (!v.valid) return { ok: false, errors: v.errors };
    const sched = schedule(acts), path = selectPath(sched, project.pathIndex);
    const mu = path.mean, sigma = path.sd, T = Number(project.target);
    const hasTarget = Number.isFinite(T) && project.target !== "" && project.target !== null;
    const prob = hasTarget ? probability(mu, sigma, T) : null;
    const confidence = (project.confidenceLevels || [50, 70, 80, 90, 95, 99]).map(c => ({ level: c, duration: durationForConfidence(mu, sigma, c / 100) }));
    const scenarios = (project.scenarios || []).map(s => ({ id: s.id, target: Number(s.target), ...probability(mu, sigma, Number(s.target)) }));
    const band = prob ? interpretationBand(prob.pLE, project.thresholds || DEFAULT_BANDS) : null;
    return { ok: true, errors: [], sched, path, mu, sigma, variance: path.variance, T: hasTarget ? T : null, prob, confidence, scenarios, band,
      insights: prob ? insights(mu, sigma, T, prob, band, project.unit || "days") : [] };
  }

  const fmt = (x, d = 2) => Number(x).toFixed(d);
  function insights(mu, sigma, T, prob, band, unit) {
    const out = [], diff = T - mu, pct = (prob.pLE * 100).toFixed(1);
    out.push(`Based on the PERT normal approximation, the probability of completing this project within ${fmt(T)} ${unit} is ${pct}%.`);
    if (Math.abs(diff) < 1e-9 || (sigma > 0 && Math.abs(diff) < 0.05 * sigma)) out.push("The target duration is approximately equal to the expected project duration, so the outcome is close to a coin flip.");
    else if (diff < 0) out.push(`The target duration is ${fmt(-diff)} ${unit} below the expected project duration; it is more likely to be missed than met.`);
    else out.push(`The target duration provides ${fmt(diff)} ${unit} of schedule buffer over the expected duration.`);
    if (prob.pGT >= 0.15 && diff >= 0) out.push(`The probability of delay remains significant (${(prob.pGT * 100).toFixed(1)}%).`);
    if (prob.pLE >= 0.85) out.push("The target duration provides a relatively high confidence level under the model's assumptions.");
    if (prob.degenerate) out.push("Project standard deviation is zero (all critical-path estimates are certain), so the probability is 0% or 100%.");
    out.push(`Band: ${band.label} (analytical interpretation band, not an official PERT standard).`);
    return out;
  }

  const api = { TOL, estimate, schedule, selectPath, probability, durationForConfidence, interpretationBand, analyze, DEFAULT_BANDS, BAND_LABELS };
  if (isNode) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { engine: api });
})(typeof self !== "undefined" ? self : this);

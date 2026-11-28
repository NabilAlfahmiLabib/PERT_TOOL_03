/* Chart module: dependency-free SVG charts returned as strings (usable on screen and in the printable report). */
(function (root) {
  const stats = (typeof module !== "undefined" && module.exports) ? require("./stats.js") : root.PERT.stats;
  const C = { navy: "#0B1F33", blue: "#2F80ED", cyan: "#56CCF2", gray: "#64748B", crit: "#D64545", warn: "#E3B341", ok: "#3B8D68", grid: "#D8DEE4" };
  const n2 = (x) => (Math.round(x * 100) / 100).toString(), esc = (s) => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const wrap = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="11">${body}</svg>`;
  const M = { l: 58, r: 20, t: 24, b: 46 };
  function niceTicks(lo, hi, n = 6) { const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw); const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10)); return out; }
  function axes(W, H, x0, x1, y0, y1, xl, yl, xt, yt) {
    const sx = v => M.l + (v - x0) / (x1 - x0) * (W - M.l - M.r), sy = v => H - M.b - (v - y0) / (y1 - y0) * (H - M.t - M.b);
    let s = "";
    (yt || niceTicks(y0, y1, 5)).forEach(v => { s += `<line x1="${M.l}" x2="${W - M.r}" y1="${sy(v)}" y2="${sy(v)}" stroke="${C.grid}"/><text x="${M.l - 6}" y="${sy(v) + 4}" text-anchor="end" fill="${C.gray}">${n2(v)}</text>`; });
    (xt || niceTicks(x0, x1, 8)).forEach(v => { s += `<line x1="${sx(v)}" x2="${sx(v)}" y1="${H - M.b}" y2="${H - M.b + 4}" stroke="${C.gray}"/><text x="${sx(v)}" y="${H - M.b + 17}" text-anchor="middle" fill="${C.gray}">${n2(v)}</text>`; });
    s += `<line x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}" stroke="${C.navy}"/><line x1="${M.l}" x2="${M.l}" y1="${M.t}" y2="${H - M.b}" stroke="${C.navy}"/>`;
    s += `<text x="${(M.l + W - M.r) / 2}" y="${H - 6}" text-anchor="middle" fill="${C.navy}" font-weight="600">${esc(xl)}</text><text transform="translate(14 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle" fill="${C.navy}" font-weight="600">${esc(yl)}</text>`;
    return { s, sx, sy };
  }

  /** Normal curve with shaded P(X<=T) and P(X>T). */
  function distribution(mu, sigma, T, unit) {
    const W = 760, H = 340;
    if (!(sigma > 0)) return wrap(W, 120, `<text x="20" y="50" fill="${C.navy}" font-size="14">Project standard deviation is 0 — the distribution is a single point at μ = ${n2(mu)} ${esc(unit)}.</text>`);
    let lo = mu - 3.5 * sigma, hi = mu + 3.5 * sigma;
    if (T !== null) { lo = Math.min(lo, T - 0.5 * sigma); hi = Math.max(hi, T + 0.5 * sigma); }
    const pdf = x => stats.pdf((x - mu) / sigma) / sigma, ymax = pdf(mu) * 1.12, ax = axes(W, H, lo, hi, 0, ymax, `Project Duration (${unit})`, "Probability Density");
    const N = 240, pts = Array.from({ length: N + 1 }, (_, i) => lo + (hi - lo) * i / N);
    const area = (a, b, fill) => { if (b <= a) return ""; const m = 90, xs = Array.from({ length: m + 1 }, (_, i) => a + (b - a) * i / m); return `<path d="M${ax.sx(a)},${ax.sy(0)} ${xs.map(x => `L${ax.sx(x)},${ax.sy(pdf(x))}`).join(" ")} L${ax.sx(b)},${ax.sy(0)} Z" fill="${fill}" fill-opacity=".38"/>`; };
    let s = ax.s;
    if (T !== null) s += area(lo, Math.min(T, hi), C.ok) + area(Math.max(T, lo), hi, C.crit);
    s += `<path d="${pts.map((x, i) => `${i ? "L" : "M"}${ax.sx(x)},${ax.sy(pdf(x))}`).join(" ")}" fill="none" stroke="${C.navy}" stroke-width="2"/>`;
    [-3, -2, -1, 1, 2, 3].forEach(k => { const x = mu + k * sigma; if (x > lo && x < hi) s += `<line x1="${ax.sx(x)}" x2="${ax.sx(x)}" y1="${ax.sy(pdf(x))}" y2="${H - M.b}" stroke="${C.gray}" stroke-dasharray="2 3"/><text x="${ax.sx(x)}" y="${ax.sy(pdf(x)) - 4}" text-anchor="middle" fill="${C.gray}">${k > 0 ? "+" : ""}${k}σ</text>`; });
    s += `<line x1="${ax.sx(mu)}" x2="${ax.sx(mu)}" y1="${M.t}" y2="${H - M.b}" stroke="${C.blue}" stroke-width="2"/><text x="${ax.sx(mu)}" y="${M.t - 8}" text-anchor="middle" fill="${C.blue}" font-weight="700">μ = ${n2(mu)}</text>`;
    if (T !== null) { const pl = stats.cdf((T - mu) / sigma), right = ax.sx(T) > W / 2 + 120;
      s += `<line x1="${ax.sx(T)}" x2="${ax.sx(T)}" y1="${M.t}" y2="${H - M.b}" stroke="${C.crit}" stroke-width="2.2" stroke-dasharray="6 4"/><text x="${ax.sx(T) + (right ? -6 : 6)}" y="${M.t + 10}" text-anchor="${right ? "end" : "start"}" fill="${C.crit}" font-weight="700">T = ${n2(T)}</text>`;
      s += `<rect x="${W - M.r - 190}" y="${M.t + 6}" width="186" height="46" fill="#fff" stroke="${C.grid}"/><rect x="${W - M.r - 182}" y="${M.t + 14}" width="10" height="10" fill="${C.ok}" fill-opacity=".5"/><text x="${W - M.r - 166}" y="${M.t + 23}" fill="${C.navy}">P(X ≤ T) = ${(pl * 100).toFixed(1)}%</text><rect x="${W - M.r - 182}" y="${M.t + 32}" width="10" height="10" fill="${C.crit}" fill-opacity=".5"/><text x="${W - M.r - 166}" y="${M.t + 41}" fill="${C.navy}">P(X &gt; T) = ${((1 - pl) * 100).toFixed(1)}%</text>`; }
    return wrap(W, H, s);
  }

  /** CDF curve: target duration vs completion probability, with optional scenario markers. */
  function cdfCurve(mu, sigma, T, scenarios, unit) {
    const W = 760, H = 320; if (!(sigma > 0)) return wrap(W, 100, `<text x="20" y="45" fill="${C.navy}" font-size="14">σ = 0: probability is a step from 0% to 100% at ${n2(mu)} ${esc(unit)}.</text>`);
    let lo = mu - 3.5 * sigma, hi = mu + 3.5 * sigma; [T, ...scenarios.map(x => x.target)].forEach(v => { if (v !== null && Number.isFinite(v)) { lo = Math.min(lo, v - sigma * .3); hi = Math.max(hi, v + sigma * .3); } });
    const ax = axes(W, H, lo, hi, 0, 100, `Target Duration (${unit})`, "P(Completion ≤ Target) %", null, [0, 20, 40, 60, 80, 100]);
    const N = 200, pts = Array.from({ length: N + 1 }, (_, i) => lo + (hi - lo) * i / N);
    let s = ax.s + `<path d="${pts.map((x, i) => `${i ? "L" : "M"}${ax.sx(x)},${ax.sy(stats.cdf((x - mu) / sigma) * 100)}`).join(" ")}" fill="none" stroke="${C.blue}" stroke-width="2.2"/>`;
    const dot = (x, col, lab) => { const p = stats.cdf((x - mu) / sigma) * 100; return `<circle cx="${ax.sx(x)}" cy="${ax.sy(p)}" r="4.5" fill="${col}" stroke="#fff"/><text x="${ax.sx(x) + 7}" y="${ax.sy(p) + (p > 90 ? 14 : -7)}" fill="${col}" font-weight="600">${lab}${p.toFixed(1)}%</text>`; };
    scenarios.forEach(sc => { if (Number.isFinite(sc.target)) s += dot(sc.target, C.warn, ""); });
    if (T !== null) s += dot(T, C.crit, "Target ");
    return wrap(W, H, s);
  }

  /** Vertical bar chart. items: [{label, value, color}] */
  function bars(items, xl, yl, fmtV, ymaxFixed) {
    const W = 760, H = 320; if (!items.length) return wrap(W, 80, `<text x="20" y="40" fill="${C.gray}">No data.</text>`);
    const ymax = ymaxFixed || Math.max(...items.map(i => i.value), 1e-9) * 1.15, ax = axes(W, H, 0, items.length, 0, ymax, xl, yl, [], null), bw = (W - M.l - M.r) / items.length;
    let s = ax.s; items.forEach((it, i) => { const x = M.l + i * bw + bw * .18, w = bw * .64, y = ax.sy(it.value);
      s += `<rect x="${x}" y="${y}" width="${w}" height="${H - M.b - y}" fill="${it.color || C.blue}"/><text x="${x + w / 2}" y="${y - 5}" text-anchor="middle" fill="${C.navy}" font-weight="600">${esc((fmtV || n2)(it.value))}</text><text x="${x + w / 2}" y="${H - M.b + 17}" text-anchor="middle" fill="${C.gray}">${esc(it.label)}</text>`; });
    return wrap(W, H, s);
  }
  function critSplit(nc, nn) {
    const W = 360, H = 200, tot = nc + nn || 1, r = 62, cx = 100, cy = 100, circ = 2 * Math.PI * r, d = circ * nc / tot;
    return wrap(W, H, `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.cyan}" stroke-width="26"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.crit}" stroke-width="26" stroke-dasharray="${d} ${circ - d}" transform="rotate(-90 ${cx} ${cy})"/><text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="20" font-weight="700" fill="${C.navy}">${nc + nn}</text>`
      + `<rect x="200" y="70" width="12" height="12" fill="${C.crit}"/><text x="220" y="80" fill="${C.navy}" font-size="13">Critical: ${nc}</text><rect x="200" y="100" width="12" height="12" fill="${C.cyan}"/><text x="220" y="110" fill="${C.navy}" font-size="13">Non-critical: ${nn}</text>`);
  }
  const api = { distribution, cdfCurve, bars, critSplit, COLORS: C };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { charts: api });
})(typeof self !== "undefined" ? self : this);

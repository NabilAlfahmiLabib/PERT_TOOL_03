/* Network diagram module: layered DAG layout (longest-path levels + barycenter ordering) rendered as SVG. */
(function (root) {
  const W = 168, H = 62, GX = 64, GY = 22, PAD = 24, esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f = (x) => (Math.round(x * 100) / 100).toString();

  function layout(sched) {
    const acts = sched.activities, by = new Map(acts.map(a => [a.id, a])), level = new Map();
    acts.forEach(a => level.set(a.id, a.preds.length ? 1 + Math.max(...a.preds.map(p => level.get(p))) : 1)); // sched.activities is topologically ordered
    const maxL = acts.length ? Math.max(...level.values()) : 1, cols = Array.from({ length: maxL + 2 }, () => []);
    cols[0] = [{ id: "__start" }]; cols[maxL + 1] = [{ id: "__end" }];
    acts.forEach(a => cols[level.get(a.id)].push(a));
    const row = new Map([["__start", 0]]);
    for (let c = 1; c <= maxL; c++) {
      cols[c].forEach((a, i) => { const ps = a.preds.length ? a.preds.map(p => row.get(p)) : [0]; a._bc = ps.reduce((s, v) => s + v, 0) / ps.length + i * 1e-6; });
      cols[c].sort((a, b) => a._bc - b._bc).forEach((a, i) => row.set(a.id, i));
    }
    const maxRows = Math.max(...cols.map(c => c.length)), pos = new Map();
    cols.forEach((col, ci) => col.forEach((n, ri) => pos.set(n.id, { x: PAD + ci * (W + GX), y: PAD + ri * (H + GY) + ((maxRows - col.length) * (H + GY)) / 2 })));
    return { pos, width: PAD * 2 + cols.length * W + (cols.length - 1) * GX, height: PAD * 2 + maxRows * H + (maxRows - 1) * GY, by };
  }

  /** Returns an SVG string. selected: activity ID to emphasise. */
  function render(sched, selected, tol = 1e-9) {
    if (!sched.activities.length) return "";
    const L = layout(sched), p = L.pos, edges = [];
    const crit = (id) => L.by.get(id) && L.by.get(id).critical;
    sched.activities.forEach(a => {
      if (!a.preds.length) edges.push(["__start", a.id, a.critical && Math.abs(a.ES) < tol]);
      a.preds.forEach(pr => edges.push([pr, a.id, crit(pr) && a.critical && Math.abs(L.by.get(pr).EF - a.ES) < tol]));
      if (!a.succs.length) edges.push([a.id, "__end", a.critical && Math.abs(a.EF - sched.duration) < tol]);
    });
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" font-family="Segoe UI, Helvetica, Arial, sans-serif">`;
    s += `<defs><marker id="arN" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#64748B"/></marker><marker id="arC" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#D64545"/></marker></defs>`;
    const nodeW = (id) => (id.startsWith("__") ? 70 : W);
    edges.sort((a, b) => a[2] - b[2]).forEach(([u, v, c]) => {
      const pu = p.get(u), pv = p.get(v), uw = nodeW(u), uh = u.startsWith("__") ? 36 : H, vh = v.startsWith("__") ? 36 : H;
      const x1 = pu.x + uw, y1 = pu.y + H / 2, x2 = pv.x, y2 = pv.y + H / 2, dx = Math.max(24, (x2 - x1) / 2);
      s += `<path d="M${f(x1)},${f(y1)} C${f(x1 + dx)},${f(y1)} ${f(x2 - dx)},${f(y2)} ${f(x2)},${f(y2)}" fill="none" stroke="${c ? "#D64545" : "#64748B"}" stroke-width="${c ? 2.4 : 1.3}" ${c ? "" : 'opacity=".75"'} marker-end="url(#${c ? "arC" : "arN"})"/>`;
    });
    [["__start", "START"], ["__end", "END"]].forEach(([id, label]) => { const q = p.get(id); s += `<g><rect x="${q.x}" y="${q.y + H / 2 - 18}" width="70" height="36" rx="18" fill="#0B1F33"/><text x="${q.x + 35}" y="${q.y + H / 2 + 4.5}" fill="#fff" font-size="12" font-weight="600" text-anchor="middle">${label}</text></g>`; });
    sched.activities.forEach(a => {
      const q = p.get(a.id), c = a.critical, sel = a.id === selected, nm = a.name.length > 22 ? a.name.slice(0, 21) + "…" : a.name;
      s += `<g class="net-node" data-id="${esc(a.id)}" style="cursor:pointer"><rect x="${q.x}" y="${q.y}" width="${W}" height="${H}" rx="4" fill="${c ? "#FBEAEA" : "#fff"}" stroke="${sel ? "#2F80ED" : c ? "#D64545" : "#64748B"}" stroke-width="${sel ? 3 : c ? 2 : 1.2}"/>`
        + `<rect x="${q.x}" y="${q.y}" width="6" height="${H}" rx="2" fill="${c ? "#D64545" : "#56CCF2"}"/>`
        + `<text x="${q.x + 16}" y="${q.y + 20}" font-size="13" font-weight="700" fill="#0B1F33">${esc(a.id)}</text>`
        + `<text x="${q.x + 16 + 10 + esc(a.id).length * 8}" y="${q.y + 20}" font-size="11.5" fill="#334155">${esc(nm)}</text>`
        + `<text x="${q.x + 16}" y="${q.y + 38}" font-size="11.5" fill="#0B1F33">te = ${f(a.te)}</text><text x="${q.x + 92}" y="${q.y + 38}" font-size="11.5" fill="#64748B">slack ${f(a.totalSlack)}</text>`
        + `<text x="${q.x + 16}" y="${q.y + 54}" font-size="10.5" fill="#64748B">ES ${f(a.ES)} · EF ${f(a.EF)} · LS ${f(a.LS)} · LF ${f(a.LF)}</text></g>`;
    });
    return s + "</svg>";
  }
  const api = { render, layout };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { network: api });
})(typeof self !== "undefined" ? self : this);

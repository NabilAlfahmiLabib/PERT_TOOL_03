/* Import/export helpers: CSV parsing/serialisation, file download. */
(function (root) {
  const q = (v) => { v = v === null || v === undefined ? "" : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const toCSV = (rows) => rows.map(r => r.map(q).join(",")).join("\r\n");
  function parseCSV(text) {
    const rows = []; let row = [], cur = "", inQ = false;
    text = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
      else if (c === '"') inQ = true;
      else if (c === ",") { row.push(cur); cur = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += c;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ""));
  }
  const splitPreds = (s) => String(s || "").split(/[;,\s]+/).map(x => x.trim()).filter(x => x && x !== "-");
  /** Header-aware import: columns ID, Activity, Predecessor, a, m, b (extra columns ignored). */
  function activitiesFromCSV(text) {
    const rows = parseCSV(text); if (!rows.length) return [];
    const head = rows[0].map(h => h.trim().toLowerCase()), has = head.includes("id") || head.includes("a");
    const col = (names, dflt) => { const i = head.findIndex(h => names.includes(h)); return i >= 0 ? i : (has ? -1 : dflt); };
    const ci = { id: col(["id", "activity id"], 0), name: col(["activity", "name", "activity name"], 1), pred: col(["predecessor", "predecessors", "immediate predecessor"], 2), a: col(["a", "optimistic"], 3), m: col(["m", "most likely"], 4), b: col(["b", "pessimistic"], 5), desc: col(["description"], -1) };
    return rows.slice(has ? 1 : 0).map(r => ({ id: (r[ci.id] || "").trim(), name: ci.name >= 0 ? (r[ci.name] || "").trim() : "", desc: ci.desc >= 0 ? (r[ci.desc] || "").trim() : "",
      preds: ci.pred >= 0 ? splitPreds(r[ci.pred]) : [], a: (r[ci.a] || "").trim(), m: (r[ci.m] || "").trim(), b: (r[ci.b] || "").trim() }));
  }
  function download(filename, text, mime) {
    const url = URL.createObjectURL(new Blob([text], { type: mime || "text/plain" })), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const api = { toCSV, parseCSV, activitiesFromCSV, splitPreds, download };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { io: api });
})(typeof self !== "undefined" ? self : this);

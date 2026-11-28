/* UI controller. All numbers come from PERT.engine; this file only renders and edits state. */
(function () {
  const { engine: E, network: N, charts: CH, storage: ST, io: IO, stats: S } = PERT;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (x, d = 2) => (x === Infinity ? "∞" : x === -Infinity ? "−∞" : Number.isFinite(x) ? (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) : "—");
  const pct = (p, d = 1) => (p * 100).toFixed(d) + "%";
  let state, view = "dashboard", selected = null, openPred = -1, sortKey = "ES", sortDir = 1, filterText = "", critOnly = false, A = null;
  const P = () => state.projects[state.activeId];
  const UNITS = ["minutes", "hours", "days", "weeks"];

  let saveTimer; function persist() { P().modified = Date.now(); clearTimeout(saveTimer); saveTimer = setTimeout(() => ST.save(state), 150); }
  function mutate(fn) { fn(P()); persist(); render(); }
  function nextId(p) { const used = new Set(p.activities.map(a => a.id)); for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); if (!used.has(c)) return c; } let n = 1; while (used.has("T" + n)) n++; return "T" + n; }

  /* ---------- derived data ---------- */
  const rowErrors = (p, a, i) => (A && A.errors ? A.errors.filter(e => e.id === (a.id || `row ${i + 1}`)) : []);
  function finishDate(p, dur) { if (!p.startDate) return ""; const d = new Date(p.startDate + "T00:00:00"); if (isNaN(d)) return ""; const ms = { minutes: 6e4, hours: 36e5, days: 864e5, weeks: 6048e5 }[p.unit]; return new Date(d.getTime() + dur * ms).toLocaleString(undefined, p.unit === "days" || p.unit === "weeks" ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" }); }
  const pathStr = (ids) => ids.join(" → ");

  /* ---------- views ---------- */
  function renderBanner() {
    const el = $("#banner"), p = P();
    if (A.empty) { el.innerHTML = `<div class="info" style="margin:12px 20px">No activities yet. Add activities in step 2 (or import a CSV) to start the analysis.</div>`; return; }
    if (!A.ok) { el.innerHTML = `<div class="errbox" style="margin:12px 20px"><b>Analysis paused — fix ${A.errors.length} input problem(s):</b>${A.errors.slice(0, 6).map(e => `<div class="err">${esc(e.id)}: ${esc(e.message)}</div>`).join("")}${A.errors.length > 6 ? `<div class="muted">…and ${A.errors.length - 6} more (see Activities).</div>` : ""}</div>`; return; }
    el.innerHTML = A.sched.pathsTruncated ? `<div class="note" style="margin:12px 20px">More than 500 critical paths exist; only the first 500 were enumerated.</div>` : "";
  }
  const needsData = () => (A.ok ? "" : `<div class="card"><p class="muted">${A.empty ? "Add activities to see results." : "Fix the input errors shown above to see results."}</p></div>`);

  function kpi(label, val, sub, cls) { return `<div class="kpi ${cls || ""}"><span>${label}</span><b>${val}</b>${sub ? `<br><small>${sub}</small>` : ""}</div>`; }
  function viewDashboard() {
    const p = P(); if (!A.ok) return `<h1>Dashboard</h1>${needsData()}`;
    const u = p.unit, r = A, nc = r.sched.criticalIds.length, nn = r.sched.activities.length - nc;
    const pr = r.prob, cls = pr ? (pr.pLE >= .85 ? "ok" : pr.pLE >= .5 ? "warn" : "crit") : "";
    return `<h1>${esc(p.name)}</h1><p class="sub">${esc(p.description)}</p>
    <div class="kpis">${kpi("Expected project duration (μ)", num(r.mu), u)}${kpi("Critical path length", num(r.sched.duration), u + (r.sched.criticalPaths.length > 1 ? ` · ${r.sched.criticalPaths.length} paths` : ""), "crit")}${kpi("Critical activities", nc, `of ${nc + nn}`, "crit")}${kpi("Project std. deviation (σp)", num(r.sigma, 3), u)}
    ${kpi("P(complete ≤ target)", pr ? pct(pr.pLE) : "—", r.T !== null ? `T = ${num(r.T)} ${u}` : "set a target", cls)}${kpi("Probability of delay", pr ? pct(pr.pGT) : "—", "P(X > T)", pr && pr.pGT > .3 ? "crit" : "")}</div>
    <div class="card"><h2>PERT network diagram <small class="muted">— critical path in red · click a node for details</small></h2><div class="net" id="netBox">${N.render(r.sched, selected)}</div><div id="nodeInfo">${nodeInfo()}</div></div>
    <div class="grid g2"><div class="card"><h2>Project probability distribution</h2>${CH.distribution(r.mu, r.sigma, r.T, u)}</div><div class="card"><h2>Target duration vs completion probability</h2>${CH.cdfCurve(r.mu, r.sigma, r.T, r.scenarios, u)}</div>
    <div class="card"><h2>Critical vs non-critical activities</h2>${CH.critSplit(nc, nn)}</div><div class="card"><h2>Confidence level vs required duration</h2>${CH.bars(r.confidence.map(c => ({ label: c.level + "%", value: c.duration, color: CH.COLORS.blue })), "Confidence level", `Required duration (${u})`)}</div></div>`;
  }
  function nodeInfo() {
    if (!A.ok || !selected) return "";
    const a = A.sched.activities.find(x => x.id === selected); if (!a) return "";
    const f = (k) => `<span class="mono">${k}</span>`;
    return `<p class="info" style="margin:10px 0 0"><b>${esc(a.id)} — ${esc(a.name)}</b> &nbsp; a/m/b = ${a.a}/${a.m}/${a.b} · te = ${num(a.te, 3)} · σ = ${num(a.sd, 3)} · σ² = ${num(a.variance, 3)}<br>ES ${num(a.ES)} · EF ${num(a.EF)} · LS ${num(a.LS)} · LF ${num(a.LF)} · Total slack ${num(a.totalSlack)} · Free slack ${num(a.freeSlack)} · ${a.critical ? "<b style='color:#D64545'>Critical</b>" : "Non-critical"}<br>Predecessors: ${a.preds.join(", ") || "—"} · Successors: ${a.succs.join(", ") || "—"}</p>`;
  }

  function viewProject() {
    const p = P();
    return `<h1>Step 1 — Project definition</h1><p class="sub">All activity durations use the time unit chosen here.</p>
    <div class="card"><div class="form">
    <label>Project name<input data-p="name" value="${esc(p.name)}"></label>
    <label>Time unit<select data-p="unit">${UNITS.map(u => `<option ${u === p.unit ? "selected" : ""}>${u}</option>`).join("")}</select></label>
    <label>Start date (optional)<input type="date" data-p="startDate" value="${esc(p.startDate)}"></label>
    <label>Target duration (T, in ${p.unit})<input type="number" step="any" min="0" data-p="target" value="${esc(p.target)}"></label>
    <label class="full">Description<textarea rows="2" data-p="description">${esc(p.description)}</textarea></label>
    <label class="full">Notes<textarea rows="3" data-p="notes">${esc(p.notes)}</textarea></label></div></div>
    <div class="card"><h2>Modelling assumptions (used throughout)</h2><ul class="ins"><li>te = (a + 4m + b) / 6, σ = (b − a) / 6, σ² = σ² (classical PERT beta approximation).</li><li>Schedule (ES/EF/LS/LF, slack, critical path) uses te as a deterministic duration.</li><li>Project duration ≈ Normal(μ, σp²) where μ = Σ te and σp² = Σ σ² over a critical path.</li><li>Activity durations are assumed independent, and the critical path is assumed to stay critical. Near-critical paths can make the real duration longer than this approximation suggests, so probabilities are estimates, not guarantees.</li></ul></div>`;
  }

  function viewActivities() {
    const p = P(), acts = p.activities;
    const rows = acts.map((a, i) => {
      const errs = rowErrors(p, a, i), bad = (f) => errs.some(e => e.field === f) ? "bad" : "";
      const okN = ["a", "m", "b"].every(k => PERT.validation.isNum(a[k])) && +a.a <= +a.m && +a.m <= +a.b && +a.a >= 0, est = okN ? E.estimate(a.a, a.m, a.b) : null;
      const others = acts.map(x => x.id).filter(id => id && id !== a.id);
      return `<tr data-i="${i}"><td><input class="num ${bad("id")}" data-f="id" value="${esc(a.id)}" aria-label="Activity ID"></td><td><input class="w" data-f="name" value="${esc(a.name)}" aria-label="Activity name"></td><td><input class="w" data-f="desc" value="${esc(a.desc)}" aria-label="Description"></td>
      <td><details class="pred" ${openPred === i ? "open" : ""}><summary class="${bad("preds")}">${esc((a.preds || []).join(", ") || "—")}</summary><div>${others.length ? others.map(id => `<label><input type="checkbox" data-pred="${esc(id)}" ${(a.preds || []).includes(id) ? "checked" : ""}>${esc(id)}</label>`).join("") : "<i class='muted'>no other activities</i>"}</div></details></td>
      ${["a", "m", "b"].map(k => `<td><input class="num ${bad(k)}" data-f="${k}" value="${esc(a[k])}" inputmode="decimal" aria-label="${k}"></td>`).join("")}
      <td class="n">${est ? num(est.te, 3) : "—"}</td><td class="n">${est ? num(est.sd, 3) : "—"}</td><td class="n">${est ? num(est.variance, 3) : "—"}</td><td><button data-del="${i}" class="danger" aria-label="Delete ${esc(a.id)}">✕</button></td></tr>${errs.length ? `<tr><td colspan="11">${errs.map(e => `<div class="err">${esc(e.id)}: ${esc(e.message)}</div>`).join("")}</td></tr>` : ""}`;
    }).join("");
    return `<h1>Step 2 — Activities</h1><p class="sub">Edit cells and press Enter or Tab to apply. Requirement: 0 ≤ a ≤ m ≤ b. Predecessors are chosen from existing activity IDs.</p>
    <div class="toolbar"><button class="primary" id="addAct">+ Add activity</button><button id="impCsv">Import CSV</button><button id="expCsv">Export activities CSV</button><span class="muted">CSV columns: ID, Activity, Predecessor, a, m, b</span></div>
    <div class="tbl"><table><thead><tr><th>ID</th><th>Activity</th><th>Description</th><th>Predecessor(s)</th><th class="n">a</th><th class="n">m</th><th class="n">b</th><th class="n">te</th><th class="n">σ</th><th class="n">σ²</th><th></th></tr></thead><tbody id="actBody">${rows || `<tr><td colspan="11" class="muted">No activities yet.</td></tr>`}</tbody></table></div>`;
  }

  function schedRows() {
    let rows = A.sched.activities.map(a => ({ ...a, predStr: a.preds.join(", ") || "-" }));
    if (critOnly) rows = rows.filter(r => r.critical);
    const q = filterText.trim().toLowerCase(); if (q) rows = rows.filter(r => (r.id + " " + r.name + " " + r.predStr).toLowerCase().includes(q));
    rows.sort((x, y) => { const a = x[sortKey], b = y[sortKey]; return (typeof a === "string" ? a.localeCompare(b, undefined, { numeric: true }) : (a === b ? 0 : a < b ? -1 : 1)) * sortDir; });
    return rows;
  }
  function viewSchedule() {
    if (!A.ok) return `<h1>Step 3 — Schedule</h1>${needsData()}`;
    const cols = [["id", "ID"], ["name", "Activity"], ["predStr", "Predecessor"], ["te", "te"], ["ES", "ES"], ["EF", "EF"], ["LS", "LS"], ["LF", "LF"], ["totalSlack", "Total Slack"], ["freeSlack", "Free Slack"], ["critical", "Critical"]];
    const rows = schedRows(), s = A.sched;
    return `<h1>Step 3 — Forward pass, backward pass & critical path</h1><p class="sub">Project duration = max EF = <b>${num(s.duration, 3)} ${P().unit}</b>. Critical when total slack = 0 (tolerance 1e-9). Total slack is computed as LS − ES and cross-checked against LF − EF.</p>
    <div class="toolbar"><input style="max-width:240px" id="filt" placeholder="Filter by ID, name, predecessor" value="${esc(filterText)}"><label><input type="checkbox" id="critOnly" style="width:auto" ${critOnly ? "checked" : ""}> Critical only</label><button id="expSched">Export schedule CSV</button></div>
    <div class="tbl"><table><thead><tr>${cols.map(([k, l]) => `<th class="sort ${["te", "ES", "EF", "LS", "LF", "totalSlack", "freeSlack"].includes(k) ? "n" : ""}" data-sort="${k}">${l}${sortKey === k ? (sortDir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.critical ? "crit" : ""}"><td><b>${esc(r.id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.predStr)}</td>${["te", "ES", "EF", "LS", "LF", "totalSlack", "freeSlack"].map(k => `<td class="n">${num(r[k], 3)}</td>`).join("")}<td>${r.critical ? `<span class="tag crit">Critical</span>` : `<span class="tag">No</span>`}</td></tr>`).join("") || `<tr><td colspan="11" class="muted">No rows match.</td></tr>`}</tbody></table></div>
    <div class="card" style="margin-top:16px"><h2>Critical path${s.criticalPaths.length > 1 ? "s" : ""} (${s.criticalPaths.length})</h2>${s.criticalPaths.map((c, i) => `<div class="mono">Path ${i + 1}: ${pathStr(c.ids)} &nbsp; <span class="muted">length ${num(c.mean, 3)} · variance ${num(c.variance, 4)}</span></div>`).join("")}<p class="muted">Zero-slack activities: ${s.criticalIds.join(", ")}</p></div>`;
  }

  function levelsEditor(p) {
    return `<div class="chips">${p.confidenceLevels.map((c, i) => `<span class="chip">${c}%<button data-rmlevel="${i}" aria-label="Remove ${c}%">✕</button></span>`).join("")}</div><div class="toolbar" style="margin-top:8px"><input type="number" id="newLevel" min="1" max="99.9" step="any" placeholder="e.g. 85" style="max-width:110px"><button id="addLevel">Add level (%)</button></div>`;
  }
  function viewProbability() {
    const p = P(); if (!A.ok) return `<h1>Step 4 — Probability</h1>${needsData()}`;
    const r = A, u = p.unit, pr = r.prob, bands = p.thresholds;
    const bcol = ["#D64545", "#E3B341", "#9bb86a", "#3B8D68", "#2a6e50"];
    return `<h1>Step 4 — Project completion probability</h1><p class="sub">Normal approximation of the project duration along the selected critical path.</p>
    <div class="grid g2"><div class="card"><h2>Project statistics</h2>
      <label>Critical path used<select id="pathSel"><option value="auto" ${p.pathIndex === null || p.pathIndex === undefined ? "selected" : ""}>Automatic — highest variance (conservative)</option>${r.sched.criticalPaths.map((c, i) => `<option value="${i}" ${p.pathIndex === i ? "selected" : ""}>Path ${i + 1}: ${pathStr(c.ids)}</option>`).join("")}</select></label>
      <table style="margin-top:10px"><tr><td>Expected duration μ = Σ te</td><td class="n">${num(r.mu, 4)} ${u}</td></tr><tr><td>Project variance σp² = Σ σ²</td><td class="n">${num(r.variance, 4)}</td></tr><tr><td>Project std. deviation σp</td><td class="n">${num(r.sigma, 4)} ${u}</td></tr>${p.startDate ? `<tr><td>Expected finish (from start date)</td><td class="n">${esc(finishDate(p, r.mu))}</td></tr>` : ""}</table></div>
    <div class="card"><h2>Target check</h2><label>Target duration T (${u})<input type="number" step="any" min="0" data-p="target" value="${esc(p.target)}"></label>
      ${pr ? `<table style="margin-top:10px"><tr><td>Target duration T</td><td class="n">${num(r.T, 3)} ${u}</td></tr><tr><td>T − μ</td><td class="n">${num(r.T - r.mu, 3)} ${u}</td></tr><tr><td>Z = (T − μ) / σp</td><td class="n">${num(pr.z, 4)}</td></tr><tr><td>P(completion ≤ T) = Φ(Z)</td><td class="n"><b>${pct(pr.pLE, 2)}</b></td></tr><tr><td>P(completion &gt; T) = 1 − Φ(Z)</td><td class="n"><b>${pct(pr.pGT, 2)}</b></td></tr><tr><td>Interpretation band</td><td class="n"><span class="tag">${r.band.label}</span></td></tr></table>` : `<p class="muted">Enter a target duration to compute Z and the completion probability.</p>`}</div></div>
    ${pr ? `<div class="card"><h2>Interpretation</h2><ul class="ins">${r.insights.map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
    <div class="card"><h2>Probability distribution</h2>${CH.distribution(r.mu, r.sigma, r.T, u)}</div>
    <div class="grid g2"><div class="card"><h2>Confidence level → required duration</h2><table><thead><tr><th>Confidence level</th><th class="n">Required duration T = μ + Z·σp</th><th class="n">Z</th></tr></thead><tbody>${r.confidence.map(c => `<tr><td>${c.level}%</td><td class="n">${num(c.duration, 3)} ${u}</td><td class="n">${num(S.inv(c.level / 100), 4)}</td></tr>`).join("")}</tbody></table><h2 style="margin-top:14px">Edit levels</h2>${levelsEditor(p)}</div>
    <div class="card"><h2>Interpretation bands (configurable)</h2><p class="muted">Lower bounds of each band, in %. These are analytical interpretation bands, not official universal PERT standards.</p>
      <div class="form">${bands.map((b, i) => `<label>${E.BAND_LABELS[i + 1]} from (%)<input type="number" data-band="${i}" min="0" max="100" step="any" value="${b}"></label>`).join("")}</div><div class="bandbar">${bcol.map(c => `<i style="background:${c}"></i>`).join("")}</div><div class="muted">Below ${bands[0]}% = Very Low Confidence.</div><div class="err" id="bandErr"></div></div></div>
    <div class="note">Caution: the PERT normal approximation tends to be optimistic when several paths are near-critical, and assumes independent activity durations.</div>`;
  }

  function viewScenarios() {
    const p = P(); if (!A.ok) return `<h1>Step 5 — Scenarios</h1>${needsData()}`;
    const r = A, u = p.unit;
    return `<h1>Step 5 — Scenario comparison</h1><p class="sub">Compare completion probabilities for several target durations (${u}).</p>
    <div class="toolbar"><button class="primary" id="addScn">+ Add scenario</button><button id="scnAround">Fill around μ (−2σ … +2σ)</button></div>
    <div class="grid g2"><div class="card"><table><thead><tr><th>Target duration</th><th class="n">Z</th><th class="n">Completion probability</th><th class="n">Delay probability</th><th></th></tr></thead><tbody>${p.scenarios.map((s, i) => { const x = r.scenarios[i]; return `<tr><td><input type="number" step="any" min="0" data-scn="${i}" value="${esc(s.target)}" style="max-width:110px"> ${u}</td><td class="n">${num(x.z, 3)}</td><td class="n"><b>${pct(x.pLE)}</b></td><td class="n">${pct(x.pGT)}</td><td><button class="danger" data-rmscn="${i}" aria-label="Remove scenario">✕</button></td></tr>`; }).join("") || `<tr><td colspan="5" class="muted">No scenarios.</td></tr>`}</tbody></table></div>
    <div class="card"><h2>Probability comparison</h2>${CH.bars(r.scenarios.map(x => ({ label: num(x.target, 1), value: x.pLE * 100, color: x.pLE >= .85 ? CH.COLORS.ok : x.pLE >= .5 ? CH.COLORS.warn : CH.COLORS.crit })), `Target duration (${u})`, "P(completion ≤ target) %", v => v.toFixed(1) + "%", 100)}</div></div>
    <div class="card"><h2>Completion probability across targets</h2>${CH.cdfCurve(r.mu, r.sigma, r.T, r.scenarios, u)}</div>`;
  }

  function table(head, rows) { return `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`; }
  function reportHTML(p, r) {
    const u = p.unit, s = r.sched;
    return `<h1>${esc(p.name)} — PERT analysis report</h1><p class="muted">Generated ${new Date().toLocaleString()} · time unit: ${u}${p.startDate ? " · start " + esc(p.startDate) : ""}</p>
    <h2>1. Project &amp; assumptions</h2><p>${esc(p.description) || "—"}</p>${p.notes ? `<p><i>${esc(p.notes)}</i></p>` : ""}<ul class="ins"><li>te = (a + 4m + b)/6; σ = (b − a)/6; σ² = ((b − a)/6)².</li><li>CPM forward/backward pass on te; critical when total slack = 0.</li><li>Project duration ~ Normal(μ = Σ te, σp² = Σ σ²) along the selected critical path; independence and a stable critical path are assumed. Results are approximations.</li></ul>
    <h2>2. Activity estimates</h2><div class="tbl">${table(["ID", "Activity", "Predecessor", "a", "m", "b", "te", "σ", "σ²"], s.inputOrder.map(a => [esc(a.id), esc(a.name), esc(a.preds.join(", ") || "-"), a.a, a.m, a.b, num(a.te, 3), num(a.sd, 3), num(a.variance, 3)]))}</div>
    <h2>3. Network diagram</h2><div class="net">${N.render(s, null)}</div>
    <h2>4. Forward pass, backward pass, slack &amp; criticality</h2><div class="tbl">${table(["ID", "te", "ES", "EF", "LS", "LF", "Total slack", "Free slack", "Critical"], s.activities.map(a => [esc(a.id), num(a.te, 3), num(a.ES, 3), num(a.EF, 3), num(a.LS, 3), num(a.LF, 3), num(a.totalSlack, 3), num(a.freeSlack, 3), a.critical ? "Yes" : "No"]))}</div>
    <h2>5. Critical path &amp; project statistics</h2>${s.criticalPaths.map((c, i) => `<div class="mono">Path ${i + 1}${i === r.path.index ? " (used)" : ""}: ${pathStr(c.ids)} — length ${num(c.mean, 3)}, variance ${num(c.variance, 4)}</div>`).join("")}
    <table style="margin-top:8px"><tr><td>Expected project duration μ</td><td class="n">${num(r.mu, 4)} ${u}</td></tr><tr><td>Project variance σp²</td><td class="n">${num(r.variance, 4)}</td></tr><tr><td>Project standard deviation σp</td><td class="n">${num(r.sigma, 4)} ${u}</td></tr>${r.prob ? `<tr><td>Target duration T</td><td class="n">${num(r.T, 3)} ${u}</td></tr><tr><td>Z-score</td><td class="n">${num(r.prob.z, 4)}</td></tr><tr><td>Completion probability</td><td class="n">${pct(r.prob.pLE, 2)}</td></tr><tr><td>Delay probability</td><td class="n">${pct(r.prob.pGT, 2)}</td></tr>` : ""}</table>
    <h2>6. Probability distribution</h2>${CH.distribution(r.mu, r.sigma, r.T, u)}
    <h2>7. Confidence level analysis</h2>${table(["Confidence level", "Required duration (" + u + ")"], r.confidence.map(c => [c.level + "%", num(c.duration, 3)]))}
    <h2>8. Scenario comparison</h2>${table(["Target (" + u + ")", "Completion probability", "Delay probability"], r.scenarios.map(x => [num(x.target, 2), pct(x.pLE), pct(x.pGT)]))}${CH.bars(r.scenarios.map(x => ({ label: num(x.target, 1), value: x.pLE * 100, color: CH.COLORS.blue })), `Target (${u})`, "P(≤ target) %", v => v.toFixed(1) + "%", 100)}
    <h2>9. Analytical interpretation</h2><ul class="ins">${r.insights.map(t => `<li>${esc(t)}</li>`).join("") || "<li>No target set.</li>"}</ul>`;
  }
  function viewReport() {
    if (!A.ok) return `<h1>Step 6 — Report</h1>${needsData()}`;
    return `<div class="toolbar noprint"><button class="primary" id="rPrint">Print / Save as PDF</button><button id="rCsv">Export results CSV</button><button id="rJson">Export results JSON</button></div><div class="card">${reportHTML(P(), A)}</div>`;
  }

  /* ---------- render ---------- */
  function render() {
    const p = P(); A = E.analyze(p);
    const sel = $("#projSelect"); sel.innerHTML = Object.values(state.projects).sort((a, b) => a.created - b.created).map(x => `<option value="${x.id}" ${x.id === state.activeId ? "selected" : ""}>${esc(x.name)}</option>`).join("");
    renderBanner();
    const fn = { dashboard: viewDashboard, project: viewProject, activities: viewActivities, schedule: viewSchedule, probability: viewProbability, scenarios: viewScenarios, report: viewReport };
    $$(".view").forEach(v => v.classList.toggle("on", v.id === "v-" + view)); $$("#nav button").forEach(b => b.classList.toggle("on", b.dataset.view === view));
    const keep = document.activeElement && document.activeElement.id === "filt" ? document.activeElement.selectionStart : null;
    $("#v-" + view).innerHTML = fn[view]();
    if (keep !== null) { const f = $("#filt"); if (f) { f.focus(); f.setSelectionRange(keep, keep); } }
  }

  /* ---------- exports ---------- */
  const resultsRows = () => { const s = A.sched; return [["ID", "Activity", "Predecessor", "a", "m", "b", "te", "sigma", "variance", "ES", "EF", "LS", "LF", "TotalSlack", "FreeSlack", "Critical"], ...s.inputOrder.map(a => [a.id, a.name, a.preds.join(";"), a.a, a.m, a.b, a.te, a.sd, a.variance, a.ES, a.EF, a.LS, a.LF, a.totalSlack, a.freeSlack, a.critical ? "Yes" : "No"])]; };
  const safeName = () => P().name.replace(/[^\w\-]+/g, "_");
  function resultsJson() { const r = A; return { project: { name: P().name, unit: P().unit, target: r.T }, mu: r.mu, variance: r.variance, sigma: r.sigma, criticalPaths: r.sched.criticalPaths, probability: r.prob, confidence: r.confidence, scenarios: r.scenarios, band: r.band && r.band.label, insights: r.insights, activities: r.sched.inputOrder }; }
  function resultsCsv() {
    const r = A, rows = resultsRows(); rows.push([], ["Project duration (mu)", r.mu], ["Project variance", r.variance], ["Project std dev", r.sigma], ["Target", r.T ?? ""], ["Z", r.prob ? r.prob.z : ""], ["P(<=T)", r.prob ? r.prob.pLE : ""], ["P(>T)", r.prob ? r.prob.pGT : ""], [], ["Confidence", "Required duration"], ...r.confidence.map(c => [c.level + "%", c.duration]), [], ["Scenario target", "P(<=T)", "P(>T)"], ...r.scenarios.map(x => [x.target, x.pLE, x.pGT]));
    return IO.toCSV(rows);
  }

  /* ---------- events ---------- */
  const doc = document;
  $("#nav").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { view = b.dataset.view; render(); window.scrollTo(0, 0); } });
  $("#projSelect").addEventListener("change", e => { state.activeId = e.target.value; selected = null; persist(); render(); });
  $("#pNew").onclick = () => { const n = prompt("New project name:", "New PERT project"); if (n === null) return; const p = ST.newProject(n.trim() || "Untitled project"); state.projects[p.id] = p; state.activeId = p.id; persist(); view = "activities"; render(); };
  $("#pRename").onclick = () => { const n = prompt("Rename project:", P().name); if (n && n.trim()) mutate(p => { p.name = n.trim(); }); };
  $("#pDup").onclick = () => { const c = JSON.parse(JSON.stringify(P())); c.id = ST.uid(); c.name = P().name + " (copy)"; c.created = Date.now(); state.projects[c.id] = c; state.activeId = c.id; persist(); render(); };
  $("#pDel").onclick = () => { if (!confirm(`Delete project "${P().name}"? This cannot be undone.`)) return; delete state.projects[state.activeId]; if (!Object.keys(state.projects).length) { const p = ST.newProject("Untitled project"); state.projects[p.id] = p; } state.activeId = Object.keys(state.projects)[0]; persist(); render(); };
  $("#pReset").onclick = () => { if (!confirm("Remove all activities and scenarios from this project?")) return; mutate(p => { p.activities = []; p.scenarios = []; p.target = ""; p.pathIndex = null; }); };
  $("#pExportJson").onclick = () => IO.download(safeName() + ".pert.json", JSON.stringify({ format: "pert-project", version: 1, project: P() }, null, 2), "application/json");
  $("#pImportJson").onclick = () => $("#fileJson").click();
  $("#fileJson").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const j = JSON.parse(await f.text()), p = j.project || j; if (!Array.isArray(p.activities)) throw new Error("No activities array found."); const base = ST.newProject(p.name); const np = Object.assign(base, p, { id: base.id, created: Date.now() }); np.activities = np.activities.map(a => ({ id: String(a.id ?? ""), name: a.name || "", desc: a.desc || "", preds: Array.isArray(a.preds) ? a.preds.map(String) : IO.splitPreds(a.preds), a: a.a, m: a.m, b: a.b })); state.projects[np.id] = np; state.activeId = np.id; persist(); render(); } catch (err) { alert("Could not import JSON: " + err.message); } };
  $("#fileCsv").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const acts = IO.activitiesFromCSV(await f.text()); if (!acts.length) { alert("No activity rows found in that CSV."); return; } if (P().activities.length && !confirm(`Replace the ${P().activities.length} existing activities with ${acts.length} imported rows?`)) return; mutate(p => { p.activities = acts; p.pathIndex = null; }); };

  doc.addEventListener("click", e => {
    const t = e.target, id = (k) => t.closest(`[${k}]`);
    if (t.id === "addAct") mutate(p => p.activities.push({ id: nextId(p), name: "", desc: "", preds: [], a: "", m: "", b: "" }));
    else if (t.id === "impCsv") $("#fileCsv").click();
    else if (t.id === "expCsv") IO.download(safeName() + "_activities.csv", IO.toCSV([["ID", "Activity", "Predecessor", "a", "m", "b"], ...P().activities.map(a => [a.id, a.name, (a.preds || []).join(";"), a.a, a.m, a.b])]), "text/csv");
    else if (id("data-del")) { const i = +id("data-del").dataset.del, gone = P().activities[i].id; mutate(p => { p.activities.splice(i, 1); p.activities.forEach(a => { a.preds = (a.preds || []).filter(x => x !== gone); }); p.pathIndex = null; }); }
    else if (id("data-sort")) { const k = id("data-sort").dataset.sort; sortDir = sortKey === k ? -sortDir : 1; sortKey = k; render(); }
    else if (t.id === "expSched" && A.ok) IO.download(safeName() + "_schedule.csv", IO.toCSV(resultsRows()), "text/csv");
    else if (t.id === "addScn") mutate(p => p.scenarios.push({ id: ST.uid(), target: A.ok ? Math.round(A.mu + 1) : 0 }));
    else if (t.id === "scnAround" && A.ok) mutate(p => { p.scenarios = [-2, -1, 0, 1, 2].map(k => ({ id: ST.uid(), target: Math.max(0, Math.round((A.mu + k * A.sigma) * 100) / 100) })); });
    else if (id("data-rmscn")) mutate(p => p.scenarios.splice(+id("data-rmscn").dataset.rmscn, 1));
    else if (t.id === "addLevel") { const v = parseFloat($("#newLevel").value); if (v > 0 && v < 100) mutate(p => { if (!p.confidenceLevels.includes(v)) p.confidenceLevels.push(v); p.confidenceLevels.sort((a, b) => a - b); }); }
    else if (id("data-rmlevel")) mutate(p => p.confidenceLevels.splice(+id("data-rmlevel").dataset.rmlevel, 1));
    else if (t.id === "rPrint") window.print();
    else if (t.id === "rCsv") IO.download(safeName() + "_results.csv", resultsCsv(), "text/csv");
    else if (t.id === "rJson") IO.download(safeName() + "_results.json", JSON.stringify(resultsJson(), null, 2), "application/json");
    const node = t.closest && t.closest(".net-node"); if (node) { selected = node.dataset.id === selected ? null : node.dataset.id; $("#netBox").innerHTML = N.render(A.sched, selected); $("#nodeInfo").innerHTML = nodeInfo(); }
  });

  doc.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.p !== undefined) { const k = t.dataset.p; mutate(p => { p[k] = (k === "target" && t.value !== "") ? t.value : t.value; }); }
    else if (t.closest("#actBody")) {
      const tr = t.closest("tr[data-i]"), i = +tr.dataset.i;
      if (t.dataset.pred) { openPred = i; mutate(p => { const a = p.activities[i], set = new Set(a.preds || []); t.checked ? set.add(t.dataset.pred) : set.delete(t.dataset.pred); a.preds = p.activities.map(x => x.id).filter(x => set.has(x)); p.pathIndex = null; }); }
      else if (t.dataset.f) { openPred = -1; const f = t.dataset.f, v = t.value.trim(); mutate(p => { const a = p.activities[i], old = a.id; a[f] = v; if (f === "id" && v && old !== v && !p.activities.some((x, j) => j !== i && x.id === v)) p.activities.forEach(x => { x.preds = (x.preds || []).map(y => (y === old ? v : y)); }); }); }
    }
    else if (t.id === "pathSel") mutate(p => { p.pathIndex = t.value === "auto" ? null : +t.value; });
    else if (t.id === "critOnly") { critOnly = t.checked; render(); }
    else if (t.dataset.scn !== undefined) mutate(p => { p.scenarios[+t.dataset.scn].target = t.value; });
    else if (t.dataset.band !== undefined) { const vals = $$("[data-band]").map(x => parseFloat(x.value)); const ok = vals.every(v => v >= 0 && v <= 100) && vals.every((v, k) => k === 0 || v > vals[k - 1]); if (ok) mutate(p => { p.thresholds = vals; }); else $("#bandErr").textContent = "Bands must be increasing values between 0 and 100."; }
  });
  doc.addEventListener("input", e => { if (e.target.id === "filt") { filterText = e.target.value; render(); } });
  doc.addEventListener("toggle", e => { if (e.target.matches && e.target.matches("details.pred") && !e.target.open && openPred >= 0) openPred = -1; }, true);

  ST.load().then(s => { state = s; render(); });
})();

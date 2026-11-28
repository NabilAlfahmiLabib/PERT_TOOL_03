/* Storage module: chrome.storage.local with localStorage fallback (so app.html also works as a plain page). */
(function (root) {
  const KEY = "pert_state_v1";
  const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  const uid = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function newProject(name) {
    return { id: uid(), name: name || "Untitled project", description: "", startDate: "", unit: "days", target: "", notes: "", activities: [], scenarios: [], pathIndex: null,
      thresholds: [50, 70, 85, 95], confidenceLevels: [50, 70, 80, 90, 95, 99], created: Date.now(), modified: Date.now() };
  }
  function sampleProject() {
    const p = newProject("Sample project (A–E)");
    p.description = "Reference test case: A → (B, C) → D → E."; p.target = 18;
    const mk = (id, name, preds, a, m, b) => ({ id, name, desc: "", preds, a, m, b });
    p.activities = [mk("A", "Preparation", [], 2, 3, 4), mk("B", "Design", ["A"], 3, 5, 7), mk("C", "Procurement", ["A"], 2, 4, 8), mk("D", "Assembly", ["B", "C"], 4, 6, 10), mk("E", "Testing", ["D"], 1, 2, 3)];
    p.scenarios = [14, 16, 18, 20].map((t, i) => ({ id: "s" + i, target: t }));
    return p;
  }
  function load() {
    return new Promise(resolve => {
      const fin = (raw) => { let st = null; try { st = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null; } catch (e) { st = null; }
        if (!st || !st.projects || !Object.keys(st.projects).length) { const p = sampleProject(); st = { projects: { [p.id]: p }, activeId: p.id }; }
        if (!st.projects[st.activeId]) st.activeId = Object.keys(st.projects)[0]; resolve(st); };
      if (hasChrome) chrome.storage.local.get(KEY, r => fin(r[KEY])); else fin(localStorage.getItem(KEY));
    });
  }
  function save(state) {
    return new Promise(resolve => { if (hasChrome) chrome.storage.local.set({ [KEY]: state }, resolve); else { localStorage.setItem(KEY, JSON.stringify(state)); resolve(); } });
  }
  const api = { load, save, newProject, sampleProject, uid };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { storage: api });
})(typeof self !== "undefined" ? self : this);

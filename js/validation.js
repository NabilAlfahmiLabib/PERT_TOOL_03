/* Validation module: activity IDs, predecessor references, cycles, three-point estimates. */
(function (root) {
  const ID_RE = /^[A-Za-z0-9_.\-]+$/;
  const isNum = (v) => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v));

  /** Kahn's algorithm. Returns IDs stuck in/behind a cycle, or [] if acyclic. */
  function findCycle(acts) {
    const ids = new Set(acts.map(a => a.id));
    const indeg = new Map(acts.map(a => [a.id, 0])), succ = new Map(acts.map(a => [a.id, []]));
    acts.forEach(a => (a.preds || []).forEach(p => { if (ids.has(p) && p !== a.id) { succ.get(p).push(a.id); indeg.set(a.id, indeg.get(a.id) + 1); } }));
    const q = [...indeg].filter(([, d]) => d === 0).map(([k]) => k); let seen = 0;
    while (q.length) { const u = q.pop(); seen++; succ.get(u).forEach(v => { indeg.set(v, indeg.get(v) - 1); if (indeg.get(v) === 0) q.push(v); }); }
    return seen === acts.length ? [] : [...indeg].filter(([, d]) => d > 0).map(([k]) => k);
  }

  /** @returns {{errors:Array<{id:string,field:string,message:string}>, valid:boolean}} */
  function validateActivities(acts) {
    const errors = [], push = (id, field, message) => errors.push({ id, field, message });
    const seen = new Set(), ids = new Set(acts.map(a => a.id));
    acts.forEach((a, i) => {
      const label = a.id || `row ${i + 1}`;
      if (!a.id || !String(a.id).trim()) push(label, "id", "Activity ID is required.");
      else if (!ID_RE.test(a.id)) push(label, "id", "ID may only contain letters, digits, '_', '-' and '.'.");
      else if (seen.has(a.id)) push(label, "id", `Duplicate activity ID "${a.id}".`);
      seen.add(a.id);
      (a.preds || []).forEach(p => {
        if (p === a.id) push(label, "preds", "An activity cannot depend on itself.");
        else if (!ids.has(p)) push(label, "preds", `Predecessor "${p}" does not exist.`);
      });
      ["a", "m", "b"].forEach(k => { if (!isNum(a[k])) push(label, k, `${k} must be a number.`); });
      if (["a", "m", "b"].every(k => isNum(a[k]))) {
        const [x, y, z] = [Number(a.a), Number(a.m), Number(a.b)];
        if (x < 0 || y < 0 || z < 0) push(label, "a", "Durations cannot be negative.");
        else if (x > y) push(label, "a", "Optimistic (a) must not exceed most likely (m).");
        else if (y > z) push(label, "m", "Most likely (m) must not exceed pessimistic (b).");
      }
    });
    if (!errors.some(e => e.field === "id" || e.field === "preds")) {
      const cyc = findCycle(acts);
      if (cyc.length) push(cyc[0], "preds", `Circular dependency involving: ${cyc.join(", ")}.`);
    }
    return { errors, valid: errors.length === 0 };
  }
  const api = { validateActivities, findCycle, isNum, ID_RE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PERT = Object.assign(root.PERT || {}, { validation: api });
})(typeof self !== "undefined" ? self : this);

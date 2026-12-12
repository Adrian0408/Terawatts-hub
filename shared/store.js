/* Terawatts Hub: local-first data store (browser localStorage), shared by the tracker and the game.
 * Rows carry _id, _updated (ms), and optional _deleted. Anything not in a schema is kept as an extra column.
 */
(function (root) {
  var TW = (root.TW = root.TW || {});
  var KEY = "tw_data_v1";
  var CFG = "tw_cfg_v1";

  TW.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  function readJSON(key, fallback) {
    try { var v = root.localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { root.localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  TW.cfg = {
    get: function () { return Object.assign({ apiUrl: "", teamKey: "", teamName: "Terawatts 6904" }, readJSON(CFG, {}), (root.TW_CONFIG || {}).apiUrl ? { apiUrl: root.TW_CONFIG.apiUrl } : {}); },
    set: function (patch) { var c = Object.assign(readJSON(CFG, {}), patch); writeJSON(CFG, c); return c; }
  };

  var data = null;
  function load() {
    if (data) return data;
    data = readJSON(KEY, null) || { tables: {}, custom: {}, lastSync: 0 };
    data.tables = data.tables || {}; data.custom = data.custom || {};
    return data;
  }
  function persist() {
    writeJSON(KEY, data);
    try { root.dispatchEvent(new root.CustomEvent("tw:change")); } catch (e) {}
  }

  TW.store = {
    reload: function () { data = null; return load(); },
    raw: function () { return load(); },
    names: function () { var d = load(); return TW.TABLE_ORDER.concat(Object.keys(d.custom)); },
    isCustom: function (n) { return !!load().custom[n]; },
    meta: function (n) { return load().custom[n] || null; },
    all: function (n) { var d = load(); return d.tables[n] || (d.tables[n] = []); },
    rows: function (n) { return TW.store.all(n).filter(function (r) { return !r._deleted; }); },
    count: function (n) { return TW.store.rows(n).length; },
    get: function (n, id) { return TW.store.all(n).find(function (r) { return r._id === id; }); },
    upsert: function (n, row, quiet) {
      var list = TW.store.all(n);
      row._updated = Date.now();
      if (!row._id) row._id = TW.uid();
      var i = list.findIndex(function (r) { return r._id === row._id; });
      if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(row);
      if (!quiet) persist();
      return row;
    },
    bulkAdd: function (n, rows) {
      var list = TW.store.all(n), now = Date.now();
      rows.forEach(function (r) { r._id = r._id || TW.uid(); r._updated = now; list.push(r); });
      persist();
      return rows.length;
    },
    remove: function (n, id) {
      var r = TW.store.get(n, id);
      if (r) { r._deleted = 1; r._updated = Date.now(); persist(); }
    },
    createCustom: function (name, label, columns) {
      var d = load(); d.custom[name] = { label: label || name, columns: columns || [] };
      if (!d.tables[name]) d.tables[name] = [];
      persist();
    },
    addCustomColumns: function (name, cols) {
      var m = load().custom[name]; if (!m) return;
      cols.forEach(function (c) { if (m.columns.indexOf(c) < 0) m.columns.push(c); });
    },
    deleteCustom: function (name) { var d = load(); delete d.custom[name]; delete d.tables[name]; persist(); },
    mergeRemote: function (name, remoteRows) {
      var local = TW.store.all(name), changed = 0;
      var byId = {}; local.forEach(function (r, i) { byId[r._id] = i; });
      remoteRows.forEach(function (rr) {
        if (!rr._id) return;
        rr._updated = Number(rr._updated) || 0;
        if (rr._deleted === "" || rr._deleted === "0" || rr._deleted === 0) delete rr._deleted;
        var i = byId[rr._id];
        if (i === undefined) { local.push(rr); changed++; }
        else if (rr._updated > (local[i]._updated || 0)) { local[i] = rr; changed++; }
      });
      return changed;
    },
    save: function () { persist(); },
    markSynced: function () { load().lastSync = Date.now(); persist(); },
    exportAll: function () { return JSON.stringify(load(), null, 2); },
    importAll: function (json) {
      var d = JSON.parse(json);
      if (!d || !d.tables) throw new Error("Not a Terawatts Hub backup file.");
      data = d; data.custom = data.custom || {}; persist();
    },
    wipe: function () { data = { tables: {}, custom: {}, lastSync: 0 }; persist(); }
  };

  /* Columns to show for a table: schema fields first, then any extra keys found in the data. */
  TW.columnsFor = function (name) {
    var cols = [], seen = {};
    var sc = TW.SCHEMAS[name];
    if (sc) sc.fields.forEach(function (f) { cols.push({ k: f.k, l: f.l, t: f.t, o: f.o, req: f.req, schema: true }); seen[f.k] = 1; });
    var meta = TW.store.meta(name);
    if (meta) meta.columns.forEach(function (c) { if (!seen[c]) { cols.push({ k: c, l: c, t: "text" }); seen[c] = 1; } });
    TW.store.rows(name).forEach(function (r) {
      Object.keys(r).forEach(function (k) {
        if (k.charAt(0) === "_" || seen[k]) return;
        cols.push({ k: k, l: k.replace(/_/g, " "), t: "text", extra: true }); seen[k] = 1;
      });
    });
    return cols;
  };
})(typeof window !== "undefined" ? window : globalThis);

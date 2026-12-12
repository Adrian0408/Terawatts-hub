/* Terawatts Hub: sync client for the Google Apps Script backend (apps-script/Code.gs).
 * Everything works offline without it. When an API URL is set, "Sync" pulls and pushes by row id.
 */
(function (root) {
  var TW = (root.TW = root.TW || {});

  function timeout(ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; }

  function get(params) {
    var cfg = TW.cfg.get();
    var qs = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    return fetch(cfg.apiUrl + (cfg.apiUrl.indexOf("?") >= 0 ? "&" : "?") + qs, { signal: timeout(25000) }).then(function (r) { return r.json(); });
  }
  function post(body) {
    var cfg = TW.cfg.get();
    return fetch(cfg.apiUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: timeout(30000) }).then(function (r) { return r.json(); });
  }

  TW.api = {
    configured: function () { return /^https:\/\/script\.google(usercontent)?\.com\//.test(TW.cfg.get().apiUrl || ""); },

    ping: function () { return get({ action: "ping", key: TW.cfg.get().teamKey || "" }); },

    /* Email a reimbursement request (with optional receipt photo as a data URL) through the team Gmail. */
    sendReceipt: function (rec, imageDataUrl) {
      var cfg = TW.cfg.get();
      if (!TW.api.configured()) return Promise.reject(new Error("Connect the Google Sheet backend first (Settings)."));
      if (!cfg.teamKey) return Promise.reject(new Error("Enter the team key in Settings first."));
      return post({ action: "sendReceipt", key: cfg.teamKey, receipt: rec, image: imageDataUrl || "" });
    },

    /* Full two-way sync. Returns a summary string. */
    sync: function (onStatus) {
      var cfg = TW.cfg.get();
      if (!TW.api.configured()) return Promise.reject(new Error("No backend set. Open Settings and paste your Apps Script web app URL."));
      if (!cfg.teamKey) return Promise.reject(new Error("No team key set. Open Settings and enter the team key."));
      onStatus && onStatus("Downloading from Google Sheet...");
      return get({ action: "pull", key: cfg.teamKey }).then(function (res) {
        if (!res.ok) throw new Error(res.error || "Pull failed");
        var pulled = 0, remoteById = {};
        Object.keys(res.tables || {}).forEach(function (name) {
          var t = res.tables[name];
          if (TW.TABLE_ORDER.indexOf(name) < 0 && !TW.store.isCustom(name)) {
            TW.store.createCustom(name, name, t.headers.filter(function (h) { return h.charAt(0) !== "_"; }));
          }
          remoteById[name] = {};
          t.rows.forEach(function (r) { remoteById[name][r._id] = Number(r._updated) || 0; });
          pulled += TW.store.mergeRemote(name, t.rows);
        });
        // push anything the sheet doesn't have or has older
        var jobs = [], pushed = 0;
        TW.store.names().forEach(function (name) {
          var rows = TW.store.all(name).filter(function (r) {
            var rem = (remoteById[name] || {})[r._id];
            return rem === undefined || (r._updated || 0) > rem;
          });
          for (var i = 0; i < rows.length; i += 200) {
            (function (chunk) { jobs.push(function () { return post({ action: "push", key: cfg.teamKey, table: name, rows: chunk }).then(function (r) { if (!r.ok) throw new Error(r.error || "Push failed"); pushed += chunk.length; }); }); })(rows.slice(i, i + 200));
          }
        });
        onStatus && onStatus("Uploading " + jobs.length + " batch(es)...");
        return jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve()).then(function () {
          TW.store.markSynced();
          return "Sync done. " + pulled + " rows came in, " + pushed + " went out.";
        });
      });
    },

    /* Public, write-only: the game uses this. Never sends the team key. */
    logPlay: function (rec) {
      if (!TW.api.configured()) return Promise.resolve({ ok: false, skipped: true });
      return post({ action: "logPlay", play: rec }).catch(function () { return { ok: false }; });
    },

    leaderboard: function () {
      if (!TW.api.configured()) return Promise.resolve(null);
      return get({ action: "leaderboard" }).catch(function () { return null; });
    }
  };
})(typeof window !== "undefined" ? window : globalThis);

/* Terawatts Hub tracker: core UI (router, tables, forms). */
(function (root) {
  var TW = root.TW, UI = (TW.ui = TW.ui || {});

  /* ---------- tiny helpers ---------- */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    });
    (kids == null ? [] : [].concat(kids)).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    });
    return e;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(n) { n = Number(n) || 0; return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: Math.abs(n) % 1 ? 2 : 0 }); }
  function num(n) { return (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 1 }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function toast(msg, ms) {
    var t = h("div", { class: "toast" }, msg); document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 3200);
  }
  function modal(title, body, actions) {
    var bg = h("div", { class: "modal-bg", onmousedown: function (e) { if (e.target === bg) close(); } });
    var m = h("div", { class: "modal" }, [h("h2", {}, title), body, actions ? h("div", { class: "actions" }, actions(close)) : null]);
    bg.appendChild(m); document.body.appendChild(bg);
    function close() { bg.remove(); }
    return { close: close, el: m };
  }
  function download(name, text, type) {
    var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: type || "text/plain" })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function csvCell(v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  UI.h = h; UI.esc = esc; UI.money = money; UI.num = num; UI.today = today; UI.toast = toast; UI.modal = modal; UI.download = download; UI.csvCell = csvCell;

  /* ---------- names, labels ---------- */
  UI.label = function (name) { var s = TW.SCHEMAS[name]; if (s) return s.label; var m = TW.store.meta(name); return m ? m.label : name; };
  UI.people = function () {
    var out = [];
    TW.store.rows("students").forEach(function (r) { out.push(((r.first_name || "") + " " + (r.last_name || "")).trim()); });
    TW.store.rows("people").forEach(function (r) { out.push(r.name || ""); });
    return out.filter(Boolean);
  };
  UI.fullName = function (r) { return ((r.first_name || "") + " " + (r.last_name || "")).trim(); };

  /* ---------- routing ---------- */
  var routes = (UI.routes = {});
  var tableState = {};

  function navItems() {
    var items = [{ id: "dashboard", t: "Dashboard", i: "D" }];
    var tabs = TW.TABLE_ORDER.map(function (n) { return { id: "t/" + n, t: TW.SCHEMAS[n].label, i: TW.SCHEMAS[n].icon, n: n }; });
    var custom = Object.keys(TW.store.raw().custom).map(function (n) { return { id: "t/" + n, t: UI.label(n), i: "#", n: n }; });
    return { main: items, tabs: tabs, custom: custom, tools: [{ id: "station", t: "Check-in Station", i: "Q" }, { id: "receipts", t: "Receipts & Refunds", i: "$" }, { id: "import", t: "Import Data", i: "+" }, { id: "reports", t: "Grant Reports", i: "R" }, { id: "settings", t: "Settings & Sync", i: "*" }] };
  }

  function renderNav(cur) {
    var nav = document.getElementById("nav"); nav.innerHTML = "";
    var n = navItems();
    function link(it) {
      var a = h("a", { href: "#" + it.id, class: cur === it.id ? "on" : "", onclick: function () { document.getElementById("side").classList.remove("open"); } }, [
        h("span", { class: "ico" }, it.i), it.t, it.n ? h("span", { class: "cnt" }, String(TW.store.count(it.n))) : null]);
      nav.appendChild(a);
    }
    n.main.forEach(link);
    nav.appendChild(h("h6", {}, "Tables")); n.tabs.forEach(link);
    if (n.custom.length) { nav.appendChild(h("h6", {}, "Your imported tables")); n.custom.forEach(link); }
    nav.appendChild(h("h6", {}, "Tools")); n.tools.forEach(link);
  }

  function route() {
    var hash = (location.hash || "#dashboard").slice(1);
    var view = document.getElementById("view"); view.innerHTML = "";
    document.getElementById("subtitle").textContent = "";
    renderNav(hash);
    try {
      if (hash.indexOf("t/") === 0) renderTable(view, hash.slice(2));
      else if (routes[hash]) routes[hash](view);
      else routes.dashboard(view);
    } catch (e) { view.appendChild(h("div", { class: "warn" }, "Something broke on this page: " + e.message)); console.error(e); }
    updateSyncState();
    window.scrollTo(0, 0);
  }
  UI.setTitle = function (t, sub) { document.getElementById("title").textContent = t; document.getElementById("subtitle").textContent = sub || ""; };
  UI.refresh = route;

  /* ---------- sync state ---------- */
  function updateSyncState() {
    var s = document.getElementById("syncState"), raw = TW.store.raw();
    if (!TW.api.configured()) s.textContent = "Local only (this device)";
    else s.textContent = raw.lastSync ? "Synced " + new Date(raw.lastSync).toLocaleString() : "Not synced yet";
  }
  function doSync() {
    var btn = document.getElementById("syncBtn"), st = document.getElementById("syncState");
    if (!TW.api.configured()) { location.hash = "#settings"; toast("Set up the Google Sheet connection first."); return; }
    btn.disabled = true;
    TW.api.sync(function (m) { st.textContent = m; }).then(function (msg) { toast(msg); route(); }).catch(function (e) { toast("Sync failed: " + e.message, 6000); }).then(function () { btn.disabled = false; updateSyncState(); });
  }
  UI.sync = doSync;

  /* ---------- table view ---------- */
  function cellText(c, v) {
    if (v === undefined || v === null || v === "") return "";
    if (c.t === "money") return money(v);
    if (c.t === "number") return num(v);
    return String(v);
  }
  function pillClass(v) {
    var s = String(v).toLowerCase();
    if (/active|yes|awarded|income|complete|closed/.test(s)) return "g";
    if (/draft|submitted|partial|recruit|reporting|idea/.test(s)) return "y";
    if (/inactive|declin|no$|expense/.test(s)) return "r";
    return "c";
  }
  function visibleCols(name, all) {
    var cols = TW.columnsFor(name), sc = TW.SCHEMAS[name];
    if (all) return cols;
    if (sc) {
      var keep = sc.list.map(function (k) { return cols.find(function (c) { return c.k === k; }); });
      return keep.concat(cols.filter(function (c) { return c.extra; }).slice(0, 3));
    }
    return cols.slice(0, 9);
  }

  function renderTable(view, name) {
    var isBuiltin = !!TW.SCHEMAS[name];
    if (!isBuiltin && !TW.store.isCustom(name)) { view.appendChild(h("div", { class: "empty" }, "That table does not exist.")); return; }
    var st = (tableState[name] = tableState[name] || { q: "", sort: null, page: 0, all: false });
    UI.setTitle(UI.label(name), isBuiltin ? TW.SCHEMAS[name].blurb : "Imported data");

    var bar = h("div", { class: "bar" });
    var search = h("input", { type: "search", placeholder: "Search this table...", value: st.q });
    var info = h("span", { class: "note" });
    var allBox = h("input", { type: "checkbox", id: "allcols" });
    allBox.checked = st.all;
    bar.appendChild(search);
    bar.appendChild(h("button", { class: "btn pri", onclick: function () { openForm(name); } }, "+ Add"));
    bar.appendChild(h("button", { class: "btn", onclick: function () { exportCsv(name); } }, "Export CSV"));
    bar.appendChild(h("label", { class: "note" }, [allBox, " show all columns"]));
    if (!isBuiltin) {
      bar.appendChild(h("button", { class: "btn", onclick: function () { var c = prompt("New column name:"); if (c) { TW.store.addCustomColumns(name, [TW.imp.snake(c)]); route(); } } }, "Add column"));
      bar.appendChild(h("button", { class: "btn danger", onclick: function () { if (confirm("Delete the whole table '" + UI.label(name) + "' from this device? (Sheet copy stays until you remove it there.)")) { TW.store.deleteCustom(name); location.hash = "#dashboard"; } } }, "Delete table"));
    }
    bar.appendChild(info);
    view.appendChild(bar);
    var holder = h("div"); view.appendChild(holder);

    function draw() {
      holder.innerHTML = "";
      var cols = visibleCols(name, st.all);
      var rows = TW.store.rows(name), q = st.q.toLowerCase().trim();
      if (q) rows = rows.filter(function (r) { return Object.keys(r).some(function (k) { return k[0] !== "_" && String(r[k]).toLowerCase().indexOf(q) >= 0; }); });
      if (st.sort) {
        var k = st.sort.k, d = st.sort.dir, col = cols.find(function (c) { return c.k === k; }) || {};
        var numeric = col.t === "number" || col.t === "money";
        rows = rows.slice().sort(function (a, b) {
          var x = a[k], y = b[k]; if (x === undefined || x === "") return 1; if (y === undefined || y === "") return -1;
          return (numeric ? (Number(x) - Number(y)) : String(x).localeCompare(String(y), undefined, { numeric: true })) * d;
        });
      } else rows = rows.slice().sort(function (a, b) { return (b._updated || 0) - (a._updated || 0); });
      var per = 100, pages = Math.max(1, Math.ceil(rows.length / per)); if (st.page >= pages) st.page = pages - 1;
      info.textContent = rows.length + " row" + (rows.length === 1 ? "" : "s") + (rows.length > per ? " - page " + (st.page + 1) + " of " + pages : "");
      if (!rows.length) {
        holder.appendChild(h("div", { class: "panel empty" }, [h("p", {}, TW.store.count(name) ? "No rows match your search." : "Nothing here yet."),
          TW.store.count(name) ? null : h("div", {}, [h("a", { class: "btn pri", href: "#import" }, "Import a file"), " ", h("button", { class: "btn", onclick: function () { openForm(name); } }, "Add one by hand")])]));
        return;
      }
      var thead = h("tr", {}, cols.map(function (c) {
        var arrow = st.sort && st.sort.k === c.k ? (st.sort.dir > 0 ? " ^" : " v") : "";
        return h("th", { onclick: function () { st.sort = st.sort && st.sort.k === c.k ? (st.sort.dir > 0 ? { k: c.k, dir: -1 } : null) : { k: c.k, dir: 1 }; draw(); } }, c.l + arrow);
      }));
      var tbody = h("tbody", {}, rows.slice(st.page * per, st.page * per + per).map(function (r) {
        return h("tr", { onclick: function () { openForm(name, r._id); } }, cols.map(function (c) {
          var v = r[c.k], txt = cellText(c, v);
          var td = h("td", { class: c.t === "number" || c.t === "money" ? "num" : "", title: txt });
          if (c.t === "select" && txt && (c.k === "status" || c.k === "type" || c.k === "forms_done")) td.appendChild(h("span", { class: "pill " + pillClass(txt) }, txt)); else td.textContent = txt;
          return td;
        }));
      }));
      holder.appendChild(h("div", { class: "tablewrap" }, h("table", { class: "t" }, [h("thead", {}, thead), tbody])));
      if (pages > 1) holder.appendChild(h("div", { class: "bar", style: "margin-top:10px" }, [
        h("button", { class: "btn sm", disabled: st.page === 0, onclick: function () { st.page--; draw(); } }, "Prev"),
        h("button", { class: "btn sm", disabled: st.page >= pages - 1, onclick: function () { st.page++; draw(); } }, "Next")]));
    }
    search.addEventListener("input", function () { st.q = search.value; st.page = 0; draw(); });
    allBox.addEventListener("change", function () { st.all = allBox.checked; draw(); });
    draw();
  }

  function exportCsv(name) {
    var cols = TW.columnsFor(name), rows = TW.store.rows(name);
    var lines = [cols.map(function (c) { return UI.csvCell(c.l); }).join(",")];
    rows.forEach(function (r) { lines.push(cols.map(function (c) { return UI.csvCell(r[c.k]); }).join(",")); });
    download("terawatts-" + name + "-" + today() + ".csv", lines.join("\n"), "text/csv");
  }

  /* ---------- add / edit form ---------- */
  function openForm(name, id) {
    var cols = TW.columnsFor(name), rec = id ? Object.assign({}, TW.store.get(name, id)) : {};
    if (!id) { cols.forEach(function (c) { if (c.t === "date" && c.k === "date") rec[c.k] = today(); }); if (name === "attendance") rec.person_type = "Student"; }
    var inputs = {}, form = h("div", { class: "form" });
    var dl = h("datalist", { id: "peoplelist" }, UI.people().map(function (n) { return h("option", { value: n }); }));
    cols.forEach(function (c) {
      var el, v = rec[c.k] === undefined ? "" : rec[c.k];
      if (c.t === "long") el = h("textarea", {}, String(v));
      else if (c.t === "select") {
        var opts = (c.o || []).slice(); if (v !== "" && opts.indexOf(String(v)) < 0) opts.push(String(v));
        el = h("select", {}, [h("option", { value: "" }, "-")].concat(opts.map(function (o) { return h("option", { value: o }, o); })));
        el.value = String(v);
      } else {
        el = h("input", { type: c.t === "date" ? "date" : (c.t === "number" || c.t === "money") ? "number" : "text", step: c.t === "money" ? "0.01" : c.t === "number" ? "any" : null, value: String(v) });
        if (name === "attendance" && c.k === "person") el.setAttribute("list", "peoplelist");
      }
      inputs[c.k] = { el: el, c: c };
      form.appendChild(h("div", { class: "field" + (c.t === "long" ? " full" : "") }, [h("label", {}, c.l + (c.req ? " *" : "")), el]));
    });
    var wrap = h("div", {}, [form, dl]);
    modal((id ? "Edit " : "Add to ") + UI.label(name), wrap, function (close) {
      var a = [];
      if (id) a.push(h("button", { class: "btn danger", onclick: function () { if (confirm("Delete this row?")) { TW.store.remove(name, id); close(); route(); } } }, "Delete"));
      a.push(h("span", { class: "sp" }));
      a.push(h("button", { class: "btn", onclick: close }, "Cancel"));
      a.push(h("button", { class: "btn pri", onclick: function () {
        var out = Object.assign({}, rec), bad = null;
        Object.keys(inputs).forEach(function (k) {
          var c = inputs[k].c, v = inputs[k].el.value.trim();
          if (c.req && !v && !bad) bad = c.l;
          out[k] = (c.t === "number" || c.t === "money") && v !== "" ? Number(v) : v;
        });
        if (bad) { toast(bad + " is required."); return; }
        TW.store.upsert(name, out); close(); toast("Saved."); route();
      } }, "Save"));
      return a;
    });
  }
  UI.openForm = openForm;

  /* ---------- start ---------- */
  UI.start = function () {
    window.addEventListener("hashchange", route);
    window.addEventListener("tw:change", function () { renderNav((location.hash || "#dashboard").slice(1)); });
    document.getElementById("syncBtn").addEventListener("click", doSync);
    document.getElementById("menuBtn").addEventListener("click", function () { document.getElementById("side").classList.toggle("open"); });
    route();
  };
})(window);

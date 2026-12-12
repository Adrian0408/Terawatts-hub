/* Terawatts Hub tracker: Import page. Drop a file or paste data; review the guess; import. */
(function (root) {
  var TW = root.TW, UI = TW.ui, h = UI.h, I = TW.imp;

  UI.routes.import = function (view) {
    UI.setTitle("Import Data", "Drop in anything. It reads it and files it.");
    var plans = [], results = h("div");
    var fileIn = h("input", { type: "file", multiple: true, style: "display:none", accept: ".csv,.tsv,.txt,.json,.xlsx,.xls,.xlsm,.ods" });
    var drop = h("div", { class: "drop" }, [h("div", {}, [h("b", {}, "Drop files here"), " or click to choose"]), h("div", { class: "note", style: "margin-top:6px" }, "Excel (.xlsx), CSV, TSV, JSON, text lists. Multiple files and multiple sheets are fine.")]);
    var paste = h("textarea", { class: "inp", rows: "6", placeholder: "...or paste rows from a spreadsheet, an email list, or JSON here" });
    var readBtn = h("button", { class: "btn pri" }, "Read pasted data");

    drop.addEventListener("click", function () { fileIn.click(); });
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { handleFiles(e.dataTransfer.files); });
    fileIn.addEventListener("change", function () { handleFiles(fileIn.files); });
    readBtn.addEventListener("click", function () {
      if (!paste.value.trim()) { UI.toast("Paste something first."); return; }
      addSheets(I.parseText(paste.value, "Pasted data"), "Pasted data");
    });

    view.appendChild(h("div", { class: "panel" }, [drop, fileIn, h("div", { style: "margin-top:12px" }, [paste, h("div", { class: "bar", style: "margin-top:8px" }, [readBtn])])]));
    view.appendChild(results);

    function handleFiles(files) {
      Array.prototype.forEach.call(files, function (f) {
        var ext = (f.name.split(".").pop() || "").toLowerCase();
        if (/^(xlsx|xls|xlsm|ods)$/.test(ext)) {
          f.arrayBuffer().then(function (buf) {
            var wb = root.XLSX.read(buf, { type: "array", cellDates: true });
            var sheets = wb.SheetNames.map(function (n) { return { name: wb.SheetNames.length > 1 ? n : f.name, rows: root.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" }) }; })
              .filter(function (s) { return s.rows.some(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); }); });
            addSheets(sheets, f.name);
          }).catch(function (e) { UI.toast("Could not open " + f.name + ": " + e.message, 5000); });
        } else if (/^(csv|tsv|txt|json|text|md)$/.test(ext) || f.type.indexOf("text") === 0 || f.type === "application/json") {
          f.text().then(function (t) { addSheets(I.parseText(t, f.name), f.name); });
        } else UI.toast(f.name + ": I can read Excel, CSV, TSV, JSON and text. For PDFs or Word files, copy the table and paste it above.", 6000);
      });
    }

    function addSheets(sheets, fileName) {
      if (!sheets.length) { UI.toast("I could not find any rows in that."); return; }
      sheets.forEach(function (s) { var p = I.plan(s, fileName); plans.push(makeCard(p, fileName)); });
      renderAll();
    }

    function renderAll() {
      results.innerHTML = "";
      if (!plans.length) return;
      plans.forEach(function (c) { results.appendChild(c.el); });
      var live = plans.filter(function (c) { return !c.done; });
      if (live.length > 1) results.appendChild(h("div", { class: "bar", style: "margin-top:14px" }, [h("button", { class: "btn pri", onclick: function () { live.forEach(function (c) { c.run(); }); } }, "Import all " + live.length + " sheets")]));
    }

    function makeCard(p, fileName) {
      var st = { table: p.table || "__new", mapping: p.mapping.slice(), newName: p.customName, dedupe: true };
      var card = { el: h("div", { class: "panel plan" }), done: false };
      var targetSel;

      function remap(tbl) {
        st.table = tbl;
        if (tbl === "__new" || TW.store.isCustom(tbl)) { st.mapping = p.headers.map(function (_, i) { return st.mapping[i] === "__skip" ? "__skip" : "__extra"; }); }
        else {
          var r = p.rankedAll.find(function (x) { return x.table === tbl; });
          st.mapping = p.headers.map(function (_, i) { return (r && r.mapping[i]) || "__extra"; });
        }
      }

      function fieldOptions() {
        var sc = TW.SCHEMAS[st.table], o = [["__extra", "Keep as extra column"], ["__skip", "Ignore this column"]];
        if (sc) {
          sc.fields.forEach(function (f) { o.push([f.k, f.l]); });
          if (st.table === "students") o.push(["__fullname", "Full name (split into first + last)"]);
        }
        return o;
      }

      function compute() {
        var tbl = st.table === "__new" ? null : st.table;
        var out = I.build(p, tbl, st.mapping), recs = out.records, dup = 0, keep = [];
        var seen = {}, exist = {};
        if (st.dedupe) {
          var keys = {}; recs.forEach(function (r) { Object.keys(r).forEach(function (k) { keys[k] = 1; }); });
          var kl = Object.keys(keys);
          if (tbl) TW.store.rows(tbl).forEach(function (r) { var pr = {}; kl.forEach(function (k) { if (r[k] !== undefined && r[k] !== "") pr[k] = r[k]; }); exist[I.dedupeKey(pr)] = 1; });
        }
        recs.forEach(function (r) {
          if (st.dedupe) { var k = I.dedupeKey(r); if (exist[k] || seen[k]) { dup++; return; } seen[k] = 1; }
          keep.push(r);
        });
        return { keep: keep, dup: dup, blanks: out.blanks };
      }

      function draw() {
        var tbl = st.table, res = compute();
        card.res = res;
        var conf = p.table && tbl === p.table ? Math.round(p.confidence * 100) : null;
        el_clear(card.el);
        targetSel = h("select", { class: "inp auto" }, [].concat(
          TW.TABLE_ORDER.map(function (n) { return h("option", { value: n }, "Table: " + TW.SCHEMAS[n].label); }),
          Object.keys(TW.store.raw().custom).map(function (n) { return h("option", { value: n }, "Table: " + UI.label(n)); }),
          [h("option", { value: "__new" }, "Make a new table from this")]));
        targetSel.value = tbl;
        targetSel.addEventListener("change", function () { remap(targetSel.value); draw(); });

        card.el.appendChild(h("div", { class: "head" }, [
          h("h4", {}, p.label), h("span", { class: "pill" }, p.body.length + " rows, " + p.headers.length + " columns"),
          conf !== null ? h("span", { class: "note" }, "I'm about " + conf + "% sure this is " + (TW.SCHEMAS[tbl] ? TW.SCHEMAS[tbl].label : tbl)) : null,
          conf !== null ? h("div", { class: "conf" }, h("i", { style: "width:" + conf + "%" })) : null,
          !p.table && tbl === "__new" ? h("span", { class: "note" }, "I did not recognize this, so I'll make it its own table.") : null]));
        var row = [h("span", { class: "note" }, "Put it in: "), targetSel];
        if (tbl === "__new") row.push(h("input", { class: "inp auto", value: st.newName, placeholder: "table name", oninput: function (e) { st.newName = I.snake(e.target.value); } }));
        card.el.appendChild(h("div", { class: "bar" }, row));
        if (p.headerGuessed) card.el.appendChild(h("p", { class: "note" }, "No header row found, so columns are numbered. Pick what each column is below."));

        var opts = fieldOptions();
        var mapTbl = h("table", { class: "map" }, [h("tr", {}, [h("th", {}, "Your column"), h("th", {}, "Example values"), h("th", {}, "Goes into")])]);
        p.headers.forEach(function (hd, i) {
          var smp = []; for (var r = 0; r < p.body.length && smp.length < 3; r++) { var v = p.body[r][i]; if (String(v).trim() !== "" && smp.indexOf(String(v)) < 0) smp.push(v instanceof Date ? v.toISOString().slice(0, 10) : String(v)); }
          var sel = h("select", { class: "inp" }, opts.map(function (o) { return h("option", { value: o[0] }, o[1]); }));
          sel.value = st.mapping[i]; if (sel.value !== st.mapping[i]) sel.value = "__extra";
          sel.addEventListener("change", function () { st.mapping[i] = sel.value; draw(); });
          mapTbl.appendChild(h("tr", {}, [h("td", {}, h("b", {}, hd)), h("td", { class: "smp" }, smp.join("  |  ")), h("td", {}, sel)]));
        });
        card.el.appendChild(h("div", { style: "overflow:auto" }, mapTbl));

        // preview
        if (res.keep.length) {
          var keys = []; res.keep.slice(0, 5).forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
          card.el.appendChild(h("p", { class: "note", style: "margin-top:12px" }, "Preview of what will be saved:"));
          card.el.appendChild(h("div", { class: "tablewrap", style: "max-height:220px" }, h("table", { class: "t" }, [
            h("thead", {}, h("tr", {}, keys.map(function (k) { return h("th", {}, k.replace(/_/g, " ")); }))),
            h("tbody", {}, res.keep.slice(0, 5).map(function (r) { return h("tr", {}, keys.map(function (k) { return h("td", {}, r[k] === undefined ? "" : String(r[k])); })); }))])));
        }
        var dedupe = h("input", { type: "checkbox" }); dedupe.checked = st.dedupe;
        dedupe.addEventListener("change", function () { st.dedupe = dedupe.checked; draw(); });
        card.el.appendChild(h("div", { class: "bar", style: "margin-top:12px" }, [
          h("span", {}, [h("b", {}, String(res.keep.length)), " new rows" + (res.dup ? ", " + res.dup + " duplicates skipped" : "") + (res.blanks ? ", " + res.blanks + " blank lines ignored" : "")]),
          h("label", { class: "note" }, [dedupe, " skip duplicates"]),
          h("span", { class: "sp", style: "flex:1" }),
          h("button", { class: "btn", onclick: function () { plans.splice(plans.indexOf(card), 1); renderAll(); } }, "Discard"),
          h("button", { class: "btn pri", disabled: !res.keep.length, onclick: function () { card.run(); } }, "Import " + res.keep.length + " rows")]));
      }
      function el_clear(e) { while (e.firstChild) e.removeChild(e.firstChild); }

      card.run = function () {
        if (card.done) return;
        var res = compute(); if (!res.keep.length) return;
        var tbl = st.table;
        if (tbl === "__new") {
          tbl = st.newName || "imported_data";
          if (TW.SCHEMAS[tbl]) tbl += "_imported";
          if (!TW.store.isCustom(tbl)) TW.store.createCustom(tbl, tbl.replace(/_/g, " "), []);
        }
        if (TW.store.isCustom(tbl)) { var cols = []; res.keep.forEach(function (r) { Object.keys(r).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); }); TW.store.addCustomColumns(tbl, cols); }
        TW.store.bulkAdd(tbl, res.keep);
        card.done = true;
        el_clear(card.el);
        card.el.appendChild(h("div", { class: "ok" }, [h("b", {}, res.keep.length + " rows"), " from ", h("b", {}, p.label), " went into ", h("b", {}, UI.label(tbl)), ". ", h("a", { href: "#t/" + tbl }, "Open it"), res.dup ? " (" + res.dup + " duplicates skipped)" : ""]));
        UI.toast("Imported " + res.keep.length + " rows into " + UI.label(tbl) + ".");
      };
      draw();
      card.el.dataset.label = p.label;
      return card;
    }
  };
})(window);

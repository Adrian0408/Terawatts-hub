/* Terawatts Hub: universal importer.
 * Drop in a CSV, Excel file, JSON, or pasted text. It finds the header row, works out which
 * table the data belongs to, maps the columns, cleans the values, and skips duplicates.
 * Pure logic only (no DOM), so it can be tested in Node.
 */
(function (root) {
  var TW = (root.TW = root.TW || {});

  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function snake(s) { return norm(s).replace(/ /g, "_") || "col"; }
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ""; }

  /* ---------- parsing ---------- */

  function parseDelimited(text, delim) {
    var rows = [], row = [], cur = "", q = false, i = 0, c;
    text = text.replace(/\r\n?/g, "\n");
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"' && cur === "") q = true;
      else if (c === delim) { row.push(cur); cur = ""; }
      else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += c;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ""; }); });
  }

  function sniffDelimiter(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 12);
    var best = null, bestScore = 0;
    [",", "\t", ";", "|"].forEach(function (d) {
      var counts = lines.map(function (l) { return parseDelimited(l, d)[0].length; });
      var first = counts[0];
      if (first < 2) return;
      var same = counts.filter(function (n) { return n === first; }).length / counts.length;
      var score = same * first;
      if (same >= 0.6 && score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }

  /* Returns [{name, rows:[[..],[..]]}] where rows is array-of-arrays (header not yet separated). */
  function parseText(text, name) {
    text = String(text || "").replace(/^﻿/, "");
    var t = text.trim();
    if (!t) return [];
    if (t[0] === "{" || t[0] === "[") {
      try { return fromJSON(JSON.parse(t), name); } catch (e) { /* fall through to text */ }
    }
    var d = sniffDelimiter(t);
    if (d) return [{ name: name, rows: parseDelimited(t, d) }];
    // key: value lines -> one record per blank-line-separated block
    var lines = t.split(/\r?\n/);
    if (lines.filter(function (l) { return /^[^:]{1,40}:\s*\S/.test(l); }).length >= Math.max(2, lines.length * 0.6)) {
      var blocks = t.split(/\n\s*\n/), keys = [], recs = [];
      blocks.forEach(function (b) {
        var rec = {};
        b.split(/\n/).forEach(function (l) { var m = l.match(/^([^:]{1,40}):\s*(.*)$/); if (m) { rec[m[1].trim()] = m[2].trim(); if (keys.indexOf(m[1].trim()) < 0) keys.push(m[1].trim()); } });
        recs.push(rec);
      });
      return [{ name: name, rows: [keys].concat(recs.map(function (r) { return keys.map(function (k) { return r[k] || ""; }); })) }];
    }
    // plain list: one value per line
    return [{ name: name, rows: [["text"]].concat(lines.filter(function (l) { return l.trim(); }).map(function (l) { return [l.trim()]; })) }];
  }

  function fromJSON(j, name) {
    if (Array.isArray(j)) {
      if (j.length && Array.isArray(j[0])) return [{ name: name, rows: j }];
      var keys = [];
      j.forEach(function (o) { if (o && typeof o === "object") Object.keys(o).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
      return [{ name: name, rows: [keys].concat(j.map(function (o) { return keys.map(function (k) { var v = o ? o[k] : ""; return v && typeof v === "object" ? JSON.stringify(v) : v; }); })) }];
    }
    if (j && typeof j === "object") {
      if (j.tables && typeof j.tables === "object") { // Terawatts Hub backup
        return Object.keys(j.tables).map(function (n) { return fromJSON(j.tables[n].filter(function (r) { return !r._deleted; }).map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { if (k[0] !== "_") o[k] = r[k]; }); return o; }), n)[0]; }).filter(function (s) { return s && s.rows.length > 1; });
      }
      var out = [];
      Object.keys(j).forEach(function (k) { if (Array.isArray(j[k])) out = out.concat(fromJSON(j[k], k)); });
      if (out.length) return out;
      return fromJSON([j], name);
    }
    return [];
  }

  /* ---------- value helpers ---------- */

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(y, m, d) { return y + "-" + pad(m) + "-" + pad(d); }

  function parseDate(v) {
    if (v instanceof Date && !isNaN(v)) return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === "number" && v > 20000 && v < 80000) { var d0 = new Date(Math.round((v - 25569) * 86400000)); return iso(d0.getUTCFullYear(), d0.getUTCMonth() + 1, d0.getUTCDate()); }
    var s = String(v == null ? "" : v).trim(), m;
    if (!s) return "";
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) { var y = +m[3]; if (y < 100) y += y < 70 ? 2000 : 1900; var a = +m[1], b = +m[2]; if (a > 12 && b <= 12) return iso(y, b, a); return iso(y, a, b); }
    if (/[a-z]{3}/i.test(s) && /\d/.test(s)) { var t = Date.parse(s + (/\d{4}/.test(s) ? "" : " " + new Date().getFullYear())); if (!isNaN(t)) { var dd = new Date(t); return iso(dd.getFullYear(), dd.getMonth() + 1, dd.getDate()); } }
    return null;
  }
  function parseNum(v) {
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = String(v == null ? "" : v).trim();
    if (!s) return null;
    var neg = /^\(.*\)$/.test(s);
    s = s.replace(/[^0-9.\-]/g, "");
    if (!s || s === "-" || s === ".") return null;
    var n = parseFloat(s);
    return isNaN(n) ? null : (neg ? -Math.abs(n) : n);
  }
  function looksEmail(s) { return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(s).trim()); }
  function looksPhone(s) { var d = String(s).replace(/\D/g, ""); return d.length >= 10 && d.length <= 11 && /^[\d\s().+\-x]+$/.test(String(s)); }
  function looksZip(s) { return /^\d{5}(-\d{4})?$/.test(String(s).trim()); }

  function coerce(v, f) {
    if (v instanceof Date) v = parseDate(v);
    if (isBlank(v)) return "";
    var t = f ? f.t : "text";
    if (t === "number" || t === "money") { var n = parseNum(v); return n === null ? "" : n; }
    if (t === "date") { var d = parseDate(v); return d === null ? String(v).trim() : d; }
    if (t === "select" && f.o) {
      var s = String(v).trim(), ns = norm(s);
      for (var i = 0; i < f.o.length; i++) if (norm(f.o[i]) === ns) return f.o[i];
      var digits = s.match(/^(\d{1,2})(st|nd|rd|th)?(\s*grade)?$/i);
      if (digits) for (var j = 0; j < f.o.length; j++) if (f.o[j] === digits[1]) return f.o[j];
      for (var k = 0; k < f.o.length; k++) if (ns && norm(f.o[k]).indexOf(ns) === 0) return f.o[k];
      if (/^(y|yes|true|1|done|complete)$/i.test(s) && f.o.indexOf("Yes") >= 0) return "Yes";
      if (/^(n|no|false|0)$/i.test(s) && f.o.indexOf("No") >= 0) return "No";
      return s;
    }
    return String(v).trim();
  }

  /* ---------- header detection and column profiling ---------- */

  function splitHeader(rows) {
    if (!rows.length) return { headers: [], body: [] };
    var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    rows = rows.map(function (r) { var x = r.slice(); while (x.length < width) x.push(""); return x; });
    var first = rows[0];
    var texty = first.filter(function (c) { return !isBlank(c) && parseNum(c) === null && parseDate(c) === null; }).length;
    var unique = new Set(first.map(norm)).size === first.length;
    var nonblank = first.filter(function (c) { return !isBlank(c); }).length;
    var hasHeader = rows.length === 1 ? texty === first.length : (texty >= Math.ceil(first.length * 0.6) && texty === nonblank && unique);
    // a first row that looks like a data row (a name, an email, a number) is not a header
    if (hasHeader && first.some(looksEmail)) hasHeader = false;
    if (!hasHeader) return { headers: first.map(function (_, i) { return "Column " + (i + 1); }), body: rows, guessed: true };
    var seen = {};
    var headers = first.map(function (h, i) {
      var name = isBlank(h) ? "Column " + (i + 1) : String(h).trim();
      if (seen[name]) { seen[name]++; name += " " + seen[name]; } else seen[name] = 1;
      return name;
    });
    return { headers: headers, body: rows.slice(1), guessed: false };
  }

  function profileColumn(vals) {
    var v = vals.filter(function (x) { return !isBlank(x); }).slice(0, 60);
    var n = v.length || 1, p = { n: v.length, num: 0, date: 0, email: 0, phone: 0, zip: 0, money: 0, uniq: new Set(v.map(norm)).size };
    v.forEach(function (x) {
      if (looksEmail(x)) p.email++;
      else if (looksPhone(x)) p.phone++;
      else if (looksZip(x)) p.zip++;
      else if (parseDate(x) !== null && !(typeof x === "number" && x < 20000)) p.date++;
      else if (parseNum(x) !== null) { p.num++; if (/[$]/.test(String(x))) p.money++; }
    });
    ["num", "date", "email", "phone", "zip", "money"].forEach(function (k) { p[k] = p[k] / n; });
    return p;
  }

  /* ---------- matching ---------- */

  function headerStrength(h, f) {
    var nh = norm(h);
    if (!nh) return 0;
    if (nh === norm(f.l) || nh === norm(f.k)) return 1;
    var syn = f.s || [], best = 0;
    for (var i = 0; i < syn.length; i++) {
      var ns = norm(syn[i]);
      if (nh === ns) best = Math.max(best, 0.9);
      else if ((" " + nh + " ").indexOf(" " + ns + " ") >= 0 || (" " + ns + " ").indexOf(" " + nh + " ") >= 0) best = Math.max(best, ns.length < 4 ? 0.35 : 0.6);
    }
    var ht = nh.split(" "), ft = norm(f.l).split(" ");
    var overlap = ht.filter(function (w) { return w.length > 2 && ft.indexOf(w) >= 0; }).length;
    if (overlap) best = Math.max(best, 0.45);
    return best;
  }

  function profileBoost(p, f) {
    if (!p.n) return 0;
    if (f.k === "email" && p.email > 0.6) return 0.5;
    if (f.k === "phone" && p.phone > 0.6) return 0.5;
    if (f.k === "zip" && p.zip > 0.6) return 0.4;
    if (f.t === "date" && p.date > 0.7) return 0.25;
    if ((f.t === "number" || f.t === "money") && (p.num > 0.7 || p.money > 0.5)) return 0.15;
    if ((f.t === "number" || f.t === "money" || f.t === "date") && p.num < 0.3 && p.date < 0.3) return -0.5;
    if (f.t === "text" && p.email > 0.6 && f.k !== "email") return -0.3;
    return 0;
  }

  var KEYWORDS = {
    students: ["student", "students", "roster", "member", "members", "recruit"],
    people: ["mentor", "mentors", "volunteer", "volunteers", "contact", "contacts", "people", "board", "alumni"],
    attendance: ["attendance", "sign in", "signin", "hours", "log", "checkin", "check in", "volunteer hours"],
    literacy: ["literacy", "reading", "books", "tutoring", "library"],
    events: ["event", "events", "outreach", "demo", "demos"],
    grants: ["grant", "grants", "sponsor", "sponsors", "funder", "funders", "donor", "donors", "donation"],
    finances: ["budget", "finance", "finances", "expense", "expenses", "income", "transactions", "ledger", "money"],
    receipts: ["receipt", "receipts", "reimbursement", "reimbursements", "refund", "refunds"],
    community: ["community", "reach", "families", "served", "outreach count"],
    plays: ["plays", "game", "leaderboard"]
  };

  /* Score every table for this header set. Returns sorted list [{table, score, mapping}] */
  function classify(headers, body, sourceName) {
    var profiles = headers.map(function (_, i) { return profileColumn(body.map(function (r) { return r[i]; })); });
    var nName = " " + norm(sourceName || "") + " ";
    var results = TW.TABLE_ORDER.filter(function (t) { return t !== "plays" || true; }).map(function (tname) {
      var sc = TW.SCHEMAS[tname], cand = [];
      headers.forEach(function (h, hi) {
        sc.fields.forEach(function (f) {
          var s = headerStrength(h, f);
          if (s > 0) { s += profileBoost(profiles[hi], f); if (s >= 0.3) cand.push({ hi: hi, f: f, s: s }); }
          else {
            var pb = profileBoost(profiles[hi], f);
            if (pb >= 0.4) cand.push({ hi: hi, f: f, s: pb });
          }
        });
      });
      cand.sort(function (a, b) { return b.s - a.s; });
      var usedH = {}, usedF = {}, mapping = [], total = 0, strong = 0, req = 0;
      cand.forEach(function (c) {
        if (usedH[c.hi] || usedF[c.f.k]) return;
        usedH[c.hi] = 1; usedF[c.f.k] = 1;
        mapping[c.hi] = c.f.k; total += c.s; if (c.s >= 0.5) strong++;
        if (c.f.req) req++;
      });
      // students: a single "name" column can be split into first and last
      var fullname = -1;
      if (tname === "students" && usedF.first_name && !usedF.last_name) {
        headers.forEach(function (h, hi) {
          if (mapping[hi] === "first_name" && /^(full )?name$|^student( name)?$/.test(norm(h))) { mapping[hi] = "__fullname"; usedF.first_name = 0; }
        });
      }
      if (tname === "students" && !usedF.first_name) {
        headers.forEach(function (h, hi) { if (!usedH[hi] && /^(full )?name$|^student( name)?$/.test(norm(h))) fullname = hi; });
        if (fullname >= 0) { mapping[fullname] = "__fullname"; usedH[fullname] = 1; total += 0.8; strong++; req++; }
      }
      var kw = KEYWORDS[tname].some(function (k) { return nName.indexOf(" " + k + " ") >= 0 || nName.indexOf(" " + k) >= 0; });
      if (kw) total += 1.0;
      if (!strong && !kw) total = 0;
      if (strong < 2 && !kw) total *= 0.5;
      if (!req) total *= 0.6;
      return { table: tname, score: total, strong: strong, mapping: mapping };
    });
    results.sort(function (a, b) { return b.score - a.score; });
    return results;
  }

  /* Decide what to do with one sheet. */
  function plan(sheet, fileName) {
    var sp = splitHeader(sheet.rows), headers = sp.headers, body = sp.body;
    var label = sheet.name || fileName || "Imported data";
    var ranked = classify(headers, body, label + " " + (fileName || ""));
    var top = ranked[0], second = ranked[1];
    var useTable = top && top.score >= 1.6 && top.strong >= 2 ? top.table : (top && top.score >= 1.0 && top.strong >= 1 && (!second || top.score > second.score * 1.3) ? top.table : null);
    var out = { label: label, headers: headers, body: body, headerGuessed: sp.guessed, ranked: ranked.slice(0, 3), rankedAll: ranked, table: null, mapping: [], customName: snake(String(label).replace(/\.[a-z0-9]+$/i, "")), confidence: 0 };
    if (useTable) {
      var chosen = ranked.find(function (r) { return r.table === useTable; });
      out.table = useTable;
      out.mapping = headers.map(function (_, i) { return chosen.mapping[i] || "__extra"; });
      out.confidence = Math.min(1, chosen.score / Math.max(2.5, headers.length * 0.8));
    } else {
      out.mapping = headers.map(function () { return "__extra"; });
    }
    return out;
  }

  /* ---------- building records ---------- */

  function fieldOf(table, key) {
    var sc = TW.SCHEMAS[table]; if (!sc) return null;
    return sc.fields.find(function (f) { return f.k === key; }) || null;
  }

  function build(p, tableOverride, mappingOverride) {
    var table = tableOverride === undefined ? p.table : tableOverride;
    var mapping = mappingOverride || p.mapping;
    var records = [], blanks = 0;
    p.body.forEach(function (row) {
      if (row.every(isBlank)) { blanks++; return; }
      var rec = {};
      mapping.forEach(function (target, i) {
        var v = row[i];
        if (target === "__skip" || isBlank(v)) return;
        if (target === "__fullname") {
          var parts = String(v).trim().replace(/\s+/g, " ").split(" ");
          if (/,/.test(String(v))) { var ln = String(v).split(","); rec.last_name = ln[0].trim(); rec.first_name = (ln[1] || "").trim(); }
          else { rec.first_name = parts[0]; rec.last_name = parts.slice(1).join(" "); }
          return;
        }
        if (target === "__extra" || !table) {
          var key = snake(p.headers[i]);
          rec[key] = v instanceof Date ? parseDate(v) : (typeof v === "string" ? v.trim() : v);
          return;
        }
        rec[target] = coerce(v, fieldOf(table, target));
      });
      if (Object.keys(rec).length) records.push(rec);
    });
    return { records: records, blanks: blanks };
  }

  function dedupeKey(rec, table) {
    var keys = Object.keys(rec).filter(function (k) { return k[0] !== "_" && k !== "notes"; }).sort();
    return keys.map(function (k) { return k + "=" + norm(rec[k]); }).join("|");
  }

  TW.imp = { norm: norm, snake: snake, parseText: parseText, parseDelimited: parseDelimited, fromJSON: fromJSON, splitHeader: splitHeader, classify: classify, plan: plan, build: build, coerce: coerce, parseDate: parseDate, parseNum: parseNum, dedupeKey: dedupeKey, fieldOf: fieldOf };
})(typeof window !== "undefined" ? window : globalThis);

/* Terawatts check-in: students, mentors and community guests clock in/out. Talks to the Apps Script backend,
 * queues offline, and runs in a local demo mode when no backend URL is configured. */
(function () {
  "use strict";
  var API = (window.TW_CONFIG && window.TW_CONFIG.apiUrl) || "";
  var DEMO = !/^https:\/\/script\.google(usercontent)?\.com\//.test(API);
  var K = { prof: "tw_ci_profile", sess: "tw_ci_session", queue: "tw_ci_queue", kiosk: "tw_ci_kiosk", code: "tw_ci_code", dev: "tw_ci_device", demo: "tw_ci_demo" };

  var ACT = {
    student: ["Programming", "Electrical", "Mechanical", "CAD", "Business", "Outreach", "Literacy event", "Competition", "Other"],
    mentor: ["Mentoring", "Programming", "Electrical", "Mechanical", "Outreach", "Literacy event", "Competition", "Other"],
    volunteer: ["Mentoring", "Outreach", "Literacy event", "Food & logistics", "Competition", "Other"]
  };
  var HEARD = ["Event", "Library", "Friend", "School", "Social media", "Walked by"];
  var ROLE = { student: "Student", mentor: "Mentor", volunteer: "Volunteer" };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === "class") e.className = v; else if (k === "html") e.innerHTML = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
    });
    [].concat(kids == null ? [] : kids).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return null; }
  var device = ls(K.dev) || (function () { var d = Math.random().toString(36).slice(2, 12); ls(K.dev, d); return d; })();
  var stage = $("#stage"), info = { codeRequired: false };
  var timer = null, autoBack = null;

  /* ---------- small helpers ---------- */
  function fmtHMS(ms) { var s = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss; }
  function fmtDur(hours) { var m = Math.round(hours * 60), hh = Math.floor(m / 60), mm = m % 60; return hh ? hh + "h " + (mm < 10 ? "0" : "") + mm + "m" : mm + " min"; }
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function stopTimers() { if (timer) clearInterval(timer); timer = null; if (autoBack) clearTimeout(autoBack); autoBack = null; }
  function isKiosk() { return !!ls(K.kiosk); }

  /* ---------- status pill + offline queue ---------- */
  function pill() {
    var q = ls(K.queue) || [], p = $("#pill");
    if (q.length) { p.hidden = false; p.className = "pill"; p.textContent = q.length + " waiting to sync"; }
    else if (!navigator.onLine) { p.hidden = false; p.className = "pill"; p.textContent = "Offline"; }
    else { p.hidden = true; }
  }
  function enqueue(body) { var q = ls(K.queue) || []; q.push(body); ls(K.queue, q); pill(); }
  function flush() {
    var q = ls(K.queue) || []; if (!q.length || !navigator.onLine) return Promise.resolve();
    var body = q[0];
    return send(body, true).then(function (r) {
      if (r && r.netfail) return;
      q = ls(K.queue) || []; q.shift(); ls(K.queue, q); pill(); return flush();
    });
  }
  window.addEventListener("online", function () { pill(); flush(); });
  window.addEventListener("offline", pill);

  /* ---------- backend (or local demo) ---------- */
  function send(body, quiet) {
    if (DEMO) return Promise.resolve(demo(body));
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 20000);
    return fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: c.signal })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, netfail: true }; })
      .then(function (r) { clearTimeout(t); return r; });
  }
  function getInfo() {
    if (DEMO) return Promise.resolve({ ok: true, codeRequired: false });
    return fetch(API + (API.indexOf("?") >= 0 ? "&" : "?") + "action=info").then(function (r) { return r.json(); }).catch(function () { return null; });
  }
  /* demo store: keeps everything on this device so you can try the whole flow */
  function demo(b) {
    var d = ls(K.demo) || { open: {}, hours: {}, n: {} };
    var key = (b.name || "").toLowerCase() + "|" + b.kind, res;
    if (b.kind === "community") { res = { ok: true, op: "community", count: b.count || 1 }; }
    else if (b.op === "in") { if (d.open[key]) res = { ok: true, op: "in", already: true, since: d.open[key].at }; else { d.open[key] = { at: b.at || Date.now() }; res = { ok: true, op: "in", since: d.open[key].at }; } }
    else {
      var o = d.open[key]; if (!o) return { ok: false, error: "none", message: "I can't find an open session for that name. Check the spelling, or ask a mentor." };
      var hrs = Math.round(((b.at || Date.now()) - o.at) / 36000) / 100; delete d.open[key];
      d.hours[key] = Math.round(((d.hours[key] || 0) + hrs) * 100) / 100; d.n[key] = (d.n[key] || 0) + 1;
      res = { ok: true, op: "out", hours: hrs, totalHours: d.hours[key], sessions: d.n[key], teamWeek: Math.round(Object.keys(d.hours).reduce(function (a, k) { return a + d.hours[k]; }, 0) * 100) / 100 };
    }
    ls(K.demo, d); return res;
  }

  /* ---------- screens ---------- */
  function screen(node) { stopTimers(); stage.innerHTML = ""; stage.appendChild(node); var f = node.querySelector("input.t"); if (f && window.innerWidth > 700) f.focus(); window.scrollTo(0, 0); }

  var ICON = {
    student: '<svg viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5-10-5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/></svg>',
    mentor: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
    community: '<svg viewBox="0 0 24 24"><path d="M3 12l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>'
  };
  function roleBtn(kind, title, sub, icon) {
    return h("button", { class: "role", onclick: function () { start(kind); } }, [
      h("div", { class: "ic", html: ICON[icon] }), h("div", {}, [h("b", {}, title), h("span", {}, sub)]), h("div", { class: "go" }, "›")]);
  }

  function home() {
    var sess = ls(K.sess);
    if (sess) return active(sess);
    var prof = ls(K.prof);
    var node = h("section", { class: "card" }, [
      h("h1", {}, ["Welcome to ", h("em", {}, "Terawatts")]),
      h("p", { class: "lead" }, prof && !isKiosk() ? "Good to see you again, " + prof.name.split(" ")[0] + ". Who's checking in?" : "Tap what fits you. It takes about ten seconds."),
      h("div", { class: "roles" }, [
        roleBtn("student", "I'm a student", "Clock in to build, code or help out", "student"),
        roleBtn("mentor", "Mentor or volunteer", "Log your time on the team", "mentor"),
        roleBtn("community", "Community guest", "Visiting? Tell us you stopped by", "community")]),
      h("div", { class: "row", style: "margin-top:14px" }, [
        h("button", { class: "link", onclick: clockOutByName }, "Already here? Clock out"), null])]);
    screen(node);
  }

  var CODE_ERR = "";
  function field(label, input, hint) { return h("label", { class: "f" }, [h("span", {}, label), input, hint ? h("div", { class: "hint" }, hint) : null]); }
  function chipGroup(list, selected, onPick) {
    var wrap = h("div", { class: "chips", role: "group" });
    list.forEach(function (v) {
      var b = h("button", { type: "button", class: "chip", "aria-pressed": v === selected ? "true" : "false", onclick: function () { [].forEach.call(wrap.children, function (c) { c.setAttribute("aria-pressed", "false"); }); b.setAttribute("aria-pressed", "true"); onPick(v); } }, v);
      wrap.appendChild(b);
    });
    return wrap;
  }

  function start(kind) {
    if (kind === "community") return communityForm();
    var prof = (!isKiosk() && ls(K.prof)) || {}, act = prof.kind === kind ? prof.activity : "";
    var name = h("input", { class: "t", id: "nm", autocomplete: "name", placeholder: "First name + last initial (Maya R.)", maxlength: "30", value: prof.name || "" });
    var team = h("input", { class: "t", id: "tm", placeholder: "Team number or school", maxlength: "24", value: prof.team || (kind === "student" ? "6904" : "") });
    var code = h("input", { class: "t", id: "cd", placeholder: "Event code", maxlength: "20", inputmode: "text", autocapitalize: "off", value: ls(K.code) || "" });
    var hp = h("input", { class: "hp", tabindex: "-1", autocomplete: "off", name: "website", "aria-hidden": "true" });
    var err = h("p", { class: "err", id: "er" }, CODE_ERR); CODE_ERR = "";
    var chosen = act;
    var btn = h("button", { class: "btn", type: "submit" }, "Clock in");
    var form = h("form", { class: "card", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var nm = name.value.trim(); if (!nm) { err.textContent = "Please type your name."; name.focus(); return; }
      if (!chosen) { err.textContent = "Pick what you're working on."; return; }
      if (info.codeRequired && !code.value.trim()) { err.textContent = "Enter today's event code from the poster."; code.focus(); return; }
      err.textContent = ""; btn.disabled = true; btn.textContent = "Clocking in...";
      var body = { action: "check", kind: kind, op: "in", name: nm, team: team.value.trim(), activity: chosen, code: code.value.trim(), at: Date.now(), hp: hp.value, device: device };
      send(body).then(function (r) {
        if (r && r.netfail) { enqueue(body); r = { ok: true, since: body.at, offline: true }; }
        if (!r || !r.ok) { btn.disabled = false; btn.textContent = "Clock in"; err.textContent = (r && r.message) || "Something went wrong. Try again."; if (r && r.error === "code") { code.focus(); } return; }
        if (info.codeRequired) ls(K.code, code.value.trim());
        if (!isKiosk()) ls(K.prof, { name: nm, team: team.value.trim(), kind: kind, activity: chosen });
        var s = { kind: kind, name: nm, team: team.value.trim(), activity: chosen, at: r.since || body.at, offline: !!r.offline };
        ls(K.sess, s); burst(24); active(s, r.already);
      });
    } }, [
      h("button", { class: "back", type: "button", onclick: home }, "‹ Back"),
      h("h1", {}, kind === "student" ? "Let's get you clocked in" : "Thanks for showing up"),
      h("p", { class: "lead" }, "Your hours count toward the team's community service total."),
      field("Your name", name, "First name and last initial is plenty."),
      field("Team number or school", team),
      h("label", { class: "f" }, [h("span", {}, "What are you working on?"), chipGroup(ACT[kind], chosen, function (v) { chosen = v; })]),
      info.codeRequired ? field("Event code", code, "It's on the poster or ask a mentor.") : null,
      hp, err, btn]);
    screen(form);
  }

  function active(s, already) {
    var C = 2 * Math.PI * 90;
    var node = h("section", { class: "card session" }, [
      h("div", { class: "tag", style: "margin-bottom:14px;display:inline-block" }, [h("span", { class: "live" }), already ? "Welcome back, you're already clocked in" : "You're clocked in"]),
      h("div", { class: "ring" }, [
        h("div", { html: '<svg viewBox="0 0 200 200"><defs><linearGradient id="grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd75e"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs><circle class="trk" cx="100" cy="100" r="90"/><circle class="prg" id="prg" cx="100" cy="100" r="90" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"/></svg>' }),
        h("div", { class: "mid" }, [h("div", { class: "time", id: "tm" }, "00:00:00"), h("div", { class: "cap" }, "Time on the clock")])]),
      h("div", { class: "who" }, [h("span", { class: "tag" }, [h("b", {}, s.name)]), s.team ? h("span", { class: "tag" }, s.team) : null, h("span", { class: "tag" }, s.activity), h("span", { class: "tag" }, "Since " + clock(s.at))]),
      s.offline ? h("p", { class: "hint" }, "You're offline. This will sync when you're back online.") : null,
      h("button", { class: "btn out", id: "outb", onclick: function () { clockOut(s, this); } }, "Clock out"),
      h("p", { class: "hint", style: "margin-top:14px" }, "Leaving? Tap Clock out so your hours are saved. We also auto-close forgotten sessions at night.")]);
    screen(node);
    function tick() { var ms = Date.now() - s.at, t = $("#tm"), p = $("#prg"); if (!t) return; t.textContent = fmtHMS(ms); p.setAttribute("stroke-dashoffset", String(C * (1 - ((ms / 1000) % 3600) / 3600))); }
    tick(); timer = setInterval(tick, 1000);
  }

  function clockOut(s, btn) {
    if (btn) { btn.disabled = true; btn.textContent = "Saving your hours..."; }
    var body = { action: "check", kind: s.kind, op: "out", name: s.name, team: s.team, at: Date.now(), code: ls(K.code) || "", device: device };
    send(body).then(function (r) {
      if (r && r.netfail) { enqueue(body); var hrs = Math.round((body.at - s.at) / 36000) / 100; r = { ok: true, op: "out", hours: hrs, offline: true }; }
      if (!r || !r.ok) {
        if (r && r.error === "none") { ls(K.sess, null); }          // server has no open session: drop local state
        if (btn) { btn.disabled = false; btn.textContent = "Clock out"; }
        var p = h("p", { class: "err" }, (r && r.message) || "Something went wrong. Try again."); stage.firstChild.appendChild(p); return;
      }
      ls(K.sess, null); done(s, r);
    });
  }

  function clockOutByName() {
    var kind = "student", name = h("input", { class: "t", placeholder: "Your name, same as when you clocked in", maxlength: "30", value: (ls(K.prof) || {}).name || "" });
    var err = h("p", { class: "err" }), btn = h("button", { class: "btn out", type: "submit" }, "Clock out");
    var sel = h("select", { class: "t" }, [h("option", { value: "student" }, "Student"), h("option", { value: "mentor" }, "Mentor"), h("option", { value: "volunteer" }, "Volunteer")]);
    var form = h("form", { class: "card", onsubmit: function (e) {
      e.preventDefault(); if (!name.value.trim()) { err.textContent = "Type your name."; return; }
      btn.disabled = true; btn.textContent = "Saving...";
      var s = { kind: sel.value, name: name.value.trim(), team: "", activity: "", at: Date.now() };
      var body = { action: "check", kind: s.kind, op: "out", name: s.name, at: Date.now(), code: ls(K.code) || "", device: device };
      send(body).then(function (r) {
        if (!r || r.netfail) { btn.disabled = false; btn.textContent = "Clock out"; err.textContent = "Can't reach the team sheet. Check your connection and try again."; return; }
        if (!r.ok) { btn.disabled = false; btn.textContent = "Clock out"; err.textContent = r.message || "Try again."; return; }
        ls(K.sess, null); done(s, r);
      });
    } }, [h("button", { class: "back", type: "button", onclick: home }, "‹ Back"), h("h1", {}, "Clock out"), h("p", { class: "lead" }, "Type your name and we'll close out your session."), field("I am a", sel), field("Your name", name), err, btn]);
    screen(form);
  }

  function done(s, r) {
    var node = h("section", { class: "card done" }, [
      h("div", { html: '<svg class="check" viewBox="0 0 100 100"><circle cx="50" cy="50" r="41"/><path d="M32 52l13 13 24-28"/></svg>' }),
      h("h1", {}, "Nice work" + (s.name ? ", " + s.name.split(" ")[0] : "")),
      h("p", { class: "lead", style: "margin-bottom:0" }, r.offline ? "Saved on this device. It will sync when you're online." : "Your time is saved."),
      h("div", { class: "big", id: "bigH" }, fmtDur(r.hours || 0)),
      r.flagged ? h("p", { class: "hint" }, "That was a long one. A mentor will double-check it.") : null,
      r.totalHours != null ? h("div", { class: "stats" }, [
        h("div", { class: "stat" }, [h("b", {}, r.totalHours + " h"), h("span", {}, "Your season total")]),
        h("div", { class: "stat" }, [h("b", {}, String(r.sessions)), h("span", {}, "Sessions logged")]),
        h("div", { class: "stat", style: "grid-column:1/-1" }, [h("b", {}, r.teamWeek + " h"), h("span", {}, "Student hours this week, all together")])]) : null,
      h("button", { class: "btn ghost", onclick: home }, "Done")]);
    screen(node); burst(r.hours > 0 ? 160 : 40);
    autoBack = setTimeout(home, isKiosk() ? 9000 : 25000);
  }

  function communityForm() {
    var count = 1, group = "solo", heard = "", activity = "";
    var out = h("output", {}, "1");
    var err = h("p", { class: "err" }), btn = h("button", { class: "btn", type: "submit" }, "Check in");
    var zip = h("input", { class: "t", inputmode: "numeric", maxlength: "5", placeholder: "ZIP code (optional)" });
    var act = h("input", { class: "t", maxlength: "60", placeholder: "Event name (optional)" });
    var code = h("input", { class: "t", placeholder: "Event code", maxlength: "20", value: ls(K.code) || "" });
    var hp = h("input", { class: "hp", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
    function step(d) { count = Math.max(1, Math.min(60, count + d)); out.textContent = String(count); }
    var form = h("form", { class: "card", novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (info.codeRequired && !code.value.trim()) { err.textContent = "Enter the event code from the poster."; code.focus(); return; }
      btn.disabled = true; btn.textContent = "Checking in...";
      var body = { action: "check", kind: "community", group: group, count: count, zip: zip.value.trim(), heard: heard, activity: act.value.trim(), code: code.value.trim(), at: Date.now(), hp: hp.value, device: device };
      send(body).then(function (r) {
        if (r && r.netfail) { enqueue(body); r = { ok: true }; }
        if (!r || !r.ok) { btn.disabled = false; btn.textContent = "Check in"; err.textContent = (r && r.message) || "Something went wrong. Try again."; return; }
        if (info.codeRequired) ls(K.code, code.value.trim());
        var n = h("section", { class: "card done" }, [
          h("div", { html: '<svg class="check" viewBox="0 0 100 100"><circle cx="50" cy="50" r="41"/><path d="M32 52l13 13 24-28"/></svg>' }),
          h("h1", {}, "Welcome, glad you're here"), h("p", { class: "lead" }, count > 1 ? "You're counted, all " + count + " of you." : "You're counted."),
          h("p", { class: "hint" }, "Ask any student about the robot. They love explaining it."),
          h("button", { class: "btn ghost", onclick: home }, "Done")]);
        screen(n); burst(90); autoBack = setTimeout(home, 8000);
      });
    } }, [
      h("button", { class: "back", type: "button", onclick: home }, "‹ Back"),
      h("h1", {}, "Glad you stopped by"), h("p", { class: "lead" }, "No names needed. We just count who comes, which helps us with our community grants."),
      h("div", { class: "chips", style: "margin-bottom:18px" }, ["Just me", "A family or group"].map(function (t, i) {
        var b = h("button", { type: "button", class: "chip", "aria-pressed": i === 0 ? "true" : "false", onclick: function () { group = i ? "family" : "solo"; [].forEach.call(b.parentNode.children, function (c) { c.setAttribute("aria-pressed", "false"); }); b.setAttribute("aria-pressed", "true"); } }, t); return b; })),
      h("label", { class: "f" }, [h("span", {}, "How many people?"), h("div", { class: "stepper" }, [h("button", { type: "button", "aria-label": "One fewer", onclick: function () { step(-1); } }, "−"), out, h("button", { type: "button", "aria-label": "One more", onclick: function () { step(1); } }, "+")])]),
      h("label", { class: "f" }, [h("span", {}, "How did you hear about us?"), chipGroup(HEARD, "", function (v) { heard = v; })]),
      field("Event", act), field("ZIP", zip), info.codeRequired ? field("Event code", code, "It's on the poster.") : null, hp, err, btn]);
    screen(form);
  }

  /* ---------- confetti ---------- */
  var fx = $("#fx"), fctx = fx.getContext("2d"), bits = [], raf = 0;
  function sizeFx() { fx.width = innerWidth * (devicePixelRatio > 1 ? 1.5 : 1); fx.height = innerHeight * (devicePixelRatio > 1 ? 1.5 : 1); }
  window.addEventListener("resize", sizeFx); sizeFx();
  function burst(n) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var W = fx.width, H = fx.height, cols = ["#ffc933", "#38bdf8", "#34d399", "#ffffff", "#fb7185", "#2563eb"];
    for (var i = 0; i < n; i++) bits.push({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .45, vx: (Math.random() - .5) * 16 * (W / 900), vy: -Math.random() * 18 - 4, g: .5, r: 3 + Math.random() * 5, c: cols[i % cols.length], rot: Math.random() * 6, vr: (Math.random() - .5) * .4, life: 90 + Math.random() * 60 });
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function loop() {
    fctx.clearRect(0, 0, fx.width, fx.height);
    bits = bits.filter(function (b) { return b.life > 0 && b.y < fx.height + 20; });
    bits.forEach(function (b) { b.x += b.vx; b.y += b.vy; b.vy += b.g; b.vx *= .99; b.rot += b.vr; b.life--; fctx.save(); fctx.translate(b.x, b.y); fctx.rotate(b.rot); fctx.globalAlpha = Math.min(1, b.life / 30); fctx.fillStyle = b.c; fctx.fillRect(-b.r, -b.r / 2, b.r * 2, b.r); fctx.restore(); });
    raf = bits.length ? requestAnimationFrame(loop) : 0;
  }

  /* ---------- boot ---------- */
  var kio = $("#kiosk"); kio.checked = isKiosk() || /[?&]kiosk=1/.test(location.search);
  if (kio.checked) ls(K.kiosk, 1);
  kio.addEventListener("change", function () { ls(K.kiosk, kio.checked ? 1 : null); if (kio.checked) ls(K.prof, null); });
  if (DEMO) $("#demo").hidden = false;
  pill(); home();
  getInfo().then(function (i) { if (i && i.ok) { info = i; } });
  flush();
  window.__ci = { send: send, home: home };   // test hook
})();

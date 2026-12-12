/* Terawatts Hub tracker: dashboard, grant reports, settings and sample data. */
(function (root) {
  var TW = root.TW, UI = TW.ui, h = UI.h, money = UI.money, num = UI.num;
  var PALETTE = ["#ffc933", "#38bdf8", "#34d399", "#f472b6", "#a78bfa", "#fb923c", "#94a3b8", "#f87171"];
  var charts = [];

  function norm(s) { return TW.imp.norm(s); }
  function sum(rows, k) { return rows.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); }
  function monthKey(d) { return String(d || "").slice(0, 7); }
  function lastMonths(n) {
    var out = [], d = new Date(); d.setDate(1);
    for (var i = n - 1; i >= 0; i--) { var x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2)); }
    return out;
  }
  function monthLabel(k) { var p = k.split("-"); return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+p[1] - 1] + " " + p[0].slice(2); }
  function studentNameSet() { var s = {}; TW.store.rows("students").forEach(function (r) { s[norm(UI.fullName(r))] = 1; }); return s; }
  function isStudentRow(r, names) { var t = String(r.person_type || "").toLowerCase(); if (t) return t === "student"; return !!names[norm(r.person)]; }

  function chartOpts(extra) {
    return Object.assign({ responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: "#8fa0c0", boxWidth: 12 } } }, scales: { x: { ticks: { color: "#8fa0c0" }, grid: { color: "#1a2742" } }, y: { ticks: { color: "#8fa0c0" }, grid: { color: "#1a2742" }, beginAtZero: true } } }, extra || {});
  }
  function mkChart(parent, title, cfg) {
    var box = h("div", { class: "panel" }, [h("h3", {}, title), h("div", { class: "chartbox" }, h("canvas"))]);
    parent.appendChild(box);
    if (!root.Chart) { box.appendChild(h("p", { class: "note" }, "Charts library did not load.")); return; }
    charts.push(new root.Chart(box.querySelector("canvas"), cfg));
  }
  function noScales(o) { delete o.scales; return o; }

  /* ---------- dashboard ---------- */
  UI.routes.dashboard = function (view) {
    UI.setTitle("Dashboard", TW.cfg.get().teamName);
    charts.forEach(function (c) { c.destroy(); }); charts = [];
    var total = TW.store.names().reduce(function (a, n) { return a + TW.store.count(n); }, 0);
    if (!total) {
      view.appendChild(h("div", { class: "panel", style: "max-width:720px" }, [
        h("h3", {}, "Start here"),
        h("p", {}, "Nothing is tracked yet. The fastest way in is to drop a spreadsheet on the Import page. It figures out what the data is and files it for you."),
        h("div", { class: "bar" }, [
          h("a", { class: "btn pri", href: "#import" }, "Import a file or paste data"),
          h("button", { class: "btn", onclick: function () { loadSample(); UI.refresh(); UI.toast("Sample data loaded. Remove it any time in Settings."); } }, "Load sample data to explore"),
          h("a", { class: "btn", href: "#settings" }, "Connect Google Sheet")]),
        h("p", { class: "note" }, "Data stays in this browser until you connect a Google Sheet in Settings. Nothing student-related is stored in the public GitHub repo.")]));
      return;
    }
    var names = studentNameSet();
    var students = TW.store.rows("students"), people = TW.store.rows("people"), att = TW.store.rows("attendance"),
      lit = TW.store.rows("literacy"), ev = TW.store.rows("events"), gr = TW.store.rows("grants"), fin = TW.store.rows("finances"), plays = TW.store.rows("plays");
    var activeStudents = students.filter(function (s) { return !s.status || s.status === "Active"; });
    var stuHours = sum(att.filter(function (r) { return isStudentRow(r, names); }), "hours");
    var adultHours = sum(att.filter(function (r) { return !isStudentRow(r, names); }), "hours");
    var awarded = gr.filter(function (g) { return /awarded|reporting|closed/i.test(g.status || ""); }).reduce(function (a, g) { return a + (Number(g.awarded) || 0); }, 0);
    var expenses = sum(fin.filter(function (f) { return f.type === "Expense"; }), "amount");
    var income = sum(fin.filter(function (f) { return f.type === "Income"; }), "amount");
    var uniquePlayers = {}; plays.forEach(function (p) { uniquePlayers[norm(p.name) + "|" + norm(p.team)] = 1; });

    function kpi(v, l, d, hi) { return h("div", { class: "kpi" + (hi ? " hi" : "") }, [h("div", { class: "v" }, v), h("div", { class: "l" }, l), d ? h("div", { class: "d" }, d) : null]); }
    view.appendChild(h("div", { class: "grid kpis" }, [
      kpi(num(activeStudents.length), "Active students", students.length + " on the roster", 1),
      kpi(num(people.filter(function (p) { return !p.status || p.status !== "Inactive"; }).length), "Mentors & volunteers"),
      kpi(num(stuHours), "Student hours", "all time"),
      kpi(num(adultHours), "Mentor & volunteer hours", "all time"),
      kpi(num(sum(lit, "students_served")), "Literacy students served", lit.length + " sessions", 1),
      kpi(num(sum(lit, "books_distributed")), "Books given out"),
      kpi(num(ev.length), "Events & outreach", num(sum(ev, "students_reached")) + " students reached"),
      kpi(money(awarded), "Grants awarded", gr.length + " funders tracked", 1),
      kpi(money(expenses), "Spent", income ? money(income) + " income logged" : null),
      kpi(num(sum(TW.store.rows("community").filter(function (c) { return /famil|community|children/i.test(c.kind || ""); }), "count")), "Community members reached", TW.store.count("community") + " activities logged"),
      kpi(money(sum(TW.store.rows("receipts").filter(function (r) { return r.status !== "Reimbursed" && r.status !== "Denied"; }), "amount")), "Owed in reimbursements", '<a href="#receipts">open receipts</a>'.replace(/<[^>]+>/g, ""))
    ]));

    var cg = h("div", { class: "grid charts" }); view.appendChild(cg);
    var months = lastMonths(12);
    var sh = months.map(function (m) { return sum(att.filter(function (r) { return monthKey(r.date) === m && isStudentRow(r, names); }), "hours"); });
    var ah = months.map(function (m) { return sum(att.filter(function (r) { return monthKey(r.date) === m && !isStudentRow(r, names); }), "hours"); });
    mkChart(cg, "Hours by month", { type: "bar", data: { labels: months.map(monthLabel), datasets: [{ label: "Students", data: sh, backgroundColor: PALETTE[0] }, { label: "Mentors & volunteers", data: ah, backgroundColor: PALETTE[1] }] }, options: chartOpts({ scales: { x: { stacked: true, ticks: { color: "#8fa0c0" }, grid: { color: "#1a2742" } }, y: { stacked: true, beginAtZero: true, ticks: { color: "#8fa0c0" }, grid: { color: "#1a2742" } } } }) });

    function countBy(rows, k, fallback) { var m = {}; rows.forEach(function (r) { var v = r[k] || fallback; m[v] = (m[v] || 0) + 1; }); return Object.keys(m).map(function (x) { return [x, m[x]]; }).sort(function (a, b) { return b[1] - a[1]; }); }
    var sub = countBy(activeStudents, "subteam", "Not assigned");
    if (sub.length) mkChart(cg, "Active students by subteam", { type: "doughnut", data: { labels: sub.map(function (x) { return x[0]; }), datasets: [{ data: sub.map(function (x) { return x[1]; }), backgroundColor: PALETTE, borderColor: "#111b2f" }] }, options: noScales(chartOpts({ plugins: { legend: { position: "right", labels: { color: "#8fa0c0", boxWidth: 12 } } } })) });
    var sch = countBy(students, "school", "Unknown").slice(0, 8);
    if (sch.length) mkChart(cg, "Students by school", { type: "bar", data: { labels: sch.map(function (x) { return x[0]; }), datasets: [{ label: "Students", data: sch.map(function (x) { return x[1]; }), backgroundColor: PALETTE[2] }] }, options: chartOpts({ indexAxis: "y", plugins: { legend: { display: false } } }) });

    var stat = {}; gr.forEach(function (g) { var s = g.status || "Idea"; stat[s] = (stat[s] || 0) + (Number(g.awarded) || Number(g.requested) || 0); });
    var order = ["Idea", "Drafting", "Submitted", "Awarded", "Reporting", "Closed", "Declined"].filter(function (s) { return stat[s] !== undefined; });
    if (order.length) mkChart(cg, "Grant dollars by status", { type: "bar", data: { labels: order, datasets: [{ label: "$", data: order.map(function (s) { return stat[s]; }), backgroundColor: PALETTE[3] }] }, options: chartOpts({ plugins: { legend: { display: false } } }) });

    if (lit.length) mkChart(cg, "Literacy: students served and books given", { type: "bar", data: { labels: months.map(monthLabel), datasets: [{ label: "Students served", data: months.map(function (m) { return sum(lit.filter(function (r) { return monthKey(r.date) === m; }), "students_served"); }), backgroundColor: PALETTE[1] }, { label: "Books given", data: months.map(function (m) { return sum(lit.filter(function (r) { return monthKey(r.date) === m; }), "books_distributed"); }), backgroundColor: PALETTE[0] }] }, options: chartOpts() });

    if (plays.length) {
      var days = [], d = new Date();
      for (var i = 29; i >= 0; i--) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i); days.push(x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2)); }
      mkChart(cg, "Game plays, last 30 days", { type: "line", data: { labels: days.map(function (x) { return x.slice(5); }), datasets: [{ label: "Plays", data: days.map(function (x) { return plays.filter(function (p) { return String(p.when).slice(0, 10) === x; }).length; }), borderColor: PALETTE[0], backgroundColor: "#ffc93322", fill: true, tension: .3 }] }, options: chartOpts({ plugins: { legend: { display: false } } }) });
      var byTeam = countBy(plays, "team", "No team").slice(0, 8);
      mkChart(cg, "Game plays by team / school", { type: "bar", data: { labels: byTeam.map(function (x) { return x[0]; }), datasets: [{ label: "Plays", data: byTeam.map(function (x) { return x[1]; }), backgroundColor: PALETTE[4] }] }, options: chartOpts({ plugins: { legend: { display: false } } }) });
    }

    // attention lists
    var now = new Date(), horizon = new Date(now.getTime() + 45 * 86400000), todayS = UI.today();
    var due = [];
    gr.forEach(function (g) {
      [["deadline", "Application due"], ["report_due", "Report due"]].forEach(function (p) {
        var d2 = g[p[0]]; if (d2 && d2 >= todayS && new Date(d2) <= horizon) due.push({ d: d2, t: p[1] + ": " + (g.funder || "?") + (g.program ? " (" + g.program + ")" : "") });
      });
    });
    due.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var missing = students.filter(function (s) { return (!s.status || s.status === "Active" || s.status === "Recruit") && s.forms_done && s.forms_done !== "Yes"; });
    view.appendChild(h("div", { class: "two", style: "margin-top:14px" }, [
      h("div", { class: "panel" }, [h("h3", {}, "Coming up (next 45 days)"), due.length ? h("ul", { class: "list" }, due.slice(0, 8).map(function (x) { return h("li", {}, [x.t, h("span", { class: "when" }, x.d)]); })) : h("p", { class: "note" }, "No grant deadlines or reports due soon.")]),
      h("div", { class: "panel" }, [h("h3", {}, "Forms not complete"), missing.length ? h("ul", { class: "list" }, missing.slice(0, 8).map(function (s) { return h("li", {}, [UI.fullName(s), h("span", { class: "when" }, s.forms_done)]); })) : h("p", { class: "note" }, "Everyone with a status on file has forms marked complete, or no forms data yet.")])
    ]));
  };

  /* ---------- grant reports ---------- */
  function inRange(d, a, b) { return d && d >= a && d <= b; }
  UI.routes.reports = function (view) {
    UI.setTitle("Grant Reports", "Pick dates, get the numbers funders ask for");
    var y = new Date(), to = UI.today(), from = (y.getFullYear() - 1) + "-" + ("0" + (y.getMonth() + 1)).slice(-2) + "-" + ("0" + y.getDate()).slice(-2);
    var fi = h("input", { type: "date", class: "inp auto", value: from }), ti = h("input", { type: "date", class: "inp auto", value: to });
    var out = h("div");
    view.appendChild(h("div", { class: "bar no-print" }, ["From ", fi, " to ", ti, h("button", { class: "btn pri", onclick: run }, "Build report")]));
    view.appendChild(out);

    function run() {
      var a = fi.value, b = ti.value, names = studentNameSet();
      var att = TW.store.rows("attendance").filter(function (r) { return inRange(r.date, a, b); });
      var stuAtt = att.filter(function (r) { return isStudentRow(r, names); }), adAtt = att.filter(function (r) { return !isStudentRow(r, names); });
      var uniq = function (rows) { var s = {}; rows.forEach(function (r) { s[norm(r.person)] = 1; }); return Object.keys(s).length; };
      var lit = TW.store.rows("literacy").filter(function (r) { return inRange(r.date, a, b); });
      var ev = TW.store.rows("events").filter(function (r) { return inRange(r.date, a, b); });
      var fin = TW.store.rows("finances").filter(function (r) { return inRange(r.date, a, b); });
      var plays = TW.store.rows("plays").filter(function (r) { return inRange(String(r.when).slice(0, 10), a, b); });
      var pu = {}; plays.forEach(function (p) { pu[norm(p.name) + "|" + norm(p.team)] = 1; });
      var both = lit.filter(function (r) { return r.pre_score !== "" && r.post_score !== "" && r.pre_score !== undefined && r.post_score !== undefined; });
      var gain = both.length ? (sum(both, "post_score") - sum(both, "pre_score")) / both.length : null;
      var exp = fin.filter(function (r) { return r.type === "Expense"; }), inc = fin.filter(function (r) { return r.type === "Income"; });
      var byCat = {}; exp.forEach(function (r) { var c = r.category || "Other"; byCat[c] = (byCat[c] || 0) + (Number(r.amount) || 0); });
      var gr = TW.store.rows("grants");
      var awarded = gr.filter(function (g) { return /awarded|reporting|closed/i.test(g.status || ""); });

      var L = [];
      L.push(TW.cfg.get().teamName + " impact summary, " + a + " to " + b);
      L.push("");
      L.push("PEOPLE");
      L.push("- Students participating: " + uniq(stuAtt) + " (" + num(sum(stuAtt, "hours")) + " hours)");
      L.push("- Mentors and volunteers: " + uniq(adAtt) + " (" + num(sum(adAtt, "hours")) + " hours)");
      L.push("- Students on roster: " + TW.store.count("students"));
      L.push("");
      L.push("LITERACY PROGRAMS");
      L.push("- Sessions held: " + lit.length);
      L.push("- Students served (session attendance): " + num(sum(lit, "students_served")));
      L.push("- Books distributed: " + num(sum(lit, "books_distributed")));
      L.push("- Program hours: " + num(sum(lit, "hours")));
      if (gain !== null) L.push("- Average score change (post minus pre, " + both.length + " sessions with both): " + (gain >= 0 ? "+" : "") + gain.toFixed(1));
      L.push("");
      L.push("COMMUNITY EVENTS AND OUTREACH");
      L.push("- Events: " + ev.length + ", total attendees " + num(sum(ev, "attendees")) + ", students reached " + num(sum(ev, "students_reached")));
      var cm = TW.store.rows("community").filter(function (r) { return inRange(r.date, a, b); });
      if (cm.length) { L.push(""); L.push("COMMUNITY REACH"); L.push("- Activities: " + cm.length + ", total people/items counted: " + sum(cm, "count")); }
      L.push("");
      L.push("FUNDING");
      L.push("- Income logged: " + money(sum(inc, "amount")) + "; expenses logged: " + money(sum(exp, "amount")));
      Object.keys(byCat).sort().forEach(function (c) { L.push("   " + c + ": " + money(byCat[c])); });
      L.push("- Grants awarded (all time): " + money(sum(awarded, "awarded")) + " across " + awarded.length + " funders");
      var txt = L.join("\n");

      out.innerHTML = "";
      function kpi(v, l) { return h("div", { class: "kpi" }, [h("div", { class: "v" }, v), h("div", { class: "l" }, l)]); }
      out.appendChild(h("div", { class: "grid kpis" }, [kpi(num(uniq(stuAtt)), "Students participating"), kpi(num(sum(stuAtt, "hours")), "Student hours"), kpi(num(sum(adAtt, "hours")), "Mentor & volunteer hours"),
        kpi(num(sum(lit, "students_served")), "Literacy students served"), kpi(num(sum(lit, "books_distributed")), "Books given out"), kpi(num(sum(ev, "students_reached")), "Students reached at events"), kpi(money(sum(exp, "amount")), "Expenses"), kpi(num(plays.length), "Game plays")]));
      out.appendChild(h("pre", { class: "sum" }, txt));
      out.appendChild(h("div", { class: "bar no-print" }, [
        h("button", { class: "btn pri", onclick: function () { navigator.clipboard.writeText(txt).then(function () { UI.toast("Copied. Paste it into your grant report."); }, function () { UI.toast("Copy failed. Select the text and copy it."); }); } }, "Copy summary"),
        h("button", { class: "btn", onclick: function () { UI.download("impact-summary-" + a + "-to-" + b + ".txt", txt); } }, "Download .txt"),
        h("button", { class: "btn", onclick: function () { window.print(); } }, "Print / save PDF")]));
      out.appendChild(h("p", { class: "note" }, "Numbers come only from what is logged here. Missing attendance means missing hours. Check the tables if a number looks low."));
    }
    run();
  };

  /* ---------- sample data ---------- */
  function loadSample() {
    var first = ["Maya", "Jordan", "Luis", "Aaliyah", "Diego", "Sofia", "Marcus", "Isabella", "Andre", "Camila", "Elijah", "Valeria", "Jamal", "Ximena", "Noah", "Daniela", "Terrence", "Alma", "Kevin", "Brianna", "Mateo", "Imani", "Oscar", "Priya", "Tyler", "Yesenia", "Darius", "Ruby"];
    var last = ["Ortiz", "Washington", "Hernandez", "Brooks", "Ramirez", "Nguyen", "Carter", "Lopez", "Jackson", "Flores", "Reyes", "Foster", "Mendoza", "Hill", "Cruz", "Bell", "Gomez", "Price", "Castillo", "Reed"];
    var schools = ["Verbum Dei Jesuit HS", "Animo Pat Brown HS", "Jordan HS", "King/Drew Magnet HS"];
    var subteams = ["Mechanical", "Electrical", "Programming", "CAD", "Business", "Social Media", "Outreach", "Strategy & Scouting", "Safety"];
    var seed = 7; function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }
    function dstr(offset) { var d = new Date(); d.setDate(d.getDate() + offset); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function tag(a) { a.forEach(function (r) { r._sample = 1; }); return a; }

    var stu = first.map(function (f, i) { return { first_name: f, last_name: pick(last), grade: String(9 + (i % 4)), school: schools[i % 4], zip: pick(["90002", "90059", "90001", "90061", "90003"]), subteam: pick(subteams), status: i < 24 ? "Active" : "Recruit", joined: dstr(-(30 + Math.floor(rnd() * 300))), forms_done: rnd() > .2 ? "Yes" : pick(["No", "Partial"]) }; });
    TW.store.bulkAdd("students", tag(stu));
    var ppl = [["Sample Mentor A", "Mentor", "Sample Aerospace Co"], ["Sample Mentor B", "Mentor", "Sample Lab"], ["Sample Alum C", "Alumni mentor", "University"], ["Sample Alum D", "Alumni mentor", "University"], ["Sample Parent E", "Parent", ""], ["Sample Volunteer F", "Volunteer", "Sample Nonprofit"]];
    TW.store.bulkAdd("people", tag(ppl.map(function (p) { return { name: p[0], role: p[1], organization: p[2], email: p[0].toLowerCase().replace(/ /g, ".") + "@example.org", status: "Active" }; })));

    var att = [];
    for (var w = 14; w >= 0; w--) {
      var date = dstr(-w * 7 - (new Date().getDay() + 2) % 7);
      stu.forEach(function (s) { if (s.status === "Active" && rnd() < .72) att.push({ date: date, person_type: "Student", person: s.first_name + " " + s.last_name, activity: "Meeting", hours: pick([2, 2.5, 3]) }); });
      ppl.forEach(function (p) { if (rnd() < .65) att.push({ date: date, person_type: "Mentor", person: p[0], activity: "Meeting", hours: pick([2, 2.5, 3]) }); });
    }
    TW.store.bulkAdd("attendance", tag(att));

    var lit = [];
    for (var i = 0; i < 9; i++) { var served = 12 + Math.floor(rnd() * 25); lit.push({ date: dstr(-i * 14 - 3), site: pick(["Sample Library", "Sample Elementary", "Sample Rec Center"]), program: "Reading buddies", students_served: served, volunteers: 3 + Math.floor(rnd() * 5), books_distributed: served + Math.floor(rnd() * 10), hours: 1.5, grade_level: pick(["K-2", "3-5"]), pre_score: 40 + Math.floor(rnd() * 15), post_score: 50 + Math.floor(rnd() * 25) }); }
    TW.store.bulkAdd("literacy", tag(lit));
    TW.store.bulkAdd("events", tag([
      { date: dstr(-60), name: "Sample school robot demo", type: "Demo", location: "Sample High School", attendees: 120, students_reached: 110, volunteers: 8 },
      { date: dstr(-35), name: "Sample recruiting night", type: "Recruiting", location: "Sample Library", attendees: 45, students_reached: 30, volunteers: 6 },
      { date: dstr(-14), name: "Sample community fair", type: "Community", location: "Sample Park", attendees: 300, students_reached: 140, volunteers: 10 }]));
    TW.store.bulkAdd("grants", tag([
      { funder: "Sample Foundation A", program: "Youth literacy", requested: 8000, awarded: 5000, status: "Awarded", deadline: dstr(-80), report_due: dstr(20) },
      { funder: "Sample Aerospace Co", program: "STEM sponsorship", requested: 6000, awarded: 6000, status: "Reporting", report_due: dstr(40) },
      { funder: "Sample Corp B", program: "Community grant", requested: 3000, awarded: "", status: "Submitted", deadline: dstr(-5) },
      { funder: "Sample Fund C", program: "Equipment", requested: 10000, awarded: "", status: "Drafting", deadline: dstr(25) }]));
    TW.store.bulkAdd("finances", tag([
      { date: dstr(-70), type: "Income", category: "Grant income", amount: 5000, party: "Sample Foundation A" },
      { date: dstr(-50), type: "Expense", category: "Robot parts", amount: 612.4, party: "Sample Parts Vendor" },
      { date: dstr(-44), type: "Expense", category: "Food", amount: 148.2, party: "Sample Pizza" },
      { date: dstr(-20), type: "Expense", category: "Books & supplies", amount: 355, party: "Sample Book Co" }]));
    TW.store.bulkAdd("community", tag([
      { date: dstr(-30), activity: "Sample Library Night", kind: "Families served", count: 42, location: "Sample Library" },
      { date: dstr(-12), activity: "Sample Book Giveaway", kind: "Books given", count: 120, location: "Sample Park" },
      { date: dstr(-9), activity: "Sample Community Demo", kind: "Community members", count: 65, location: "Sample Rec Center" }]));
    TW.store.bulkAdd("receipts", tag([
      { date: dstr(-6), vendor: "Sample Hardware", amount: 45.1, category: "Robot parts", paid_by: "Sample Mentor", purpose: "Fasteners", status: "Submitted" },
      { date: dstr(-15), vendor: "Sample Pizza", amount: 88, category: "Food", paid_by: "Sample Parent", purpose: "Build night", status: "Reimbursed", method: "Zelle" }]));
  }
  UI.loadSample = loadSample;
  function removeSample() { TW.store.names().forEach(function (n) { TW.store.all(n).forEach(function (r) { if (r._sample && !r._deleted) { r._deleted = 1; r._updated = Date.now(); } }); }); TW.store.save(); }

  /* ---------- settings ---------- */
  UI.routes.settings = function (view) {
    UI.setTitle("Settings & Sync", "Connect the Google Sheet, back up, load or remove sample data");
    var cfg = TW.cfg.get();
    var url = h("input", { class: "inp", placeholder: "https://script.google.com/macros/s/.../exec", value: cfg.apiUrl }),
      key = h("input", { class: "inp", type: "password", placeholder: "Team key (set in the Apps Script)", value: cfg.teamKey }),
      team = h("input", { class: "inp", value: cfg.teamName });
    var msg = h("div", { class: "note", style: "margin-top:8px" });
    view.appendChild(h("div", { class: "panel", style: "max-width:760px" }, [
      h("h3", {}, "Google Sheet connection"),
      h("p", { class: "note" }, "Without this, everything works but stays on this device. With it, the whole team shares one Google Sheet. Step-by-step setup is in docs/SETUP.md in the repo. The URL and key are saved only in this browser, never in the public repo."),
      h("div", { class: "field" }, [h("label", {}, "Team name"), team]),
      h("div", { class: "field", style: "margin-top:10px" }, [h("label", {}, "Apps Script web app URL"), url]),
      h("div", { class: "field", style: "margin-top:10px" }, [h("label", {}, "Team key"), key]),
      h("div", { class: "bar", style: "margin-top:14px" }, [
        h("button", { class: "btn pri", onclick: function () { TW.cfg.set({ apiUrl: url.value.trim(), teamKey: key.value.trim(), teamName: team.value.trim() || "Terawatts 6904" }); msg.textContent = "Saved."; }, }, "Save"),
        h("button", { class: "btn", onclick: function () { TW.cfg.set({ apiUrl: url.value.trim(), teamKey: key.value.trim() }); msg.textContent = "Testing..."; TW.api.ping().then(function (r) { msg.textContent = r.ok ? "Connected to: " + (r.sheet || "sheet") : "Reached the script, but it said: " + (r.error || "not ok"); }).catch(function (e) { msg.textContent = "Could not reach it: " + e.message + ". Check the URL and that access is set to Anyone."; }); } }, "Test connection"),
        h("button", { class: "btn", onclick: function () { TW.cfg.set({ apiUrl: url.value.trim(), teamKey: key.value.trim() }); UI.sync(); } }, "Sync now")]),
      msg]));

    var imp = h("input", { type: "file", accept: ".json", style: "display:none" });
    imp.addEventListener("change", function () { var f = imp.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { try { if (!confirm("This replaces everything on this device with the backup. Continue?")) return; TW.store.importAll(r.result); UI.toast("Backup restored."); UI.refresh(); } catch (e) { UI.toast("Could not read that file: " + e.message, 5000); } }; r.readAsText(f); });
    view.appendChild(h("div", { class: "panel", style: "max-width:760px;margin-top:14px" }, [
      h("h3", {}, "Backup and sample data"),
      h("div", { class: "bar" }, [
        h("button", { class: "btn", onclick: function () { UI.download("terawatts-hub-backup-" + UI.today() + ".json", TW.store.exportAll(), "application/json"); } }, "Download full backup"),
        h("button", { class: "btn", onclick: function () { imp.click(); } }, "Restore from backup"), imp,
        h("button", { class: "btn", onclick: function () { loadSample(); UI.toast("Sample data loaded."); UI.refresh(); } }, "Load sample data"),
        h("button", { class: "btn", onclick: function () { removeSample(); UI.toast("Sample data removed."); UI.refresh(); } }, "Remove sample data"),
        h("button", { class: "btn danger", onclick: function () { if (confirm("Erase ALL data on this device? Download a backup first. This cannot be undone.")) { TW.store.wipe(); UI.refresh(); } } }, "Erase this device")]),
      h("p", { class: "note" }, "Privacy: keep student last names, contact info, and anything sensitive in the Google Sheet or on a secured device. Never commit exported data to the public GitHub repo.")]));
  };
})(window);

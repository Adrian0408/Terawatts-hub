// Run: node tests/importer.test.js
globalThis.window = undefined;
require("../shared/schema.js");
require("../tracker/importer.js");
const TW = globalThis.TW, I = TW.imp;
let fail = 0;
function check(name, cond, extra) { console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  -> " + JSON.stringify(extra))); if (!cond) fail++; }
function run(text, name) { const sheets = I.parseText(text, name); return sheets.map(s => I.plan(s, name)); }

// 1 students roster with full name
let p = run("Name,Grade,School,Email\nMaria Lopez,9th,Verbum Dei,ml@x.org\nJames Carter,11,Animo Pat Brown,jc@x.org\n", "Roster.csv")[0];
check("roster -> students", p.table === "students", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);
let b = I.build(p);
check("fullname split", b.records[0].first_name === "Maria" && b.records[0].last_name === "Lopez", b.records[0]);
check("grade 9th -> 9", b.records[0].grade === "9", b.records[0]);

// 2 volunteer hours log
p = run("Date,Volunteer,Hours,Activity\n12/04/2026,Aaron Stevenson,2.5,Workshop\n12/05/2026,Diana Mendoza,3,Meeting\n", "hours log.csv")[0];
check("hours -> attendance", p.table === "attendance", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);
b = I.build(p);
check("date iso", b.records[0].date === "2026-12-04", b.records[0]);
check("hours numeric", b.records[0].hours === 2.5, b.records[0]);

// 3 grants tab-separated
p = run("Funder\tAmount\tStatus\tDeadline\nLockheed Martin\t$5,000\tAwarded\t2026-11-01\nGene Haas Foundation\t$3,000\tSubmitted\t1/15/2027\n", "Grants tracker")[0];
check("grants", p.table === "grants", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);
b = I.build(p);
check("money parsed", b.records[0].awarded === 5000, b.records[0]);

// 4 finances
p = run("Date,Vendor,Category,Amount\n2026-11-20,Amazon,Robot parts,($45.10)\n2026-11-22,WCP,Robot parts,312.00\n", "expenses")[0];
check("expenses -> finances", p.table === "finances", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);

// 5 literacy
p = run("Date,Site,Students Served,Books Given,Hours\n2026-10-02,Verbum Dei Library,18,40,1.5\n", "Literacy Sessions")[0];
check("literacy", p.table === "literacy", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);

// 6 unknown data -> custom
p = run("Part,Bin,Qty,Shelf\nNEO motor,A3,6,2\nSDS MK4n module,B1,4,1\n", "inventory.csv")[0];
check("unknown -> custom table", p.table === null, [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);
b = I.build(p);
check("custom keys snake", Object.keys(b.records[0]).join() === "part,bin,qty,shelf", b.records[0]);

// 7 json array of objects
p = run(JSON.stringify([{ first_name: "Ana", last_name: "Ruiz", grade: "10", school: "Jordan" }]), "recruits.json")[0];
check("json students", p.table === "students", [p.table]);

// 8 no header, pasted names
p = run("Sofia Ramirez, 10, Jordan High\nLuis Ortega, 9, King Drew\n", "paste")[0];
check("headerless parsed", p.body.length === 2 && p.headerGuessed, [p.body.length, p.headerGuessed]);

// 9 key:value blocks
let s = I.parseText("Name: Dana Kim\nEmail: dk@x.org\nPhone: 310-555-0100\n\nName: Raj Patel\nEmail: rp@x.org\nPhone: 310-555-0101\n", "contacts");
p = I.plan(s[0], "contacts");
check("kv blocks -> people", p.table === "people", [p.table, p.ranked.map(r => r.table + ":" + r.score.toFixed(2))]);

// 10 quotes and commas
s = I.parseText('Name,Notes\n"Lopez, Maria","said ""hi"", left"\n', "x");
check("quoted csv", s[0].rows[1][0] === "Lopez, Maria" && s[0].rows[1][1] === 'said "hi", left', s[0].rows);

// 11 dedupe key stable
check("dedupe key", I.dedupeKey({ a: "X y", b: 2 }) === I.dedupeKey({ b: 2, a: "x  Y" }), 0);

// 12 hub backup json
s = I.parseText(JSON.stringify({ tables: { students: [{ _id: "1", first_name: "A", last_name: "B" }] }, custom: {} }), "backup.json");
check("backup parse", s.length === 1 && s[0].name === "students", s);

console.log(fail ? "\n" + fail + " FAILED" : "\nALL PASSED");
process.exit(fail ? 1 : 0);

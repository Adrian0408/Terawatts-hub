/**
 * Terawatts Hub backend (Google Apps Script) for the Google Sheet that holds all team data.
 *
 * ONE-TIME SETUP (see docs/SETUP.md):
 *   1. Open the Sheet > Extensions > Apps Script, paste this file, save.
 *   2. Run setup() once (approve permissions). It builds every tab, makes a team key,
 *      and installs a nightly auto-close for forgotten clock-outs. Open View > Logs for your keys.
 *   3. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 *
 * PUBLIC (no key):   info, leaderboard, logPlay, check (check-in / clock-in / clock-out / community)
 * PRIVATE (key):     ping, pull, push, sendReceipt
 * Keys live in Script Properties (TEAM_KEY, CHECKIN_CODE). They are never in the repo.
 */
var TZ = 'America/Los_Angeles';
var MAX_ROWS_PER_PUSH = 500;
var MAX_SESSION_HOURS = 12;

/* Every table in the Hub. Public check-ins write straight into attendance and community. */
var TABLES = {
  students:   ['_id', '_updated', 'first_name', 'last_name', 'grade', 'school', 'zip', 'subteam', 'status', 'joined', 'forms_done', 'notes'],
  people:     ['_id', '_updated', 'name', 'role', 'organization', 'email', 'phone', 'skills', 'status', 'joined', 'notes'],
  attendance: ['_id', '_updated', 'date', 'person_type', 'person', 'team', 'activity', 'hours', 'check_in', 'check_out', 'status', 'source', 'notes'],
  literacy:   ['_id', '_updated', 'date', 'site', 'program', 'students_served', 'volunteers', 'books_distributed', 'hours', 'grade_level', 'pre_score', 'post_score', 'notes'],
  events:     ['_id', '_updated', 'date', 'name', 'type', 'location', 'attendees', 'students_reached', 'volunteers', 'notes'],
  grants:     ['_id', '_updated', 'funder', 'program', 'requested', 'awarded', 'status', 'deadline', 'report_due', 'contact', 'notes'],
  finances:   ['_id', '_updated', 'date', 'type', 'category', 'amount', 'party', 'grant', 'description'],
  receipts:   ['_id', '_updated', 'date', 'vendor', 'amount', 'category', 'paid_by', 'contact_email', 'purpose', 'status', 'reimbursed_on', 'method', 'emailed_on'],
  community:  ['_id', '_updated', 'date', 'activity', 'kind', 'count', 'location', 'zip', 'partner', 'notes'],
  plays:      ['_id', '_updated', 'when', 'name', 'team', 'score', 'gears', 'distance', 'seconds', 'device']
};

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() {
  var id = props_().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function keyOk_(k) { var t = props_().getProperty('TEAM_KEY'); return !!t && t.length >= 8 && String(k || '') === t; }
function clean_(s, n) { return String(s == null ? '' : s).replace(/[<>&"'`\\=+@]/g, '').replace(/\s+/g, ' ').trim().substring(0, n); }
function nameClean_(s, n) { return String(s == null ? '' : s).replace(/[<>&"`\\=+@]/g, '').replace(/^[-'.\s]+/, '').replace(/\s+/g, ' ').trim().substring(0, n); }
function safeSheetName_(n) { return String(n || '').replace(/[^A-Za-z0-9_ ]/g, '').substring(0, 40); }
function esc_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function round2_(x) { return Math.round(x * 100) / 100; }
function toMs_(v) { if (v instanceof Date) return v.getTime(); var t = Date.parse(v); return isNaN(t) ? 0 : t; }

/* ============================ SETUP ============================ */

/** Run once. Safe to run again: it only adds what is missing. */
function setup() {
  var ss = ss_();
  try { ss.setSpreadsheetTimeZone(TZ); } catch (e) {}
  Object.keys(TABLES).forEach(function (n) { ensureSheet_(n, TABLES[n]); });
  var sh = ss.getSheetByName('Sheet1'); if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  var p = props_();
  if (!p.getProperty('TEAM_KEY')) p.setProperty('TEAM_KEY', Utilities.getUuid().replace(/-/g, '').substring(0, 16));
  if (!p.getProperty('CHECKIN_CODE')) p.setProperty('CHECKIN_CODE', String(Math.floor(1000 + Math.random() * 9000)));
  if (!p.getProperty('AUTO_HOURS')) p.setProperty('AUTO_HOURS', '2');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'autoClose_') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('autoClose_').timeBased().everyDays(1).atHour(23).nearMinute(30).inTimezone(TZ).create();
  Logger.log('TEAM KEY (Hub Settings, keep private): ' + p.getProperty('TEAM_KEY'));
  Logger.log('CHECK-IN CODE (print on the poster; change in Project Settings > Script Properties, delete it to turn the code off): ' + p.getProperty('CHECKIN_CODE'));
  Logger.log('Now: Deploy > New deployment > Web app > Execute as Me > Anyone. Copy the URL.');
}

/** Optional: run to rotate just the team key. */
function setupTeamKey() {
  var k = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  props_().setProperty('TEAM_KEY', k);
  Logger.log('TEAM KEY (paste into Hub Settings, keep private): ' + k);
}

function ensureSheet_(name, headers) {
  var ss = ss_(), s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  var head = s.getLastRow() ? s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0].map(String).filter(String) : [];
  var changed = false;
  headers.forEach(function (h) { if (head.indexOf(h) < 0) { head.push(h); changed = true; } });
  if (changed || s.getLastRow() === 0) {
    s.getRange(1, 1, 1, head.length).setValues([head]);
    s.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#111b2f').setFontColor('#ffc933');
    s.setFrozenRows(1);
  }
  return { sheet: s, head: head };
}

function rowFromObj_(head, o) { return head.map(function (h) { var v = o[h]; return v === undefined || v === null ? '' : v; }); }

/* ============================ ROUTING ============================ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'info') return json_(info_());
    if (p.action === 'leaderboard') return json_(leaderboard_());
    if (p.action === 'ping') return json_({ ok: keyOk_(p.key), sheet: keyOk_(p.key) ? ss_().getName() : undefined, error: keyOk_(p.key) ? undefined : 'bad key' });
    if (p.action === 'pull') {
      if (!keyOk_(p.key)) return json_({ ok: false, error: 'bad key' });
      return json_(pull_());
    }
    return json_({ ok: true, service: 'terawatts-hub' });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    if (body.action === 'check') return json_(check_(body));
    if (body.action === 'logPlay') return json_(logPlay_(body.play || {}));
    if (body.action === 'sendReceipt') {
      if (!keyOk_(body.key)) return json_({ ok: false, error: 'bad key' });
      return json_(sendReceipt_(body.receipt || {}, body.image || ''));
    }
    if (body.action === 'push') {
      if (!keyOk_(body.key)) return json_({ ok: false, error: 'bad key' });
      return json_(push_(body.table, body.rows));
    }
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}

/* Public: tells the check-in page whether an event code is needed. Never reveals the code. */
function info_() {
  return { ok: true, codeRequired: !!props_().getProperty('CHECKIN_CODE'), now: Date.now() };
}

/* ============================ CHECK-IN (PUBLIC) ============================ */

var KINDS = { student: 'Student', mentor: 'Mentor', volunteer: 'Volunteer' };

function rateLimited_(key, max) {
  var c = CacheService.getScriptCache(), k = 'rl_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, key)).substring(0, 20);
  var n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), 600);
  return n > max;
}

function check_(p) {
  if (p.hp) return { ok: true };                                        // honeypot: bots fill hidden fields
  var code = props_().getProperty('CHECKIN_CODE');
  if (code && String(p.code || '').trim().toLowerCase() !== String(code).trim().toLowerCase())
    return { ok: false, error: 'code', message: 'That event code is not right. Ask a mentor for today\'s code.' };

  var at = Number(p.at) || 0, now = Date.now();
  if (!at || Math.abs(at - now) > 14 * 3600 * 1000) at = now;            // accept offline timestamps, but not wild ones

  if (p.kind === 'community') return community_(p, at);
  var role = KINDS[p.kind];
  if (!role) return { ok: false, error: 'bad kind' };
  var name = nameClean_(p.name, 30);
  if (!name) return { ok: false, error: 'name', message: 'Please type your name.' };
  if (rateLimited_(role + '|' + name.toLowerCase(), 12)) return { ok: false, error: 'rate', message: 'Slow down a little and try again in a few minutes.' };
  var team = clean_(p.team, 24), activity = clean_(p.activity, 40) || 'Other';

  var t = ensureSheet_('attendance', TABLES.attendance), s = t.sheet, head = t.head;
  var col = function (h) { return head.indexOf(h); };
  var last = s.getLastRow(), startRow = Math.max(2, last - 600), n = last >= 2 ? last - startRow + 1 : 0;
  var data = n > 0 ? s.getRange(startRow, 1, n, head.length).getValues() : [];
  var person = name.toLowerCase();
  var openIdx = -1;
  for (var i = data.length - 1; i >= 0; i--) {
    if (String(data[i][col('status')]) === 'Open' && String(data[i][col('person')]).toLowerCase() === person && String(data[i][col('person_type')]) === role) { openIdx = i; break; }
  }

  if (p.op === 'in') {
    if (openIdx >= 0) {
      var inMs = toMs_(data[openIdx][col('check_in')]);
      var sameDay = Utilities.formatDate(new Date(inMs), TZ, 'yyyy-MM-dd') === today_();
      if (sameDay) return { ok: true, op: 'in', already: true, since: inMs, activity: data[openIdx][col('activity')] };
      closeRow_(s, head, startRow + openIdx, data[openIdx], true);       // yesterday's forgotten session
    }
    var rec = { _id: 'ci_' + now.toString(36) + Math.random().toString(36).slice(2, 6), _updated: now, date: Utilities.formatDate(new Date(at), TZ, 'yyyy-MM-dd'), person_type: role, person: name, team: team, activity: activity, hours: '', check_in: new Date(at).toISOString(), check_out: '', status: 'Open', source: 'check-in' };
    s.appendRow(rowFromObj_(head, rec));
    return { ok: true, op: 'in', since: at };
  }

  if (p.op === 'out') {
    if (openIdx < 0) return { ok: false, error: 'none', message: 'I can\'t find an open session for that name. Check the spelling, or ask a mentor.' };
    var res = closeRow_(s, head, startRow + openIdx, data[openIdx], false, at);
    var tot = totals_(person, role, team);
    return { ok: true, op: 'out', hours: res.hours, flagged: res.flagged, totalHours: tot.mine, sessions: tot.sessions, teamWeek: tot.teamWeek };
  }
  return { ok: false, error: 'bad op' };
}

function closeRow_(s, head, rowNum, row, auto, outMs) {
  var col = function (h) { return head.indexOf(h); };
  var inMs = toMs_(row[col('check_in')]);
  var hours, flagged = false, status = 'Closed', note = String(row[col('notes')] || '');
  if (auto) {
    hours = Number(props_().getProperty('AUTO_HOURS')) || 2; status = 'Auto-closed'; flagged = true;
    note = (note ? note + ' | ' : '') + 'Forgot to clock out; hours estimated, please verify.';
  } else {
    hours = round2_(Math.max(0, ((outMs || Date.now()) - inMs) / 3600000));
    if (hours > MAX_SESSION_HOURS) { hours = MAX_SESSION_HOURS; flagged = true; status = 'Closed (check)'; note = (note ? note + ' | ' : '') + 'Long session capped at ' + MAX_SESSION_HOURS + 'h; please verify.'; }
  }
  var vals = row.slice();
  vals[col('hours')] = hours; vals[col('status')] = status; vals[col('notes')] = note; vals[col('_updated')] = Date.now();
  vals[col('check_out')] = auto ? '' : new Date(outMs || Date.now()).toISOString();
  s.getRange(rowNum, 1, 1, head.length).setValues([vals]);
  return { hours: hours, flagged: flagged };
}

function totals_(personLower, role, team) {
  var t = ensureSheet_('attendance', TABLES.attendance), s = t.sheet, head = t.head;
  if (s.getLastRow() < 2) return { mine: 0, sessions: 0, teamWeek: 0 };
  var data = s.getRange(2, 1, s.getLastRow() - 1, head.length).getValues();
  var iP = head.indexOf('person'), iT = head.indexOf('person_type'), iH = head.indexOf('hours'), iD = head.indexOf('date');
  var weekAgo = Date.now() - 7 * 86400000, mine = 0, sessions = 0, week = 0;
  data.forEach(function (r) {
    var h = Number(r[iH]) || 0; if (!h) return;
    if (String(r[iP]).toLowerCase() === personLower && String(r[iT]) === role) { mine += h; sessions++; }
    if (String(r[iT]) === 'Student' && toMs_(r[iD]) >= weekAgo) week += h;
  });
  return { mine: round2_(mine), sessions: sessions, teamWeek: round2_(week) };
}

function community_(p, at) {
  var devKey = String(p.device || 'x');
  if (rateLimited_('community|' + devKey, 15)) return { ok: false, error: 'rate', message: 'Slow down a little and try again in a few minutes.' };
  var count = Math.max(1, Math.min(60, Math.floor(Number(p.count) || 1)));
  var zip = String(p.zip || '').replace(/\D/g, '').substring(0, 5);
  var t = ensureSheet_('community', TABLES.community), now = Date.now();
  var rec = {
    _id: 'cm_' + now.toString(36) + Math.random().toString(36).slice(2, 6), _updated: now,
    date: Utilities.formatDate(new Date(at), TZ, 'yyyy-MM-dd'),
    activity: clean_(p.activity, 60) || 'Open check-in',
    kind: p.group === 'family' ? 'Families served' : 'Community members',
    count: p.group === 'family' ? 1 : count, location: clean_(p.location, 60), zip: zip,
    notes: [p.group === 'family' ? 'Family/group of ' + count : '', p.heard ? 'Heard via: ' + clean_(p.heard, 40) : ''].filter(String).join('; ')
  };
  t.sheet.appendRow(rowFromObj_(t.head, rec));
  return { ok: true, op: 'community', count: count };
}

/* Nightly: anyone still "Open" from a past day gets an estimated session so hours are not lost. */
function autoClose_() {
  var t = ensureSheet_('attendance', TABLES.attendance), s = t.sheet, head = t.head;
  if (s.getLastRow() < 2) return;
  var data = s.getRange(2, 1, s.getLastRow() - 1, head.length).getValues();
  var iS = head.indexOf('status'), iI = head.indexOf('check_in');
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][iS]) !== 'Open') continue;
    var day = Utilities.formatDate(new Date(toMs_(data[i][iI])), TZ, 'yyyy-MM-dd');
    if (day <= today_()) closeRow_(s, head, i + 2, data[i], true);
  }
}

/* ============================ GAME (PUBLIC) ============================ */

function logPlay_(p) {
  var name = clean_(p.name, 20), team = clean_(p.team, 24);
  if (!name) return { ok: false, error: 'name required' };
  var score = Math.max(0, Math.min(100000, Math.floor(Number(p.score) || 0)));
  var gears = Math.max(0, Math.min(5000, Math.floor(Number(p.gears) || 0)));
  var dist = Math.max(0, Math.min(100000, Math.floor(Number(p.distance) || 0)));
  var secs = Math.max(0, Math.min(36000, Math.floor(Number(p.seconds) || 0)));
  var t = ensureSheet_('plays', TABLES.plays), now = Date.now();
  t.sheet.appendRow(rowFromObj_(t.head, { _id: 'pl_' + now.toString(36) + Math.random().toString(36).slice(2, 6), _updated: now, when: new Date().toISOString(), name: name, team: team, score: score, gears: gears, distance: dist, seconds: secs, device: clean_(p.device, 20) }));
  return { ok: true };
}

function leaderboard_() {
  var s = ss_().getSheetByName('plays');
  if (!s || s.getLastRow() < 2) return { ok: true, top: [], stats: { plays: 0, players: 0 } };
  var vals = s.getDataRange().getValues(), h = vals[0], iN = h.indexOf('name'), iT = h.indexOf('team'), iS = h.indexOf('score');
  var best = {}, people = {}, plays = 0;
  for (var r = 1; r < vals.length; r++) {
    var n = String(vals[r][iN] || ''), t = String(vals[r][iT] || ''), sc = Number(vals[r][iS]) || 0;
    if (!n) continue;
    plays++; var k = (n + '|' + t).toLowerCase(); people[k] = 1;
    if (!best[k] || sc > best[k].score) best[k] = { name: n, team: t, score: sc };
  }
  var top = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 10);
  return { ok: true, top: top, stats: { plays: plays, players: Object.keys(people).length } };
}

/* ============================ SYNC (PRIVATE) ============================ */

function pull_() {
  var out = {};
  ss_().getSheets().forEach(function (s) {
    var vals = s.getDataRange().getValues();
    if (vals.length < 2) { out[s.getName()] = []; return; }
    var h = vals[0], rows = [];
    for (var r = 1; r < vals.length; r++) {
      var o = {};
      for (var c = 0; c < h.length; c++) {
        var v = vals[r][c]; if (h[c] === '' || v === '') continue;
        if (v instanceof Date) {
          var hhmm = Utilities.formatDate(v, TZ, 'HH:mm:ss');
          v = hhmm === '00:00:00' ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : v.toISOString();
        }
        o[h[c]] = v;
      }
      if (o._id) rows.push(o);
    }
    out[s.getName()] = rows;
  });
  return { ok: true, tables: out };
}

function push_(table, rows) {
  var name = safeSheetName_(table);
  if (!name || !rows || !rows.length) return { ok: false, error: 'nothing to push' };
  if (rows.length > MAX_ROWS_PER_PUSH) return { ok: false, error: 'too many rows' };
  var ss = ss_(), s = ss.getSheetByName(name) || ss.insertSheet(name);
  var head = s.getLastRow() ? s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0].filter(String) : [];
  if (head.indexOf('_id') < 0) head.unshift('_id');
  if (head.indexOf('_updated') < 0) head.splice(1, 0, '_updated');
  rows.forEach(function (r) { Object.keys(r).forEach(function (k) { var kk = String(k).substring(0, 60); if (head.indexOf(kk) < 0) head.push(kk); }); });
  s.getRange(1, 1, 1, head.length).setValues([head]);
  var existing = {}, last = s.getLastRow();
  if (last > 1) { var ids = s.getRange(2, 1, last - 1, 1).getValues(); for (var i = 0; i < ids.length; i++) existing[ids[i][0]] = i + 2; }
  var added = 0, updated = 0;
  rows.forEach(function (r) {
    if (!r._id) return;
    var line = head.map(function (h) {
      var v = r[h]; if (v === undefined || v === null) return '';
      if (typeof v === 'string' && /^[=+\-@]/.test(v)) v = "'" + v;
      if (typeof v === 'object') v = JSON.stringify(v);
      return String(v).length > 5000 ? String(v).substring(0, 5000) : v;
    });
    if (existing[r._id]) { s.getRange(existing[r._id], 1, 1, head.length).setValues([line]); updated++; }
    else { s.appendRow(line); existing[r._id] = s.getLastRow(); added++; }
  });
  return { ok: true, added: added, updated: updated };
}

/* ============================ RECEIPTS (PRIVATE) ============================ */

function sendReceipt_(r, dataUrl) {
  var to = props_().getProperty('REIMBURSE_TO') || Session.getEffectiveUser().getEmail();
  var amount = Number(String(r.amount || '').replace(/[^0-9.\-]/g, '')) || 0;
  var who = clean_(r.paid_by, 60), vendor = clean_(r.vendor, 80), cat = clean_(r.category, 40);
  var date = clean_(r.date, 12), purpose = clean_(r.purpose, 400), email = String(r.contact_email || '').trim();
  var validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length < 120;
  if (!who || !vendor || !amount) return { ok: false, error: 'paid_by, vendor and amount are required' };
  var opts = {
    to: to,
    subject: 'Reimbursement request: $' + amount.toFixed(2) + ' to ' + who + ' (' + vendor + ')',
    htmlBody: '<p><b>Terawatts 6904 reimbursement request</b></p><table cellpadding="4">' +
      '<tr><td>Pay back</td><td><b>' + esc_(who) + '</b></td></tr>' +
      '<tr><td>Amount</td><td><b>$' + amount.toFixed(2) + '</b></td></tr>' +
      '<tr><td>Vendor</td><td>' + esc_(vendor) + '</td></tr>' +
      '<tr><td>Date</td><td>' + esc_(date) + '</td></tr>' +
      '<tr><td>Category</td><td>' + esc_(cat) + '</td></tr>' +
      '<tr><td>Purpose</td><td>' + esc_(purpose) + '</td></tr>' +
      '<tr><td>Their email</td><td>' + (validEmail ? esc_(email) : 'not given') + '</td></tr>' +
      '<tr><td>Hub record</td><td>' + esc_(clean_(r._id, 40)) + '</td></tr></table>' +
      '<p>Receipt photo attached (if provided). After paying, mark the row Reimbursed in the Hub.</p>',
    name: 'Terawatts Hub'
  };
  if (validEmail) opts.replyTo = email;
  var m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+\/=]+)$/.exec(dataUrl || '');
  if (m && dataUrl.length < 8000000) {
    var ext = m[1] === 'image/png' ? 'png' : 'jpg';
    opts.attachments = [Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'receipt-' + vendor.replace(/[^A-Za-z0-9]/g, '') + '.' + ext)];
  }
  MailApp.sendEmail(opts);
  return { ok: true, sentTo: to.replace(/^(.).*(@.*)$/, '$1***$2') };
}

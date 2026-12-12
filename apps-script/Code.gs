/**
 * Terawatts Hub backend (Google Apps Script bound to a Google Sheet).
 * Setup: see docs/SETUP.md. Deploy as Web app: Execute as "Me", access "Anyone".
 *
 * Public endpoints (no key): leaderboard (read top scores + counts), logPlay (write-only to the "plays" sheet).
 * Private endpoints (need the team key): ping, pull, push.
 * The team key lives in Script Properties (TEAM_KEY). Never put it in the repo.
 */
var PLAYS = 'plays';
var MAX_ROWS_PER_PUSH = 500;

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function keyOk_(k) { var t = props_().getProperty('TEAM_KEY'); return !!t && t.length >= 8 && String(k || '') === t; }
function clean_(s, n) { return String(s == null ? '' : s).replace(/[<>&"'`\\=+@]/g, '').replace(/\s+/g, ' ').trim().substring(0, n); }
function safeSheetName_(n) { return String(n || '').replace(/[^A-Za-z0-9_ ]/g, '').substring(0, 40); }

/** Run once from the editor: sets a random team key and prints it in the log. */
function setupTeamKey() {
  var k = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  props_().setProperty('TEAM_KEY', k);
  Logger.log('TEAM KEY (paste into Hub Settings, keep private): ' + k);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'leaderboard') return json_(leaderboard_());
    if (p.action === 'ping') { return json_({ ok: keyOk_(p.key), sheet: keyOk_(p.key) ? ss_().getName() : undefined, error: keyOk_(p.key) ? undefined : 'bad key' }); }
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
    lock.waitLock(20000);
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

function sheet_(name) {
  var s = ss_().getSheetByName(name);
  if (!s) s = ss_().insertSheet(name);
  return s;
}

/* PUBLIC: players only add a row to "plays". Values are cleaned and length-limited. */
function logPlay_(p) {
  var name = clean_(p.name, 20), team = clean_(p.team, 24);
  if (!name) return { ok: false, error: 'name required' };
  var score = Math.max(0, Math.min(100000, Math.floor(Number(p.score) || 0)));
  var gears = Math.max(0, Math.min(5000, Math.floor(Number(p.gears) || 0)));
  var dist = Math.max(0, Math.min(100000, Math.floor(Number(p.distance) || 0)));
  var secs = Math.max(0, Math.min(36000, Math.floor(Number(p.seconds) || 0)));
  var device = clean_(p.device, 20);
  var s = sheet_(PLAYS);
  var head = ['_id', '_updated', 'when', 'name', 'team', 'score', 'gears', 'distance', 'seconds', 'device'];
  if (s.getLastRow() === 0) s.appendRow(head);
  var now = Date.now();
  s.appendRow(['pl_' + now.toString(36) + Math.random().toString(36).slice(2, 6), now, new Date().toISOString(), name, team, score, gears, dist, secs, device]);
  return { ok: true };
}

function leaderboard_() {
  var s = ss_().getSheetByName(PLAYS);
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

/* PRIVATE: read every sheet as {table: rows[]} */
function pull_() {
  var out = {};
  ss_().getSheets().forEach(function (s) {
    var vals = s.getDataRange().getValues();
    if (vals.length < 2) { out[s.getName()] = []; return; }
    var h = vals[0], rows = [];
    for (var r = 1; r < vals.length; r++) {
      var o = {};
      for (var c = 0; c < h.length; c++) { if (h[c] !== '' && vals[r][c] !== '') o[h[c]] = vals[r][c] instanceof Date ? vals[r][c].toISOString() : vals[r][c]; }
      if (o._id) rows.push(o);
    }
    out[s.getName()] = rows;
  });
  return { ok: true, tables: out };
}

/* PRIVATE: upsert rows by _id; headers grow as needed; formulas are neutralised */
function push_(table, rows) {
  var name = safeSheetName_(table);
  if (!name || !rows || !rows.length) return { ok: false, error: 'nothing to push' };
  if (rows.length > MAX_ROWS_PER_PUSH) return { ok: false, error: 'too many rows' };
  var s = sheet_(name);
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
      if (typeof v === 'string' && /^[=+\-@]/.test(v)) v = "'" + v;   // block formula injection
      if (typeof v === 'object') v = JSON.stringify(v);
      return String(v).length > 5000 ? String(v).substring(0, 5000) : v;
    });
    if (existing[r._id]) { s.getRange(existing[r._id], 1, 1, head.length).setValues([line]); updated++; }
    else { s.appendRow(line); existing[r._id] = s.getLastRow(); added++; }
  });
  return { ok: true, added: added, updated: updated };
}

function esc_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/**
 * PRIVATE: emails a reimbursement request (receipt photo attached) to the treasurer's Gmail.
 * Recipient = Script Property REIMBURSE_TO, or the account that owns this script.
 * If the requester gave an email, it is set as Reply-To so "reply" reaches them.
 */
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

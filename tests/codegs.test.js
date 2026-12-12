/* Runs apps-script/Code.gs against an in-memory mock of the Apps Script services. */
const fs = require('fs'), vm = require('vm'), assert = require('assert');
function mkSheet(name){ const rows=[]; const s={ name, rows,
  getName:()=>name, getLastRow:()=>rows.length, getLastColumn:()=>rows.reduce((m,r)=>Math.max(m,r.length),0),
  appendRow(r){rows.push(r.slice());}, setFrozenRows(){},
  getDataRange(){ return { getValues:()=>rows.map(r=>r.slice()) }; },
  getRange(r,c,nr,nc){ nr=nr||1; nc=nc||1; return {
    getValues:()=>{const o=[];for(let i=0;i<nr;i++){const row=[];for(let j=0;j<nc;j++){const v=(rows[r-1+i]||[])[c-1+j];row.push(v===undefined?'':v);}o.push(row);}return o;},
    setValues:(v)=>{for(let i=0;i<v.length;i++){rows[r-1+i]=rows[r-1+i]||[];for(let j=0;j<v[i].length;j++)rows[r-1+i][c-1+j]=v[i][j];}},
    setFontWeight(){return this;},setBackground(){return this;},setFontColor(){return this;} }; } };
  return s; }
const sheets={}; const props={}; const cache={}; let sent=[]; let now=Date.parse('2026-12-11T20:00:00-08:00');
const ctx={ console, Date:class extends Date{constructor(...a){ if(a.length===0) super(now); else super(...a);} static now(){return now;} },
  SpreadsheetApp:{ getActiveSpreadsheet:()=>({ getName:()=>'Test', setSpreadsheetTimeZone(){}, getSheets:()=>Object.values(sheets), getSheetByName:n=>sheets[n]||null, insertSheet:n=>(sheets[n]=mkSheet(n)), deleteSheet(){} }) , openById(){throw 1;} },
  PropertiesService:{ getScriptProperties:()=>({ getProperty:k=>props[k]===undefined?null:props[k], setProperty:(k,v)=>{props[k]=v;} }) },
  CacheService:{ getScriptCache:()=>({ get:k=>cache[k]||null, put:(k,v)=>{cache[k]=v;} }) },
  LockService:{ getScriptLock:()=>({ waitLock(){}, releaseLock(){} }) },
  ContentService:{ MimeType:{JSON:1}, createTextOutput:t=>({ t, setMimeType(){return this;} }) },
  ScriptApp:{ getProjectTriggers:()=>[], newTrigger:()=>({timeBased:()=>({everyDays:()=>({atHour:()=>({nearMinute:()=>({inTimezone:()=>({create(){}})})})})})}), deleteTrigger(){} },
  Session:{ getEffectiveUser:()=>({getEmail:()=>'adrian@gmail.com'}) },
  MailApp:{ sendEmail:o=>sent.push(o) }, Logger:{ log(){} },
  Utilities:{ getUuid:()=>'abcd1234-abcd-1234-abcd-1234567890ab', DigestAlgorithm:{MD5:1}, computeDigest:(a,s)=>Buffer.from(require('crypto').createHash('md5').update(s).digest()), base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url'),
    formatDate:(d,tz,f)=>{ const p=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(d).reduce((o,x)=>(o[x.type]=x.value,o),{}); if(p.hour==='24')p.hour='00'; return f==='yyyy-MM-dd'?`${p.year}-${p.month}-${p.day}`:`${p.hour}:${p.minute}:${p.second}`; },
    newBlob:()=>({}), base64Decode:()=>[] } };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'), ctx);
const post=b=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(b)}}).t);
const get=p=>JSON.parse(ctx.doGet({parameter:p}).t);
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('PASS',m);};

ctx.setup(); ok(Object.keys(sheets).length===10 && props.TEAM_KEY && props.CHECKIN_CODE, 'setup builds 10 tabs, key and code');
const code=props.CHECKIN_CODE, key=props.TEAM_KEY;
ok(get({action:'info'}).codeRequired===true && !JSON.stringify(get({action:'info'})).includes(code), 'info says code required but never leaks it');
ok(post({action:'check',kind:'student',op:'in',name:'Maya R.',activity:'Programming',code:'0000'}).error==='code', 'wrong code rejected');
ok(post({action:'check',kind:'student',op:'in',name:'Maya R.',code,hp:'bot'}).ok===true && sheets.attendance.rows.length===1, 'honeypot returns ok but writes nothing');
let r=post({action:'check',kind:'student',op:'in',name:'Maya R.',team:'6904',activity:'Programming',code,at:now});
ok(r.ok && sheets.attendance.rows.length===2 && sheets.attendance.rows[1][sheets.attendance.rows[0].indexOf('status')]==='Open', 'clock in writes an Open row');
r=post({action:'check',kind:'student',op:'in',name:'maya r.',activity:'Programming',code}); ok(r.already===true && sheets.attendance.rows.length===2, 'double clock-in does not duplicate (case-insensitive)');
now+=2.5*3600000;
r=post({action:'check',kind:'student',op:'out',name:'Maya R.',code,at:now});
ok(r.ok && r.hours===2.5 && r.totalHours===2.5 && r.sessions===1 && r.teamWeek>=2.5, 'clock out computes 2.5h and totals');
const row=sheets.attendance.rows[1], H=sheets.attendance.rows[0]; ok(row[H.indexOf('status')]==='Closed' && row[H.indexOf('hours')]===2.5, 'row closed with hours');
ok(post({action:'check',kind:'student',op:'out',name:'Maya R.',code}).error==='none', 'clock out with no open session is a clear error');
post({action:'check',kind:'mentor',op:'in',name:'Coach D',activity:'Mentoring',code,at:now}); now+=15*3600000;
r=post({action:'check',kind:'mentor',op:'out',name:'Coach D',code,at:now}); ok(r.hours===12 && r.flagged, 'forgotten 15h session capped at 12h and flagged');
post({action:'check',kind:'student',op:'in',name:'Leo',activity:'CAD',code,at:now}); ctx.autoClose_();
now+=86400000; ctx.autoClose_(); const lr=sheets.attendance.rows[sheets.attendance.rows.length-1]; ok(lr[H.indexOf('status')]==='Auto-closed' && lr[H.indexOf('hours')]===2, 'nightly auto-close estimates 2h next day');
r=post({action:'check',kind:'community',group:'solo',count:3,zip:'90002abc',heard:'Library',activity:'Open night',code}); const C=sheets.community.rows;
ok(r.ok && C.length===2 && C[1][C[0].indexOf('count')]===3 && C[1][C[0].indexOf('zip')]==='90002' && C[1][C[0].indexOf('kind')]==='Community members', 'community check-in writes count, clean ZIP');
ok(post({action:'check',kind:'community',group:'family',count:999,code}).ok && C[2][C[0].indexOf('kind')]==='Families served', 'family counts as families served');
let limited=false; for(let i=0;i<14;i++){ const x=post({action:'check',kind:'student',op:'in',name:'Spam',activity:'Other',code}); if(x.error==='rate') limited=true; } ok(limited, 'rate limiting kicks in');
ok(post({action:'check',kind:'student',op:'in',name:'=HYPERLINK("x")',code}).ok && !String(sheets.attendance.rows[sheets.attendance.rows.length-1][H.indexOf('person')]).startsWith('='), 'formula injection stripped from names');
ok(get({action:'pull',key:'nope'}).ok===false && get({action:'pull',key}).ok===true, 'pull needs the team key');
ok(post({action:'push',key:'nope',table:'x',rows:[{_id:1}]}).ok===false, 'push needs the team key');
const pl=get({action:'pull',key}).tables.attendance; ok(pl.length>3 && pl[0]._id && /^\d{4}-\d\d-\d\d/.test(pl[0].date), 'pull returns attendance rows');
r=post({action:'sendReceipt',key,receipt:{paid_by:'Sam',vendor:'Hardware',amount:'12.5',contact_email:'sam@x.com'}}); ok(r.ok && sent[0].replyTo==='sam@x.com' && /12\.50/.test(sent[0].subject), 'receipt email built with reply-to');
console.log('\nALL',n,'PASSED');

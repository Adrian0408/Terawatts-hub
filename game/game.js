/* Terawatts Runner: a 3-lane endless runner starring a robot. Original art, drawn with canvas shapes.
 * Every finished run is logged (name, team, score) locally and, if configured, to the team Google Sheet.
 */
(function () {
  "use strict";
  var TW = window.TW;
  var $ = function (id) { return document.getElementById(id); };
  var cv = $("c"), ctx = cv.getContext("2d");

  /* ---------- sizing / projection ---------- */
  var W = 0, H = 0, DPR = 1, horizon = 0, groundY = 0, laneW = 0;
  var F = 260, FAR = 2400;
  function resize() {
    var r = cv.getBoundingClientRect();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    horizon = H * 0.30; groundY = H * 0.86; laneW = W * 0.30;
  }
  window.addEventListener("resize", resize);
  function proj(z) { return F / (z + F); }
  function sx(lane, s) { return W / 2 + lane * laneW * s; }
  function sy(s) { return horizon + (groundY - horizon) * s; }

  /* ---------- state ---------- */
  var state = "menu";            // menu | play | dying | dead
  var player = { name: "", team: "" };
  var run, objs = [], parts = [], shake = 0, flash = 0, clock = 0;
  var best = 0, muted = false;
  try { muted = localStorage.getItem("tw_mute") === "1"; var sp = JSON.parse(localStorage.getItem("tw_player") || "null"); if (sp) player = sp; best = Number(localStorage.getItem("tw_best_" + pkey(player))) || 0; } catch (e) {}

  function pkey(p) { return (p.name || "").toLowerCase().trim() + "|" + (p.team || "").toLowerCase().trim(); }

  var FACTS = [
    "A swerve drive lets a robot move in any direction while it faces any direction.",
    "FRC teams get about six weeks of build season to turn an idea into a rolling robot.",
    "Bumpers protect the robot and everyone else on the field. Every FRC robot has them.",
    "AprilTags are square codes a camera can read to tell a robot where it is on the field.",
    "A CAN bus lets many motors and sensors share the same two wires.",
    "PID control helps a motor reach a target speed without overshooting it.",
    "Terawatts 6904 is the only FRC team within 25 miles of Watts.",
    "Encoders count wheel rotations so a robot knows how far it has driven.",
    "A Limelight is a camera built for robots. It can track targets and AprilTags.",
    "An FRC robot battery is 12 volts and can push well over 100 amps for short bursts.",
    "A good crimp survives a firm tug test. If it pulls out, redo it.",
    "Gear ratios trade speed for pulling power. More reduction means more torque and less speed.",
    "Every FRC match starts with an autonomous period where the robot drives itself.",
    "WPILib is open-source code used by thousands of FRC teams to program robots.",
    "Reading manuals and datasheets is a real engineering skill. Literacy powers every robot."
  ];

  function reset() {
    run = { t: 0, dist: 0, gears: 0, speed: 520, lane: 0, laneTarget: 0, jy: 0, vy: 0, slide: 0, bumper: 1, inv: 0, battery: 0, sinceSpawn: 0, nextGap: 900, score: 0, hitFlash: 0, gearScore: 0 };
    objs = []; parts = []; shake = 0; flash = 0;
  }
  reset();

  /* ---------- audio (tiny synth, no files) ---------- */
  var AC = null;
  function beep(freq, dur, type, vol, slide) {
    if (muted) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = type || "square"; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
      g.gain.setValueAtTime(vol || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  var sfx = {
    gear: function () { beep(880, .08, "square", .04, 1320); },
    jump: function () { beep(300, .14, "triangle", .06, 600); },
    slide: function () { beep(240, .12, "sawtooth", .03, 120); },
    lane: function () { beep(420, .05, "triangle", .03); },
    power: function () { beep(520, .25, "square", .05, 1040); },
    hit: function () { beep(200, .25, "sawtooth", .07, 70); },
    crash: function () { beep(160, .6, "sawtooth", .09, 40); }
  };

  /* ---------- input ---------- */
  function act(a) {
    if (state !== "play") return;
    if (a === "left" && run.laneTarget > -1) { run.laneTarget--; sfx.lane(); }
    else if (a === "right" && run.laneTarget < 1) { run.laneTarget++; sfx.lane(); }
    else if (a === "up" && run.jy <= 0.001 && run.slide <= 0) { run.vy = 5.4; sfx.jump(); }
    else if (a === "down") { run.slide = 0.7; if (run.jy > 0) run.vy = -9; sfx.slide(); }
  }
  window.addEventListener("keydown", function (e) {
    if (document.activeElement && document.activeElement.tagName === "INPUT") { if (e.key === "Enter") $("goBtn").click(); return; }
    var k = e.key;
    if (k === "ArrowLeft" || k === "a" || k === "A") act("left");
    else if (k === "ArrowRight" || k === "d" || k === "D") act("right");
    else if (k === "ArrowUp" || k === "w" || k === "W" || k === " ") { act("up"); e.preventDefault(); }
    else if (k === "ArrowDown" || k === "s" || k === "S") { act("down"); e.preventDefault(); }
    else if (k === "Enter" && state === "dead") startRun();
  });
  var tp = null;
  cv.addEventListener("touchstart", function (e) { var t = e.changedTouches[0]; tp = { x: t.clientX, y: t.clientY, t: Date.now() }; e.preventDefault(); }, { passive: false });
  cv.addEventListener("touchend", function (e) {
    if (!tp) return; var t = e.changedTouches[0], dx = t.clientX - tp.x, dy = t.clientY - tp.y; tp = null;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) { act("up"); return; }
    if (Math.abs(dx) > Math.abs(dy)) act(dx > 0 ? "right" : "left"); else act(dy < 0 ? "up" : "down");
    e.preventDefault();
  }, { passive: false });
  cv.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
  // mouse drag swipe for desktop testing
  var mp = null;
  cv.addEventListener("mousedown", function (e) { mp = { x: e.clientX, y: e.clientY }; });
  window.addEventListener("mouseup", function (e) {
    if (!mp) return; var dx = e.clientX - mp.x, dy = e.clientY - mp.y; mp = null;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) act(dx > 0 ? "right" : "left"); else act(dy < 0 ? "up" : "down");
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden && state === "play") last = 0; });

  /* ---------- spawning ---------- */
  function spawnRow() {
    var r = Math.random(), z = FAR, gapUnits = run.nextGap;
    var lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
    if (r < 0.42) objs.push({ k: "crate", lane: lane, z: z, span: 1 });
    else if (r < 0.62) { var free = lane; [-1, 0, 1].forEach(function (l) { if (l !== free) objs.push({ k: "crate", lane: l, z: z, span: 1 }); }); }
    else if (r < 0.80) objs.push({ k: "low", lane: 0, z: z, span: 3 });
    else objs.push({ k: "beam", lane: 0, z: z, span: 3 });
    // gears between this row and the next one
    var gl = [-1, 0, 1][Math.floor(Math.random() * 3)], n = 5;
    for (var i = 0; i < n; i++) objs.push({ k: "gear", lane: gl, z: z + gapUnits * 0.28 + i * 85, span: 1 });
    var p = Math.random();
    if (p < 0.05) objs.push({ k: "bumper", lane: [-1, 0, 1][Math.floor(Math.random() * 3)], z: z + gapUnits * 0.62, span: 1 });
    else if (p < 0.13) objs.push({ k: "battery", lane: [-1, 0, 1][Math.floor(Math.random() * 3)], z: z + gapUnits * 0.62, span: 1 });
    run.sinceSpawn = 0;
    run.nextGap = Math.max(520, 980 - run.t * 5) + Math.random() * 280;
  }

  /* ---------- update ---------- */
  function update(dt) {
    clock += dt;
    if (state === "play") {
      run.t += dt;
      run.speed = Math.min(1180, 520 + run.t * 13);
      var dz = run.speed * dt;
      run.dist += dz; run.sinceSpawn += dz;
      if (run.sinceSpawn >= run.nextGap) spawnRow();
      // lane smoothing
      run.lane += (run.laneTarget - run.lane) * Math.min(1, dt * 14);
      // jump physics (units: lane widths)
      if (run.jy > 0 || run.vy > 0) { run.vy -= 14 * dt; run.jy += run.vy * dt; if (run.jy <= 0) { run.jy = 0; run.vy = 0; } }
      if (run.slide > 0) run.slide -= dt;
      if (run.inv > 0) run.inv -= dt;
      if (run.battery > 0) run.battery -= dt;
      run.hitFlash = Math.max(0, run.hitFlash - dt);
      for (var i = objs.length - 1; i >= 0; i--) {
        var o = objs[i]; o.z -= dz;
        if (o.z < -260) { objs.splice(i, 1); continue; }
        if (o.done) continue;
        if (o.z > -45 && o.z < 45) collide(o);
      }
      run.score = Math.floor(run.dist / 90) + run.gearScore;
    } else if (state === "menu") {
      run.dist += 380 * dt; run.lane = Math.sin(clock * 0.9) * 0.9;
    } else if (state === "dying") {
      run.dist += Math.max(0, run.speed * (1 - (clock - run.deathAt) * 2.2)) * dt;
      for (var j = 0; j < objs.length; j++) objs[j].z -= Math.max(0, run.speed * (1 - (clock - run.deathAt) * 2.2)) * dt;
      if (clock - run.deathAt > 0.9) showDead();
    }
    shake = Math.max(0, shake - dt * 30); flash = Math.max(0, flash - dt * 2.4);
    for (var p = parts.length - 1; p >= 0; p--) { var q = parts[p]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 500 * dt; if (q.life <= 0) parts.splice(p, 1); }
  }

  function collide(o) {
    var dlane = Math.abs(o.lane - run.lane), hit = false;
    var inLane = o.span === 3 ? true : dlane < 0.55;
    if (!inLane) return;
    if (o.k === "gear") { o.done = true; run.gears++; run.gearScore += 5 * (run.battery > 0 ? 2 : 1); burst(sx(run.lane, 1), groundY - laneW * 0.45 - run.jy * laneW, "#ffc933", 6); sfx.gear(); return; }
    if (o.k === "bumper") { o.done = true; run.bumper = Math.min(2, run.bumper + 1); burst(sx(run.lane, 1), groundY - laneW * 0.4, "#5b8dff", 14); sfx.power(); return; }
    if (o.k === "battery") { o.done = true; run.battery = 8; burst(sx(run.lane, 1), groundY - laneW * 0.4, "#38bdf8", 14); sfx.power(); return; }
    if (run.inv > 0) return;
    if (o.k === "crate") hit = run.jy < 1.15;
    else if (o.k === "low") hit = run.jy < 0.36;
    else if (o.k === "beam") hit = run.slide <= 0;
    if (!hit) return;
    o.done = true;
    if (run.bumper > 0) { run.bumper--; run.inv = 1.4; run.hitFlash = 0.4; shake = 9; flash = 0.35; burst(sx(run.lane, 1), groundY - laneW * 0.3, "#ff8b3d", 18); sfx.hit(); }
    else crash();
  }
  function burst(x, y, color, n) { for (var i = 0; i < n; i++) parts.push({ x: x, y: y, vx: (Math.random() - .5) * 360, vy: -Math.random() * 300 - 60, life: .5 + Math.random() * .4, color: color, r: 2 + Math.random() * 3 }); }
  function crash() {
    state = "dying"; run.deathAt = clock; shake = 16; flash = 0.7; sfx.crash();
    burst(sx(run.lane, 1), groundY - laneW * 0.3, "#ffffff", 20); burst(sx(run.lane, 1), groundY - laneW * 0.3, "#ff6b3d", 26);
  }

  /* ---------- drawing ---------- */
  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, horizon + 4);
    g.addColorStop(0, "#050a1c"); g.addColorStop(0.7, "#14306a"); g.addColorStop(1, "#2a5aa8");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon + 4);
    // stars
    ctx.fillStyle = "#ffffff88";
    for (var i = 0; i < 28; i++) { var x = (i * 97 % 100) / 100 * W, y = (i * 53 % 100) / 100 * horizon * 0.7; ctx.fillRect(x, y, 1.5, 1.5); }
    // arena silhouette
    ctx.fillStyle = "#0a1330";
    var bx = -((run.dist * 0.01) % 120);
    for (var k = 0; k < 10; k++) { var x0 = bx + k * 120, hh = 24 + ((k * 37) % 5) * 9; ctx.fillRect(x0, horizon - hh, 96, hh + 2); }
    // arena lights
    ctx.fillStyle = "#ffe9a0";
    for (var l = 0; l < 14; l++) ctx.fillRect(((l * 83) % W), horizon - 52 - (l % 3) * 8, 3, 3);
    // carpet
    var c = ctx.createLinearGradient(0, horizon, 0, H);
    c.addColorStop(0, "#0d2447"); c.addColorStop(1, "#0a1a35");
    ctx.fillStyle = c; ctx.fillRect(0, horizon, W, H - horizon);
    // road
    var s0 = 0.02, sb = (H - horizon) / (groundY - horizon), R = laneW * 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2 - R * s0, sy(s0)); ctx.lineTo(W / 2 + R * s0, sy(s0)); ctx.lineTo(W / 2 + R * sb, H); ctx.lineTo(W / 2 - R * sb, H); ctx.closePath();
    var rg = ctx.createLinearGradient(0, horizon, 0, H); rg.addColorStop(0, "#1a2336"); rg.addColorStop(1, "#27324a");
    ctx.fillStyle = rg; ctx.fill();
    // edges
    ctx.strokeStyle = "#ffc933"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W / 2 - R * s0, sy(s0)); ctx.lineTo(W / 2 - R * sb, H); ctx.moveTo(W / 2 + R * s0, sy(s0)); ctx.lineTo(W / 2 + R * sb, H); ctx.stroke();
    // lane dashes scrolling
    ctx.strokeStyle = "#ffffff55"; ctx.lineWidth = 2;
    var step = 150, off = run.dist % step;
    for (var z = -off; z < FAR; z += step) {
      var z1 = Math.max(0, z), z2 = z + 70; if (z2 <= 0) continue;
      var s1 = proj(z1), s2 = proj(z2);
      [-0.5, 0.5].forEach(function (lb) { ctx.beginPath(); ctx.moveTo(sx(lb, s1), sy(s1)); ctx.lineTo(sx(lb, s2), sy(s2)); ctx.stroke(); });
    }
    // side banners / posts
    var bstep = 380, boff = run.dist % bstep;
    for (var zz = FAR - (FAR % bstep) - boff; zz > -150; zz -= bstep) {
      if (zz < -100) continue;
      var s = proj(Math.max(0, zz)), u = laneW * s;
      [-2.05, 2.05].forEach(function (side, si) {
        var x = sx(side, s), y = sy(s);
        ctx.fillStyle = "#101a30"; ctx.fillRect(x - u * 0.05, y - u * 1.6, u * 0.1, u * 1.6);
        ctx.fillStyle = si ? "#ffc933" : "#2f6bff"; ctx.fillRect(x - u * 0.34, y - u * 1.55, u * 0.68, u * 0.52);
        ctx.fillStyle = si ? "#1a1400" : "#fff";
        ctx.font = "bold " + Math.max(6, u * 0.2) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("6904", x, y - u * 1.29);
      });
    }
    // distance fog
    var fg = ctx.createLinearGradient(0, horizon, 0, horizon + (groundY - horizon) * 0.35); fg.addColorStop(0, "#2a5aa8cc"); fg.addColorStop(1, "#2a5aa800");
    ctx.fillStyle = fg; ctx.fillRect(0, horizon, W, (groundY - horizon) * 0.35);
  }

  function hazard(x, y, w, h, u) {
    ctx.fillStyle = "#14161c"; ctx.fillRect(x, y, w, h);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = "#ffc933";
    var st = Math.max(6, u * 0.18);
    for (var i = -h; i < w + h; i += st * 2) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + st, y + h); ctx.lineTo(x + i + st + h, y); ctx.lineTo(x + i + h, y); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  function drawObj(o) {
    if (o.z > FAR || o.z < -200 || o.done) return;
    var z = Math.max(-150, o.z), s = proj(Math.max(0, z)); if (o.z < 0) s = proj(o.z) ; // grows past the player
    var u = laneW * s, x = sx(o.lane, s), y = sy(s), fade = o.z > FAR * 0.8 ? 1 - (o.z - FAR * 0.8) / (FAR * 0.2) : 1;
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    if (o.k === "crate") {
      var w = u * 0.8, h = u * 0.9;
      ctx.fillStyle = "#7a5a35"; ctx.fillRect(x - w / 2, y - h, w, h);
      ctx.fillStyle = "#97724a"; ctx.fillRect(x - w / 2, y - h, w, h * 0.14);
      ctx.strokeStyle = "#ffc933"; ctx.lineWidth = Math.max(1.5, u * 0.06);
      ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * 0.5); ctx.lineTo(x + w / 2, y - h * 0.5); ctx.moveTo(x, y - h); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = "#3b2a15"; ctx.lineWidth = 1.5; ctx.strokeRect(x - w / 2, y - h, w, h);
    } else if (o.k === "low") {
      var x1 = sx(-1.5, s), x2 = sx(1.5, s);
      hazard(x1 + u * 0.05, y - u * 0.3, x2 - x1 - u * 0.1, u * 0.3, u);
      ctx.fillStyle = "#fff"; ctx.font = "bold " + Math.max(7, u * 0.16) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("JUMP", x, y - u * 0.15);
    } else if (o.k === "beam") {
      var b1 = sx(-1.5, s), b2 = sx(1.5, s);
      ctx.fillStyle = "#0e1424"; ctx.fillRect(b1, y - u * 0.9, u * 0.1, u * 0.9); ctx.fillRect(b2 - u * 0.1, y - u * 0.9, u * 0.1, u * 0.9);
      hazard(b1, y - u * 0.9, b2 - b1, u * 0.34, u);
      ctx.fillStyle = "#fff"; ctx.font = "bold " + Math.max(7, u * 0.15) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("SLIDE", x, y - u * 0.73);
    } else if (o.k === "gear") {
      gear(x, y - u * 0.48 - 0, u * 0.17, clock * 3 + o.z * 0.01);
    } else if (o.k === "battery") {
      ctx.fillStyle = "#1b4fd8"; rr(x - u * 0.16, y - u * 0.62, u * 0.32, u * 0.4, u * 0.05); ctx.fill();
      ctx.fillStyle = "#ffc933"; ctx.beginPath(); ctx.moveTo(x + u * 0.02, y - u * 0.58); ctx.lineTo(x - u * 0.07, y - u * 0.4); ctx.lineTo(x, y - u * 0.4); ctx.lineTo(x - u * 0.03, y - u * 0.26); ctx.lineTo(x + u * 0.08, y - u * 0.46); ctx.lineTo(x + u * 0.01, y - u * 0.46); ctx.closePath(); ctx.fill();
    } else if (o.k === "bumper") {
      ctx.fillStyle = "#2456ff"; rr(x - u * 0.28, y - u * 0.5, u * 0.56, u * 0.2, u * 0.07); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold " + Math.max(6, u * 0.12) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("6904", x, y - u * 0.4);
    }
    ctx.globalAlpha = 1;
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function gear(x, y, r, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = "#ffc933";
    for (var i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-r * 0.2, -r * 1.25, r * 0.4, r * 0.5); }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.fillStyle = "#7a5b00"; ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    var x = sx(run.lane, 1), u = laneW * 0.64;
    var jy = run.jy * laneW, sliding = run.slide > 0;
    var y = groundY - jy;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(x, groundY + 4, u * 0.55 * (1 - Math.min(0.5, run.jy * 0.3)), u * 0.1, 0, 0, 7); ctx.fill();
    if (run.inv > 0 && Math.floor(clock * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    var h = sliding ? u * 0.3 : u * 0.52, bob = state === "play" ? Math.sin(clock * 22) * 1.2 : 0;
    var tilt = (run.laneTarget - run.lane) * 0.12;
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(tilt);
    // wheels
    ctx.fillStyle = "#0b0e16";
    [-0.42, 0.42].forEach(function (sd) { rr(x * 0 + sd * u - u * 0.09, -u * 0.16, u * 0.18, u * 0.16, 3); ctx.fill(); });
    // chassis
    ctx.fillStyle = "#2a3550"; rr(-u * 0.5, -h - u * 0.1, u, h, u * 0.06); ctx.fill();
    ctx.fillStyle = "#ffc933"; ctx.fillRect(-u * 0.5, -h - u * 0.1, u, u * 0.05);
    // turret / shooter
    if (!sliding) {
      ctx.fillStyle = "#3a4a70"; rr(-u * 0.26, -h - u * 0.34, u * 0.52, u * 0.26, u * 0.05); ctx.fill();
      ctx.fillStyle = "#ffc933"; ctx.beginPath(); ctx.arc(0, -h - u * 0.21, u * 0.1, 0, 7); ctx.fill();
      ctx.strokeStyle = "#8aa3d8"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(u * 0.3, -h - u * 0.1); ctx.lineTo(u * 0.3, -h - u * 0.5); ctx.stroke();
      ctx.fillStyle = state === "dying" ? "#f44" : "#4dffb0"; ctx.beginPath(); ctx.arc(u * 0.3, -h - u * 0.52, 3.2, 0, 7); ctx.fill();
    }
    // bumper
    ctx.fillStyle = run.bumper > 0 ? "#2456ff" : "#59606e"; rr(-u * 0.56, -u * 0.2, u * 1.12, u * 0.17, u * 0.06); ctx.fill();
    if (run.bumper > 1) { ctx.strokeStyle = "#9bb8ff"; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = "#fff"; ctx.font = "bold " + Math.max(7, u * 0.12) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("6904", 0, -u * 0.115);
    ctx.restore();
    ctx.globalAlpha = 1;
    if (run.battery > 0) { ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + Math.sin(clock * 12) * 0.3; ctx.beginPath(); ctx.ellipse(x, y - u * 0.35, u * 0.75, u * 0.6, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  }

  function drawHUD() {
    ctx.textBaseline = "top"; ctx.textAlign = "left";
    ctx.fillStyle = "#fff"; ctx.font = "800 22px system-ui"; ctx.shadowColor = "#000a"; ctx.shadowBlur = 6;
    ctx.fillText(String(run.score), 62, 12);
    ctx.font = "600 12px system-ui"; ctx.fillStyle = "#cfe0ff"; ctx.fillText(Math.floor(run.dist / 90) + " m", 62, 38);
    ctx.textAlign = "center"; ctx.font = "800 18px system-ui"; ctx.fillStyle = "#ffc933"; ctx.fillText(run.gears + " gears", W / 2 + 10, 14);
    ctx.shadowBlur = 0;
    // bumper pips
    for (var i = 0; i < 2; i++) { ctx.fillStyle = i < run.bumper ? "#2456ff" : "#ffffff22"; rr(12 + i * 22, 52, 18, 8, 3); ctx.fill(); }
    if (run.battery > 0) { ctx.fillStyle = "#38bdf8"; ctx.fillRect(12, 66, 44 * (run.battery / 8), 5); }
    if (run.t < 3.5 && state === "play") { ctx.globalAlpha = Math.max(0, 1 - run.t / 3.5); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "700 14px system-ui"; ctx.fillText("swipe or arrow keys", W / 2, H * 0.5); ctx.globalAlpha = 1; }
  }

  function render() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    var list = objs.slice().sort(function (a, b) { return b.z - a.z; });
    var playerDrawn = false;
    for (var i = 0; i < list.length; i++) {
      if (!playerDrawn && list[i].z < 0) { drawPlayer(); playerDrawn = true; }
      drawObj(list[i]);
    }
    if (!playerDrawn) drawPlayer();
    parts.forEach(function (q) { ctx.globalAlpha = Math.max(0, q.life * 1.6); ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, q.r, q.r); }); ctx.globalAlpha = 1;
    if (state === "play" || state === "dying") drawHUD();
    ctx.restore();
    if (flash > 0) { ctx.fillStyle = "rgba(255,80,40," + Math.min(0.5, flash * 0.6) + ")"; ctx.fillRect(0, 0, W, H); }
  }

  /* ---------- loop ---------- */
  var last = 0;
  function frame(ts) {
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    update(dt); render();
    requestAnimationFrame(frame);
  }

  /* ---------- flow, overlays, logging ---------- */
  function show(id) { ["ovStart", "ovDead", "ovLb"].forEach(function (x) { $(x).classList.toggle("on", x === id); }); }
  function clean(s, n) { return String(s || "").replace(/[<>&"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, n); }

  function startRun() {
    reset(); state = "play"; show(null); last = 0;
    best = Number(localStorage.getItem("tw_best_" + pkey(player))) || 0;
  }

  function showDead() {
    state = "dead";
    var sc = run.score, newBest = sc > best;
    if (newBest) { best = sc; try { localStorage.setItem("tw_best_" + pkey(player), String(best)); } catch (e) {} }
    $("dTitle").textContent = newBest && sc > 0 ? "New best!" : "Run over";
    $("dWho").textContent = player.name + (player.team ? " | " + player.team : "");
    $("dScore").textContent = sc; $("dBest").textContent = best;
    $("dDist").textContent = Math.floor(run.dist / 90) + " m"; $("dGears").textContent = run.gears;
    $("dFact").textContent = FACTS[Math.floor(Math.random() * FACTS.length)];
    show("ovDead");
    logPlay();
  }

  function logPlay() {
    var rec = { when: new Date().toISOString(), name: player.name, team: player.team, score: run.score, gears: run.gears, distance: Math.floor(run.dist / 90), seconds: Math.round(run.t), device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "phone/tablet" : "computer" };
    try { TW.store.upsert("plays", Object.assign({}, rec)); } catch (e) {}
    if (TW.api) TW.api.logPlay(rec);
  }

  function tryStart() {
    var n = clean($("pName").value, 20), t = clean($("pTeam").value, 24);
    if (!n) { $("err").textContent = "Type a first name or nickname so we can count your runs."; $("pName").focus(); return; }
    if (!t) { $("err").textContent = "Add your team number or school (type 'none' if you don't have one)."; $("pTeam").focus(); return; }
    $("err").textContent = "";
    player = { name: n, team: t };
    try { localStorage.setItem("tw_player", JSON.stringify(player)); } catch (e) {}
    startRun();
  }

  /* leaderboard: merges this device's plays with the team sheet's top scores when available */
  function openLeaderboard(back) {
    var map = {};
    function add(n, t, s) { var k = (n + "|" + t).toLowerCase(); if (!map[k] || s > map[k].s) map[k] = { n: n, t: t, s: Number(s) || 0 }; }
    try { TW.store.rows("plays").forEach(function (p) { add(p.name, p.team, p.score); }); } catch (e) {}
    function draw(remote) {
      if (remote && remote.top) remote.top.forEach(function (p) { add(p.name, p.team, p.score); });
      var list = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 10);
      var ol = $("lbList"); ol.innerHTML = "";
      if (!list.length) ol.innerHTML = '<li><span class="t">No runs yet. Be the first.</span></li>';
      list.forEach(function (p, i) {
        var li = document.createElement("li");
        li.innerHTML = '<span class="n">' + (i + 1) + '</span><span></span><span class="s"></span>';
        li.children[1].textContent = p.n; var tt = document.createElement("span"); tt.className = "t"; tt.textContent = p.t; li.children[1].appendChild(tt);
        li.children[2].textContent = p.s; ol.appendChild(li);
      });
      var st = remote && remote.stats ? remote.stats : localStats();
      $("lbSub").textContent = st.plays + " runs by " + st.players + " players so far";
    }
    draw(null); show("ovLb");
    $("lbClose").onclick = function () { show(back); };
    TW.api && TW.api.leaderboard().then(function (r) { if (r && r.ok) draw(r); });
  }
  function localStats() {
    var rows = []; try { rows = TW.store.rows("plays"); } catch (e) {}
    var u = {}; rows.forEach(function (p) { u[(p.name + "|" + p.team).toLowerCase()] = 1; });
    return { plays: rows.length, players: Object.keys(u).length };
  }
  function refreshStartInfo() {
    var st = localStats(); $("plays").textContent = st.plays ? st.plays + " runs by " + st.players + " players on this device so far." : "";
    TW.api && TW.api.leaderboard().then(function (r) { if (r && r.ok && r.stats) $("plays").textContent = r.stats.plays + " runs by " + r.stats.players + " players so far."; });
  }

  $("goBtn").onclick = tryStart;
  $("againBtn").onclick = startRun;
  $("whoBtn").onclick = function () { state = "menu"; reset(); show("ovStart"); refreshStartInfo(); };
  $("lbBtn").onclick = function () { openLeaderboard("ovStart"); };
  $("lb2Btn").onclick = function () { openLeaderboard("ovDead"); };
  $("mute").onclick = function () { muted = !muted; try { localStorage.setItem("tw_mute", muted ? "1" : "0"); } catch (e) {} $("mute").textContent = muted ? "Mute" : "Snd"; };
  $("mute").textContent = muted ? "Mute" : "Snd";
  $("pName").value = player.name || ""; $("pTeam").value = player.team || "";

  window.__tw = { get run() { return run; }, get state() { return state; }, act: act, objs: function () { return objs; } };  // debugging hook for tests

  resize(); refreshStartInfo(); requestAnimationFrame(frame);
})();

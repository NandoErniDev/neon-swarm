/* NEON SWARM - arena survival shooter. Vanilla JS + Canvas 2D. MIT licensed. */
(function () {
  'use strict';

  var cv = document.getElementById('game');
  var ctx = cv.getContext('2d', { alpha: false });
  function $(id) { return document.getElementById(id); }

  var ui = {
    time: $('hud-time'), kills: $('hud-kills'), score: $('hud-score'), level: $('hud-level'),
    best: $('hud-best'), hpFill: $('hp-fill'), hpText: $('hp-text'), xpFill: $('xp-fill'),
    choices: $('choices'), levelRound: $('level-round'), overScore: $('over-score'),
    overStats: $('over-stats'), overBest: $('over-best'), startBest: $('start-best'), mute: $('mute'),
    screens: {
      start: $('screen-start'), levelup: $('screen-levelup'),
      pause: $('screen-pause'), over: $('screen-over')
    }
  };

  var KB = 'neon-swarm-best';
  var KM = 'neon-swarm-muted';
  var TAU = Math.PI * 2;
  var DCD = 2.4;
  var DSP = 780;
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var V = { w: 0, h: 0 };
  var state = 'start';
  var player = null;
  var enemies = [];
  var bullets = [];
  var ebullets = [];
  var gems = [];
  var heals = [];
  var parts = [];
  var texts = [];
  var trail = [];
  var time = 0, kills = 0, score = 0, spawnCd = 0, shake = 0, hitFlash = 0;
  var bossCd = 70, bossN = 0, nextId = 1;
  var used = {}, choices = [], pending = 0, best = 0, muted = false, last = 0, lastTap = 0;
  var keys = Object.create(null);
  var joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(t) { var s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + pad(s % 60); }

  function getBest() { try { return parseInt(window.localStorage.getItem(KB) || '0', 10) || 0; } catch (e) { return 0; } }
  function storeBest(v) { try { window.localStorage.setItem(KB, String(v)); } catch (e) {} }
  function readMuted() { try { return window.localStorage.getItem(KM) === '1'; } catch (e) { return false; } }
  function storeMuted(v) { try { window.localStorage.setItem(KM, v ? '1' : '0'); } catch (e) {} }

  /* ---------- audio ---------- */

  var actx = null;

  function unlock() {
    if (!actx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (C) { try { actx = new C(); } catch (e) { actx = null; } }
    }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
  }

  function blip(f, d, ty, gn) {
    if (muted || !actx) return;
    try {
      var o = actx.createOscillator(), g = actx.createGain(), n = actx.currentTime;
      o.type = ty || 'sine';
      o.frequency.setValueAtTime(f, n);
      g.gain.setValueAtTime(gn || .04, n);
      g.gain.exponentialRampToValueAtTime(.0001, n + d);
      o.connect(g);
      g.connect(actx.destination);
      o.start(n);
      o.stop(n + d + .02);
    } catch (e) {}
  }

  /* ---------- player ---------- */

  function makePlayer() {
    return {
      x: 0, y: 0, r: 13, speed: 238,
      hp: 150, maxHp: 150,
      level: 1, xp: 0, xpNext: 5,
      fireRate: 3, fireCd: .3,
      dmg: 14, shots: 1, pierce: 0, bSpeed: 680,
      pickup: 86, crit: .06, regen: .25, armor: 0,
      invuln: 0, angle: -Math.PI / 2,
      dashCd: 0, dash: 0, dx: 0, dy: 0, flash: 0
    };
  }

  var UPGRADES = [
    { id: 'dmg', name: 'Kaliber', desc: '+25 % Schaden', max: 8, apply: function () { player.dmg *= 1.25; } },
    { id: 'rate', name: 'Feuerrate', desc: '+18 % Schussrate', max: 8, apply: function () { player.fireRate *= 1.18; } },
    { id: 'multi', name: 'Salve', desc: '+1 Projektil pro Schuss', max: 4, apply: function () { player.shots += 1; } },
    { id: 'pierce', name: 'Durchschlag', desc: 'Projektile durchbohren einen Gegner mehr', max: 5, apply: function () { player.pierce += 1; } },
    { id: 'speed', name: 'Antrieb', desc: '+12 % Tempo', max: 6, apply: function () { player.speed *= 1.12; } },
    { id: 'hp', name: 'Panzerung', desc: '+35 max. LP und heilt 35', max: 8, apply: function () { player.maxHp += 35; player.hp = Math.min(player.maxHp, player.hp + 35); } },
    { id: 'armor', name: 'Schildmatrix', desc: '-10 % erlittener Schaden', max: 4, apply: function () { player.armor = Math.min(.4, player.armor + .1); } },
    { id: 'regen', name: 'Regeneration', desc: '+0.8 LP pro Sekunde', max: 5, apply: function () { player.regen += .8; } },
    { id: 'magnet', name: 'Magnetfeld', desc: '+45 Sammelradius', max: 5, apply: function () { player.pickup += 45; } },
    { id: 'crit', name: 'Praezision', desc: '+8 % kritische Treffer', max: 6, apply: function () { player.crit += .08; } },
    { id: 'velocity', name: 'Ueberschall', desc: '+20 % Projektilgeschwindigkeit', max: 5, apply: function () { player.bSpeed *= 1.2; } }
  ];

  /* ---------- screens ---------- */

  function show(name) {
    for (var k in ui.screens) {
      if (Object.prototype.hasOwnProperty.call(ui.screens, k)) ui.screens[k].classList.toggle('on', k === name);
    }
  }

  function hide() {
    for (var k in ui.screens) {
      if (Object.prototype.hasOwnProperty.call(ui.screens, k)) ui.screens[k].classList.remove('on');
    }
  }

  function startGame() {
    player = makePlayer();
    enemies.length = 0;
    bullets.length = 0;
    ebullets.length = 0;
    gems.length = 0;
    heals.length = 0;
    parts.length = 0;
    texts.length = 0;
    trail.length = 0;
    time = 0;
    kills = 0;
    score = 0;
    spawnCd = .5;
    shake = 0;
    hitFlash = 0;
    bossCd = 70;
    bossN = 0;
    nextId = 1;
    used = {};
    choices = [];
    pending = 0;
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    state = 'playing';
    hide();
    unlock();
    last = performance.now();
    hud();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      show('pause');
    } else if (state === 'paused') {
      state = 'playing';
      hide();
      last = performance.now();
    }
  }

  function toggleMute() {
    muted = !muted;
    storeMuted(muted);
    ui.mute.textContent = muted ? 'Ton aus' : 'Ton an';
    ui.mute.classList.toggle('off', muted);
    if (!muted) blip(660, .08, 'sine', .04);
  }

  /* ---------- spawning ---------- */

  function spawnTick(dt) {
    spawnCd -= dt;
    if (spawnCd <= 0 && enemies.length < 170) {
      spawnCd = Math.max(.26, 1.05 - time * .006);
      var n = 1 + Math.floor(time / 55);
      for (var i = 0; i < n; i++) spawnEnemy();
    }
    if (bossCd <= 0) {
      bossCd = 62;
      spawnBoss();
    }
  }

  function spawnEnemy() {
    var radius = Math.hypot(V.w, V.h) * .56 + 80;
    var a = Math.random() * TAU;
    var roll = Math.random();
    var type = 'grunt';
    if (time > 22 && roll < .2) type = 'dart';
    else if (time > 38 && roll > .86) type = 'brute';
    var diff = 1 + time / 58;
    var base;
    if (type === 'dart') base = { r: 9, hp: 12, speed: 158, dmg: 4, col: '#ffb347' };
    else if (type === 'brute') base = { r: 22, hp: 96, speed: 46, dmg: 11, col: '#a06bff' };
    else base = { r: 13, hp: 20, speed: 78, dmg: 6, col: '#ff5c8a' };
    enemies.push({
      id: nextId++, type: type,
      x: player.x + Math.cos(a) * radius,
      y: player.y + Math.sin(a) * radius,
      r: base.r, hp: base.hp * diff, maxHp: base.hp * diff,
      speed: base.speed * rand(.9, 1.12),
      dmg: base.dmg, col: base.col,
      flash: 0, kx: 0, ky: 0, wob: Math.random() * TAU, shootCd: 2.4
    });
  }

  function spawnBoss() {
    var radius = Math.hypot(V.w, V.h) * .56 + 110;
    var a = Math.random() * TAU;
    var hp = 340 * (1 + bossN * .8);
    bossN += 1;
    enemies.push({
      id: nextId++, type: 'boss',
      x: player.x + Math.cos(a) * radius,
      y: player.y + Math.sin(a) * radius,
      r: 46, hp: hp, maxHp: hp,
      speed: 40, dmg: 15, col: '#ff3d6e',
      flash: 0, kx: 0, ky: 0, wob: 0, shootCd: 2.2
    });
    addText(player.x, player.y - 110, 'BOSS', '#ff3d6e', 44);
    shake = Math.max(shake, 14);
    blip(70, .5, 'sawtooth', .06);
  }

  /* ---------- combat ---------- */

  function nearest(x, y, maxD) {
    var found = null, bestD = maxD * maxD;
    for (var i = 0; i < enemies.length; i++) {
      var d = dist2(x, y, enemies[i].x, enemies[i].y);
      if (d < bestD) { bestD = d; found = enemies[i]; }
    }
    return found;
  }

  function fire(target) {
    var p = player;
    var base = Math.atan2(target.y - p.y, target.x - p.x);
    for (var i = 0; i < p.shots; i++) {
      var a = base + (i - (p.shots - 1) / 2) * .1;
      var crit = Math.random() < p.crit;
      bullets.push({
        x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * p.bSpeed, vy: Math.sin(a) * p.bSpeed,
        r: 4, dmg: p.dmg * (crit ? 2.2 : 1), crit: crit,
        pierce: p.pierce, hit: [], life: 1.5
      });
    }
    p.flash = .07;
    blip(560, .045, 'square', .02);
  }

  function bossShoot(e) {
    var base = Math.atan2(player.y - e.y, player.x - e.x);
    for (var i = 0; i < 10; i++) {
      var a = base + (i / 10) * TAU;
      ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 175, vy: Math.sin(a) * 175, r: 7, dmg: 7, life: 4 });
    }
    blip(95, .22, 'sawtooth', .03);
  }

  function hurt(amount) {
    var p = player;
    if (state !== 'playing' || p.invuln > 0) return;
    var dmg = amount * (1 - p.armor);
    p.hp -= dmg;
    p.invuln = 1;
    hitFlash = .35;
    shake = Math.max(shake, 9);
    burst(p.x, p.y, 12, '#ff3d6e');
    addText(p.x, p.y - 28, '-' + Math.round(dmg), '#ff89a6', 18);
    blip(150, .14, 'sawtooth', .05);
    if (p.hp <= 0) die();
  }

  function killEnemy(i) {
    var e = enemies[i];
    if (!e) return;
    enemies.splice(i, 1);
    kills += 1;
    var worth = e.type === 'boss' ? 1200 : e.type === 'brute' ? 60 : 20;
    score += worth;
    burst(e.x, e.y, e.type === 'boss' ? 70 : 16, e.col);
    burst(e.x, e.y, e.type === 'boss' ? 20 : 5, '#ffffff');
    shake = Math.max(shake, e.type === 'boss' ? 18 : 3);
    dropGems(e);
    var chance = e.type === 'boss' ? 1 : e.type === 'brute' ? .5 : .09;
    if (Math.random() < chance) dropHeal(e.x, e.y, e.type === 'boss' ? 3 : 1);
    if (e.type === 'boss') {
      addText(e.x, e.y - 70, '+' + worth, '#c8f04a', 28);
      blip(220, .4, 'triangle', .06);
    }
  }

  function dropGems(e) {
    var n = e.type === 'boss' ? 12 : e.type === 'brute' ? 3 : 1;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, s = rand(20, 90);
      gems.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, val: e.type === 'boss' ? 4 : 1, r: 5, t: 0 });
    }
  }

  function dropHeal(x, y, n) {
    if (heals.length > 36) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      heals.push({ x: x, y: y, vx: Math.cos(a) * rand(40, 90), vy: Math.sin(a) * rand(40, 90), t: 0, life: 24 });
    }
  }

  /* ---------- update ---------- */

  function update(dt) {
    time += dt;
    bossCd -= dt;
    var p = player;

    p.dashCd = Math.max(0, p.dashCd - dt);
    p.flash = Math.max(0, p.flash - dt);

    if (p.dash > 0) {
      p.dash -= dt;
      p.x += p.dx * DSP * dt;
      p.y += p.dy * DSP * dt;
      trail.push({ x: p.x, y: p.y, life: .28, max: .28 });
      if (Math.random() < .7) burst(p.x, p.y, 1, '#6ef0ff');
    } else {
      var ix = 0, iy = 0;
      if (keys.a || keys.arrowleft) ix -= 1;
      if (keys.d || keys.arrowright) ix += 1;
      if (keys.w || keys.arrowup) iy -= 1;
      if (keys.s || keys.arrowdown) iy += 1;
      if (joy.active) { ix = joy.x; iy = joy.y; }
      var mag = Math.hypot(ix, iy);
      if (mag > .05) {
        var step = p.speed * Math.min(1, mag) * dt;
        p.x += (ix / mag) * step;
        p.y += (iy / mag) * step;
      }
    }

    if (p.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
    if (p.invuln > 0) p.invuln -= dt;

    p.fireCd -= dt;
    var targ = nearest(p.x, p.y, 720);
    if (targ) p.angle = Math.atan2(targ.y - p.y, targ.x - p.x);
    if (targ && p.fireCd <= 0) { p.fireCd = 1 / p.fireRate; fire(targ); }

    spawnTick(dt);
    updateEnemies(dt);
    if (state !== 'playing') return;
    updateBullets(dt);
    updateEnemyBullets(dt);
    if (state !== 'playing') return;
    updateGems(dt);
    updateHeals(dt);
    updateParticles(dt);
    updateTexts(dt);

    if (pending > 0) openLevelUp();
    hud();
  }

  function updateEnemies(dt) {
    var p = player;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      e.x += ((dx / d) * e.speed + e.kx) * dt;
      e.y += ((dy / d) * e.speed + e.ky) * dt;
      e.kx *= .86;
      e.ky *= .86;
      if (e.flash > 0) e.flash -= dt;

      if (e.type === 'boss') {
        e.shootCd -= dt;
        if (e.shootCd <= 0) { e.shootCd = 2.4; bossShoot(e); }
      }

      if (d < e.r + p.r) {
        hurt(e.dmg);
        if (state !== 'playing') return;
      }
    }
  }

  function updateBullets(dt) {
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) { bullets.splice(i, 1); continue; }

      var gone = false;
      for (var j = enemies.length - 1; j >= 0 && !gone; j--) {
        var e = enemies[j];
        if (b.hit.indexOf(e.id) !== -1) continue;
        var rr = e.r + b.r;
        if (dist2(b.x, b.y, e.x, e.y) > rr * rr) continue;

        e.hp -= b.dmg;
        e.flash = .1;
        e.kx += b.vx * (e.type === 'boss' ? .012 : .05);
        e.ky += b.vy * (e.type === 'boss' ? .012 : .05);
        b.hit.push(e.id);
        addText(e.x, e.y - e.r - 6, String(Math.round(b.dmg)), b.crit ? '#ffffff' : '#c8f04a', b.crit ? 22 : 16);
        burst(b.x, b.y, b.crit ? 8 : 4, b.crit ? '#ffffff' : '#c8f04a');
        blip(b.crit ? 1180 : 780, .04, 'square', .012);

        if (e.hp <= 0) killEnemy(j);
        if (b.hit.length > b.pierce) { bullets.splice(i, 1); gone = true; }
      }
    }
  }

  function updateEnemyBullets(dt) {
    var p = player;
    for (var i = ebullets.length - 1; i >= 0; i--) {
      var b = ebullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      var rr = b.r + p.r;
      if (dist2(b.x, b.y, p.x, p.y) < rr * rr && p.invuln <= 0) {
        ebullets.splice(i, 1);
        hurt(b.dmg);
        if (state !== 'playing') return;
        continue;
      }
      if (b.life <= 0) ebullets.splice(i, 1);
    }
  }

  function updateGems(dt) {
    var p = player;
    for (var i = gems.length - 1; i >= 0; i--) {
      var g = gems[i];
      g.t += dt;
      var dx = p.x - g.x, dy = p.y - g.y;
      var d2 = dx * dx + dy * dy;
      if (d2 < p.pickup * p.pickup) {
        var d = Math.sqrt(d2) || 1;
        var pull = 360 + (1 - Math.min(1, d / p.pickup)) * 520;
        g.x += (dx / d) * pull * dt;
        g.y += (dy / d) * pull * dt;
      } else {
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.vx *= .94;
        g.vy *= .94;
      }
      dx = p.x - g.x;
      dy = p.y - g.y;
      if (dx * dx + dy * dy < (p.r + 12) * (p.r + 12)) {
        gems.splice(i, 1);
        score += 5;
        p.xp += g.val;
        blip(900 + Math.random() * 120, .045, 'sine', .016);
        while (p.xp >= p.xpNext) {
          p.xp -= p.xpNext;
          p.level += 1;
          p.xpNext = Math.round(5 + p.level * 4.2);
          pending += 1;
        }
        continue;
      }
      if (g.t > 45) gems.splice(i, 1);
    }
  }

  function updateHeals(dt) {
    var p = player;
    for (var i = heals.length - 1; i >= 0; i--) {
      var h = heals[i];
      h.t += dt;
      h.life -= dt;
      var dx = p.x - h.x, dy = p.y - h.y;
      var d2 = dx * dx + dy * dy;
      if (d2 < (p.pickup * .9) * (p.pickup * .9)) {
        var d = Math.sqrt(d2) || 1;
        h.x += (dx / d) * 430 * dt;
        h.y += (dy / d) * 430 * dt;
      } else {
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vx *= .93;
        h.vy *= .93;
      }
      dx = p.x - h.x;
      dy = p.y - h.y;
      if (dx * dx + dy * dy < (p.r + 16) * (p.r + 16)) {
        var heal = Math.round(p.maxHp * .12) + 6;
        p.hp = Math.min(p.maxHp, p.hp + heal);
        addText(p.x, p.y - 30, '+' + heal + ' LP', '#7dffb2', 18);
        burst(p.x, p.y, 8, '#7dffb2');
        blip(620, .12, 'sine', .04);
        heals.splice(i, 1);
        continue;
      }
      if (h.life <= 0) heals.splice(i, 1);
    }
  }

  /* ---------- effects ---------- */

  function burst(x, y, n, color) {
    var count = reduced ? Math.ceil(n / 2) : n;
    for (var i = 0; i < count; i++) {
      if (parts.length > 560) return;
      var a = Math.random() * TAU, s = rand(40, 230);
      parts.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rand(.25, .6), max: .6,
        r: rand(1.4, 3.4), col: color
      });
    }
  }

  function updateParticles(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= .94;
      p.vy *= .94;
      p.life -= dt;
      if (p.life <= 0) parts.splice(i, 1);
    }
    for (var j = trail.length - 1; j >= 0; j--) {
      trail[j].life -= dt;
      if (trail[j].life <= 0) trail.splice(j, 1);
    }
  }

  function addText(x, y, txt, col, size) {
    if (texts.length > 60) texts.shift();
    texts.push({ x: x, y: y, txt: txt, col: col, size: size || 16, life: .9, max: .9 });
  }

  function updateTexts(dt) {
    for (var i = texts.length - 1; i >= 0; i--) {
      var t = texts[i];
      t.y -= 46 * dt;
      t.life -= dt;
      if (t.life <= 0) texts.splice(i, 1);
    }
  }

  /* ---------- level up ---------- */

  function openLevelUp() {
    if (state !== 'playing' && state !== 'levelup') return;
    state = 'levelup';

    var pool = [];
    for (var i = 0; i < UPGRADES.length; i++) {
      if ((used[UPGRADES[i].id] || 0) < UPGRADES[i].max) pool.push(UPGRADES[i]);
    }

    var picks = [];
    while (picks.length < 3 && pool.length > 0) {
      picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    if (picks.length === 0) {
      picks.push({ id: 'heal', name: 'Reparatur', desc: 'Heilt vollstaendig', max: 9, apply: function () { player.hp = player.maxHp; } });
    }

    choices = picks;
    ui.levelRound.textContent = String(player.level);
    ui.choices.innerHTML = '';

    for (var j = 0; j < picks.length; j++) {
      var k = picks[j];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'card';

      var num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(j + 1);

      var title = document.createElement('strong');
      title.textContent = k.name;

      var desc = document.createElement('span');
      desc.className = 'desc';
      desc.textContent = k.desc;

      var lvl = document.createElement('span');
      lvl.className = 'lvl';
      lvl.textContent = (used[k.id] || 0) + '/' + k.max;

      b.appendChild(num);
      b.appendChild(title);
      b.appendChild(desc);
      b.appendChild(lvl);
      b.addEventListener('click', makePick(j));
      ui.choices.appendChild(b);
    }

    blip(520, .08, 'triangle', .03);
    show('levelup');
  }

  function makePick(index) {
    return function () { pick(index); };
  }

  function pick(index) {
    if (state !== 'levelup') return;
    var u = choices[index];
    if (!u) return;
    u.apply();
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * .08);
    used[u.id] = (used[u.id] || 0) + 1;
    pending = Math.max(0, pending - 1);
    blip(760, .09, 'triangle', .045);
    if (pending > 0) {
      openLevelUp();
      return;
    }
    state = 'playing';
    hide();
    last = performance.now();
  }

  /* ---------- death ---------- */

  function die() {
    state = 'dead';
    player.hp = 0;
    shake = 22;
    trail.length = 0;
    burst(player.x, player.y, 60, '#c8f04a');
    blip(200, .5, 'sawtooth', .06);

    var final = Math.floor(score);
    if (final > best) {
      best = final;
      storeBest(best);
    }

    ui.overScore.textContent = final.toLocaleString('de-CH');
    ui.overStats.textContent = fmt(time) + ' ueberlebt - ' + kills + ' Kills - Level ' + player.level;
    ui.overBest.textContent = 'Bestleistung ' + best.toLocaleString('de-CH');
    ui.startBest.textContent = 'Bestleistung ' + best.toLocaleString('de-CH');
    ui.best.textContent = 'Best ' + best;
    show('over');
  }

  function hud() {
    var p = player;
    ui.time.textContent = fmt(time);
    ui.kills.textContent = String(kills);
    ui.score.textContent = Math.floor(score).toLocaleString('de-CH');
    ui.level.textContent = String(p.level);

    var hpPct = clamp(p.hp / p.maxHp, 0, 1) * 100;
    ui.hpFill.style.width = hpPct + '%';
    if (hpPct < 32) ui.hpFill.classList.add('low');
    else ui.hpFill.classList.remove('low');
    ui.hpText.textContent = Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxHp + ' LP';
    ui.xpFill.style.width = clamp(p.xp / p.xpNext, 0, 1) * 100 + '%';
    ui.best.textContent = 'Best ' + best;
  }

  /* ---------- render ---------- */

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    V.w = window.innerWidth;
    V.h = window.innerHeight;
    cv.width = Math.round(V.w * dpr);
    cv.height = Math.round(V.h * dpr);
    cv.style.width = V.w + 'px';
    cv.style.height = V.h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (window.NEON_GFX) window.NEON_GFX.resize(V.w, V.h);
  }

  function draw() {
    if (!window.NEON_GFX) return;
    window.NEON_GFX.draw({
      ctx: ctx, w: V.w, h: V.h, time: time, state: state,
      player: player, enemies: enemies, bullets: bullets, ebullets: ebullets,
      gems: gems, heals: heals, parts: parts, texts: texts, trail: trail,
      shake: shake, hitFlash: hitFlash, joy: joy
    });
  }

  function loop(now) {
    window.requestAnimationFrame(loop);
    var dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > .05) dt = .05;
    if (state === 'playing') update(dt);
    shake *= Math.pow(.015, dt);
    if (shake < .4) shake = 0;
    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
    draw();
  }

  /* ---------- input ---------- */

  function tryDash() {
    var p = player;
    if (state !== 'playing' || p.dashCd > 0) return;
    var ax = 0, ay = 0;
    if (keys.a || keys.arrowleft) ax -= 1;
    if (keys.d || keys.arrowright) ax += 1;
    if (keys.w || keys.arrowup) ay -= 1;
    if (keys.s || keys.arrowdown) ay += 1;
    if (joy.active) { ax = joy.x; ay = joy.y; }
    if (!ax && !ay) { ax = Math.cos(p.angle); ay = Math.sin(p.angle); }
    var m = Math.hypot(ax, ay) || 1;
    p.dx = ax / m;
    p.dy = ay / m;
    p.dash = .16;
    p.dashCd = DCD;
    p.invuln = Math.max(p.invuln, .38);
    burst(p.x, p.y, 14, '#6ef0ff');
    shake = Math.max(shake, 5);
    blip(980, .09, 'triangle', .035);
  }

  window.addEventListener('keydown', function (e) {
    if (!e.key) return;
    var k = e.key.toLowerCase();
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
    keys[k] = true;

    if (state === 'playing' && (k === ' ' || k === 'shift')) {
      tryDash();
    } else if (k === 'escape' || k === 'p') {
      if (state === 'playing' || state === 'paused') togglePause();
    } else if (k === 'm') {
      toggleMute();
    } else if (k === 'r' && state === 'dead') {
      startGame();
    } else if ((k === ' ' || k === 'enter') && state === 'start') {
      startGame();
    } else if (state === 'levelup' && (k === '1' || k === '2' || k === '3')) {
      pick(parseInt(k, 10) - 1);
    }
  });

  window.addEventListener('keyup', function (e) {
    if (!e.key) return;
    keys[e.key.toLowerCase()] = false;
  });

  window.addEventListener('blur', function () { keys = Object.create(null); });

  cv.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    var now = performance.now();
    if (now - lastTap < 280) {
      lastTap = 0;
      tryDash();
      return;
    }
    lastTap = now;
    joy.active = true;
    joy.id = e.pointerId;
    joy.ox = e.clientX;
    joy.oy = e.clientY;
    joy.x = 0;
    joy.y = 0;
    if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (err) {} }
  });

  cv.addEventListener('pointermove', function (e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    var dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    var len = Math.hypot(dx, dy), max = 58;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    joy.x = dx / max;
    joy.y = dy / max;
  });

  function endJoy(e) {
    if (joy.id === e.pointerId) {
      joy.active = false;
      joy.id = null;
      joy.x = 0;
      joy.y = 0;
    }
  }

  cv.addEventListener('pointerup', endJoy);
  cv.addEventListener('pointercancel', endJoy);

  document.getElementById('btn-start').addEventListener('click', startGame);
  document.getElementById('btn-again').addEventListener('click', startGame);
  document.getElementById('btn-quit').addEventListener('click', startGame);
  document.getElementById('btn-resume').addEventListener('click', togglePause);
  ui.mute.addEventListener('click', toggleMute);

  window.addEventListener('resize', resize);

  /* ---------- boot ---------- */

  best = getBest();
  muted = readMuted();
  ui.mute.textContent = muted ? 'Ton aus' : 'Ton an';
  ui.mute.classList.toggle('off', muted);
  ui.best.textContent = 'Best ' + best;
  ui.startBest.textContent = 'Bestleistung ' + best;

  player = makePlayer();
  resize();
  hud();
  last = performance.now();
  window.requestAnimationFrame(loop);
})();

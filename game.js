/* NEON SWARM - arena survival shooter.
   Vanilla JS + Canvas 2D. No dependencies, no build step. MIT licensed. */

(function () {
  'use strict';

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d', { alpha: false });

  function $(id) { return document.getElementById(id); }

  var ui = {
    time: $('hud-time'),
    kills: $('hud-kills'),
    score: $('hud-score'),
    level: $('hud-level'),
    best: $('hud-best'),
    hpFill: $('hp-fill'),
    hpText: $('hp-text'),
    xpFill: $('xp-fill'),
    choices: $('choices'),
    levelRound: $('level-round'),
    overScore: $('over-score'),
    overStats: $('over-stats'),
    overBest: $('over-best'),
    startBest: $('start-best'),
    mute: $('mute'),
    screens: {
      start: $('screen-start'),
      levelup: $('screen-levelup'),
      pause: $('screen-pause'),
      over: $('screen-over')
    }
  };

  var KEY_BEST = 'neon-swarm-best';
  var KEY_MUTE = 'neon-swarm-muted';
  var TAU = Math.PI * 2;
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var view = { w: 0, h: 0 };
  var state = 'start';
  var player = null;
  var enemies = [];
  var bullets = [];
  var ebullets = [];
  var gems = [];
  var parts = [];
  var texts = [];
  var time = 0;
  var kills = 0;
  var score = 0;
  var spawnCd = 0;
  var shake = 0;
  var hitFlash = 0;
  var bossCd = 55;
  var bossCount = 0;
  var nextId = 1;
  var used = {};
  var choices = [];
  var pending = 0;
  var best = 0;
  var muted = false;
  var keys = Object.create(null);
  var joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  var last = 0;
  var vignette = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx; var dy = ay - by; return dx * dx + dy * dy; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(t) { var s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + pad(s % 60); }

  function getBest() {
    try { return parseInt(window.localStorage.getItem(KEY_BEST) || '0', 10) || 0; }
    catch (err) { return 0; }
  }

  function storeBest(v) {
    try { window.localStorage.setItem(KEY_BEST, String(v)); } catch (err) {}
  }

  function readMuted() {
    try { return window.localStorage.getItem(KEY_MUTE) === '1'; } catch (err) { return false; }
  }

  function storeMuted(v) {
    try { window.localStorage.setItem(KEY_MUTE, v ? '1' : '0'); } catch (err) {}
  }

  /* ---------- audio ---------- */

  var actx = null;

  function unlockAudio() {
    if (!actx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) { try { actx = new Ctx(); } catch (err) { actx = null; } }
    }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (err) {} }
  }

  function blip(freq, dur, type, gain) {
    if (muted || !actx) return;
    try {
      var osc = actx.createOscillator();
      var g = actx.createGain();
      var now = actx.currentTime;
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(gain || 0.04, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(actx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (err) {}
  }

  /* ---------- player ---------- */

  function makePlayer() {
    return {
      x: 0, y: 0, r: 13,
      speed: 220,
      hp: 100, maxHp: 100,
      level: 1, xp: 0, xpNext: 5,
      fireRate: 2.4, fireCd: 0.4,
      dmg: 12, shots: 1, pierce: 0, bulletSpeed: 660,
      pickup: 78, crit: 0.05, regen: 0,
      invuln: 0, angle: -Math.PI / 2
    };
  }

  var UPGRADES = [
    { id: 'dmg', name: 'Kaliber', desc: '+25 % Schaden', max: 8, apply: function () { player.dmg *= 1.25; } },
    { id: 'rate', name: 'Feuerrate', desc: '+18 % Schussrate', max: 8, apply: function () { player.fireRate *= 1.18; } },
    { id: 'multi', name: 'Salve', desc: '+1 Projektil pro Schuss', max: 4, apply: function () { player.shots += 1; } },
    { id: 'pierce', name: 'Durchschlag', desc: 'Projektile durchbohren einen Gegner mehr', max: 5, apply: function () { player.pierce += 1; } },
    { id: 'speed', name: 'Antrieb', desc: '+12 % Tempo', max: 6, apply: function () { player.speed *= 1.12; } },
    { id: 'hp', name: 'Panzerung', desc: '+30 max. LP und heilt 30', max: 8, apply: function () { player.maxHp += 30; player.hp = Math.min(player.maxHp, player.hp + 30); } },
    { id: 'magnet', name: 'Magnetfeld', desc: '+45 Sammelradius', max: 5, apply: function () { player.pickup += 45; } },
    { id: 'crit', name: 'Praezision', desc: '+8 % kritische Treffer', max: 6, apply: function () { player.crit += 0.08; } },
    { id: 'regen', name: 'Regeneration', desc: '+0.7 LP pro Sekunde', max: 5, apply: function () { player.regen += 0.7; } },
    { id: 'velocity', name: 'Ueberschall', desc: '+20 % Projektilgeschwindigkeit', max: 5, apply: function () { player.bulletSpeed *= 1.2; } }
  ];

  /* ---------- screens ---------- */

  function show(name) {
    for (var k in ui.screens) {
      if (Object.prototype.hasOwnProperty.call(ui.screens, k)) {
        ui.screens[k].classList.toggle('on', k === name);
      }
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
    parts.length = 0;
    texts.length = 0;
    time = 0;
    kills = 0;
    score = 0;
    spawnCd = 0.5;
    shake = 0;
    hitFlash = 0;
    bossCd = 55;
    bossCount = 0;
    nextId = 1;
    used = {};
    choices = [];
    pending = 0;
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    state = 'playing';
    hide();
    unlockAudio();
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
    if (!muted) blip(660, 0.08, 'sine', 0.04);
  }

  /* ---------- spawning ---------- */

  function spawnTick(dt) {
    spawnCd -= dt;
    if (spawnCd <= 0 && enemies.length < 230) {
      spawnCd = Math.max(0.16, 0.9 - time * 0.0075);
      var n = 1 + Math.floor(time / 40);
      for (var i = 0; i < n; i++) spawnEnemy();
    }
    if (bossCd <= 0) {
      bossCd = 55;
      spawnBoss();
    }
  }

  function spawnEnemy() {
    var radius = Math.hypot(view.w, view.h) * 0.56 + 80;
    var a = Math.random() * TAU;
    var roll = Math.random();
    var type = 'grunt';
    if (time > 22 && roll < 0.2) type = 'dart';
    else if (time > 38 && roll > 0.86) type = 'brute';
    var diff = 1 + time / 42;
    var base;
    if (type === 'dart') base = { r: 9, hp: 12, speed: 152, dmg: 6, col: '#ffb347' };
    else if (type === 'brute') base = { r: 22, hp: 96, speed: 46, dmg: 16, col: '#a06bff' };
    else base = { r: 13, hp: 20, speed: 78, dmg: 9, col: '#ff5c8a' };
    enemies.push({
      id: nextId++,
      type: type,
      x: player.x + Math.cos(a) * radius,
      y: player.y + Math.sin(a) * radius,
      r: base.r,
      hp: base.hp * diff,
      maxHp: base.hp * diff,
      speed: base.speed * rand(0.9, 1.12),
      dmg: base.dmg,
      col: base.col,
      flash: 0,
      kx: 0,
      ky: 0,
      wob: Math.random() * TAU,
      shootCd: 2.4
    });
  }

  function spawnBoss() {
    var radius = Math.hypot(view.w, view.h) * 0.56 + 110;
    var a = Math.random() * TAU;
    var hp = 380 * (1 + bossCount * 0.9);
    bossCount += 1;
    enemies.push({
      id: nextId++,
      type: 'boss',
      x: player.x + Math.cos(a) * radius,
      y: player.y + Math.sin(a) * radius,
      r: 44,
      hp: hp,
      maxHp: hp,
      speed: 42,
      dmg: 22,
      col: '#ff3d6e',
      flash: 0,
      kx: 0,
      ky: 0,
      wob: 0,
      shootCd: 2.2
    });
    addText(player.x, player.y - 110, 'BOSS', '#ff3d6e', 44);
    shake = Math.max(shake, 14);
    blip(70, 0.5, 'sawtooth', 0.06);
  }

  /* ---------- combat ---------- */

  function nearest(x, y, maxD) {
    var found = null;
    var bestD = maxD * maxD;
    for (var i = 0; i < enemies.length; i++) {
      var d = dist2(x, y, enemies[i].x, enemies[i].y);
      if (d < bestD) { bestD = d; found = enemies[i]; }
    }
    return found;
  }

  function fire(target) {
    var p = player;
    var base = Math.atan2(target.y - p.y, target.x - p.x);
    var spread = 0.1;
    for (var i = 0; i < p.shots; i++) {
      var a = base + (i - (p.shots - 1) / 2) * spread;
      var crit = Math.random() < p.crit;
      bullets.push({
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * p.bulletSpeed,
        vy: Math.sin(a) * p.bulletSpeed,
        r: 4,
        dmg: p.dmg * (crit ? 2.2 : 1),
        crit: crit,
        pierce: p.pierce,
        hit: [],
        life: 1.5
      });
    }
    blip(560, 0.045, 'square', 0.02);
  }

  function bossShoot(e) {
    var base = Math.atan2(player.y - e.y, player.x - e.x);
    for (var i = 0; i < 12; i++) {
      var a = base + (i / 12) * TAU;
      ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 7, dmg: 12, life: 4 });
    }
    blip(95, 0.22, 'sawtooth', 0.03);
  }

  function killEnemy(index) {
    var e = enemies[index];
    if (!e) return;
    enemies.splice(index, 1);
    kills += 1;
    var worth = e.type === 'boss' ? 1200 : e.type === 'brute' ? 60 : 20;
    score += worth;
    burst(e.x, e.y, e.type === 'boss' ? 60 : 12, e.col);
    shake = Math.max(shake, e.type === 'boss' ? 18 : 3);
    dropGems(e);
    if (e.type === 'boss') {
      addText(e.x, e.y - 60, '+' + worth, '#c8f04a', 26);
      blip(220, 0.4, 'triangle', 0.06);
    }
  }

  function dropGems(e) {
    var n = e.type === 'boss' ? 12 : e.type === 'brute' ? 3 : 1;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var s = rand(20, 90);
      gems.push({
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        val: e.type === 'boss' ? 4 : 1,
        r: 5,
        t: 0
      });
    }
  }

  /* ---------- update ---------- */

  function update(dt) {
    time += dt;
    bossCd -= dt;

    var p = player;
    var ix = 0;
    var iy = 0;
    if (keys.a || keys.arrowleft) ix -= 1;
    if (keys.d || keys.arrowright) ix += 1;
    if (keys.w || keys.arrowup) iy -= 1;
    if (keys.s || keys.arrowdown) iy += 1;
    if (joy.active) { ix = joy.x; iy = joy.y; }

    var mag = Math.hypot(ix, iy);
    if (mag > 0.05) {
      var step = p.speed * Math.min(1, mag) * dt;
      p.x += (ix / mag) * step;
      p.y += (iy / mag) * step;
      p.angle = Math.atan2(iy, ix);
    }

    if (p.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
    if (p.invuln > 0) p.invuln -= dt;

    p.fireCd -= dt;
    var target = nearest(p.x, p.y, 680);
    if (target) p.angle = Math.atan2(target.y - p.y, target.x - p.x);
    if (target && p.fireCd <= 0) {
      p.fireCd = 1 / p.fireRate;
      fire(target);
    }

    spawnTick(dt);
    updateEnemies(dt);
    if (state !== 'playing') return;
    updateBullets(dt);
    updateEnemyBullets(dt);
    if (state !== 'playing') return;
    updateGems(dt);
    updateParticles(dt);
    updateTexts(dt);

    shake *= Math.pow(0.02, dt);
    if (shake < 0.4) shake = 0;
    if (hitFlash > 0) hitFlash -= dt;

    if (pending > 0) openLevelUp();
    hud();
  }

  function updateEnemies(dt) {
    var p = player;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      var dx = p.x - e.x;
      var dy = p.y - e.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;

      e.x += ((dx / d) * e.speed + e.kx) * dt;
      e.y += ((dy / d) * e.speed + e.ky) * dt;
      e.kx *= 0.86;
      e.ky *= 0.86;
      if (e.flash > 0) e.flash -= dt;

      if (e.type === 'boss') {
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          e.shootCd = 2.4;
          bossShoot(e);
        }
      }

      if (d < e.r + p.r && p.invuln <= 0) {
        p.hp -= e.dmg;
        p.invuln = 0.65;
        hitFlash = 0.35;
        shake = Math.max(shake, 9);
        burst(p.x, p.y, 10, '#ff3d6e');
        blip(150, 0.14, 'sawtooth', 0.05);
        if (p.hp <= 0) {
          die();
          return;
        }
      }
    }
  }

  function updateBullets(dt) {
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }

      var consumed = false;
      for (var j = enemies.length - 1; j >= 0 && !consumed; j--) {
        var e = enemies[j];
        if (b.hit.indexOf(e.id) !== -1) continue;
        var rr = e.r + b.r;
        if (dist2(b.x, b.y, e.x, e.y) > rr * rr) continue;

        e.hp -= b.dmg;
        e.flash = 0.1;
        e.kx += b.vx * (e.type === 'boss' ? 0.012 : 0.05);
        e.ky += b.vy * (e.type === 'boss' ? 0.012 : 0.05);
        b.hit.push(e.id);
        addDamage(e.x, e.y - e.r - 6, Math.round(b.dmg), b.crit);
        burst(b.x, b.y, b.crit ? 8 : 4, b.crit ? '#ffffff' : '#c8f04a');
        blip(b.crit ? 1180 : 780, 0.04, 'square', 0.012);

        if (e.hp <= 0) killEnemy(j);
        if (b.hit.length > b.pierce) {
          bullets.splice(i, 1);
          consumed = true;
        }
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
        p.hp -= b.dmg;
        p.invuln = 0.6;
        hitFlash = 0.35;
        shake = Math.max(shake, 8);
        burst(p.x, p.y, 8, '#ff3d6e');
        blip(130, 0.15, 'sawtooth', 0.05);
        ebullets.splice(i, 1);
        if (p.hp <= 0) { die(); return; }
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
      var dx = p.x - g.x;
      var dy = p.y - g.y;
      var d2 = dx * dx + dy * dy;

      if (d2 < p.pickup * p.pickup) {
        var d = Math.sqrt(d2) || 1;
        var pull = 360 + (1 - Math.min(1, d / p.pickup)) * 520;
        g.x += (dx / d) * pull * dt;
        g.y += (dy / d) * pull * dt;
      } else {
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.vx *= 0.94;
        g.vy *= 0.94;
      }

      dx = p.x - g.x;
      dy = p.y - g.y;
      if (dx * dx + dy * dy < (p.r + 12) * (p.r + 12)) {
        gems.splice(i, 1);
        score += 5;
        p.xp += g.val;
        blip(900 + Math.random() * 120, 0.045, 'sine', 0.016);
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

  /* ---------- effects ---------- */

  function burst(x, y, n, color) {
    var count = reduced ? Math.ceil(n / 2) : n;
    for (var i = 0; i < count; i++) {
      if (parts.length > 620) return;
      var a = Math.random() * TAU;
      var s = rand(40, 230);
      parts.push({
        x: x, y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(0.25, 0.6),
        max: 0.6,
        r: rand(1.4, 3.4),
        col: color
      });
    }
  }

  function updateParticles(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) parts.splice(i, 1);
    }
  }

  function addText(x, y, txt, col, size) {
    if (texts.length > 60) texts.shift();
    texts.push({ x: x, y: y, txt: txt, col: col, size: size || 16, life: 0.9, max: 0.9 });
  }

  function addDamage(x, y, amount, crit) {
    addText(x, y, String(amount), crit ? '#ffffff' : '#c8f04a', crit ? 22 : 16);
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
    if (state !== 'playing') return;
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
    used[u.id] = (used[u.id] || 0) + 1;
    pending = Math.max(0, pending - 1);
    blip(760, 0.09, 'triangle', 0.045);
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
    burst(player.x, player.y, 60, '#c8f04a');
    blip(200, 0.5, 'sawtooth', 0.06);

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

  /* ---------- draw ---------- */

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.round(view.w * dpr);
    canvas.height = Math.round(view.h * dpr);
    canvas.style.width = view.w + 'px';
    canvas.style.height = view.h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    vignette = ctx.createRadialGradient(
      view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.32,
      view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.78
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
  }

  function drawBackground(sx, sy) {
    var g = ctx.createRadialGradient(
      view.w / 2, view.h / 2, 0,
      view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.8
    );
    g.addColorStop(0, '#0c1222');
    g.addColorStop(1, '#05060a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, view.w, view.h);

    var size = 64;
    var ox = (((view.w / 2 - player.x + sx) % size) + size) % size;
    var oy = (((view.h / 2 - player.y + sy) % size) + size) % size;

    ctx.strokeStyle = 'rgba(200,240,74,0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = ox; x < view.w; x += size) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, view.h);
    }
    for (var y = oy; y < view.h; y += size) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(view.w, y + 0.5);
    }
    ctx.stroke();
  }

  function drawGems() {
    ctx.save();
    for (var i = 0; i < gems.length; i++) {
      var g = gems[i];
      ctx.shadowColor = '#6ef0ff';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#6ef0ff';
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - g.r);
      ctx.lineTo(g.x + g.r, g.y);
      ctx.lineTo(g.x, g.y + g.r);
      ctx.lineTo(g.x - g.r, g.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBullets() {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = '#c8f04a';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#dcff77';
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      ctx.lineWidth = b.crit ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemyBullets() {
    ctx.save();
    ctx.shadowColor = '#ff3d6e';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ff7a9c';
    for (var i = 0; i < ebullets.length; i++) {
      var b = ebullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemies() {
    for (var i = 0; i < enemies.length; i++) drawEnemy(enemies[i]);
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.shadowColor = e.col;
    ctx.shadowBlur = e.type === 'boss' ? 30 : 14;
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.col;

    if (e.type === 'dart') {
      ctx.rotate(Math.atan2(player.y - e.y, player.x - e.x));
      ctx.beginPath();
      ctx.moveTo(e.r * 1.4, 0);
      ctx.lineTo(-e.r, e.r * 0.8);
      ctx.lineTo(-e.r * 0.6, 0);
      ctx.lineTo(-e.r, -e.r * 0.8);
      ctx.closePath();
      ctx.fill();
    } else if (e.type === 'brute') {
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var a = (Math.PI / 3) * k + e.wob;
        var px = Math.cos(a) * e.r;
        var py = Math.sin(a) * e.r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, TAU);
      ctx.fill();
      if (e.type === 'boss') {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.6, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();

    if (e.type === 'brute' || e.type === 'boss') {
      var pct = clamp(e.hp / e.maxHp, 0, 1);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(e.x - e.r, e.y - e.r - 14, e.r * 2, 4);
      ctx.fillStyle = e.col;
      ctx.fillRect(e.x - e.r, e.y - e.r - 14, e.r * 2 * pct, 4);
      ctx.restore();
    }
  }

  function drawPlayer() {
    var p = player;

    ctx.save();
    ctx.strokeStyle = 'rgba(200,240,74,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.pickup, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invuln > 0 && Math.floor(p.invuln * 24) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.rotate(p.angle);
    ctx.shadowColor = '#c8f04a';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#c8f04a';
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(-11, 11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-11, -11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(200,240,74,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 24, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    for (var i = 0; i < texts.length; i++) {
      var t = texts[i];
      ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
      ctx.fillStyle = t.col;
      ctx.font = '700 ' + t.size + "px ui-monospace, Menlo, monospace";
      ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.restore();
  }

  function drawJoystick() {
    ctx.save();
    ctx.strokeStyle = 'rgba(200,240,74,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joy.ox, joy.oy, 58, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(200,240,74,0.18)';
    ctx.beginPath();
    ctx.arc(joy.ox + joy.x * 58, joy.oy + joy.y * 58, 24, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawHitFlash() {
    var a = clamp(hitFlash / 0.35, 0, 1) * 0.4;
    var g = ctx.createRadialGradient(
      view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.2,
      view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.72
    );
    g.addColorStop(0, 'rgba(255,61,110,0)');
    g.addColorStop(1, 'rgba(255,61,110,' + a + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, view.w, view.h);
  }

  function draw() {
    var sx = shake ? rand(-shake, shake) : 0;
    var sy = shake ? rand(-shake, shake) : 0;
    drawBackground(sx, sy);

    ctx.save();
    ctx.translate(view.w / 2 - player.x + sx, view.h / 2 - player.y + sy);
    drawGems();
    drawEnemies();
    drawBullets();
    drawEnemyBullets();
    drawPlayer();
    drawParticles();
    drawTexts();
    ctx.restore();

    if (joy.active) drawJoystick();
    if (hitFlash > 0) drawHitFlash();

    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, view.w, view.h);
    }
  }

  /* ---------- loop ---------- */

  function loop(now) {
    window.requestAnimationFrame(loop);
    var dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    if (state === 'playing') update(dt);
    draw();
  }

  /* ---------- input ---------- */

  window.addEventListener('keydown', function (e) {
    if (!e.key) return;
    var k = e.key.toLowerCase();
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') {
      e.preventDefault();
    }
    keys[k] = true;

    if (k === 'escape' || k === 'p') {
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

  window.addEventListener('blur', function () {
    keys = Object.create(null);
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    joy.active = true;
    joy.id = e.pointerId;
    joy.ox = e.clientX;
    joy.oy = e.clientY;
    joy.x = 0;
    joy.y = 0;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    var dx = e.clientX - joy.ox;
    var dy = e.clientY - joy.oy;
    var len = Math.hypot(dx, dy);
    var max = 58;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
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

  canvas.addEventListener('pointerup', endJoy);
  canvas.addEventListener('pointercancel', endJoy);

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
  window.requestAnimationFrame(loop);
})();

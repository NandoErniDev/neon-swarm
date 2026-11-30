/* NEON SWARM - renderer. Canvas 2D, no dependencies. */
(function () {
  'use strict';

  var ctx = null, W = 0, H = 0, bw = 0, bh = 0;
  var TAU = Math.PI * 2;
  var gc = Object.create(null);
  var bg = { grad: null, nebula: null, stars: [] };
  var vig = null, dvig = null, hg = null;

  function rgb(h) {
    h = h.charAt(0) === '#' ? h.slice(1) : h;
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function rgba(h, a) {
    var c = rgb(h);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function rand(a, b) { return a + Math.random() * (b - a); }
  function mod(v, m) { return ((v % m) + m) % m; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function glowSprite(c) {
    var s = gc[c];
    if (s) return s;
    s = document.createElement('canvas');
    s.width = 64; s.height = 64;
    var g = s.getContext('2d');
    var r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, rgba(c, .95));
    r.addColorStop(.35, rgba(c, .38));
    r.addColorStop(1, rgba(c, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    gc[c] = s;
    return s;
  }

  function glow(x, y, r, c, a) {
    ctx.globalAlpha = a;
    ctx.drawImage(glowSprite(c), x - r, y - r, r * 2, r * 2);
  }

  function rr(x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function build() {
    var g = ctx.createRadialGradient(W * .5, H * .42, 0, W * .5, H * .5, Math.max(W, H) * .85);
    g.addColorStop(0, '#0a1220');
    g.addColorStop(.5, '#070b14');
    g.addColorStop(1, '#03040a');
    bg.grad = g;

    var nc = document.createElement('canvas');
    nc.width = Math.max(2, Math.round(W * .5));
    nc.height = Math.max(2, Math.round(H * .5));
    var n = nc.getContext('2d');
    n.globalCompositeOperation = 'lighter';
    var blobs = [
      [.18, .24, .62, '#0f3a52'],
      [.82, .18, .55, '#2a1350'],
      [.62, .86, .66, '#0d3a2b'],
      [.06, .82, .46, '#3a1130']
    ];
    var mr = Math.max(nc.width, nc.height);
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i], cx = b[0] * nc.width, cy = b[1] * nc.height, rad = b[2] * mr;
      var rg = n.createRadialGradient(cx, cy, 0, cx, cy, rad);
      rg.addColorStop(0, rgba(b[3], .5));
      rg.addColorStop(.5, rgba(b[3], .16));
      rg.addColorStop(1, rgba(b[3], 0));
      n.fillStyle = rg;
      n.fillRect(0, 0, nc.width, nc.height);
    }
    bg.nebula = nc;

    var count = Math.min(210, Math.round(W * H / 11000));
    var cols = ['#c8f04a', '#6ef0ff', '#ffffff', '#ff9ec0'];
    var stars = [];
    for (var s = 0; s < count; s++) {
      stars.push({
        x: Math.random(), y: Math.random(), z: .18 + Math.random() * .82,
        s: .6 + Math.random() * 1.6, tw: Math.random() * TAU,
        c: cols[(Math.random() * cols.length) | 0]
      });
    }
    bg.stars = stars;

    vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .8);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,.68)');

    dvig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .24, W / 2, H / 2, Math.max(W, H) * .78);
    dvig.addColorStop(0, 'rgba(255,61,110,0)');
    dvig.addColorStop(1, 'rgba(255,61,110,1)');

    hg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .16, W / 2, H / 2, Math.max(W, H) * .74);
    hg.addColorStop(0, 'rgba(255,61,110,0)');
    hg.addColorStop(1, 'rgba(255,61,110,1)');

    bw = W; bh = H;
  }

  function resize(w, h) {
    W = w; H = h;
  }

  function drawStars(f, sx, sy) {
    var time = f.time, p = f.player;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < bg.stars.length; i++) {
      var s = bg.stars[i];
      var x = mod(s.x * W - p.x * s.z * .12 - sx * s.z, W);
      var y = mod(s.y * H - p.y * s.z * .12 - sy * s.z, H);
      var tw = .55 + .45 * Math.sin(time * 1.8 + s.tw);
      ctx.globalAlpha = (.14 + .5 * tw) * s.z;
      ctx.fillStyle = s.c;
      ctx.fillRect(x, y, s.s, s.s);
      if (s.s > 1.9) {
        ctx.globalAlpha *= .5;
        glow(x, y, s.s * 6, s.c, .3);
      }
    }
    ctx.restore();
  }

  function drawGrid(f, sx, sy) {
    var p = f.player;
    var camX = p.x - sx, camY = p.y - sy;
    var size = 48;
    var ox = mod(W / 2 - camX, size), oy = mod(H / 2 - camY, size);
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(110,240,255,.045)';
    ctx.beginPath();
    for (var x = ox; x < W; x += size) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); }
    for (var y = oy; y < H; y += size) { ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); }
    ctx.stroke();

    var big = 192;
    var bx = mod(W / 2 - camX, big), by = mod(H / 2 - camY, big);
    ctx.strokeStyle = 'rgba(200,240,74,.075)';
    ctx.beginPath();
    for (x = bx; x < W; x += big) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); }
    for (y = by; y < H; y += big) { ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); }
    ctx.stroke();
    ctx.restore();
  }

  function drawRings(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 2; k++) {
      var ph = (f.time * .1 + k * .5) % 1;
      var r = 160 + ph * 1500;
      ctx.strokeStyle = 'rgba(110,240,255,' + ((1 - ph) * .1).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeals(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < f.heals.length; i++) {
      var h = f.heals[i];
      var pulse = 1 + Math.sin(f.time * 5 + h.t * 4) * .12;
      glow(h.x, h.y, 28 * pulse, '#7dffb2', .5);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(Math.sin(f.time * 2 + h.t) * .25);
      ctx.fillStyle = 'rgba(160,255,200,.95)';
      rr(-10, -3.5, 20, 7, 2.5); ctx.fill();
      rr(-3.5, -10, 7, 20, 2.5); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawGems(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < f.gems.length; i++) {
      var g = f.gems[i];
      var pr = g.r * (1 + Math.sin(f.time * 4 + g.t * 3) * .16);
      glow(g.x, g.y, g.r * 3.6, '#6ef0ff', .55);
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(f.time * 1.4 + g.t);
      ctx.fillStyle = '#c8fbff';
      ctx.beginPath();
      ctx.moveTo(0, -pr); ctx.lineTo(pr * .72, 0); ctx.lineTo(0, pr); ctx.lineTo(-pr * .72, 0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, pr * .3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBullets(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (var i = 0; i < f.bullets.length; i++) {
      var b = f.bullets[i];
      var crit = b.crit;
      glow(b.x, b.y, crit ? 24 : 15, crit ? '#ffffff' : '#c8f04a', .55);
      ctx.strokeStyle = crit ? 'rgba(255,255,255,.95)' : 'rgba(226,255,140,.9)';
      ctx.lineWidth = crit ? 3.4 : 2.2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * (crit ? .035 : .026), b.y - b.vy * (crit ? .035 : .026));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEBullets(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < f.ebullets.length; i++) {
      var b = f.ebullets[i];
      glow(b.x, b.y, b.r * 3.4, '#ff3d6e', .6);
      ctx.fillStyle = '#ff6f92';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,224,232,.95)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * .45, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemies(f) {
    for (var i = 0; i < f.enemies.length; i++) drawEnemy(f, f.enemies[i]);
  }

  function drawEnemy(f, e) {
    var p = f.player;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(e.x, e.y, e.r * (e.type === 'boss' ? 4.4 : 3), e.col, e.type === 'boss' ? .55 : .3);
    ctx.restore();

    ctx.save();
    ctx.translate(e.x, e.y);
    var body = e.flash > 0 ? '#ffffff' : e.col;

    if (e.type === 'dart') {
      ctx.rotate(Math.atan2(p.y - e.y, p.x - e.x));
      ctx.fillStyle = 'rgba(255,179,71,.22)';
      ctx.beginPath();
      ctx.moveTo(-e.r * .8, 0); ctx.lineTo(-e.r * 2.8, e.r * .8); ctx.lineTo(-e.r * 2.8, -e.r * .8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(e.r * 1.7, 0);
      ctx.lineTo(-e.r * .9, e.r * .85);
      ctx.lineTo(-e.r * .35, 0);
      ctx.lineTo(-e.r * .9, -e.r * .85);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(30,12,0,.55)';
      ctx.beginPath(); ctx.arc(0, 0, e.r * .3, 0, TAU); ctx.fill();
    } else if (e.type === 'brute') {
      ctx.rotate(e.wob * .4 + f.time * .3);
      ctx.fillStyle = rgba(e.col, .32);
      for (var k = 0; k < 6; k++) {
        var a = (k / 6) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * e.r * .9, Math.sin(a) * e.r * .9);
        ctx.lineTo(Math.cos(a + .22) * e.r * 1.3, Math.sin(a + .22) * e.r * 1.3);
        ctx.lineTo(Math.cos(a - .22) * e.r * 1.3, Math.sin(a - .22) * e.r * 1.3);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = body;
      ctx.beginPath();
      for (k = 0; k < 6; k++) {
        a = (k / 6) * TAU;
        if (k === 0) ctx.moveTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
        else ctx.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (k = 0; k < 6; k++) {
        a = (k / 6) * TAU;
        if (k === 0) ctx.moveTo(Math.cos(a) * e.r * .7, Math.sin(a) * e.r * .7);
        else ctx.lineTo(Math.cos(a) * e.r * .7, Math.sin(a) * e.r * .7);
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = 'rgba(12,4,24,.6)';
      ctx.beginPath(); ctx.arc(0, 0, e.r * .32, 0, TAU); ctx.fill();
    } else if (e.type === 'boss') {
      var rot = f.time * .7;
      ctx.save();
      ctx.rotate(rot);
      ctx.fillStyle = rgba(e.col, .3);
      for (var j = 0; j < 10; j++) {
        var ba = (j / 10) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ba) * e.r * .9, Math.sin(ba) * e.r * .9);
        ctx.lineTo(Math.cos(ba + .14) * e.r * 1.45, Math.sin(ba + .14) * e.r * 1.45);
        ctx.lineTo(Math.cos(ba - .14) * e.r * 1.45, Math.sin(ba - .14) * e.r * 1.45);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(20,0,8,.6)';
      ctx.beginPath(); ctx.arc(0, 0, e.r * .74, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.6)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, e.r * .88, rot, rot + 1.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, e.r * .88, rot + Math.PI, rot + Math.PI + 1.3); ctx.stroke();
      ctx.fillStyle = '#ffd4e0';
      ctx.beginPath();
      ctx.arc(0, 0, e.r * .3 + Math.sin(f.time * 5) * e.r * .04, 0, TAU);
      ctx.fill();
    } else {
      ctx.rotate(e.wob + f.time * .55);
      ctx.fillStyle = rgba(e.col, .3);
      for (var m = 0; m < 3; m++) {
        var ga = (m / 3) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ga) * e.r * .8, Math.sin(ga) * e.r * .8);
        ctx.lineTo(Math.cos(ga + .34) * e.r * 1.4, Math.sin(ga + .34) * e.r * 1.4);
        ctx.lineTo(Math.cos(ga - .34) * e.r * 1.4, Math.sin(ga - .34) * e.r * 1.4);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * (1 + Math.sin(f.time * 3 + e.wob) * .06), 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(24,4,12,.45)';
      ctx.beginPath(); ctx.arc(0, 0, e.r * .6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe1e8';
      ctx.beginPath(); ctx.arc(0, 0, e.r * .24, 0, TAU); ctx.fill();
    }
    ctx.restore();

    if (e.type === 'boss' || e.type === 'brute' || e.hp < e.maxHp) {
      var w = e.r * 2.2;
      var pct = clamp(e.hp / e.maxHp, 0, 1);
      var bx = e.x - w / 2, by = e.y - e.r - (e.type === 'boss' ? 24 : 12);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      rr(bx, by, w, 4, 2); ctx.fill();
      ctx.fillStyle = e.col;
      rr(bx, by, w * pct, 4, 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayer(f) {
    var p = f.player;
    var t = f.time;

    ctx.save();
    ctx.strokeStyle = 'rgba(110,240,255,.1)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.pickup, 0, TAU); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(110,240,255,.13)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 27, 0, TAU); ctx.stroke();
    var ready = 1 - p.dashCd / 2.4;
    ctx.strokeStyle = p.dashCd > 0 ? 'rgba(110,240,255,.85)' : 'rgba(200,240,74,.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 27, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(ready, 0, 1));
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < f.trail.length; i++) {
      var tr = f.trail[i];
      var a = tr.life / tr.max;
      glow(tr.x, tr.y, 16 * a + 5, '#6ef0ff', a * .4);
    }
    glow(p.x, p.y, 48, '#c8f04a', .2);
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invuln > 0) ctx.globalAlpha = .55 + .25 * Math.sin(t * 40);
    ctx.rotate(p.angle);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var flick = .7 + Math.random() * .6;
    ctx.fillStyle = 'rgba(110,240,255,.8)';
    ctx.beginPath();
    ctx.moveTo(-9, 4.5); ctx.lineTo(-8 - 17 * flick, 0); ctx.lineTo(-9, -4.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.moveTo(-9, 2); ctx.lineTo(-8 - 7 * flick, 0); ctx.lineTo(-9, -2);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#dcff77';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-4, 11);
    ctx.lineTo(-12, 6);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-12, -6);
    ctx.lineTo(-4, -11);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = 'rgba(12,20,4,.55)';
    ctx.beginPath(); ctx.moveTo(-4, 11); ctx.lineTo(-12, 6); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4, -11); ctx.lineTo(-12, -6); ctx.lineTo(-6, -3); ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#0a1208';
    ctx.beginPath(); ctx.ellipse(2, 0, 7, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#bffaff';
    ctx.beginPath(); ctx.arc(4, 0, 2.4, 0, TAU); ctx.fill();

    if (p.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glow(20, 0, 18, '#ffffff', p.flash * 5);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawParticles(f) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < f.parts.length; i++) {
      var p = f.parts[i];
      var a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (.6 + a * .6), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTexts(f) {
    ctx.save();
    ctx.textAlign = 'center';
    for (var i = 0; i < f.texts.length; i++) {
      var t = f.texts[i];
      ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
      ctx.fillStyle = t.col;
      ctx.font = '700 ' + t.size + 'px ui-monospace, Menlo, monospace';
      ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.restore();
  }

  function drawJoy(f) {
    var j = f.joy;
    ctx.save();
    ctx.strokeStyle = 'rgba(200,240,74,.32)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(j.ox, j.oy, 58, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(110,240,255,.22)';
    ctx.beginPath(); ctx.arc(j.ox + j.x * 58, j.oy + j.y * 58, 24, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(110,240,255,.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(j.ox + j.x * 58, j.oy + j.y * 58, 24, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawFX(f) {
    if (f.hitFlash > 0 && hg) {
      ctx.save();
      ctx.globalAlpha = clamp(f.hitFlash / .35, 0, 1) * .55;
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    var p = f.player;
    if (f.state === 'playing' && p.hp / p.maxHp < .32 && dvig) {
      ctx.save();
      ctx.globalAlpha = .14 + .08 * Math.sin(f.time * 6);
      ctx.fillStyle = dvig;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (f.state === 'playing' && p.dash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .5;
      ctx.fillStyle = 'rgba(110,240,255,.06)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  function draw(f) {
    ctx = f.ctx;
    if (f.w !== bw || f.h !== bh) {
      W = f.w; H = f.h;
      build();
    }
    var p = f.player;
    var sx = f.shake ? rand(-f.shake, f.shake) : 0;
    var sy = f.shake ? rand(-f.shake, f.shake) : 0;

    ctx.fillStyle = bg.grad || '#05060a';
    ctx.fillRect(0, 0, W, H);
    if (bg.nebula) ctx.drawImage(bg.nebula, 0, 0, W, H);

    drawStars(f, sx, sy);
    drawGrid(f, sx, sy);

    ctx.save();
    ctx.translate(W / 2 - p.x + sx, H / 2 - p.y + sy);
    drawRings(f);
    drawHeals(f);
    drawGems(f);
    drawEnemies(f);
    drawBullets(f);
    drawEBullets(f);
    drawPlayer(f);
    drawParticles(f);
    drawTexts(f);
    ctx.restore();

    if (f.joy.active) drawJoy(f);
    drawFX(f);

    if (vig) {
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }
  }

  window.NEON_GFX = { draw: draw, resize: resize };
})();

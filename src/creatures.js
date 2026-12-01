'use strict';
// Criaturas de los pisos 2 y 3 (F3/F4): aparición, IA y jefa final.
// play.js les pasa un "ctx" con lo que necesitan del bucle (jugador, colisión, manchas, daño).
(() => {
  const T = MD.T;
  const C = MD.CREATURES;
  const SMALL = new Set(['rata', 'arana']);

  function make(kind, x, y, rnd) {
    const d = C[kind];
    return {
      kind, x, y, hp: d.hp, maxHp: d.hp, fx: 1, fy: 0, alive: true, moving: false,
      phase: rnd() * 10, flash: 0, stun: 0, t: rnd() * 1.5, cd: 1 + rnd() * 2, dist: 0, wander: { x: 0, y: 0 },
      flee: 0, lunge: 0, charge: null, webT: 2 + rnd() * 4, shootT: 1.5 + rnd(), spawnT: 4, children: 0,
    };
  }

  // Aparición al empezar el bucle: las ratas salen de las madrigueras si las hay; el resto, por la sala.
  // holes: celdas de suelo bajo cada madriguera (play.js descarta las que no tienen suelo debajo)
  function spawnRoom(room, cells, holes, rnd) {
    const list = [];
    const free = cells.slice();
    MD.shuffle(free, rnd);
    let k = 0;
    const takeCell = () => free[k++ % free.length];
    for (const [kind, n] of Object.entries(room.creatures || {})) {
      for (let i = 0; i < n; i++) {
        let cell;
        if (kind === 'madre') cell = { c: room.boss[0], r: room.boss[1] };
        else if ((kind === 'rata' || kind === 'ratazo') && holes.length && i < holes.length * 2) cell = holes[i % holes.length];
        else cell = takeCell();
        list.push(make(kind, cell.c * T + 8, cell.r * T + 12, rnd));
      }
    }
    return list;
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Caja de 8×6 px en los pies, igual que el jugador pero más pequeña
  function free(ctx, x, y) {
    const l = Math.floor((x - 4) / T), r = Math.floor((x + 3.9) / T);
    const t = Math.floor((y - 5) / T), b = Math.floor((y - 0.1) / T);
    return !ctx.blocked(l, t) && !ctx.blocked(r, t) && !ctx.blocked(l, b) && !ctx.blocked(r, b);
  }

  function move(ctx, cr, dx, dy) {
    let moved = 0, hit = false;
    if (dx && free(ctx, cr.x + dx, cr.y)) { cr.x += dx; moved += Math.abs(dx); } else if (dx) hit = true;
    if (dy && free(ctx, cr.x, cr.y + dy)) { cr.y += dy; moved += Math.abs(dy); } else if (dy) hit = true;
    if (dx) cr.fx = Math.sign(dx);
    cr.moving = moved > 0;
    return { moved, hit };
  }

  function bite(ctx, cr, seconds, slow) {
    if (ctx.player.inv > 0) return;
    if (cr.kind === 'rata' && ctx.fx.boots) { ctx.kill(cr, { stomp: true }); return; }
    ctx.hurt(seconds, cr, slow);
  }

  function update(ctx, dt) {
    const p = ctx.player;
    for (const cr of ctx.list) {
      if (!cr.alive) continue;
      cr.flash = Math.max(0, cr.flash - dt);
      cr.cd -= dt;
      if (cr.stun > 0) { cr.stun -= dt; cr.moving = false; continue; }
      const pd = dist(cr, { x: p.x, y: p.y });
      const ax = (p.x - cr.x) / (pd || 1), ay = (p.y - cr.y) / (pd || 1);
      // Vapor letal: las criaturas pequeñas mueren al tocar el aura
      if (ctx.fx.lethalSteam && SMALL.has(cr.kind) && pd < ctx.fx.aura + 6) { ctx.kill(cr, { clean: true }); continue; }

      if (cr.kind === 'rata') {
        if (pd < 9) { bite(ctx, cr, C.rata.bite); cr.flee = 1.2; }
        if (!cr.alive) continue; // pisotón de las botas: ya no se mueve ni deja huellas
        let vx, vy, speed;
        if (pd < 52 || cr.flee > 0) { vx = -ax; vy = -ay; speed = 78; cr.flee -= dt; }
        else {
          cr.t -= dt;
          if (cr.t <= 0) {
            const a = Math.floor(Math.random() * 8) * (Math.PI / 4);
            cr.wander = Math.random() < 0.25 ? { x: 0, y: 0 } : { x: Math.cos(a), y: Math.sin(a) };
            cr.t = 0.7 + Math.random() * 1.3;
          }
          vx = cr.wander.x; vy = cr.wander.y; speed = 42;
        }
        const r = move(ctx, cr, vx * speed * dt, vy * speed * dt);
        if (r.hit) cr.t = 0;
        footprints(ctx, cr, r.moved, 'barro');
      } else if (cr.kind === 'ratazo') {
        if (pd < 11) bite(ctx, cr, C.ratazo.bite);
        if (cr.charge) {
          const r = move(ctx, cr, cr.charge.x * 135 * dt, cr.charge.y * 135 * dt);
          footprints(ctx, cr, r.moved, 'restos');
          if (r.hit || (cr.charge.t -= dt) <= 0) { cr.charge = null; cr.stun = r.hit ? 1.2 : 0.3; cr.cd = 2; if (r.hit) ctx.thud(cr); }
          continue;
        }
        const aligned = Math.abs(p.x - cr.x) < 9 || Math.abs(p.y - cr.y) < 9;
        if (aligned && pd < 120 && cr.cd <= 0) {
          cr.charge = Math.abs(p.x - cr.x) < 9 ? { x: 0, y: Math.sign(p.y - cr.y), t: 1.6 } : { x: Math.sign(p.x - cr.x), y: 0, t: 1.6 };
          continue;
        }
        cr.t -= dt;
        if (cr.t <= 0) { const a = Math.random() * Math.PI * 2; cr.wander = { x: Math.cos(a), y: Math.sin(a) }; cr.t = 1 + Math.random(); }
        const r = move(ctx, cr, cr.wander.x * 26 * dt, cr.wander.y * 26 * dt);
        if (r.hit) cr.t = 0;
        footprints(ctx, cr, r.moved, 'restos');
      } else if (cr.kind === 'arana') {
        if (pd < 9) bite(ctx, cr, C.arana.bite, 1);
        if (cr.lunge > 0) {
          cr.lunge -= dt;
          move(ctx, cr, cr.wander.x * 118 * dt, cr.wander.y * 118 * dt);
        } else if (pd < 46 && cr.cd <= 0) {
          cr.wander = { x: ax, y: ay };
          cr.lunge = 0.35;
          cr.cd = 2.2;
          ctx.sfx('spider');
        } else cr.moving = false;
        weave(ctx, cr, dt, 6);
      } else if (cr.kind === 'tejedora') {
        if (pd < 11) bite(ctx, cr, C.tejedora.bite, 2);
        const want = pd < 60 ? -1 : pd > 100 ? 1 : 0;
        const side = Math.sin(cr.phase + ctx.t);
        move(ctx, cr, (ax * want - ay * side * 0.6) * 30 * dt, (ay * want + ax * side * 0.6) * 30 * dt);
        cr.shootT -= dt;
        if (cr.shootT <= 0 && pd < 160) { cr.shootT = 2.6; ctx.shoot(cr.x, cr.y - 6, ax, ay, 85); }
        weave(ctx, cr, dt, 3);
      } else if (cr.kind === 'nido') {
        cr.spawnT -= dt;
        if (cr.spawnT <= 0) {
          cr.spawnT = 8;
          const kids = ctx.list.filter(o => o.alive && o.parent === cr).length;
          if (kids < 2) { const kid = make('ratazo', cr.x, cr.y + 4, Math.random); kid.parent = cr; ctx.list.push(kid); ctx.sfx('spawn'); }
        }
      } else if (cr.kind === 'madre') {
        updateMother(ctx, cr, dt, pd, ax, ay);
      }
    }
  }

  function footprints(ctx, cr, moved, type) {
    cr.dist += moved;
    if (cr.dist > 30) { cr.dist = 0; ctx.addStain(type, cr.x, cr.y - 3, { footprint: true }); }
  }

  function weave(ctx, cr, dt, every) {
    cr.webT -= dt;
    if (cr.webT <= 0) {
      cr.webT = every;
      ctx.addStain('tela', cr.x + (Math.random() - 0.5) * 20, cr.y + (Math.random() - 0.5) * 16, { footprint: true });
    }
  }

  // ---- La Tejedora (jefa de la torre) ----
  // Fase 1: dispara abanicos de tela. Fase 2 (60 %): se esconde entre los engranajes sujeta por
  // 4 hilos que hay que fregar, y suelta crías. Fase 3 (25 %): persigue al jugador.
  function updateMother(ctx, cr, dt, pd, ax, ay) {
    const ratio = cr.hp / cr.maxHp;
    if (!cr.started) { cr.started = true; cr.homeX = cr.x; cr.homeY = cr.y; ctx.banner('LA TEJEDORA'); ctx.sfx('roar'); }
    if (ratio <= 0.6 && !cr.phase2) {
      cr.phase2 = true;
      cr.hidden = true;
      const spots = [[-56, 10], [56, 10], [-56, 70], [56, 70]];
      for (const [dx, dy] of spots) ctx.addStain('tela', cr.homeX + dx, cr.homeY + dy, { anchor: true, big: true });
      for (let i = 0; i < 3; i++) ctx.list.push(make('arana', cr.homeX + (i - 1) * 24, cr.homeY + 40, Math.random));
      ctx.banner('¡FRIEGA LOS 4 HILOS!');
      ctx.sfx('roar');
    }
    if (cr.hidden) {
      cr.x += (cr.homeX - cr.x) * Math.min(1, dt * 3);
      cr.y += (cr.homeY - 8 - cr.y) * Math.min(1, dt * 3);
      if (ctx.anchorsLeft() === 0) { cr.hidden = false; ctx.banner('¡AHORA!'); ctx.sfx('roar'); }
      return;
    }
    if (ratio <= 0.25 && !cr.phase3) { cr.phase3 = true; ctx.banner('LA TEJEDORA SE LANZA A POR TI'); ctx.sfx('roar'); }
    if (pd < 20) bite(ctx, cr, C.madre.bite, 1.5);
    if (cr.phase3) {
      move(ctx, cr, ax * 40 * dt, ay * 40 * dt);
    } else {
      cr.t += dt;
      const tx = cr.homeX + Math.sin(cr.t * 0.8) * 70;
      move(ctx, cr, Math.sign(tx - cr.x) * Math.min(32 * dt, Math.abs(tx - cr.x)), (cr.homeY - cr.y) * dt);
    }
    cr.shootT -= dt;
    if (cr.shootT <= 0) {
      cr.shootT = cr.phase3 ? 3 : 2.2;
      const base = Math.atan2(ay, ax);
      for (let k = -2; k <= 2; k++) ctx.shoot(cr.x, cr.y - 6, Math.cos(base + k * 0.28), Math.sin(base + k * 0.28), 80);
      ctx.sfx('web');
    }
    cr.webT -= dt;
    if (cr.webT <= 0) { cr.webT = 2.5; ctx.addStain('tela', cr.x + (Math.random() - 0.5) * 30, cr.y + 14, { footprint: true }); }
  }

  MD.creatures = { spawnRoom, update, make, SMALL };
})();

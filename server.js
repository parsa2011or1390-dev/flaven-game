const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules', 'three')));

const ARENA_LIMIT = 18;
const BUNKER_HALF_SIZE = 1.6;
const BUNKER_WALL_HEIGHT = 1.15;
const WALL_THICKNESS = 0.25;
const PLAYER_RADIUS = 0.42;
const TANK_MAX_HP = 400;
const TANK_DURATION_MS = 60000;
const TANK_SPEED_FACTOR = 0.70;
const SHOP_ZONE = { x: -13.5, z: -13.5, radius: 3.6 };

const WEAPONS = {
  std_ball: { id: 'std_ball', name: 'توپ استاندارد', slot: 1, kind: 'ball', price: 5, damage: 2, knockback: 0.45, gravity: 16.5, radius: 0.2, restitution: 0.72 },
  heavy_ball: { id: 'heavy_ball', name: 'توپ سنگین', slot: 2, kind: 'ball', price: 15, damage: 5, knockback: 0.75, gravity: 17.5, radius: 0.25, restitution: 0.68 },
  bomb: { id: 'bomb', name: 'بمب', slot: 3, kind: 'bomb', price: 55, damage: 45, splashDamage: 24, blastRadius: 3.6, knockback: 1.0, gravity: 16.0, radius: 0.24, restitution: 0.55 },
  pistol: { id: 'pistol', name: 'کلت', slot: 4, kind: 'gun', price: 40, packSize: 16, packPrice: 8, damage: 15, knockback: 0.35, gravity: 3.5, radius: 0.11, restitution: 0.2 },
  m4: { id: 'm4', name: 'M4', slot: 5, kind: 'gun', price: 75, packSize: 30, packPrice: 12, damage: 12, knockback: 0.25, gravity: 3.0, radius: 0.11, restitution: 0.2 },
  shotgun: { id: 'shotgun', name: 'شاتگان', slot: 6, kind: 'gun', price: 100, packSize: 8, packPrice: 15, damage: 35, falloffStart: 7, falloffEnd: 18, minDamageRatio: 0.45, knockback: 0.9, gravity: 5.5, radius: 0.12, restitution: 0.2 },
  bow: { id: 'bow', name: 'تیرکمون', slot: 7, kind: 'gun', price: 55, packSize: 12, packPrice: 9, damage: 22, knockback: 0.5, gravity: 6.5, radius: 0.11, restitution: 0.15 },
  rpg: { id: 'rpg', name: 'RPG', slot: 8, kind: 'gun', price: 90, packSize: 3, packPrice: 22, damage: 65, splashDamage: 32, blastRadius: 4.0, selfDamageFactor: 0.35, knockback: 1.25, gravity: 4.8, radius: 0.24, restitution: 0.1 },
  tank: { id: 'tank', name: 'تانک', slot: 9, kind: 'tank', price: 250, packSize: 12, packPrice: 25, armor: TANK_MAX_HP, durationMs: TANK_DURATION_MS, speedFactor: TANK_SPEED_FACTOR, damage: 40, splashDamage: 22, blastRadius: 3.4, knockback: 1.15, gravity: 5.2, radius: 0.24, restitution: 0.1 }
};

function createInitialBunkers() {
  return [
    { id: 'b1', x: -7, z: -7 },
    { id: 'b2', x: 7, z: -7 },
    { id: 'b3', x: -7, z: 7 },
    { id: 'b4', x: 7, z: 7 }
  ].map((b) => ({
    ...b,
    rotY: Math.atan2(b.x, b.z)
  }));
}

let bunkers = createInitialBunkers();
let lightsOn = true;

const players = new Map();
const balls = new Map();
const groundBalls = new Map();
let ballSeq = 1;
let groundBallSeq = 1;

function randomSpawn() {
  const margin = ARENA_LIMIT - 2.2;
  for (let i = 0; i < 25; i++) {
    const x = (Math.random() * 2 - 1) * margin;
    const z = (Math.random() * 2 - 1) * margin;
    if (Math.hypot(x - SHOP_ZONE.x, z - SHOP_ZONE.z) < SHOP_ZONE.radius + 1.2) continue;
    const nearBunker = bunkers.some((b) => Math.hypot(x - b.x, z - b.z) < BUNKER_HALF_SIZE + 1.2);
    if (!nearBunker) return { x, z };
  }
  return { x: 0, z: 3 };
}

function createEconomyState(coins = 10) {
  return {
    coins,
    activeWeapon: null,
    ownedWeapons: {},
    ammoState: {},
    ballCounts: { std_ball: 0, heavy_ball: 0, bomb: 0 },
    tankActive: false,
    tankArmor: 0,
    tankExpiresAt: 0,
    reloadingUntil: 0
  };
}

function getTankRemainingMs(econ, now = Date.now()) {
  if (!econ || !econ.tankActive || econ.tankArmor <= 0 || !econ.tankExpiresAt) return 0;
  return Math.max(0, econ.tankExpiresAt - now);
}

function syncTankState(p, now = Date.now()) {
  if (!p || !p.economy) return false;
  const econ = p.economy;
  if (!econ.tankActive) return false;
  const rem = getTankRemainingMs(econ, now);
  if (!p.alive || econ.tankArmor <= 0 || rem <= 0) {
    econ.tankActive = false;
    econ.tankArmor = 0;
    econ.tankExpiresAt = 0;
    if (econ.activeWeapon === 'tank') {
      econ.activeWeapon = null;
    }
    p.activeWeapon = econ.activeWeapon;
    p.tankActive = false;
    return true;
  }
  p.tankActive = true;
  p.activeWeapon = econ.activeWeapon;
  return false;
}

function isWeaponAvailable(econ, weaponId, now = Date.now()) {
  const w = WEAPONS[weaponId];
  if (!w) return false;
  if (w.kind === 'ball' || w.kind === 'bomb') {
    return (econ.ballCounts[w.id] || 0) > 0;
  }
  if (w.kind === 'tank') {
    return Boolean(econ.tankActive && econ.tankArmor > 0 && getTankRemainingMs(econ, now) > 0);
  }
  return Boolean(econ.ownedWeapons[w.id]);
}

function pickNextAvailableWeapon(econ, now = Date.now()) {
  const ordered = Object.values(WEAPONS).sort((a, b) => a.slot - b.slot);
  for (const w of ordered) {
    if (isWeaponAvailable(econ, w.id, now)) return w.id;
  }
  return null;
}

function serializeEconomy(p, now = Date.now()) {
  syncTankState(p, now);
  const econ = p.economy;
  return {
    coins: econ.coins,
    activeWeapon: econ.activeWeapon,
    ownedWeapons: econ.ownedWeapons,
    ammoState: econ.ammoState,
    ballCounts: econ.ballCounts,
    tankActive: Boolean(econ.tankActive && econ.tankArmor > 0 && getTankRemainingMs(econ, now) > 0),
    tankArmor: econ.tankArmor,
    tankExpiresAt: econ.tankExpiresAt,
    tankRemainingMs: getTankRemainingMs(econ, now),
    reloadingUntil: econ.reloadingUntil
  };
}

function emitEconomyToPlayer(p) {
  if (!p || !p.id) return;
  io.to(p.id).emit('economyUpdate', serializeEconomy(p));
}

function spawnGroundBall(x, z, weaponId = 'std_ball') {
  const id = `gb_${groundBallSeq++}`;
  const clampedX = Math.max(-ARENA_LIMIT + 0.8, Math.min(ARENA_LIMIT - 0.8, x));
  const clampedZ = Math.max(-ARENA_LIMIT + 0.8, Math.min(ARENA_LIMIT - 0.8, z));
  groundBalls.set(id, {
    id,
    weaponId,
    x: clampedX,
    y: weaponId === 'heavy_ball' ? 0.25 : 0.2,
    z: clampedZ
  });
}

function toLocal(x, z, b) {
  const dx = x - b.x;
  const dz = z - b.z;
  const c = Math.cos(b.rotY);
  const s = Math.sin(b.rotY);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function toWorld(lx, lz, b) {
  const c = Math.cos(b.rotY);
  const s = Math.sin(b.rotY);
  return { x: b.x + (lx * c + lz * s), z: b.z + (-lx * s + lz * c) };
}

function collideBallWithBunkers(ball) {
  const half = BUNKER_HALF_SIZE;
  const r = ball.radius || 0.2;
  const rest = ball.restitution ?? 0.7;

  for (const b of bunkers) {
    if (Math.hypot(ball.x - b.x, ball.z - b.z) > half + 2.4) continue;
    if (ball.y - r > BUNKER_WALL_HEIGHT) continue;

    const prev = toLocal(ball.prevX, ball.prevZ, b);
    let { lx, lz } = toLocal(ball.x, ball.z, b);
    let bounced = false;

    const minX = -half - WALL_THICKNESS * 0.5 - r;
    const maxX = half + WALL_THICKNESS * 0.5 + r;
    const frontZ = -half;
    const minFrontZ = frontZ - WALL_THICKNESS * 0.5 - r;
    const maxFrontZ = frontZ + WALL_THICKNESS * 0.5 + r;

    if (lx >= minX && lx <= maxX && lz >= minFrontZ && lz <= maxFrontZ) {
      lz = prev.lz <= frontZ ? minFrontZ : maxFrontZ;
      bounced = true;
    }

    const leftX = -half;
    if (lz >= -half - r && lz <= half + r && lx >= leftX - WALL_THICKNESS * 0.5 - r && lx <= leftX + WALL_THICKNESS * 0.5 + r) {
      lx = prev.lx <= leftX ? leftX - WALL_THICKNESS * 0.5 - r : leftX + WALL_THICKNESS * 0.5 + r;
      bounced = true;
    }

    const rightX = half;
    if (lz >= -half - r && lz <= half + r && lx >= rightX - WALL_THICKNESS * 0.5 - r && lx <= rightX + WALL_THICKNESS * 0.5 + r) {
      lx = prev.lx >= rightX ? rightX + WALL_THICKNESS * 0.5 + r : rightX - WALL_THICKNESS * 0.5 - r;
      bounced = true;
    }

    if (bounced) {
      const wPos = toWorld(lx, lz, b);
      ball.x = wPos.x;
      ball.z = wPos.z;
      ball.vx *= -rest;
      ball.vz *= -rest;
    }
  }
}

function triggerBombOrSplash(ball, impactX, impactY, impactZ, radius, splashDmg, directTargetId = null, directDmg = 0, allowSelf = false, selfFactor = 0.35) {
  io.emit('bombExplode', { x: impactX, y: impactY, z: impactZ, radius });

  const owner = players.get(ball.ownerId);
  for (const [pid, target] of players.entries()) {
    if (!target.alive) continue;
    if (!allowSelf && pid === ball.ownerId) continue;

    const dist = Math.hypot(target.x - impactX, target.z - impactZ);
    let dmgToApply = 0;

    if (pid === directTargetId && directDmg > 0) {
      dmgToApply = directDmg;
    } else if (dist <= radius) {
      const falloff = Math.max(0.25, 1 - dist / radius);
      const factor = pid === ball.ownerId ? selfFactor : 1;
      dmgToApply = Math.max(1, Math.round(splashDmg * falloff * factor));
    }

    if (dmgToApply > 0) {
      applyDamageToPlayer(target, dmgToApply, owner, impactX, impactZ, ball.knockback || 1.0);
    }
  }
}

function applyDamageToPlayer(target, rawDmg, attacker, srcX, srcZ, kbForce = 0.6) {
  if (!target || !target.alive) return;
  const dmg = Math.max(1, Math.round(rawDmg));
  const dx = target.x - srcX;
  const dz = target.z - srcZ;
  const len = Math.hypot(dx, dz) || 1;
  const kb = { x: (dx / len) * kbForce, z: (dz / len) * kbForce };

  syncTankState(target);
  if (target.economy.tankActive && target.economy.tankArmor > 0) {
    target.economy.tankArmor = Math.max(0, target.economy.tankArmor - dmg);
    target.hurtFlash = true;
    if (target.economy.tankArmor <= 0) {
      target.economy.tankActive = false;
      target.economy.tankArmor = 0;
      target.economy.tankExpiresAt = 0;
      if (target.economy.activeWeapon === 'tank') {
        target.economy.activeWeapon = pickNextAvailableWeapon(target.economy);
      }
      target.activeWeapon = target.economy.activeWeapon;
      target.tankActive = false;
      io.to(target.id).emit('shopResult', { ok: true, message: 'HP تانک تمام شد و از حالت تانک خارج شدی!' });
    }
    emitEconomyToPlayer(target);
    io.emit('playerHit', {
      targetId: target.id,
      hp: target.hp,
      damage: dmg,
      tankArmor: target.economy.tankArmor,
      knockback: kb
    });
    return;
  }

  target.hp = Math.max(0, target.hp - dmg);
  target.hurtFlash = true;

  io.emit('playerHit', {
    targetId: target.id,
    hp: target.hp,
    damage: dmg,
    knockback: kb
  });

  if (target.hp <= 0) {
    target.alive = false;
    target.economy.coins = 0;
    target.economy.tankActive = false;
    target.economy.tankArmor = 0;
    target.economy.tankExpiresAt = 0;
    if (target.economy.activeWeapon === 'tank') {
      target.economy.activeWeapon = null;
    }
    target.activeWeapon = target.economy.activeWeapon;
    target.tankActive = false;
    emitEconomyToPlayer(target);

    let killerName = 'محیط';
    let killerId = null;
    if (attacker && attacker.id !== target.id) {
      killerId = attacker.id;
      killerName = attacker.name;
      attacker.economy.coins += 15;
      emitEconomyToPlayer(attacker);
    }

    io.emit('playerKill', {
      killerId,
      killerName,
      victimId: target.id,
      victimName: target.name
    });

    setTimeout(() => {
      const current = players.get(target.id);
      if (!current) return;
      const sp = randomSpawn();
      current.x = sp.x;
      current.z = sp.z;
      current.hp = 100;
      current.alive = true;
      current.crouchRatio = 0;
      current.eyeHeight = 1.55;
      current.hurtFlash = false;
      current.economy = createEconomyState(0);
      current.activeWeapon = null;
      current.tankActive = false;
      emitEconomyToPlayer(current);
      io.emit('playerRespawn', {
        id: current.id,
        x: current.x,
        z: current.z,
        yaw: current.yaw,
        hp: current.hp
      });
    }, 3000);
  }
}

io.on('connection', (socket) => {
  const sp = randomSpawn();
  const colorPalette = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];
  const player = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    color: colorPalette[players.size % colorPalette.length],
    x: sp.x,
    z: sp.z,
    yaw: 0,
    hullYaw: 0,
    eyeHeight: 1.55,
    crouchRatio: 0,
    hp: 100,
    alive: true,
    threw: false,
    hurtFlash: false,
    reloading: false,
    activeWeapon: null,
    tankActive: false,
    economy: createEconomyState(10)
  };
  players.set(socket.id, player);

  socket.emit('initState', {
    id: socket.id,
    lightsOn,
    shopZone: SHOP_ZONE,
    bunkers,
    economy: serializeEconomy(player),
    players: Object.fromEntries(players.entries()),
    balls: Array.from(balls.values()),
    groundBalls: Array.from(groundBalls.values())
  });

  socket.broadcast.emit('chatMessage', {
    system: true,
    text: `${player.name} وارد بازی شد.`
  });

  socket.on('setName', (rawName) => {
    const clean = String(rawName || '').trim().slice(0, 16);
    if (!clean) return;
    const prev = player.name;
    player.name = clean;
    if (prev !== clean) {
      io.emit('chatMessage', {
        system: true,
        text: `بازیکن «${prev}» نام خود را به «${clean}» تغییر داد.`
      });
    }
  });

  socket.on('toggleLights', (nextState) => {
    lightsOn = typeof nextState === 'boolean' ? nextState : !lightsOn;
    io.emit('lightsState', lightsOn);
  });

  socket.on('selectWeapon', (weaponId) => {
    if (!player.alive) return;
    const now = Date.now();
    syncTankState(player, now);
    if (isWeaponAvailable(player.economy, weaponId, now)) {
      player.economy.activeWeapon = weaponId;
      player.activeWeapon = weaponId;
      player.tankActive = Boolean(player.economy.tankActive && player.economy.tankArmor > 0 && getTankRemainingMs(player.economy, now) > 0);
      emitEconomyToPlayer(player);
    }
  });

  socket.on('buyItem', (payload) => {
    if (!player.alive) return;
    const now = Date.now();
    syncTankState(player, now);
    const econ = player.economy;

    if (Math.hypot(player.x - SHOP_ZONE.x, player.z - SHOP_ZONE.z) > SHOP_ZONE.radius + 1.0) {
      socket.emit('shopResult', { ok: false, message: 'فقط داخل محوطه بازار کوچک می‌توانی خرید کنی!' });
      return;
    }

    const type = payload?.type;
    const weaponId = payload?.weaponId;
    const w = WEAPONS[weaponId];
    if (!w) {
      socket.emit('shopResult', { ok: false, message: 'آیتم نامعتبر است!' });
      return;
    }

    if (type === 'weapon') {
      if (w.kind === 'ball' || w.kind === 'bomb') {
        if (econ.coins < w.price) {
          socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
          return;
        }
        econ.coins -= w.price;
        econ.ballCounts[w.id] = (econ.ballCounts[w.id] || 0) + 1;
        econ.activeWeapon = w.id;
        player.activeWeapon = w.id;
        emitEconomyToPlayer(player);
        socket.emit('shopResult', { ok: true, message: `${w.name} خریداری شد!` });
        return;
      }

      if (w.kind === 'tank') {
        if (econ.tankActive && econ.tankArmor > 0 && getTankRemainingMs(econ, now) > 0) {
          socket.emit('shopResult', { ok: false, message: 'هم‌اکنون سوار تانک هستی!' });
          return;
        }
        if (econ.coins < w.price) {
          socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
          return;
        }
        econ.coins -= w.price;
        econ.tankActive = true;
        econ.tankArmor = w.armor || TANK_MAX_HP;
        econ.tankExpiresAt = now + (w.durationMs || TANK_DURATION_MS);
        econ.ammoState[w.id] = { mag: w.packSize || 12, reserve: 0 };
        econ.activeWeapon = w.id;
        player.activeWeapon = w.id;
        player.tankActive = true;
        player.hullYaw = player.yaw;
        emitEconomyToPlayer(player);
        socket.emit('shopResult', { ok: true, message: 'تانک خریداری شد و سوار تانک شدی (۶۰ ثانیه)!' });
        return;
      }

      if (econ.ownedWeapons[w.id]) {
        econ.activeWeapon = w.id;
        player.activeWeapon = w.id;
        emitEconomyToPlayer(player);
        socket.emit('shopResult', { ok: true, message: `${w.name} انتخاب شد!` });
        return;
      }
      if (econ.coins < w.price) {
        socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
        return;
      }
      econ.coins -= w.price;
      econ.ownedWeapons[w.id] = true;
      econ.ammoState[w.id] = {
        mag: w.packSize || 10,
        reserve: (w.packSize || 10) * 2
      };
      econ.activeWeapon = w.id;
      player.activeWeapon = w.id;
      emitEconomyToPlayer(player);
      socket.emit('shopResult', { ok: true, message: `${w.name} با خشاب پر خریداری شد!` });
      return;
    }

    if (type === 'ammo') {
      if (w.kind === 'tank') {
        if (!econ.tankActive || econ.tankArmor <= 0 || getTankRemainingMs(econ, now) <= 0) {
          socket.emit('shopResult', { ok: false, message: 'ابتدا تانک بخر یا تانک فعال نیست!' });
          return;
        }
        if (econ.coins < w.packPrice) {
          socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
          return;
        }
        econ.coins -= w.packPrice;
        const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
        econ.ammoState[w.id] = {
          mag: st.mag + (w.packSize || 12),
          reserve: st.reserve
        };
        econ.activeWeapon = w.id;
        player.activeWeapon = w.id;
        emitEconomyToPlayer(player);
        socket.emit('shopResult', { ok: true, message: `+${w.packSize} گلوله تانک اضافه شد!` });
        return;
      }

      if (w.kind !== 'gun' || !econ.ownedWeapons[w.id]) {
        socket.emit('shopResult', { ok: false, message: 'ابتدا خود سلاح را بخر!' });
        return;
      }
      if (econ.coins < w.packPrice) {
        socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
        return;
      }
      econ.coins -= w.packPrice;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      econ.ammoState[w.id] = {
        mag: st.mag,
        reserve: st.reserve + (w.packSize || 6)
      };
      emitEconomyToPlayer(player);
      socket.emit('shopResult', { ok: true, message: `مهمات ${w.name} شارژ شد!` });
    }
  });

  socket.on('reloadWeapon', () => {
    if (!player.alive) return;
    const now = Date.now();
    const econ = player.economy;
    const w = WEAPONS[econ.activeWeapon];
    if (!w || w.kind !== 'gun') return;
    if (econ.reloadingUntil > now) return;

    const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
    const needed = (w.packSize || 10) - st.mag;
    if (needed <= 0 || st.reserve <= 0) return;

    const durationMs = 900;
    econ.reloadingUntil = now + durationMs;
    player.reloading = true;
    emitEconomyToPlayer(player);
    io.emit('playerReload', { playerId: player.id, durationMs });

    setTimeout(() => {
      const cur = players.get(player.id);
      if (!cur || !cur.alive) return;
      const curSt = cur.economy.ammoState[w.id] || { mag: 0, reserve: 0 };
      const curNeeded = (w.packSize || 10) - curSt.mag;
      const transfer = Math.min(curNeeded, curSt.reserve);
      curSt.mag += transfer;
      curSt.reserve -= transfer;
      cur.economy.ammoState[w.id] = curSt;
      cur.economy.reloadingUntil = 0;
      cur.reloading = false;
      emitEconomyToPlayer(cur);
    }, durationMs);
  });

  socket.on('pickupGroundBall', (ballId) => {
    if (!player.alive) return;
    const gb = groundBalls.get(ballId);
    if (!gb) return;
    if (Math.hypot(player.x - gb.x, player.z - gb.z) > 2.6) return;

    groundBalls.delete(ballId);
    const wId = WEAPONS[gb.weaponId] ? gb.weaponId : 'std_ball';
    player.economy.ballCounts[wId] = (player.economy.ballCounts[wId] || 0) + 1;
    if (!player.economy.activeWeapon) {
      player.economy.activeWeapon = wId;
      player.activeWeapon = wId;
    }
    emitEconomyToPlayer(player);
  });

  socket.on('updateState', (data) => {
    if (!data || !player.alive) return;
    const now = Date.now();
    syncTankState(player, now);

    const limit = ARENA_LIMIT - PLAYER_RADIUS;
    player.x = Math.max(-limit, Math.min(limit, Number(data.x) || 0));
    player.z = Math.max(-limit, Math.min(limit, Number(data.z) || 0));
    player.yaw = Number(data.yaw) || 0;
    player.hullYaw = typeof data.hullYaw === 'number' ? data.hullYaw : player.yaw;
    player.crouchRatio = Math.max(0, Math.min(1, Number(data.crouchRatio) || 0));
    player.eyeHeight = Math.max(0.4, Math.min(2.2, Number(data.eyeHeight) || 1.55));

    if (typeof data.activeWeapon === 'string' && isWeaponAvailable(player.economy, data.activeWeapon, now)) {
      player.economy.activeWeapon = data.activeWeapon;
      player.activeWeapon = data.activeWeapon;
    }
    player.tankActive = Boolean(
      player.economy.tankActive &&
      player.economy.tankArmor > 0 &&
      getTankRemainingMs(player.economy, now) > 0
    );
  });

  socket.on('throwBall', (data) => {
    if (!player.alive || !data) return;
    const now = Date.now();
    syncTankState(player, now);
    const econ = player.economy;
    const w = WEAPONS[econ.activeWeapon];
    if (!w) return;

    const minCd = w.cooldownMs || 140;
    if (player.lastThrowAt && now - player.lastThrowAt < minCd * 0.75) return;

    if (w.kind === 'ball' || w.kind === 'bomb') {
      if ((econ.ballCounts[w.id] || 0) <= 0) return;
      econ.ballCounts[w.id] -= 1;
      if (econ.ballCounts[w.id] <= 0 && econ.activeWeapon === w.id) {
        econ.activeWeapon = pickNextAvailableWeapon(econ, now);
        player.activeWeapon = econ.activeWeapon;
      }
      emitEconomyToPlayer(player);
    } else if (w.kind === 'tank') {
      if (!econ.tankActive || econ.tankArmor <= 0 || getTankRemainingMs(econ, now) <= 0) return;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      if (st.mag <= 0) return;
      st.mag -= 1;
      econ.ammoState[w.id] = st;
      emitEconomyToPlayer(player);
    } else if (w.kind === 'gun') {
      if (econ.reloadingUntil > now) return;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      if (st.mag <= 0) return;
      st.mag -= 1;
      econ.ammoState[w.id] = st;
      emitEconomyToPlayer(player);
    }

    player.lastThrowAt = now;
    player.threw = true;
    io.emit('playerThrow', { playerId: player.id });

    const chargeRatio = Math.max(0, Math.min(1, Number(data.chargeRatio) || 0));
    const speedScale = w.chargeable ? (0.85 + chargeRatio * 0.45) : 1.0;

    const id = `b_${ballSeq++}`;
    const startX = Math.max(-ARENA_LIMIT + 0.3, Math.min(ARENA_LIMIT - 0.3, Number(data.x) || player.x));
    const startY = Math.max(0.3, Math.min(5.7, Number(data.y) || player.eyeHeight));
    const startZ = Math.max(-ARENA_LIMIT + 0.3, Math.min(ARENA_LIMIT - 0.3, Number(data.z) || player.z));

    balls.set(id, {
      id,
      ownerId: player.id,
      weaponId: w.id,
      kind: w.kind,
      x: startX,
      y: startY,
      z: startZ,
      prevX: startX,
      prevY: startY,
      prevZ: startZ,
      vx: (Number(data.vx) || 0) * speedScale,
      vy: (Number(data.vy) || 0) * speedScale,
      vz: (Number(data.vz) || 0) * speedScale,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      gravity: w.gravity ?? 16.5,
      radius: w.radius ?? 0.2,
      restitution: w.restitution ?? 0.72,
      damage: w.damage ?? 2,
      splashDamage: w.splashDamage ?? 0,
      blastRadius: w.blastRadius ?? 0,
      selfDamageFactor: w.selfDamageFactor ?? 0,
      falloffStart: w.falloffStart ?? 0,
      falloffEnd: w.falloffEnd ?? 0,
      minDamageRatio: w.minDamageRatio ?? 1,
      knockback: w.knockback ?? 0.45,
      createdAt: now,
      hitPlayers: new Set(),
      bounces: 0
    });
  });

  socket.on('chatMessage', (payload) => {
    const rawText = typeof payload === 'string' ? payload : payload?.text;
    const text = String(rawText || '').trim().slice(0, 120);
    if (!text) return;

    let replyTo = null;
    if (payload && typeof payload === 'object' && payload.replyTo) {
      const rName = String(payload.replyTo.name || '').trim().slice(0, 20);
      const rText = String(payload.replyTo.text || '').trim().slice(0, 45);
      if (rName && rText) {
        replyTo = { name: rName, text: rText };
      }
    }

    io.emit('chatMessage', {
      id: player.id,
      name: player.name,
      color: player.color,
      text,
      replyTo
    });
  });

  socket.on('disconnect', () => {
    const leavingName = player.name;
    players.delete(socket.id);
    io.emit('playerLeft', socket.id);
    io.emit('chatMessage', {
      system: true,
      text: `${leavingName} از بازی خارج شد.`
    });
  });
});

setInterval(() => {
  const now = Date.now();
  const dt = 0.033;

  for (const p of players.values()) {
    if (syncTankState(p, now)) {
      emitEconomyToPlayer(p);
    }
  }

  for (const [id, b] of balls.entries()) {
    if (now - b.createdAt > 9000) {
      balls.delete(id);
      continue;
    }

    b.prevX = b.x;
    b.prevY = b.y;
    b.prevZ = b.z;

    b.vy -= b.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    b.rotX += (b.vz / Math.max(0.08, b.radius)) * dt;
    b.rotZ -= (b.vx / Math.max(0.08, b.radius)) * dt;

    if (b.x < -ARENA_LIMIT + b.radius) {
      b.x = -ARENA_LIMIT + b.radius;
      b.vx = Math.abs(b.vx) * b.restitution;
    } else if (b.x > ARENA_LIMIT - b.radius) {
      b.x = ARENA_LIMIT - b.radius;
      b.vx = -Math.abs(b.vx) * b.restitution;
    }

    if (b.z < -ARENA_LIMIT + b.radius) {
      b.z = -ARENA_LIMIT + b.radius;
      b.vz = Math.abs(b.vz) * b.restitution;
    } else if (b.z > ARENA_LIMIT - b.radius) {
      b.z = ARENA_LIMIT - b.radius;
      b.vz = -Math.abs(b.vz) * b.restitution;
    }

    collideBallWithBunkers(b);

    let hitFloor = false;
    if (b.y - b.radius <= 0) {
      b.y = b.radius;
      b.vy = Math.abs(b.vy) * b.restitution;
      b.bounces += 1;
      hitFloor = true;
    }

    if (b.kind === 'bomb' && (hitFloor || b.bounces >= 1)) {
      triggerBombOrSplash(b, b.x, b.y, b.z, b.blastRadius || 3.6, b.splashDamage || 24, null, 0, false, 0);
      balls.delete(id);
      continue;
    }

    if ((b.weaponId === 'rpg' || b.weaponId === 'tank') && hitFloor) {
      triggerBombOrSplash(
        b,
        b.x,
        b.y,
        b.z,
        b.blastRadius || 3.6,
        b.splashDamage || 24,
        null,
        0,
        b.weaponId === 'rpg',
        b.selfDamageFactor || 0.35
      );
      balls.delete(id);
      continue;
    }

    if ((b.weaponId === 'pistol' || b.weaponId === 'm4' || b.weaponId === 'shotgun' || b.weaponId === 'bow') && hitFloor) {
      balls.delete(id);
      continue;
    }

    const owner = players.get(b.ownerId);
    let consumed = false;

    for (const [pid, target] of players.entries()) {
      if (pid === b.ownerId || !target.alive) continue;
      if (b.hitPlayers.has(pid)) continue;

      const bodyHeight = target.tankActive ? 1.85 : (1.75 - (target.crouchRatio || 0) * 0.65);
      const hitRadius = (target.tankActive ? 1.25 : 0.62) + b.radius;
      const dx = b.x - target.x;
      const dz = b.z - target.z;
      const horizDist = Math.hypot(dx, dz);

      if (horizDist <= hitRadius && b.y >= -0.1 && b.y <= bodyHeight + b.radius) {
        b.hitPlayers.add(pid);

        let finalDmg = b.damage;
        if (b.falloffEnd > b.falloffStart && owner) {
          const shotDist = Math.hypot(target.x - owner.x, target.z - owner.z);
          if (shotDist > b.falloffStart) {
            const t = Math.min(1, (shotDist - b.falloffStart) / (b.falloffEnd - b.falloffStart));
            const ratio = 1 - t * (1 - b.minDamageRatio);
            finalDmg = Math.max(1, Math.round(b.damage * ratio));
          }
        }

        if (b.kind === 'bomb' || b.weaponId === 'rpg' || b.weaponId === 'tank') {
          triggerBombOrSplash(
            b,
            b.x,
            b.y,
            b.z,
            b.blastRadius || 3.6,
            b.splashDamage || 24,
            pid,
            finalDmg,
            b.weaponId === 'rpg',
            b.selfDamageFactor || 0.35
          );
          consumed = true;
          break;
        } else {
          applyDamageToPlayer(target, finalDmg, owner, b.prevX, b.prevZ, b.knockback);
          if (b.weaponId === 'pistol' || b.weaponId === 'm4' || b.weaponId === 'shotgun' || b.weaponId === 'bow') {
            consumed = true;
            break;
          }
        }
      }
    }

    if (consumed) {
      balls.delete(id);
      continue;
    }

    const speedSq = b.vx * b.vx + b.vz * b.vz;
    if ((b.kind === 'ball' || b.kind === 'bomb') && b.y <= b.radius + 0.02 && speedSq < 0.35 && Math.abs(b.vy) < 0.8) {
      if (b.kind === 'ball') {
        spawnGroundBall(b.x, b.z, b.weaponId);
      }
      balls.delete(id);
    }
  }

  const syncedPlayers = Array.from(players.values()).map((p) => {
    const tankNow = Boolean(p.economy.tankActive && p.economy.tankArmor > 0 && getTankRemainingMs(p.economy, now) > 0);
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      hullYaw: p.hullYaw,
      crouchRatio: p.crouchRatio,
      hp: p.hp,
      activeWeapon: p.economy.activeWeapon,
      tankActive: tankNow,
      hasItemInHand: true,
      reloading: p.reloading,
      hurtFlash: p.hurtFlash
    };
  });

  for (const p of players.values()) {
    p.threw = false;
    p.hurtFlash = false;
  }

  io.emit('worldSync', {
    lightsOn,
    players: syncedPlayers,
    balls: Array.from(balls.values()),
    groundBalls: Array.from(groundBalls.values())
  });
}, 33);

server.listen(PORT, () => {
  console.log(`Flaven 3D server running on http://localhost:${PORT}`);
});

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 15000,
  pingTimeout: 10000
});

const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 50; // 20 Hz server simulation for Render free-tier CPU/RAM stability
const ARENA_LIMIT = 18;
const CEILING_Y = 4.2;
const PLAYER_RADIUS = 0.42;
const MOVE_LIMIT = ARENA_LIMIT - PLAYER_RADIUS;
const BUNKER_HALF_SIZE = 1.6;
const BUNKER_WALL_HEIGHT = 1.15;
const WALL_THICKNESS = 0.25;
const MAX_BALLS = 140;
const SHOP_ZONE = { x: -13.5, z: -13.5, radius: 3.6 };

const WEAPONS_CATALOG = [
  {
    id: 'std_ball',
    slot: 1,
    name: 'توپ استاندارد',
    kind: 'ball',
    price: 4,
    damage: 24,
    headshotMult: 1.35,
    speed: 17,
    maxSpeed: 29,
    gravity: 16.5,
    cooldownMs: 280,
    chargeable: true,
    autoFire: false
  },
  {
    id: 'heavy_ball',
    slot: 2,
    name: 'توپ سنگین',
    kind: 'ball',
    price: 8,
    damage: 38,
    headshotMult: 1.4,
    speed: 14.5,
    maxSpeed: 25,
    gravity: 19,
    cooldownMs: 360,
    chargeable: true,
    autoFire: false
  },
  {
    id: 'bomb',
    slot: 3,
    name: 'بمب دستی',
    kind: 'bomb',
    price: 10,
    damage: 78,
    headshotMult: 1.0,
    speed: 15,
    maxSpeed: 24,
    gravity: 17.5,
    cooldownMs: 420,
    chargeable: true,
    autoFire: false,
    fuseMs: 1350,
    explosionRadius: 4.4
  },
  {
    id: 'pistol',
    slot: 4,
    name: 'کلت کمری',
    kind: 'gun',
    price: 14,
    damage: 26,
    headshotMult: 1.65,
    speed: 38,
    maxSpeed: 38,
    gravity: 2.2,
    cooldownMs: 210,
    chargeable: false,
    autoFire: false,
    magSize: 12,
    startReserve: 24,
    packSize: 12,
    packPrice: 5,
    reloadMs: 850
  },
  {
    id: 'm4',
    slot: 5,
    name: 'رایفل M4',
    kind: 'gun',
    price: 26,
    damage: 21,
    headshotMult: 1.5,
    speed: 44,
    maxSpeed: 44,
    gravity: 1.6,
    cooldownMs: 115,
    chargeable: false,
    autoFire: true,
    magSize: 28,
    startReserve: 56,
    packSize: 28,
    packPrice: 8,
    reloadMs: 1150
  },
  {
    id: 'shotgun',
    slot: 6,
    name: 'شاتگان',
    kind: 'gun',
    price: 22,
    damage: 54,
    headshotMult: 1.35,
    speed: 32,
    maxSpeed: 32,
    gravity: 4.5,
    cooldownMs: 620,
    chargeable: false,
    autoFire: false,
    magSize: 6,
    startReserve: 12,
    packSize: 6,
    packPrice: 7,
    reloadMs: 1250
  },
  {
    id: 'bow',
    slot: 7,
    name: 'کمان حرفه‌ای',
    kind: 'gun',
    price: 18,
    damage: 28,
    maxDamage: 64,
    headshotMult: 1.75,
    speed: 24,
    maxSpeed: 48,
    gravity: 6.5,
    cooldownMs: 260,
    chargeable: true,
    autoFire: false,
    magSize: 1,
    startReserve: 14,
    packSize: 8,
    packPrice: 6,
    reloadMs: 420
  }
];

const WEAPON_MAP = new Map(WEAPONS_CATALOG.map((w) => [w.id, w]));

function yawFacingCenter(x, z) {
  return Math.atan2(x, z);
}

const BUNKERS = [
  { id: 'b1', x: -7, z: -7, rotY: yawFacingCenter(-7, -7) },
  { id: 'b2', x: 7, z: -7, rotY: yawFacingCenter(7, -7) },
  { id: 'b3', x: -7, z: 7, rotY: yawFacingCenter(-7, 7) },
  { id: 'b4', x: 7, z: 7, rotY: yawFacingCenter(7, 7) }
];

const PLAYER_COLORS = [
  '#38bdf8',
  '#f97316',
  '#a855f7',
  '#22c55e',
  '#f43f5e',
  '#eab308',
  '#14b8a6',
  '#ec4899'
];

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules/three')));

const players = new Map();
const balls = [];
const respawnTimers = new Map();

let nextBallId = 1;
let colorCursor = 0;
let lightsOn = true;

const matchState = {
  mode: 'free',
  targetKills: 5,
  matchDurationMs: 180000,
  overtimeDurationMs: 60000,
  voteDurationMs: 15000,
  requesterId: null,
  requesterName: '',
  voteEndsAt: 0,
  votes: new Map(),
  matchEndsAt: 0,
  roundKills: new Map()
};

function createInitialEconomy() {
  return {
    coins: 12,
    activeWeapon: 'std_ball',
    ownedWeapons: {},
    ammoState: {},
    ballCounts: {
      std_ball: 2,
      heavy_ball: 0,
      bomb: 1
    },
    reloadingUntil: 0,
    pendingReloadWeaponId: null,
    lastShotAt: 0
  };
}

function serializeEconomy(econ, now = Date.now()) {
  return {
    coins: econ.coins,
    activeWeapon: econ.activeWeapon,
    ownedWeapons: { ...econ.ownedWeapons },
    ammoState: Object.fromEntries(
      Object.entries(econ.ammoState).map(([k, v]) => [k, { mag: v.mag, reserve: v.reserve }])
    ),
    ballCounts: { ...econ.ballCounts },
    reloadingUntil: econ.reloadingUntil > now ? econ.reloadingUntil : 0
  };
}

function emitEconomy(player, now = Date.now()) {
  if (!player || !player.economy) return;
  io.to(player.id).emit('economyUpdate', serializeEconomy(player.economy, now));
}

function hasItemInHand(player) {
  const econ = player.economy;
  if (!econ || !econ.activeWeapon) return false;
  const w = WEAPON_MAP.get(econ.activeWeapon);
  if (!w) return false;
  if (w.kind === 'ball' || w.kind === 'bomb') {
    return (econ.ballCounts[w.id] || 0) > 0;
  }
  const st = econ.ammoState[w.id];
  return Boolean(st && st.mag > 0);
}

function getSpawnPoint(seed = 0) {
  const spots = [
    { x: 0, z: 4.2, yaw: 0 },
    { x: 0, z: -4.2, yaw: Math.PI },
    { x: 4.2, z: 0, yaw: Math.PI / 2 },
    { x: -4.2, z: 0, yaw: -Math.PI / 2 },
    { x: 11.5, z: 0, yaw: Math.PI / 2 },
    { x: -11.5, z: 0, yaw: -Math.PI / 2 }
  ];
  return spots[Math.abs(seed) % spots.length];
}

function toLocalBunker(x, z, bunker) {
  const dx = x - bunker.x;
  const dz = z - bunker.z;
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c
  };
}

function toWorldBunker(lx, lz, bunker) {
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return {
    x: bunker.x + (lx * c + lz * s),
    z: bunker.z + (-lx * s + lz * c)
  };
}

function clampPlayerPosition(x, z, prevX = 0, prevZ = 0) {
  let rx = Number.isFinite(x) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x)) : prevX;
  let rz = Number.isFinite(z) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z)) : prevZ;

  const maxStep = 1.35;
  const dx = rx - prevX;
  const dz = rz - prevZ;
  const dist = Math.hypot(dx, dz);
  if (dist > maxStep) {
    const scale = maxStep / dist;
    rx = prevX + dx * scale;
    rz = prevZ + dz * scale;
  }

  const half = BUNKER_HALF_SIZE;
  const minDist = WALL_THICKNESS * 0.5 + PLAYER_RADIUS;

  for (const b of BUNKERS) {
    if (Math.hypot(rx - b.x, rz - b.z) > half + 2.5) continue;
    const prevLocal = toLocalBunker(prevX, prevZ, b);
    let { lx, lz } = toLocalBunker(rx, rz, b);

    if (Math.abs(lx) <= half + minDist && Math.abs(lz - (-half)) < minDist) {
      lz = prevLocal.lz <= -half ? -half - minDist : -half + minDist;
    }
    if (lz >= -half - minDist && lz <= half && Math.abs(lx - (-half)) < minDist) {
      lx = prevLocal.lx <= -half ? -half - minDist : -half + minDist;
    }
    if (lz >= -half - minDist && lz <= half && Math.abs(lx - half) < minDist) {
      lx = prevLocal.lx >= half ? half + minDist : half - minDist;
    }

    const wPos = toWorldBunker(lx, lz, b);
    rx = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, wPos.x));
    rz = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, wPos.z));
  }

  return { x: rx, z: rz };
}

function isSegmentBlockedByBunkerWall(x1, z1, x2, z2) {
  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    for (const b of BUNKERS) {
      if (Math.abs(px - b.x) > BUNKER_HALF_SIZE + 0.3 || Math.abs(pz - b.z) > BUNKER_HALF_SIZE + 0.3) {
        continue;
      }
      const { lx, lz } = toLocalBunker(px, pz, b);
      const wt = WALL_THICKNESS * 0.65;
      const onFront = Math.abs(lx) <= BUNKER_HALF_SIZE + wt && Math.abs(lz - (-BUNKER_HALF_SIZE)) <= wt;
      const onLeft = lz >= -BUNKER_HALF_SIZE - wt && lz <= BUNKER_HALF_SIZE + wt && Math.abs(lx - (-BUNKER_HALF_SIZE)) <= wt;
      const onRight = lz >= -BUNKER_HALF_SIZE - wt && lz <= BUNKER_HALF_SIZE + wt && Math.abs(lx - BUNKER_HALF_SIZE) <= wt;
      if (onFront || onLeft || onRight) return true;
    }
  }
  return false;
}

function collideBallWithBunkers(b) {
  const half = BUNKER_HALF_SIZE;
  const wt = WALL_THICKNESS * 0.5 + b.radius;

  for (const bunker of BUNKERS) {
    if (b.y - b.radius > BUNKER_WALL_HEIGHT) continue;
    if (
      Math.abs(b.x - bunker.x) > half + b.radius + 0.6 ||
      Math.abs(b.z - bunker.z) > half + b.radius + 0.6
    ) {
      continue;
    }

    const { lx, lz } = toLocalBunker(b.x, b.z, bunker);
    let hitWall = false;
    let nLx = lx;
    let nLz = lz;
    let localNormalX = 0;
    let localNormalZ = 0;

    if (Math.abs(lx) <= half + wt && Math.abs(lz - (-half)) < wt) {
      const pushUp = lz <= -half;
      nLz = pushUp ? -half - wt : -half + wt;
      localNormalZ = pushUp ? -1 : 1;
      hitWall = true;
    } else if (lz >= -half - wt && lz <= half + wt && Math.abs(lx - (-half)) < wt) {
      const pushLeft = lx <= -half;
      nLx = pushLeft ? -half - wt : -half + wt;
      localNormalX = pushLeft ? -1 : 1;
      hitWall = true;
    } else if (lz >= -half - wt && lz <= half + wt && Math.abs(lx - half) < wt) {
      const pushRight = lx >= half;
      nLx = pushRight ? half + wt : half - wt;
      localNormalX = pushRight ? 1 : -1;
      hitWall = true;
    }

    if (hitWall) {
      const worldPos = toWorldBunker(nLx, nLz, bunker);
      b.x = Math.max(-ARENA_LIMIT + b.radius, Math.min(ARENA_LIMIT - b.radius, worldPos.x));
      b.z = Math.max(-ARENA_LIMIT + b.radius, Math.min(ARENA_LIMIT - b.radius, worldPos.z));

      const c = Math.cos(bunker.rotY);
      const s = Math.sin(bunker.rotY);
      const wnX = localNormalX * c + localNormalZ * s;
      const wnZ = -localNormalX * s + localNormalZ * c;

      const vn = b.vx * wnX + b.vz * wnZ;
      if (vn < 0) {
        const restitution = b.kind === 'ball' ? 0.68 : 0.45;
        b.vx = (b.vx - (1 + restitution) * vn * wnX) * 0.88;
        b.vz = (b.vz - (1 + restitution) * vn * wnZ) * 0.88;
      }
      b.bounces += 1;
    }
  }
}

function getPublicMatchStatus(now = Date.now()) {
  const leaderboard = Array.from(players.values())
    .map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      kills: matchState.roundKills.get(p.id) || 0
    }))
    .sort((a, b) => b.kills - a.kills || a.name.localeCompare(b.name, 'fa'));

  return {
    mode: matchState.mode,
    targetKills: matchState.targetKills,
    remainingMs:
      matchState.mode === 'match' || matchState.mode === 'overtime'
        ? Math.max(0, matchState.matchEndsAt - now)
        : 0,
    voteRemainingMs:
      matchState.mode === 'voting' ? Math.max(0, matchState.voteEndsAt - now) : 0,
    requesterName: matchState.requesterName,
    leaderboard
  };
}

function broadcastMatchStatus(now = Date.now()) {
  io.emit('matchStatus', getPublicMatchStatus(now));
}

function resetRoundKills() {
  matchState.roundKills.clear();
  for (const id of players.keys()) {
    matchState.roundKills.set(id, 0);
  }
}

function startActualMatch(now = Date.now()) {
  matchState.mode = 'match';
  matchState.matchEndsAt = now + matchState.matchDurationMs;
  matchState.votes.clear();
  resetRoundKills();

  for (const p of players.values()) {
    const sp = getSpawnPoint(p.spawnSeed || 0);
    p.x = sp.x;
    p.z = sp.z;
    p.yaw = sp.yaw;
    p.hp = 100;
    p.alive = true;
    p.crouchRatio = 0;
    p.eyeHeight = 1.55;
    p.economy = createInitialEconomy();
    emitEconomy(p, now);
    io.emit('playerRespawn', {
      id: p.id,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      hp: p.hp
    });
  }

  io.emit('chatMessage', {
    system: true,
    text: `مسابقه رسمی شروع شد! اولین نفر به ${matchState.targetKills} حذف یا بیشترین حذف تا پایان وقت برنده است.`
  });
  broadcastMatchStatus(now);
}

function finishMatch(reason, now = Date.now()) {
  const status = getPublicMatchStatus(now);
  const top = status.leaderboard[0];
  const second = status.leaderboard[1];

  if (
    matchState.mode === 'match' &&
    top &&
    second &&
    top.kills > 0 &&
    top.kills === second.kills &&
    reason === 'اتمام زمان مسابقه'
  ) {
    matchState.mode = 'overtime';
    matchState.matchEndsAt = now + matchState.overtimeDurationMs;
    io.emit('chatMessage', {
      system: true,
      text: `مساوی در ${top.kills} حذف! ۶۰ ثانیه وقت اضافه شروع شد!`
    });
    broadcastMatchStatus(now);
    return;
  }

  const winner = top && top.kills > 0 ? top : null;
  matchState.mode = 'free';
  matchState.matchEndsAt = 0;
  matchState.voteEndsAt = 0;
  matchState.votes.clear();
  matchState.requesterId = null;
  matchState.requesterName = '';

  io.emit('matchEnded', { winner, reason });
  broadcastMatchStatus(now);
}

function evaluateVoteIfReady(now = Date.now()) {
  if (matchState.mode !== 'voting') return;
  const totalPlayers = players.size;
  if (totalPlayers <= 1) {
    startActualMatch(now);
    return;
  }

  const others = Array.from(players.keys()).filter((id) => id !== matchState.requesterId);
  const allOthersAgreed =
    others.length > 0 && others.every((id) => matchState.votes.get(id) === true);
  const anyRejected = Array.from(matchState.votes.values()).some((v) => v === false);

  if (allOthersAgreed) {
    startActualMatch(now);
    return;
  }

  if (anyRejected) {
    matchState.mode = 'free';
    matchState.voteEndsAt = 0;
    matchState.votes.clear();
    matchState.requesterId = null;
    matchState.requesterName = '';
    io.emit('chatMessage', {
      system: true,
      text: 'درخواست شروع مسابقه رد شد.'
    });
    broadcastMatchStatus(now);
    return;
  }

  if (now >= matchState.voteEndsAt) {
    const yesCount = Array.from(matchState.votes.values()).filter((v) => v === true).length;
    if (yesCount >= Math.ceil(totalPlayers / 2)) {
      startActualMatch(now);
    } else {
      matchState.mode = 'free';
      matchState.voteEndsAt = 0;
      matchState.votes.clear();
      matchState.requesterId = null;
      matchState.requesterName = '';
      io.emit('chatMessage', {
        system: true,
        text: 'زمان رأی‌گیری مسابقه تمام شد.'
      });
      broadcastMatchStatus(now);
    }
  }
}

function finishReloadIfDue(player, now = Date.now()) {
  const econ = player?.economy;
  if (!econ || !econ.pendingReloadWeaponId || econ.reloadingUntil <= 0) return;
  if (now < econ.reloadingUntil) return;

  const w = WEAPON_MAP.get(econ.pendingReloadWeaponId);
  econ.reloadingUntil = 0;
  econ.pendingReloadWeaponId = null;
  if (!w || w.kind !== 'gun') return;

  const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
  const needed = Math.max(0, (w.magSize || 1) - st.mag);
  const transfer = Math.min(needed, st.reserve);
  st.mag += transfer;
  st.reserve -= transfer;
  econ.ammoState[w.id] = st;
  emitEconomy(player, now);
}

function applyDamageToPlayer({
  victim,
  attacker,
  rawDamage,
  dirX,
  dirZ,
  kbFactor = 1.0,
  isHeadshot = false,
  weaponName = 'سلاح',
  now = Date.now()
}) {
  if (!victim || !victim.alive || victim.hp <= 0) return;

  const dmg = Math.max(1, Math.min(120, Math.round(rawDamage)));
  victim.hp = Math.max(0, victim.hp - dmg);
  victim.lastHitAt = now;

  const kbLen = Math.hypot(dirX, dirZ) || 1;
  const kx = (dirX / kbLen) * kbFactor;
  const kz = (dirZ / kbLen) * kbFactor;

  io.emit('playerHit', {
    targetId: victim.id,
    hp: victim.hp,
    knockback: { x: kx, z: kz }
  });

  if (attacker && attacker.id !== victim.id) {
    attacker.economy.coins += isHeadshot ? 3 : 2;
    emitEconomy(attacker, now);
    io.to(attacker.id).emit('hitConfirm', {
      damage: dmg,
      isHeadshot,
      killed: victim.hp <= 0
    });
  }

  if (victim.hp <= 0) {
    victim.alive = false;

    if (attacker && attacker.id !== victim.id) {
      attacker.economy.coins += isHeadshot ? 10 : 7;
      emitEconomy(attacker, now);

      if (matchState.mode === 'match' || matchState.mode === 'overtime') {
        const nextKills = (matchState.roundKills.get(attacker.id) || 0) + 1;
        matchState.roundKills.set(attacker.id, nextKills);
        broadcastMatchStatus(now);
      }
    }

    io.emit('playerKill', {
      killerId: attacker ? attacker.id : null,
      killerName: attacker ? attacker.name : weaponName,
      victimId: victim.id,
      victimName: victim.name,
      isHeadshot
    });

    if (
      attacker &&
      attacker.id !== victim.id &&
      (matchState.mode === 'match' || matchState.mode === 'overtime')
    ) {
      const killerScore = matchState.roundKills.get(attacker.id) || 0;
      if (killerScore >= matchState.targetKills) {
        finishMatch(`رسیدن به سقف ${matchState.targetKills} حذف`, now);
      }
    }

    if (respawnTimers.has(victim.id)) {
      clearTimeout(respawnTimers.get(victim.id));
    }

    const timer = setTimeout(() => {
      respawnTimers.delete(victim.id);
      const current = players.get(victim.id);
      if (!current) return;
      const sp = getSpawnPoint((current.spawnSeed || 0) + Math.floor(Math.random() * 6));
      current.x = sp.x;
      current.z = sp.z;
      current.yaw = sp.yaw;
      current.hp = 100;
      current.alive = true;
      current.crouchRatio = 0;
      current.eyeHeight = 1.55;
      current.economy.reloadingUntil = 0;
      current.economy.pendingReloadWeaponId = null;

      const hasAnyBall =
        (current.economy.ballCounts.std_ball || 0) +
          (current.economy.ballCounts.heavy_ball || 0) +
          (current.economy.ballCounts.bomb || 0) >
        0;
      const hasAnyGun = Object.keys(current.economy.ownedWeapons).length > 0;
      if (!hasAnyBall && !hasAnyGun) {
        current.economy.ballCounts.std_ball = 2;
        current.economy.activeWeapon = 'std_ball';
      }

      emitEconomy(current, Date.now());
      io.emit('playerRespawn', {
        id: current.id,
        x: current.x,
        z: current.z,
        yaw: current.yaw,
        hp: current.hp
      });
    }, 3000);

    respawnTimers.set(victim.id, timer);
  }
}

function detonateBomb(bombObj, now = Date.now()) {
  const radius = bombObj.explosionRadius || 4.4;
  const maxDmg = bombObj.damage || 78;
  const attacker = players.get(bombObj.ownerId) || null;

  io.emit('bombExplosion', {
    x: bombObj.x,
    y: Math.max(0.2, bombObj.y),
    z: bombObj.z,
    radius
  });

  for (const p of players.values()) {
    if (!p.alive || p.hp <= 0) continue;
    const dx = p.x - bombObj.x;
    const dz = p.z - bombObj.z;
    const dist = Math.hypot(dx, dz);
    if (dist > radius) continue;

    if (isSegmentBlockedByBunkerWall(bombObj.x, bombObj.z, p.x, p.z)) {
      continue;
    }

    const falloff = Math.max(0.2, 1 - dist / radius);
    const dmg = Math.round(maxDmg * falloff);
    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 1;

    applyDamageToPlayer({
      victim: p,
      attacker: attacker && attacker.id !== p.id ? attacker : null,
      rawDamage: dmg,
      dirX,
      dirZ,
      kbFactor: 1.55,
      isHeadshot: false,
      weaponName: bombObj.weaponName || 'بمب دستی',
      now
    });
  }
}

io.on('connection', (socket) => {
  const color = PLAYER_COLORS[colorCursor % PLAYER_COLORS.length];
  colorCursor += 1;
  const spawnSeed = colorCursor;
  const sp = getSpawnPoint(spawnSeed);

  const player = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    color,
    x: sp.x,
    z: sp.z,
    yaw: sp.yaw,
    crouchRatio: 0,
    eyeHeight: 1.55,
    hp: 100,
    alive: true,
    spawnSeed,
    lastHitAt: 0,
    threwAt: 0,
    economy: createInitialEconomy()
  };

  players.set(socket.id, player);
  matchState.roundKills.set(socket.id, 0);

  const playersObj = {};
  for (const [id, p] of players.entries()) {
    playersObj[id] = {
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      crouchRatio: p.crouchRatio,
      eyeHeight: p.eyeHeight,
      hp: p.hp
    };
  }

  socket.emit('initState', {
    id: socket.id,
    lightsOn,
    shopZone: SHOP_ZONE,
    weaponsCatalog: WEAPONS_CATALOG,
    economy: serializeEconomy(player.economy),
    bunkers: BUNKERS,
    players: playersObj,
    balls,
    match: getPublicMatchStatus()
  });

  broadcastMatchStatus();

  socket.on('setName', (rawName) => {
    if (typeof rawName !== 'string') return;
    const cleaned = rawName.trim().slice(0, 16);
    if (cleaned) {
      player.name = cleaned;
      if (matchState.mode === 'voting' && matchState.requesterId === socket.id) {
        matchState.requesterName = cleaned;
        broadcastMatchStatus();
      }
    }
  });

  socket.on('updateState', (payload) => {
    if (!player.alive || !payload || typeof payload !== 'object') return;
    const now = Date.now();
    finishReloadIfDue(player, now);

    const clamped = clampPlayerPosition(payload.x, payload.z, player.x, player.z);
    player.x = clamped.x;
    player.z = clamped.z;

    if (typeof payload.yaw === 'number' && Number.isFinite(payload.yaw)) {
      player.yaw = payload.yaw;
    }

    if (typeof payload.crouchRatio === 'number' && Number.isFinite(payload.crouchRatio)) {
      const cr = Math.max(0, Math.min(1, payload.crouchRatio));
      player.crouchRatio = cr;
      player.eyeHeight = 1.55 + (0.62 - 1.55) * cr;
    } else if (typeof payload.eyeHeight === 'number' && Number.isFinite(payload.eyeHeight)) {
      const eh = Math.max(0.62, Math.min(1.55, payload.eyeHeight));
      player.eyeHeight = eh;
      player.crouchRatio = (1.55 - eh) / (1.55 - 0.62);
    }
  });

  socket.on('toggleLights', (desiredState) => {
    const nearSwitch =
      Math.hypot(player.x - 0, player.z - (-ARENA_LIMIT + 0.15)) <= 5.5 ||
      Math.hypot(player.x - (ARENA_LIMIT - 0.15), player.z - 0) <= 5.5 ||
      Math.hypot(player.x - (-ARENA_LIMIT + 0.15), player.z - 0) <= 5.5;
    if (!nearSwitch) return;
    lightsOn = typeof desiredState === 'boolean' ? desiredState : !lightsOn;
    io.emit('lightsState', lightsOn);
  });

  socket.on('selectWeapon', (weaponId) => {
    if (typeof weaponId !== 'string') return;
    const w = WEAPON_MAP.get(weaponId);
    if (!w) return;
    const econ = player.economy;
    if (w.kind === 'ball' || w.kind === 'bomb') {
      if ((econ.ballCounts[w.id] || 0) <= 0) return;
      econ.activeWeapon = w.id;
      emitEconomy(player);
    } else if (w.kind === 'gun') {
      if (!econ.ownedWeapons[w.id]) return;
      econ.activeWeapon = w.id;
      emitEconomy(player);
    }
  });

  socket.on('reloadWeapon', () => {
    const now = Date.now();
    finishReloadIfDue(player, now);
    const econ = player.economy;
    if (!econ.activeWeapon || econ.reloadingUntil > now) return;
    const w = WEAPON_MAP.get(econ.activeWeapon);
    if (!w || w.kind !== 'gun') return;
    const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
    const magSize = w.magSize || 1;
    if (st.mag >= magSize || st.reserve <= 0) return;

    const reloadMs = w.reloadMs || 900;
    econ.reloadingUntil = now + reloadMs;
    econ.pendingReloadWeaponId = w.id;
    emitEconomy(player, now);
    io.emit('playerReload', { playerId: player.id, durationMs: reloadMs });
  });

  socket.on('buyItem', (req) => {
    if (!req || typeof req !== 'object') return;
    const now = Date.now();
    finishReloadIfDue(player, now);

    const nearShop = Math.hypot(player.x - SHOP_ZONE.x, player.z - SHOP_ZONE.z) <= SHOP_ZONE.radius + 0.6;
    if (!nearShop) {
      socket.emit('shopResult', { ok: false, message: 'برای خرید باید کنار بازار کوچک باشی!' });
      return;
    }

    const w = WEAPON_MAP.get(req.weaponId);
    if (!w) {
      socket.emit('shopResult', { ok: false, message: 'آیتم نامعتبر است.' });
      return;
    }

    const econ = player.economy;

    if (req.type === 'weapon') {
      if (w.kind === 'ball' || w.kind === 'bomb') {
        if (econ.coins < w.price) {
          socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
          return;
        }
        econ.coins -= w.price;
        econ.ballCounts[w.id] = (econ.ballCounts[w.id] || 0) + 1;
        econ.activeWeapon = w.id;
        emitEconomy(player, now);
        socket.emit('shopResult', { ok: true, message: `${w.name} خریداری و انتخاب شد.` });
        return;
      }

      if (econ.ownedWeapons[w.id]) {
        econ.activeWeapon = w.id;
        emitEconomy(player, now);
        socket.emit('shopResult', { ok: true, message: `${w.name} قبلاً خریداری شده؛ انتخاب شد.` });
        return;
      }

      if (econ.coins < w.price) {
        socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
        return;
      }

      econ.coins -= w.price;
      econ.ownedWeapons[w.id] = true;
      econ.ammoState[w.id] = {
        mag: w.magSize || 1,
        reserve: w.startReserve || 0
      };
      econ.activeWeapon = w.id;
      emitEconomy(player, now);
      socket.emit('shopResult', { ok: true, message: `${w.name} خریداری و مجهز شد!` });
      return;
    }

    if (req.type === 'ammo') {
      if (w.kind !== 'gun' || !econ.ownedWeapons[w.id]) {
        socket.emit('shopResult', { ok: false, message: 'ابتدا باید این سلاح را بخری.' });
        return;
      }
      const packPrice = w.packPrice || 5;
      if (econ.coins < packPrice) {
        socket.emit('shopResult', { ok: false, message: 'سکه کافی برای خرید مهمات نداری!' });
        return;
      }
      econ.coins -= packPrice;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      st.reserve += w.packSize || 10;
      econ.ammoState[w.id] = st;
      emitEconomy(player, now);
      socket.emit('shopResult', { ok: true, message: `+${w.packSize} تیر برای ${w.name} اضافه شد.` });
    }
  });

  socket.on('pickupGroundBall', (ballId) => {
    if (!player.alive || typeof ballId !== 'string') return;
    const idx = balls.findIndex((b) => b.id === ballId && b.kind === 'ball' && b.grounded);
    if (idx === -1) return;
    const gb = balls[idx];
    const dist = Math.hypot(gb.x - player.x, gb.z - player.z);
    if (dist > 3.3) return;

    balls.splice(idx, 1);
    const wId = gb.weaponId === 'heavy_ball' ? 'heavy_ball' : 'std_ball';
    player.economy.ballCounts[wId] = (player.economy.ballCounts[wId] || 0) + 1;
    player.economy.activeWeapon = wId;
    emitEconomy(player);
  });

  socket.on('throwBall', (data) => {
    if (!player.alive || !data || typeof data !== 'object') return;
    const now = Date.now();
    finishReloadIfDue(player, now);

    const econ = player.economy;
    if (econ.reloadingUntil > now) return;

    const w = WEAPON_MAP.get(econ.activeWeapon);
    if (!w) return;

    const cd = w.cooldownMs || 180;
    if (now - (econ.lastShotAt || 0) < cd * 0.85) return;

    if (w.kind === 'ball' || w.kind === 'bomb') {
      if ((econ.ballCounts[w.id] || 0) <= 0) return;
      econ.ballCounts[w.id] -= 1;
      if (econ.ballCounts[w.id] <= 0) {
        if (econ.ballCounts.std_ball > 0) econ.activeWeapon = 'std_ball';
        else if (econ.ballCounts.bomb > 0) econ.activeWeapon = 'bomb';
        else {
          const ownedGunId = Object.keys(econ.ownedWeapons)[0];
          econ.activeWeapon = ownedGunId || null;
        }
      }
    } else if (w.kind === 'gun') {
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      if (st.mag <= 0) return;
      st.mag -= 1;
      econ.ammoState[w.id] = st;
      if (st.mag === 0 && st.reserve > 0) {
        econ.reloadingUntil = now + (w.reloadMs || 900);
        econ.pendingReloadWeaponId = w.id;
        io.emit('playerReload', { playerId: player.id, durationMs: w.reloadMs || 900 });
      }
    } else {
      return;
    }

    econ.lastShotAt = now;
    player.threwAt = now;
    emitEconomy(player, now);

    const isHeavy = w.id === 'heavy_ball';
    const isBomb = w.kind === 'bomb';
    const isBullet = w.kind === 'gun';
    const radius = isHeavy ? 0.25 : isBomb ? 0.22 : isBullet ? 0.12 : 0.2;

    const charge =
      w.chargeable && typeof data.chargeRatio === 'number' && Number.isFinite(data.chargeRatio)
        ? Math.max(0, Math.min(1, data.chargeRatio))
        : 0;

    const clampedStart = clampPlayerPosition(data.x, data.z, player.x, player.z);
    const startX = clampedStart.x;
    const startZ = clampedStart.z;
    const startY = Number.isFinite(data.y)
      ? Math.max(radius + 0.02, Math.min(CEILING_Y - radius - 0.04, data.y))
      : player.eyeHeight;

    const rawVx = Number.isFinite(data.vx) ? data.vx : -Math.sin(player.yaw) * (w.speed || 18);
    const rawVy = Number.isFinite(data.vy) ? data.vy : 2;
    const rawVz = Number.isFinite(data.vz) ? data.vz : -Math.cos(player.yaw) * (w.speed || 18);

    const maxAllowedSpeed = (w.maxSpeed || w.speed || 25) * 1.25;
    const speedMag = Math.hypot(rawVx, rawVy, rawVz);
    const scale = speedMag > maxAllowedSpeed ? maxAllowedSpeed / speedMag : 1;

    while (balls.length >= MAX_BALLS) {
      const nonBallIdx = balls.findIndex((item) => item.kind !== 'ball');
      if (nonBallIdx !== -1) balls.splice(nonBallIdx, 1);
      else balls.shift();
    }

    let computedDamage = w.damage;
    if (w.id === 'bow' && typeof w.maxDamage === 'number') {
      computedDamage = Math.round(w.damage + (w.maxDamage - w.damage) * charge);
    } else if (w.chargeable && w.kind === 'ball') {
      computedDamage = Math.round(w.damage * (0.85 + charge * 0.35));
    }

    balls.push({
      id: `b_${nextBallId++}`,
      ownerId: player.id,
      weaponId: w.id,
      weaponName: w.name,
      kind: w.kind,
      damage: computedDamage,
      headshotMult: w.headshotMult || 1.4,
      explosionRadius: w.explosionRadius || 4.4,
      detonateAt: isBomb ? now + (w.fuseMs || 1350) : 0,
      x: startX,
      y: startY,
      z: startZ,
      vx: rawVx * scale,
      vy: rawVy * scale,
      vz: rawVz * scale,
      gravity: w.gravity || 16.5,
      radius,
      bounces: 0,
      grounded: false,
      hitCooldownByPlayer: new Map(),
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      createdAt: now
    });

    io.emit('playerThrow', { playerId: player.id, weaponId: w.id });
  });

  socket.on('requestMatch', () => {
    const now = Date.now();
    if (matchState.mode !== 'free') return;
    if (players.size <= 1) {
      startActualMatch(now);
      return;
    }
    matchState.mode = 'voting';
    matchState.requesterId = socket.id;
    matchState.requesterName = player.name;
    matchState.voteEndsAt = now + matchState.voteDurationMs;
    matchState.votes.clear();
    matchState.votes.set(socket.id, true);
    io.emit('chatMessage', {
      system: true,
      text: `«${player.name}» درخواست شروع مسابقه داد! ۱۵ ثانیه برای تأیید یا رد وقت هست.`
    });
    broadcastMatchStatus(now);
  });

  socket.on('respondMatchRequest', (accepted) => {
    if (matchState.mode !== 'voting') return;
    matchState.votes.set(socket.id, Boolean(accepted));
    evaluateVoteIfReady(Date.now());
  });

  socket.on('chatMessage', (payload) => {
    let text = '';
    let replyTo = null;
    if (typeof payload === 'string') {
      text = payload.trim().slice(0, 120);
    } else if (payload && typeof payload === 'object') {
      text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 120) : '';
      if (payload.replyTo && typeof payload.replyTo === 'object') {
        const rName = typeof payload.replyTo.name === 'string' ? payload.replyTo.name.trim().slice(0, 20) : '';
        const rText = typeof payload.replyTo.text === 'string' ? payload.replyTo.text.trim().slice(0, 50) : '';
        if (rName && rText) replyTo = { name: rName, text: rText };
      }
    }
    if (!text) return;

    io.emit('chatMessage', {
      name: player.name,
      color: player.color,
      text,
      replyTo
    });
  });

  socket.on('disconnect', () => {
    players.delete(socket.id);
    matchState.roundKills.delete(socket.id);
    matchState.votes.delete(socket.id);

    if (respawnTimers.has(socket.id)) {
      clearTimeout(respawnTimers.get(socket.id));
      respawnTimers.delete(socket.id);
    }

    io.emit('playerLeft', socket.id);

    if (matchState.mode === 'voting') {
      if (players.size === 0) {
        matchState.mode = 'free';
        matchState.voteEndsAt = 0;
        matchState.votes.clear();
      } else {
        evaluateVoteIfReady(Date.now());
      }
    }
    broadcastMatchStatus();
  });
});

setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;

  for (const p of players.values()) {
    finishReloadIfDue(p, now);
  }

  if (matchState.mode === 'voting' && now >= matchState.voteEndsAt) {
    evaluateVoteIfReady(now);
  } else if (
    (matchState.mode === 'match' || matchState.mode === 'overtime') &&
    now >= matchState.matchEndsAt
  ) {
    finishMatch('اتمام زمان مسابقه', now);
  }

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (b.kind !== 'ball' && now - b.createdAt > 10000) {
      balls.splice(i, 1);
      continue;
    }

    if (b.kind === 'bomb' && b.detonateAt > 0 && now >= b.detonateAt) {
      detonateBomb(b, now);
      balls.splice(i, 1);
      continue;
    }

    const prevX = b.x;
    const prevZ = b.z;
    const horizSpeedBefore = Math.hypot(b.vx, b.vz);

    if (!b.grounded || horizSpeedBefore > 0.02 || Math.abs(b.vy) > 0.02) {
      b.vy -= b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      const movedDist = Math.hypot(b.x - prevX, b.z - prevZ);
      const rollAngle = movedDist / Math.max(0.08, b.radius);
      b.rotX += (b.vz >= 0 ? rollAngle : -rollAngle);
      b.rotZ -= (b.vx >= 0 ? rollAngle : -rollAngle);
    }

    // Ceiling collision (no ball or projectile can pass through the ceiling)
    if (b.y + b.radius >= CEILING_Y) {
      b.y = CEILING_Y - b.radius;
      if (b.vy > 0) {
        b.vy = -b.vy * 0.55;
      }
      b.bounces += 1;
    }

    // Arena perimeter wall collisions
    if (b.x - b.radius < -ARENA_LIMIT) {
      b.x = -ARENA_LIMIT + b.radius;
      b.vx = Math.abs(b.vx) * 0.72;
      b.bounces += 1;
    } else if (b.x + b.radius > ARENA_LIMIT) {
      b.x = ARENA_LIMIT - b.radius;
      b.vx = -Math.abs(b.vx) * 0.72;
      b.bounces += 1;
    }

    if (b.z - b.radius < -ARENA_LIMIT) {
      b.z = -ARENA_LIMIT + b.radius;
      b.vz = Math.abs(b.vz) * 0.72;
      b.bounces += 1;
    } else if (b.z + b.radius > ARENA_LIMIT) {
      b.z = ARENA_LIMIT - b.radius;
      b.vz = -Math.abs(b.vz) * 0.72;
      b.bounces += 1;
    }

    // Bunker cover collision (solid walls, never pass-through)
    collideBallWithBunkers(b);

    // Floor bounce & rolling friction (balls stay in place and NEVER disappear)
    if (b.y - b.radius <= 0) {
      b.y = b.radius;
      if (b.kind === 'bomb') {
        b.vy = Math.abs(b.vy) * 0.35;
        b.vx *= 0.65;
        b.vz *= 0.65;
      } else if (b.kind === 'gun') {
        balls.splice(i, 1);
        continue;
      } else {
        if (Math.abs(b.vy) > 1.35) {
          b.vy = Math.abs(b.vy) * 0.65;
          b.vx *= 0.84;
          b.vz *= 0.84;
          b.grounded = false;
          b.bounces += 1;
        } else {
          b.vy = 0;
          b.vx *= 0.84;
          b.vz *= 0.84;
          if (Math.hypot(b.vx, b.vz) < 0.22) {
            b.vx = 0;
            b.vz = 0;
            b.grounded = true;
          }
        }
      }
    }

    // Re-check bunkers after floor snap so rolling balls never clip into walls
    collideBallWithBunkers(b);

    // Player hit detection (moving balls deal damage and deflect instead of disappearing)
    if (!b.grounded && Math.hypot(b.vx, b.vz) > 0.6) {
      let hitPlayer = null;
      let isHeadshot = false;
      for (const p of players.values()) {
        if (!p.alive || p.hp <= 0) continue;
        if (p.id === b.ownerId && now - b.createdAt < 160) continue;

        const lastHitForVictim = b.hitCooldownByPlayer?.get(p.id) || 0;
        if (now - lastHitForVictim < 450) continue;

        const bodyHeight = 1.88 * (1 - (p.crouchRatio || 0) * 0.42);
        const headMinY = bodyHeight * 0.74;
        const horizDist = Math.hypot(b.x - p.x, b.z - p.z);
        if (horizDist <= PLAYER_RADIUS + b.radius + 0.08 && b.y <= bodyHeight + b.radius) {
          hitPlayer = p;
          isHeadshot = b.kind === 'gun' && b.y >= headMinY;
          break;
        }
      }

      if (hitPlayer) {
        if (b.kind === 'bomb') {
          detonateBomb(b, now);
          balls.splice(i, 1);
          continue;
        }

        b.hitCooldownByPlayer?.set(hitPlayer.id, now);

        const horizSpeed = Math.hypot(b.vx, b.vz);
        const dirX = horizSpeed > 0.01 ? b.vx / horizSpeed : 0;
        const dirZ = horizSpeed > 0.01 ? b.vz / horizSpeed : 1;

        let finalDamage = b.damage;
        if (b.weaponId === 'shotgun') {
          const distTraveled = Math.hypot(b.x - prevX, b.z - prevZ) + (now - b.createdAt) * 0.025;
          const falloff = Math.max(0.45, Math.min(1, 1.15 - distTraveled * 0.045));
          finalDamage = Math.max(14, Math.round(b.damage * falloff));
        }
        if (isHeadshot) {
          finalDamage = Math.round(finalDamage * (b.headshotMult || 1.5));
        }

        const attacker = players.get(b.ownerId);
        const kbFactor = b.weaponId === 'heavy_ball' ? 1.45 : b.kind === 'gun' ? 0.55 : 1.0;

        applyDamageToPlayer({
          victim: hitPlayer,
          attacker,
          rawDamage: finalDamage,
          dirX,
          dirZ,
          kbFactor,
          isHeadshot,
          weaponName: b.weaponName,
          now
        });

        if (b.kind === 'ball') {
          const awayX = b.x - hitPlayer.x;
          const awayZ = b.z - hitPlayer.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          const nx = awayX / awayLen;
          const nz = awayZ / awayLen;
          const speed = Math.max(4.5, Math.hypot(b.vx, b.vz) * 0.55);
          const nextPos = clampPlayerPosition(
            hitPlayer.x + nx * (PLAYER_RADIUS + b.radius + 0.14),
            hitPlayer.z + nz * (PLAYER_RADIUS + b.radius + 0.14),
            hitPlayer.x,
            hitPlayer.z
          );
          b.x = nextPos.x;
          b.z = nextPos.z;
          b.vx = nx * speed;
          b.vz = nz * speed;
          b.vy = Math.max(2.2, Math.abs(b.vy) * 0.5 + 1.8);
          b.grounded = false;
          b.bounces += 1;
          collideBallWithBunkers(b);
          continue;
        }

        balls.splice(i, 1);
        continue;
      }
    }

    if (b.kind !== 'ball' && b.kind !== 'bomb' && b.bounces >= 6) {
      balls.splice(i, 1);
    }
  }

  const playerList = Array.from(players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    x: p.x,
    z: p.z,
    yaw: p.yaw,
    crouchRatio: p.crouchRatio,
    eyeHeight: p.eyeHeight,
    hp: p.hp,
    activeWeapon: p.economy?.activeWeapon || null,
    hasItemInHand: hasItemInHand(p),
    reloading: (p.economy?.reloadingUntil || 0) > now,
    hurtFlash: now - (p.lastHitAt || 0) < 180,
    threw: now - (p.threwAt || 0) < 120
  }));

  io.emit('worldSync', {
    players: playerList,
    balls,
    lightsOn,
    match: getPublicMatchStatus(now)
  });
}, TICK_MS);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});

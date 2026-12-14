const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = Number(process.env.PORT) || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules', 'three')));

const ARENA_LIMIT = 18;
const PLAYER_RADIUS = 0.42;
const MOVE_LIMIT = ARENA_LIMIT - PLAYER_RADIUS;
const EYE_STAND = 1.55;
const EYE_CROUCH = 0.62;
const BUNKER_WALL_HEIGHT = 1.15;
const BUNKER_HALF_SIZE = 1.6;
const WALL_THICKNESS = 0.25;
const PICKUP_MAX_DIST = 2.6;
const SHOP_ZONE = { x: -13.5, z: -13.5, radius: 3.6 };

const MATCH_CONFIG = {
  minPlayersToRequest: 2,
  voteDurationMs: 15000,
  targetKills: 5,
  mainDurationMs: 90000,
  overtimeDurationMs: 30000
};

const WEAPONS_CATALOG = [
  {
    id: 'std_ball',
    slot: 1,
    name: 'توپ استاندارد',
    kind: 'ball',
    price: 4,
    damage: 26,
    speed: 14,
    maxSpeed: 28,
    gravity: 16.5,
    cooldownMs: 360,
    chargeable: true,
    autoFire: false
  },
  {
    id: 'heavy_ball',
    slot: 2,
    name: 'توپ سنگین',
    kind: 'ball',
    price: 8,
    damage: 42,
    speed: 11.5,
    maxSpeed: 23,
    gravity: 19.5,
    cooldownMs: 520,
    chargeable: true,
    autoFire: false
  },
  {
    id: 'pistol',
    slot: 3,
    name: 'کلت کمری',
    kind: 'gun',
    price: 12,
    damage: 22,
    speed: 36,
    gravity: 1.8,
    cooldownMs: 250,
    chargeable: false,
    autoFire: true,
    magSize: 12,
    packSize: 24,
    packPrice: 5,
    reloadMs: 850
  },
  {
    id: 'bow',
    slot: 4,
    name: 'تیر و کمان',
    kind: 'gun',
    price: 16,
    damage: 34,
    speed: 22,
    maxSpeed: 46,
    gravity: 6.5,
    cooldownMs: 380,
    chargeable: true,
    autoFire: false,
    magSize: 1,
    packSize: 10,
    packPrice: 6,
    reloadMs: 420
  },
  {
    id: 'shotgun',
    slot: 5,
    name: 'شاتگان',
    kind: 'gun',
    price: 24,
    damage: 45,
    speed: 32,
    gravity: 3.5,
    cooldownMs: 680,
    chargeable: false,
    autoFire: false,
    magSize: 6,
    packSize: 12,
    packPrice: 8,
    reloadMs: 1100
  },
  {
    id: 'm4',
    slot: 6,
    name: 'M4',
    kind: 'gun',
    price: 30,
    damage: 18,
    speed: 42,
    gravity: 1.2,
    cooldownMs: 115,
    chargeable: false,
    autoFire: true,
    magSize: 30,
    packSize: 60,
    packPrice: 10,
    reloadMs: 1250
  }
];

function getWeaponDef(id) {
  return WEAPONS_CATALOG.find((w) => w.id === id) || null;
}

function yawFacingCenter(x, z) {
  const toCenterX = -x;
  const toCenterZ = -z;
  return Math.atan2(-toCenterX, -toCenterZ);
}

const bunkers = [
  { id: 'b1', x: -7, z: -7, rotY: yawFacingCenter(-7, -7) },
  { id: 'b2', x: 7, z: -7, rotY: yawFacingCenter(7, -7) },
  { id: 'b3', x: -7, z: 7, rotY: yawFacingCenter(-7, 7) },
  { id: 'b4', x: 7, z: 7, rotY: yawFacingCenter(7, 7) }
];

const colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7', '#06b6d4'];
let colorIdx = 0;

const players = new Map();
const balls = [];
const groundBalls = [];
let nextBallId = 1;
let nextGroundBallId = 1;
let lightsOn = true;

const matchState = {
  mode: 'free', // 'free' | 'voting' | 'match' | 'overtime'
  roundKills: new Map(),
  targetKills: MATCH_CONFIG.targetKills,
  endsAt: 0,
  vote: null // { requesterId, requesterName, expiresAt, votes: Map<socketId, boolean|null> }
};

function createDefaultEconomy() {
  return {
    coins: 10,
    activeWeapon: null,
    ownedWeapons: {},
    ammoState: {},
    ballCounts: { std_ball: 0, heavy_ball: 0 },
    reloadingUntil: 0,
    pendingReloadWeapon: null
  };
}

function serializeEconomy(econ) {
  return {
    coins: econ.coins,
    activeWeapon: econ.activeWeapon,
    ownedWeapons: econ.ownedWeapons,
    ammoState: econ.ammoState,
    ballCounts: econ.ballCounts,
    reloadingUntil: econ.reloadingUntil > Date.now() ? econ.reloadingUntil : 0
  };
}

function emitEconomyToPlayer(p) {
  if (!p || !p.economy) return;
  io.to(p.id).emit('economyUpdate', serializeEconomy(p.economy));
}

function hasItemInHand(p) {
  const w = getWeaponDef(p.economy?.activeWeapon);
  if (!w) return false;
  if (w.kind === 'ball') return (p.economy.ballCounts[w.id] || 0) > 0;
  return Boolean(p.economy.ownedWeapons[w.id]);
}

function getPublicMatchStatus(now = Date.now()) {
  const leaderboard = Array.from(players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    kills: matchState.roundKills.get(p.id) || 0
  }));
  leaderboard.sort((a, b) => b.kills - a.kills);

  return {
    mode: matchState.mode,
    targetKills: matchState.targetKills,
    remainingMs:
      matchState.mode === 'match' || matchState.mode === 'overtime'
        ? Math.max(0, matchState.endsAt - now)
        : 0,
    voteRemainingMs:
      matchState.mode === 'voting' && matchState.vote
        ? Math.max(0, matchState.vote.expiresAt - now)
        : 0,
    requesterName: matchState.vote?.requesterName || '',
    leaderboard
  };
}

function broadcastMatchStatus() {
  io.emit('matchStatus', getPublicMatchStatus());
}

function resetRoundStatsAndEconomy() {
  matchState.roundKills.clear();
  for (const p of players.values()) {
    matchState.roundKills.set(p.id, 0);
    p.economy = createDefaultEconomy();
    emitEconomyToPlayer(p);
  }
}

function startCompetitiveMatch() {
  matchState.mode = 'match';
  matchState.vote = null;
  matchState.endsAt = Date.now() + MATCH_CONFIG.mainDurationMs;
  resetRoundStatsAndEconomy();
  io.emit('chatMessage', {
    system: true,
    text: `مسابقه شروع شد! اولین نفر به ${matchState.targetKills} حذف یا بیشترین حذف در ۹۰ ثانیه برنده است.`
  });
  broadcastMatchStatus();
}

function startOvertime() {
  matchState.mode = 'overtime';
  matchState.endsAt = Date.now() + MATCH_CONFIG.overtimeDurationMs;
  io.emit('chatMessage', {
    system: true,
    text: 'در پایان وقت اصلی مساوی شد! بازی به ۳۰ ثانیه وقت اضافه رفت.'
  });
  broadcastMatchStatus();
}

function finishMatchWithWinner(winner, reasonText) {
  const prevMode = matchState.mode;
  matchState.mode = 'free';
  matchState.endsAt = 0;
  matchState.vote = null;

  io.emit('matchEnded', {
    winner: winner
      ? {
          id: winner.id,
          name: winner.name,
          color: winner.color,
          kills: matchState.roundKills.get(winner.id) || 0
        }
      : null,
    reason: reasonText,
    wasOvertime: prevMode === 'overtime',
    leaderboard: getPublicMatchStatus().leaderboard
  });

  if (winner) {
    io.emit('chatMessage', {
      system: true,
      text: `پایان ${prevMode === 'overtime' ? 'وقت اضافه' : 'مسابقه'}! برنده: «${winner.name}» با ${
        matchState.roundKills.get(winner.id) || 0
      } حذف (${reasonText}).`
    });
  } else {
    io.emit('chatMessage', {
      system: true,
      text: `پایان ${prevMode === 'overtime' ? 'وقت اضافه' : 'مسابقه'} بدون برنده (${reasonText}).`
    });
  }

  resetRoundStatsAndEconomy();
  broadcastMatchStatus();
}

function resolveTimedPhaseEnd() {
  const entries = Array.from(players.values()).map((p) => ({
    player: p,
    kills: matchState.roundKills.get(p.id) || 0
  }));

  if (entries.length === 0) {
    matchState.mode = 'free';
    matchState.endsAt = 0;
    broadcastMatchStatus();
    return;
  }

  entries.sort((a, b) => b.kills - a.kills);
  const topKills = entries[0].kills;

  if (topKills <= 0) {
    finishMatchWithWinner(null, 'هیچ حذفی ثبت نشد');
    return;
  }

  const tiedTop = entries.filter((e) => e.kills === topKills);

  if (tiedTop.length > 1 && matchState.mode === 'match') {
    startOvertime();
    return;
  }

  if (tiedTop.length > 1 && matchState.mode === 'overtime') {
    finishMatchWithWinner(tiedTop[0].player, `مساوی در وقت اضافه (${topKills} حذف)`);
    return;
  }

  finishMatchWithWinner(tiedTop[0].player, `بیشترین حذف (${topKills})`);
}

function checkImmediateWinByKills(killerId) {
  if (matchState.mode !== 'match' && matchState.mode !== 'overtime') return;
  const kills = matchState.roundKills.get(killerId) || 0;
  if (kills >= matchState.targetKills) {
    const killer = players.get(killerId);
    finishMatchWithWinner(killer || null, `رسیدن به سقف ${matchState.targetKills} حذف`);
  }
}

function evaluateVoteOutcome() {
  if (matchState.mode !== 'voting' || !matchState.vote) return;
  const vote = matchState.vote;
  const activePlayerIds = Array.from(players.keys());

  if (activePlayerIds.length < MATCH_CONFIG.minPlayersToRequest) {
    matchState.mode = 'free';
    matchState.vote = null;
    io.emit('chatMessage', { system: true, text: 'درخواست مسابقه به دلیل کم شدن بازیکنان لغو شد.' });
    broadcastMatchStatus();
    return;
  }

  for (const id of activePlayerIds) {
    if (!vote.votes.has(id)) {
      vote.votes.set(id, id === vote.requesterId ? true : null);
    }
  }

  let anyRejected = false;
  let allApproved = true;

  for (const id of activePlayerIds) {
    const v = vote.votes.get(id);
    if (v === false) {
      anyRejected = true;
      break;
    }
    if (v !== true) {
      allApproved = false;
    }
  }

  if (anyRejected) {
    matchState.mode = 'free';
    matchState.vote = null;
    io.emit('chatMessage', { system: true, text: 'درخواست مسابقه رد شد؛ بازی در حالت آزاد باقی ماند.' });
    broadcastMatchStatus();
    return;
  }

  if (allApproved) {
    startCompetitiveMatch();
  }
}

function stepMatchState(now) {
  if (matchState.mode === 'voting' && matchState.vote) {
    if (now >= matchState.vote.expiresAt) {
      matchState.mode = 'free';
      matchState.vote = null;
      io.emit('chatMessage', { system: true, text: 'مهلت تأیید درخواست مسابقه تمام شد؛ حالت آزاد ماند.' });
      broadcastMatchStatus();
    }
  } else if (matchState.mode === 'match' || matchState.mode === 'overtime') {
    if (now >= matchState.endsAt) {
      resolveTimedPhaseEnd();
    }
  }
}

function spawnGroundBall(x, z, weaponId = 'std_ball') {
  const radius = weaponId === 'heavy_ball' ? 0.25 : 0.2;
  groundBalls.push({
    id: `gb_${nextGroundBallId++}`,
    weaponId,
    x: Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x)),
    y: radius,
    z: Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z)),
    radius,
    createdAt: Date.now()
  });
}

function toLocal(x, z, bunker) {
  const dx = x - bunker.x;
  const dz = z - bunker.z;
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function toWorld(lx, lz, bunker) {
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return { x: bunker.x + (lx * c + lz * s), z: bunker.z + (-lx * s + lz * c) };
}

function resolveBunkerCollisions(prevX, prevZ, nextX, nextZ) {
  let x = nextX;
  let z = nextZ;
  const half = BUNKER_HALF_SIZE;
  const minDist = WALL_THICKNESS / 2 + PLAYER_RADIUS;

  for (const bunker of bunkers) {
    if (Math.hypot(x - bunker.x, z - bunker.z) > half + 2.5) continue;
    const prevLocal = toLocal(prevX, prevZ, bunker);
    let { lx, lz } = toLocal(x, z, bunker);

    if (Math.abs(lx) <= half + minDist && Math.abs(lz - (-half)) < minDist) {
      lz = prevLocal.lz <= -half ? -half - minDist : -half + minDist;
    }
    if (lz >= -half - minDist && lz <= half && Math.abs(lx - (-half)) < minDist) {
      lx = prevLocal.lx <= -half ? -half - minDist : -half + minDist;
    }
    if (lz >= -half - minDist && lz <= half && Math.abs(lx - half) < minDist) {
      lx = prevLocal.lx >= half ? half + minDist : half - minDist;
    }
    const world = toWorld(lx, lz, bunker);
    x = world.x;
    z = world.z;
  }
  return { x, z };
}

function resolveOtherPlayerCollisions(selfId, x, z) {
  let rx = x;
  let rz = z;
  const minSep = PLAYER_RADIUS * 2;

  for (const [id, other] of players.entries()) {
    if (id === selfId || other.hp <= 0) continue;
    const dx = rx - other.x;
    const dz = rz - other.z;
    const dist = Math.hypot(dx, dz);
    if (dist < minSep) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      const push = minSep - dist;
      rx += nx * push;
      rz += nz * push;
    }
  }

  return {
    x: Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, rx)),
    z: Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, rz))
  };
}

function ballHitsBunkerWall(bx, by, bz, radius) {
  if (by - radius > BUNKER_WALL_HEIGHT) return false;
  const half = BUNKER_HALF_SIZE;
  const pad = WALL_THICKNESS / 2 + radius;

  for (const bunker of bunkers) {
    if (Math.hypot(bx - bunker.x, bz - bunker.z) > half + 2.5) continue;
    const { lx, lz } = toLocal(bx, bz, bunker);

    const hitFront = Math.abs(lx) <= half + pad && Math.abs(lz - (-half)) <= pad;
    const hitLeft = lz >= -half - pad && lz <= half + pad && Math.abs(lx - (-half)) <= pad;
    const hitRight = lz >= -half - pad && lz <= half + pad && Math.abs(lx - half) <= pad;

    if (hitFront || hitLeft || hitRight) {
      return true;
    }
  }
  return false;
}

function randomSpawn() {
  for (let i = 0; i < 20; i++) {
    const x = (Math.random() * 2 - 1) * (ARENA_LIMIT - 2.5);
    const z = (Math.random() * 2 - 1) * (ARENA_LIMIT - 2.5);
    const nearBunker = bunkers.some((b) => Math.hypot(x - b.x, z - b.z) < 2.6);
    const nearShop = Math.hypot(x - SHOP_ZONE.x, z - SHOP_ZONE.z) < SHOP_ZONE.radius + 1.0;
    if (!nearBunker && !nearShop) return { x, z };
  }
  return { x: 0, z: 4 };
}

function ensurePlayerHasFallbackWeapon(p) {
  const econ = p.economy;
  const activeW = getWeaponDef(econ.activeWeapon);
  if (activeW && hasItemInHand(p)) return;

  if ((econ.ballCounts.std_ball || 0) > 0) {
    econ.activeWeapon = 'std_ball';
    return;
  }
  if ((econ.ballCounts.heavy_ball || 0) > 0) {
    econ.activeWeapon = 'heavy_ball';
    return;
  }
  const ownedGunId = Object.keys(econ.ownedWeapons).find((k) => econ.ownedWeapons[k]);
  econ.activeWeapon = ownedGunId || null;
}

function finishReloadIfReady(p, now = Date.now()) {
  const econ = p.economy;
  if (!econ || !econ.reloadingUntil) return;
  if (now >= econ.reloadingUntil) {
    const w = getWeaponDef(econ.pendingReloadWeapon || econ.activeWeapon);
    if (w && w.kind === 'gun') {
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      const needed = Math.max(0, w.magSize - st.mag);
      const take = Math.min(needed, st.reserve);
      st.mag += take;
      st.reserve -= take;
      econ.ammoState[w.id] = st;
    }
    econ.reloadingUntil = 0;
    econ.pendingReloadWeapon = null;
    emitEconomyToPlayer(p);
  }
}

function startGunReload(p) {
  const econ = p.economy;
  if (!econ) return;
  finishReloadIfReady(p);
  if (econ.reloadingUntil > Date.now()) return;

  const w = getWeaponDef(econ.activeWeapon);
  if (!w || w.kind !== 'gun') return;

  const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
  if (st.mag >= w.magSize || st.reserve <= 0) return;

  const durationMs = w.reloadMs || 900;
  econ.pendingReloadWeapon = w.id;
  econ.reloadingUntil = Date.now() + durationMs;
  emitEconomyToPlayer(p);
  io.emit('playerReload', { playerId: p.id, weaponId: w.id, durationMs });
}

io.on('connection', (socket) => {
  const spawn = randomSpawn();
  const color = colors[colorIdx % colors.length];
  colorIdx += 1;

  const player = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    color,
    x: spawn.x,
    z: spawn.z,
    yaw: 0,
    crouchRatio: 0,
    eyeHeight: EYE_STAND,
    hp: 100,
    lastHitAt: 0,
    threwAt: 0,
    economy: createDefaultEconomy()
  };
  players.set(socket.id, player);
  matchState.roundKills.set(socket.id, 0);

  if (matchState.mode === 'voting' && matchState.vote) {
    matchState.vote.votes.set(socket.id, null);
    broadcastMatchStatus();
  }

  socket.emit('initState', {
    id: socket.id,
    players: Object.fromEntries(players),
    bunkers,
    shopZone: SHOP_ZONE,
    weaponsCatalog: WEAPONS_CATALOG,
    economy: serializeEconomy(player.economy),
    balls,
    groundBalls,
    lightsOn,
    match: getPublicMatchStatus()
  });

  io.emit('chatMessage', { system: true, text: `${player.name} وارد بازی شد.` });
  broadcastMatchStatus();

  socket.on('requestMatch', () => {
    const p = players.get(socket.id);
    if (!p) return;

    if (matchState.mode === 'match' || matchState.mode === 'overtime') {
      socket.emit('shopResult', { ok: false, message: 'هم‌اکنون یک مسابقه در جریان است.' });
      return;
    }
    if (matchState.mode === 'voting') {
      socket.emit('shopResult', { ok: false, message: 'درخواست مسابقه دیگری در حال رأی‌گیری است.' });
      return;
    }
    if (players.size < MATCH_CONFIG.minPlayersToRequest) {
      socket.emit('shopResult', { ok: false, message: 'برای درخواست مسابقه حداقل ۲ بازیکن باید آنلاین باشند.' });
      return;
    }

    const votes = new Map();
    for (const id of players.keys()) {
      votes.set(id, id === socket.id ? true : null);
    }

    matchState.mode = 'voting';
    matchState.vote = {
      requesterId: socket.id,
      requesterName: p.name,
      expiresAt: Date.now() + MATCH_CONFIG.voteDurationMs,
      votes
    };

    io.emit('chatMessage', {
      system: true,
      text: `${p.name} درخواست شروع مسابقه داد! منتظر تأیید بقیه بازیکنان...`
    });
    broadcastMatchStatus();
    evaluateVoteOutcome();
  });

  socket.on('respondMatchRequest', (accepted) => {
    if (matchState.mode !== 'voting' || !matchState.vote) return;
    if (!players.has(socket.id)) return;
    matchState.vote.votes.set(socket.id, Boolean(accepted));
    evaluateVoteOutcome();
    if (matchState.mode === 'voting') {
      broadcastMatchStatus();
    }
  });

  socket.on('setName', (rawName) => {
    const p = players.get(socket.id);
    if (!p || typeof rawName !== 'string') return;
    const clean = rawName.trim().slice(0, 16);
    if (!clean) return;
    const oldName = p.name;
    p.name = clean;
    if (matchState.vote && matchState.vote.requesterId === socket.id) {
      matchState.vote.requesterName = clean;
      broadcastMatchStatus();
    }
    if (oldName !== clean) {
      io.emit('chatMessage', { system: true, text: `«${oldName}» نامش را به «${clean}» تغییر داد.` });
    }
  });

  socket.on('toggleLights', (desiredState) => {
    if (typeof desiredState === 'boolean') {
      lightsOn = desiredState;
    } else {
      lightsOn = !lightsOn;
    }
    io.emit('lightsState', lightsOn);
  });

  socket.on('buyItem', (payload) => {
    const p = players.get(socket.id);
    if (!p || p.hp <= 0 || !payload || typeof payload !== 'object') return;
    finishReloadIfReady(p);

    const w = getWeaponDef(payload.weaponId);
    if (!w) return;

    const econ = p.economy;
    const distToShop = Math.hypot(p.x - SHOP_ZONE.x, p.z - SHOP_ZONE.z);
    if (distToShop > SHOP_ZONE.radius + 1.2) {
      socket.emit('shopResult', { ok: false, message: 'برای خرید باید نزدیک غرفه بازار باشی (B)!' });
      return;
    }

    if (payload.type === 'weapon') {
      if (w.kind === 'ball') {
        if (econ.coins < w.price) {
          socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
          return;
        }
        econ.coins -= w.price;
        econ.ballCounts[w.id] = (econ.ballCounts[w.id] || 0) + 1;
        econ.activeWeapon = w.id;
        emitEconomyToPlayer(p);
        socket.emit('shopResult', { ok: true, message: `۱ عدد ${w.name} خریدی.` });
        return;
      }

      if (econ.ownedWeapons[w.id]) {
        econ.activeWeapon = w.id;
        emitEconomyToPlayer(p);
        socket.emit('shopResult', { ok: true, message: `${w.name} انتخاب شد.` });
        return;
      }

      if (econ.coins < w.price) {
        socket.emit('shopResult', { ok: false, message: 'سکه کافی نداری!' });
        return;
      }

      econ.coins -= w.price;
      econ.ownedWeapons[w.id] = true;
      econ.activeWeapon = w.id;
      econ.ammoState[w.id] = {
        mag: w.magSize || 10,
        reserve: w.packSize || 20
      };
      emitEconomyToPlayer(p);
      socket.emit('shopResult', { ok: true, message: `${w.name} خریدی و در دست گرفتی!` });
      return;
    }

    if (payload.type === 'ammo' && w.kind === 'gun') {
      if (!econ.ownedWeapons[w.id]) {
        socket.emit('shopResult', { ok: false, message: 'ابتدا خود سلاح را بخر!' });
        return;
      }
      if (econ.coins < w.packPrice) {
        socket.emit('shopResult', { ok: false, message: 'سکه برای خرید تیر کافی نیست!' });
        return;
      }
      econ.coins -= w.packPrice;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      st.reserve += w.packSize || 10;
      econ.ammoState[w.id] = st;
      emitEconomyToPlayer(p);
      socket.emit('shopResult', { ok: true, message: `+${w.packSize} تیر برای ${w.name} خریدی.` });
    }
  });

  socket.on('selectWeapon', (weaponId) => {
    const p = players.get(socket.id);
    if (!p || typeof weaponId !== 'string') return;
    finishReloadIfReady(p);
    const w = getWeaponDef(weaponId);
    if (!w) return;
    const econ = p.economy;
    if (w.kind === 'ball' && (econ.ballCounts[w.id] || 0) > 0) {
      econ.activeWeapon = w.id;
      emitEconomyToPlayer(p);
    } else if (w.kind === 'gun' && econ.ownedWeapons[w.id]) {
      econ.activeWeapon = w.id;
      emitEconomyToPlayer(p);
    }
  });

  socket.on('reloadWeapon', () => {
    const p = players.get(socket.id);
    if (!p || p.hp <= 0) return;
    startGunReload(p);
  });

  socket.on('pickupGroundBall', (ballId) => {
    const p = players.get(socket.id);
    if (!p || p.hp <= 0 || typeof ballId !== 'string') return;
    const idx = groundBalls.findIndex((gb) => gb.id === ballId);
    if (idx === -1) return;
    const gb = groundBalls[idx];
    const dist = Math.hypot(gb.x - p.x, gb.z - p.z);
    if (dist > PICKUP_MAX_DIST) return;

    groundBalls.splice(idx, 1);
    const wId = gb.weaponId === 'heavy_ball' ? 'heavy_ball' : 'std_ball';
    p.economy.ballCounts[wId] = (p.economy.ballCounts[wId] || 0) + 1;
    p.economy.activeWeapon = wId;
    emitEconomyToPlayer(p);
  });

  socket.on('chatMessage', (payload) => {
    const p = players.get(socket.id);
    if (!p) return;

    let rawText = '';
    let replyTo = null;
    if (typeof payload === 'string') {
      rawText = payload;
    } else if (payload && typeof payload === 'object') {
      rawText = typeof payload.text === 'string' ? payload.text : '';
      if (payload.replyTo && typeof payload.replyTo === 'object') {
        const rName = typeof payload.replyTo.name === 'string' ? payload.replyTo.name.trim().slice(0, 16) : '';
        const rText = typeof payload.replyTo.text === 'string' ? payload.replyTo.text.trim().slice(0, 45) : '';
        if (rName && rText) replyTo = { name: rName, text: rText };
      }
    }

    const clean = rawText.trim().slice(0, 120);
    if (!clean) return;
    io.emit('chatMessage', { name: p.name, color: p.color, text: clean, replyTo });
  });

  socket.on('updateState', (data) => {
    const p = players.get(socket.id);
    if (!p || !data || p.hp <= 0) return;
    finishReloadIfReady(p);

    const prevX = p.x;
    const prevZ = p.z;
    const rawX = typeof data.x === 'number' && Number.isFinite(data.x) ? data.x : p.x;
    const rawZ = typeof data.z === 'number' && Number.isFinite(data.z) ? data.z : p.z;
    const clampedX = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, rawX));
    const clampedZ = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, rawZ));

    const resolvedBunker = resolveBunkerCollisions(prevX, prevZ, clampedX, clampedZ);
    const resolvedAll = resolveOtherPlayerCollisions(socket.id, resolvedBunker.x, resolvedBunker.z);

    p.x = resolvedAll.x;
    p.z = resolvedAll.z;

    if (typeof data.yaw === 'number' && Number.isFinite(data.yaw)) p.yaw = data.yaw;
    const ratio = typeof data.crouchRatio === 'number' && Number.isFinite(data.crouchRatio)
      ? Math.max(0, Math.min(1, data.crouchRatio))
      : 0;
    p.crouchRatio = ratio;
    p.eyeHeight = EYE_STAND + (EYE_CROUCH - EYE_STAND) * ratio;
  });

  socket.on('throwBall', (data) => {
    const p = players.get(socket.id);
    if (!p || p.hp <= 0 || !data) return;
    finishReloadIfReady(p);

    const now = Date.now();
    const econ = p.economy;
    if (econ.reloadingUntil > now) return;

    const w = getWeaponDef(econ.activeWeapon);
    if (!w) return;

    const cd = w.cooldownMs || 220;
    if (now - (p.lastShotAt || 0) < cd - 35) return;

    const chargeRatio = typeof data.chargeRatio === 'number' && Number.isFinite(data.chargeRatio)
      ? Math.max(0, Math.min(1, data.chargeRatio))
      : 0;

    if (w.kind === 'ball') {
      const cnt = econ.ballCounts[w.id] || 0;
      if (cnt <= 0) {
        ensurePlayerHasFallbackWeapon(p);
        emitEconomyToPlayer(p);
        return;
      }
      econ.ballCounts[w.id] = cnt - 1;
      if (econ.ballCounts[w.id] <= 0) {
        ensurePlayerHasFallbackWeapon(p);
      }
      emitEconomyToPlayer(p);
    } else if (w.kind === 'gun') {
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      if (st.mag <= 0) {
        if (st.reserve > 0) startGunReload(p);
        return;
      }
      st.mag -= 1;
      econ.ammoState[w.id] = st;
      if (st.mag === 0 && st.reserve > 0) {
        startGunReload(p);
      } else {
        emitEconomyToPlayer(p);
      }
    }

    p.lastShotAt = now;
    p.threwAt = now;
    io.emit('playerThrow', { playerId: socket.id, weaponId: w.id });

    const startX = typeof data.x === 'number' && Number.isFinite(data.x) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, data.x)) : p.x;
    const startY = typeof data.y === 'number' && Number.isFinite(data.y) ? Math.max(0.3, Math.min(5.6, data.y)) : p.eyeHeight;
    const startZ = typeof data.z === 'number' && Number.isFinite(data.z) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, data.z)) : p.z;

    const rawVx = typeof data.vx === 'number' && Number.isFinite(data.vx) ? data.vx : 0;
    const rawVy = typeof data.vy === 'number' && Number.isFinite(data.vy) ? data.vy : 4;
    const rawVz = typeof data.vz === 'number' && Number.isFinite(data.vz) ? data.vz : -12;

    const baseSpeed = w.speed || 16;
    const topSpeed = w.maxSpeed || baseSpeed;
    const targetSpeed = w.chargeable ? baseSpeed + (topSpeed - baseSpeed) * chargeRatio : baseSpeed;
    const speedLimit = targetSpeed * 1.35;

    const horizLen = Math.hypot(rawVx, rawVz);
    let vx = rawVx;
    let vz = rawVz;
    if (horizLen > speedLimit) {
      vx = (rawVx / horizLen) * speedLimit;
      vz = (rawVz / horizLen) * speedLimit;
    }
    const vy = Math.max(-18, Math.min(22, rawVy));

    const isHeavy = w.id === 'heavy_ball';
    const isGunBullet = w.kind === 'gun' && w.id !== 'bow';
    const radius = isHeavy ? 0.25 : (isGunBullet ? 0.11 : 0.2);
    const chargeDamageBonus = w.chargeable ? Math.round(chargeRatio * 10) : 0;
    const damage = (w.damage || 25) + chargeDamageBonus;

    balls.push({
      id: `b_${nextBallId++}`,
      ownerId: socket.id,
      weaponId: w.id,
      kind: w.kind,
      damage,
      x: startX,
      y: startY,
      z: startZ,
      vx,
      vy,
      vz,
      radius,
      gravity: w.gravity || 16.5,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      omegaX: vz / radius,
      omegaY: 2.5,
      omegaZ: -vx / radius,
      bounces: 0,
      createdAt: now
    });
  });

  socket.on('disconnect', () => {
    players.delete(socket.id);
    matchState.roundKills.delete(socket.id);
    if (matchState.mode === 'voting') {
      evaluateVoteOutcome();
    }
    broadcastMatchStatus();
  });
});

let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.05, (now - lastTick) / 1000);
  lastTick = now;

  stepMatchState(now);

  for (const p of players.values()) {
    finishReloadIfReady(p, now);
  }

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (now - b.createdAt > 5000) {
      balls.splice(i, 1);
      continue;
    }

    const prevX = b.x;
    const prevY = b.y;
    const prevZ = b.z;

    b.vy -= b.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    b.rotX += b.omegaX * dt;
    b.rotY += b.omegaY * dt;
    b.rotZ += b.omegaZ * dt;

    if (b.y - b.radius <= 0) {
      b.y = b.radius;
      b.vy = Math.abs(b.vy) * 0.72;
      b.vx *= 0.86;
      b.vz *= 0.86;
      b.omegaX = b.vz / b.radius;
      b.omegaZ = -b.vx / b.radius;
      b.bounces += 1;
    }

    if (Math.abs(b.x) > ARENA_LIMIT - b.radius) {
      b.x = Math.sign(b.x) * (ARENA_LIMIT - b.radius);
      b.vx *= -0.75;
      b.omegaZ = -b.vx / b.radius;
      b.bounces += 1;
    }
    if (Math.abs(b.z) > ARENA_LIMIT - b.radius) {
      b.z = Math.sign(b.z) * (ARENA_LIMIT - b.radius);
      b.vz *= -0.75;
      b.omegaX = b.vz / b.radius;
      b.bounces += 1;
    }

    if (ballHitsBunkerWall(b.x, b.y, b.z, b.radius)) {
      if (b.kind === 'gun') {
        balls.splice(i, 1);
        continue;
      }
      b.x = prevX;
      b.z = prevZ;
      b.vx *= -0.72;
      b.vz *= -0.72;
      b.vy = Math.max(1.5, b.vy * 0.7);
      b.omegaX = b.vz / b.radius;
      b.omegaZ = -b.vx / b.radius;
      b.bounces += 1;
    }

    let hitPlayer = null;
    for (const [pid, p] of players.entries()) {
      if (pid === b.ownerId || p.hp <= 0) continue;

      const bodyBottom = 0;
      const bodyTop = 1.88 * (1 - (p.crouchRatio || 0) * 0.42);
      const bodyCenterY = (bodyBottom + bodyTop) * 0.5;
      const bodyHalfH = (bodyTop - bodyBottom) * 0.5;

      const horizDist = Math.hypot(b.x - p.x, b.z - p.z);
      const vertDist = Math.abs(b.y - bodyCenterY);

      if (horizDist <= PLAYER_RADIUS + b.radius + 0.08 && vertDist <= bodyHalfH + b.radius + 0.06) {
        hitPlayer = p;
        break;
      }
    }

    if (hitPlayer) {
      const horizSpeed = Math.hypot(b.vx, b.vz);
      const dirX = horizSpeed > 0.01 ? b.vx / horizSpeed : 0;
      const dirZ = horizSpeed > 0.01 ? b.vz / horizSpeed : 1;

      let finalDamage = b.damage;
      if (b.weaponId === 'shotgun') {
        const distTraveled = Math.hypot(b.x - prevX, b.z - prevZ) + (now - b.createdAt) * 0.025;
        const falloff = Math.max(0.45, Math.min(1, 1.15 - distTraveled * 0.045));
        finalDamage = Math.max(14, Math.round(b.damage * falloff));
      }

      const attacker = players.get(b.ownerId);
      const kbFactor = b.weaponId === 'heavy_ball' ? 1.45 : (b.kind === 'gun' ? 0.55 : 1.0);

      hitPlayer.hp = Math.max(0, hitPlayer.hp - finalDamage);
      hitPlayer.lastHitAt = now;

      const movedHit = resolveOtherPlayerCollisions(
        hitPlayer.id,
        hitPlayer.x + dirX * 0.55 * kbFactor,
        hitPlayer.z + dirZ * 0.55 * kbFactor
      );
      const finalHitPos = resolveBunkerCollisions(hitPlayer.x, hitPlayer.z, movedHit.x, movedHit.z);
      hitPlayer.x = finalHitPos.x;
      hitPlayer.z = finalHitPos.z;

      io.emit('playerHit', {
        targetId: hitPlayer.id,
        hp: hitPlayer.hp,
        knockback: { x: dirX * kbFactor, z: dirZ * kbFactor }
      });

      if (hitPlayer.hp <= 0) {
        if (attacker) {
          attacker.economy.coins += 8;
          emitEconomyToPlayer(attacker);
          if (matchState.mode === 'match' || matchState.mode === 'overtime') {
            matchState.roundKills.set(attacker.id, (matchState.roundKills.get(attacker.id) || 0) + 1);
            broadcastMatchStatus();
          }
        }

        io.emit('playerKill', {
          killerId: attacker ? attacker.id : null,
          killerName: attacker ? attacker.name : 'محیط',
          victimId: hitPlayer.id,
          victimName: hitPlayer.name
        });

        if (attacker && (matchState.mode === 'match' || matchState.mode === 'overtime')) {
          checkImmediateWinByKills(attacker.id);
        }

        const deadId = hitPlayer.id;
        setTimeout(() => {
          const current = players.get(deadId);
          if (!current) return;
          const sp = randomSpawn();
          current.x = sp.x;
          current.z = sp.z;
          current.yaw = 0;
          current.crouchRatio = 0;
          current.eyeHeight = EYE_STAND;
          current.hp = 100;
          current.economy.reloadingUntil = 0;
          current.economy.pendingReloadWeapon = null;
          emitEconomyToPlayer(current);
          io.emit('playerRespawn', {
            id: current.id,
            x: current.x,
            z: current.z,
            yaw: current.yaw,
            crouchRatio: current.crouchRatio,
            eyeHeight: current.eyeHeight,
            hp: current.hp
          });
        }, 3000);
      }

      balls.splice(i, 1);
      continue;
    }

    if (b.kind === 'ball' && b.bounces >= 2 && Math.hypot(b.vx, b.vz) < 2.2) {
      spawnGroundBall(b.x, b.z, b.weaponId);
      balls.splice(i, 1);
      continue;
    }

    if (b.bounces >= 6) {
      balls.splice(i, 1);
    }
  }

  for (let i = groundBalls.length - 1; i >= 0; i--) {
    if (now - groundBalls[i].createdAt > 45000) {
      groundBalls.splice(i, 1);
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
    groundBalls,
    lightsOn,
    match: getPublicMatchStatus(now)
  });
}, 40);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});

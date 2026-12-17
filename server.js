const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const ARENA_LIMIT = 18;
const ROOM_WALL_THICK = 0.5;
const ROOM_HALF_SPAN = ARENA_LIMIT + ROOM_WALL_THICK * 0.5;
const CEILING_HEIGHT = 6.2;
const BUNKER_WALL_HEIGHT = 1.15;
const BUNKER_ROOF_HEIGHT = 1.15;
const BUNKER_ROOF_THICKNESS = 0.14;
const FIRESTORM_MIN_INTERVAL_MS = 90000;
const FIRESTORM_MAX_INTERVAL_MS = 150000;
const FIRESTORM_WARNING_MS = 5000;
const FIRESTORM_DURATION_MS = 30000;
const FIRESTORM_DMG_PER_SEC = 45;
const FIRESTORM_COINS_PER_DMG = 5;
const FIRESTORM_NO_DMG_PENALTY = 50;
const BUNKER_MG_MAX_AMMO = 30;
const BUNKER_MG_COOLDOWN_MS = 150;
const BUNKER_MG_DAMAGE = 10;
const BUNKER_MG_SPEED = 48;
const BUNKER_HALF_SIZE = 1.6;
const WALL_THICKNESS = 0.25;
const PLAYER_RADIUS = 0.42;
const TREE_TRUNK_HEIGHT = 3.25;
const TREE_TRUNK_BASE_RADIUS = 0.48;
const TREE_TRUNK_TOP_RADIUS = 0.34;
const MOVE_LIMIT = ARENA_LIMIT - PLAYER_RADIUS;
const PICKUP_MAX_DIST = 2.4;
const MAX_STAMINA = 100;
const STAMINA_DRAIN_PER_SEC = 8;
const STAMINA_REGEN_WALK_PER_SEC = 3;
const STAMINA_REGEN_IDLE_PER_SEC = 10;

const SHOP_ZONE = {
  x: -13.5,
  z: -13.5,
  radius: 3.6
};

const WEAPONS = {
  std_ball: {
    id: 'std_ball',
    slot: 1,
    name: 'توپ استاندارد',
    kind: 'ball',
    chargeable: true,
    damage: 2,
    price: 5,
    toleranceRadius: 0.78,
    cooldownMs: 320,
    speed: 14,
    maxSpeed: 28,
    gravity: 16.5,
    radius: 0.2,
    restitution: 0.76,
    rollingFriction: 1.8
  },
  heavy_ball: {
    id: 'heavy_ball',
    slot: 2,
    name: 'توپ سنگین',
    kind: 'ball',
    chargeable: true,
    damage: 5,
    price: 15,
    toleranceRadius: 1.05,
    cooldownMs: 480,
    speed: 11.5,
    maxSpeed: 23.5,
    gravity: 22,
    radius: 0.25,
    restitution: 0.62,
    rollingFriction: 2.6
  },
  pistol: {
    id: 'pistol',
    slot: 3,
    name: 'کلت',
    kind: 'gun',
    autoFire: true,
    damage: 15,
    price: 40,
    packSize: 10,
    packPrice: 8,
    magSize: 10,
    maxReserve: 40,
    reloadMs: 950,
    cooldownMs: 250,
    speed: 38,
    gravity: 2.5,
    hitRadius: 0.44,
    radius: 0.11
  },
  bow: {
    id: 'bow',
    slot: 4,
    name: 'تیرکمون',
    kind: 'gun',
    chargeable: true,
    damage: 22,
    maxDamage: 34,
    price: 55,
    packSize: 8,
    packPrice: 10,
    magSize: 1,
    maxReserve: 24,
    reloadMs: 750,
    cooldownMs: 460,
    speed: 20,
    maxSpeed: 44,
    gravity: 6.5,
    hitRadius: 0.42,
    radius: 0.11
  },
  m4: {
    id: 'm4',
    slot: 5,
    name: 'رگباری M4',
    kind: 'gun',
    autoFire: true,
    damage: 12,
    price: 75,
    packSize: 20,
    packPrice: 15,
    magSize: 20,
    maxReserve: 80,
    reloadMs: 1200,
    cooldownMs: 125,
    speed: 44,
    gravity: 1.8,
    hitRadius: 0.44,
    radius: 0.11
  },
  shotgun: {
    id: 'shotgun',
    slot: 6,
    name: 'شاتگان',
    kind: 'gun',
    autoFire: true,
    damage: 45,
    minDamage: 16,
    falloffStartDist: 5.5,
    falloffEndDist: 22,
    price: 100,
    packSize: 5,
    packPrice: 12,
    magSize: 5,
    maxReserve: 20,
    reloadMs: 1350,
    cooldownMs: 740,
    speed: 34,
    gravity: 4.5,
    hitRadius: 0.44,
    radius: 0.11
  },
  bomb: {
    id: 'bomb',
    slot: 7,
    name: 'بمب',
    kind: 'bomb',
    chargeable: true,
    damage: 55,
    minDamage: 18,
    blastRadius: 4.4,
    fuseMs: 1400,
    price: 35,
    cooldownMs: 550,
    speed: 13.5,
    maxSpeed: 24,
    gravity: 18,
    radius: 0.22,
    restitution: 0.45,
    rollingFriction: 3.2
  },
  rpg: {
    id: 'rpg',
    slot: 8,
    name: 'آرپی‌جی',
    kind: 'gun',
    damage: 75,
    price: 95,
    packSize: 2,
    packPrice: 18,
    magSize: 1,
    maxReserve: 8,
    reloadMs: 1700,
    cooldownMs: 1350,
    speed: 21,
    gravity: 5.5,
    hitRadius: 0.44,
    radius: 0.22
  }
};

const WEAPON_LIST = Object.values(WEAPONS).sort((a, b) => a.slot - b.slot);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules/three')));

function yawFacingCenter(x, z) {
  const toCenterX = -x;
  const toCenterZ = -z;
  return Math.atan2(-toCenterX, -toCenterZ);
}

const bunkers = [
  { id: 'b1', x: -7, z: -7 },
  { id: 'b2', x: 7, z: -7 },
  { id: 'b3', x: -7, z: 7 },
  { id: 'b4', x: 7, z: 7 }
];
for (const b of bunkers) {
  b.rotY = yawFacingCenter(b.x, b.z);
  b.ownerId = null;
  b.doorOpen = false;
  b.roofOpenPercent = 0;
  b.mgAmmo = BUNKER_MG_MAX_AMMO;
  b.lastMgShotAt = 0;
}

function randomFirestormIntervalMs() {
  return FIRESTORM_MIN_INTERVAL_MS + Math.floor(Math.random() * (FIRESTORM_MAX_INTERVAL_MS - FIRESTORM_MIN_INTERVAL_MS + 1));
}

const firestorm = {
  eventId: 0,
  phase: 'idle', // 'idle' | 'warning' | 'active'
  nextStartAt: Date.now() + randomFirestormIntervalMs(),
  warningAt: 0,
  startedAt: 0,
  endsAt: 0,
  damageByPlayer: new Map(),
  coinsEarnedByPlayer: new Map(),
  settledEventId: 0
};
firestorm.warningAt = firestorm.nextStartAt - FIRESTORM_WARNING_MS;

function isBunkerStructureActive() {
  return firestorm.phase === 'warning' || firestorm.phase === 'active';
}

function getPublicBunkers() {
  const structuresActive = isBunkerStructureActive();
  return bunkers.map((b) => ({
    id: b.id,
    x: b.x,
    z: b.z,
    rotY: b.rotY,
    ownerId: b.ownerId,
    doorOpen: Boolean(b.doorOpen),
    roofOpenPercent: Math.max(0, Math.min(100, Number(b.roofOpenPercent) || 0)),
    structuresActive,
    mgAmmo: Math.max(0, Number(b.mgAmmo) || 0),
    mgMaxAmmo: BUNKER_MG_MAX_AMMO
  }));
}

function getPublicFirestorm(now = Date.now()) {
  const countdownSec = firestorm.phase === 'warning'
    ? Math.max(1, Math.min(5, Math.ceil((firestorm.nextStartAt - now) / 1000)))
    : (firestorm.phase === 'active'
      ? Math.max(0, Math.ceil((firestorm.endsAt - now) / 1000))
      : Math.max(0, Math.ceil((firestorm.nextStartAt - now) / 1000)));
  return {
    eventId: firestorm.eventId,
    phase: firestorm.phase,
    serverNowMs: now,
    nextStartAt: firestorm.nextStartAt,
    warningAt: firestorm.warningAt,
    startedAt: firestorm.startedAt,
    endsAt: firestorm.endsAt,
    countdownSec,
    structuresActive: isBunkerStructureActive(),
    damageCoins: Object.fromEntries(firestorm.coinsEarnedByPlayer)
  };
}

function assignBunkerToPlayer(playerId) {
  const existing = bunkers.find((b) => b.ownerId === playerId);
  if (existing) return existing;
  const free = bunkers.find((b) => !b.ownerId);
  if (free) {
    free.ownerId = playerId;
    return free;
  }
  return null;
}

function releaseBunkerForPlayer(playerId) {
  for (const b of bunkers) {
    if (b.ownerId === playerId) {
      b.ownerId = null;
      b.doorOpen = false;
      b.roofOpenPercent = 0;
    }
  }
}

function isPositionInsideBunker(x, z, bunker) {
  const rotY = bunker.rotY ?? yawFacingCenter(bunker.x, bunker.z);
  const dx = x - bunker.x;
  const dz = z - bunker.z;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const innerLimit = BUNKER_HALF_SIZE - WALL_THICKNESS * 0.5 - PLAYER_RADIUS * 0.25;
  return Math.abs(lx) <= innerLimit && Math.abs(lz) <= innerLimit;
}

function getPlayerOwnedBunker(playerId) {
  return bunkers.find((b) => b.ownerId === playerId) || null;
}

function updateFirestormLifecycle(now) {
  if (firestorm.phase === 'idle' && now >= firestorm.warningAt) {
    firestorm.phase = 'warning';
    for (const b of bunkers) {
      b.doorOpen = false;
      b.roofOpenPercent = 0;
    }
    io.emit('firestormUpdate', getPublicFirestorm(now));
    io.emit('bunkersUpdate', getPublicBunkers());
    io.emit('chatMessage', {
      system: true,
      text: '⚠️ هشدار! آتش‌سوزی سراسری تا ۵ ثانیه دیگر شروع می‌شود! درها و سقف‌ها فعال شدند.'
    });
  }

  if (firestorm.phase === 'warning' && now >= firestorm.nextStartAt) {
    firestorm.eventId += 1;
    firestorm.phase = 'active';
    firestorm.startedAt = now;
    firestorm.endsAt = now + FIRESTORM_DURATION_MS;
    firestorm.damageByPlayer.clear();
    firestorm.coinsEarnedByPlayer.clear();
    for (const b of bunkers) {
      b.mgAmmo = BUNKER_MG_MAX_AMMO;
      b.lastMgShotAt = 0;
    }
    io.emit('firestormUpdate', getPublicFirestorm(now));
    io.emit('bunkersUpdate', getPublicBunkers());
    io.emit('chatMessage', {
      system: true,
      text: '🔥 آتش‌سوزی سراسری شروع شد! (۳۰ ثانیه) مهمات مسلسل پناهگاه‌ها به ۳۰ تیر شارژ شد.'
    });
  }

  if (firestorm.phase === 'active' && now >= firestorm.endsAt) {
    // Settle penalties exactly once per event
    if (firestorm.settledEventId !== firestorm.eventId) {
      firestorm.settledEventId = firestorm.eventId;
      for (const p of players.values()) {
        const dealt = firestorm.damageByPlayer.get(p.id) || 0;
        if (dealt <= 0) {
          const deduct = Math.min(p.coins, FIRESTORM_NO_DMG_PENALTY);
          if (deduct > 0) {
            p.coins = Math.max(0, p.coins - deduct);
            syncPlayerEconomy(p);
          }
          const sock = io.sockets.sockets.get(p.id);
          if (sock) {
            sock.emit('shopResult', {
              ok: false,
              message: `آتش‌سوزی تمام شد. چون دمیج واقعی وارد نکردی، ${deduct} سکه جریمه شدی.`
            });
          }
        } else {
          const earned = firestorm.coinsEarnedByPlayer.get(p.id) || 0;
          const sock = io.sockets.sockets.get(p.id);
          if (sock) {
            sock.emit('shopResult', {
              ok: true,
              message: `آتش‌سوزی تمام شد! از ${dealt} دمیج واقعی، ${earned} سکه پاداش گرفتی.`
            });
          }
        }
      }
    }

    firestorm.phase = 'idle';
    firestorm.startedAt = 0;
    firestorm.endsAt = 0;
    firestorm.nextStartAt = now + randomFirestormIntervalMs();
    firestorm.warningAt = firestorm.nextStartAt - FIRESTORM_WARNING_MS;
    for (const b of bunkers) {
      b.doorOpen = false;
      b.roofOpenPercent = 0;
    }
    io.emit('firestormUpdate', getPublicFirestorm(now));
    io.emit('bunkersUpdate', getPublicBunkers());
    io.emit('chatMessage', {
      system: true,
      text: '✅ آتش‌سوزی سراسری پایان یافت و درها و سقف‌ها جمع شدند.'
    });
  }
}

const COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7', '#06b6d4'];
let colorIdx = 0;

const players = new Map();
const projectiles = new Map();
const groundBalls = new Map();
const appleDrops = new Map();
const moneyDrops = new Map();
const randomCoinDrops = new Map();
let appleSeq = 1;
let moneyDropSeq = 1;
let nextAppleSpawnAt = Date.now() + 50000 + Math.random() * 20000;
let nextRandomCoinAt = Date.now() + 18000 + Math.random() * 17000;
let projSeq = 1;
let groundSeq = 1;
let randomCoinSeq = 1;
let damageAudioSeq = 1;
let lightsOn = true;

function randomAppleSpot() {
  const angle = Math.random() * Math.PI * 2;
  const radius = 2.25 + Math.random() * 2.35;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
}

function spawnApplesIfDue(now) {
  if (now < nextAppleSpawnAt) return;
  nextAppleSpawnAt = now + 50000 + Math.random() * 20000;
  const requested = 1 + Math.floor(Math.random() * 2);
  const available = Math.max(0, 2 - appleDrops.size);
  const count = Math.min(requested, available);
  for (let i = 0; i < count; i++) {
    let spot = randomAppleSpot();
    for (let attempt = 0; attempt < 18; attempt++) {
      const candidate = randomAppleSpot();
      if ([...appleDrops.values()].every(a => Math.hypot(a.x - candidate.x, a.z - candidate.z) >= 1.25)) {
        spot = candidate;
        break;
      }
    }
    const id = `apple_${appleSeq++}`;
    appleDrops.set(id, {
      id,
      x: spot.x,
      z: spot.z,
      heal: 5 + Math.floor(Math.random() * 11)
    });
  }
}

function spawnRandomCoinsIfDue(now) {
  if (now < nextRandomCoinAt || randomCoinDrops.size >= 2) return;
  nextRandomCoinAt = now + 18000 + Math.random() * 17000;
  const maxRadius = ARENA_LIMIT - 1.6;

  for (let attempt = 0; attempt < 20; attempt++) {
    const x = (Math.random() * 2 - 1) * maxRadius;
    const z = (Math.random() * 2 - 1) * maxRadius;
    if (Math.hypot(x - SHOP_ZONE.x, z - SHOP_ZONE.z) < SHOP_ZONE.radius + 1.0) continue;
    if (bunkers.some(b => Math.hypot(x - b.x, z - b.z) < BUNKER_HALF_SIZE + 1.2)) continue;
    if ([...randomCoinDrops.values()].some(drop => Math.hypot(x - drop.x, z - drop.z) < 2.2)) continue;

    const id = `rcoin_${randomCoinSeq++}`;
    randomCoinDrops.set(id, {
      id,
      x,
      y: 0.36,
      z,
      amount: Math.floor(2 + Math.random() * 5)
    });
    return;
  }
}

function randomSpawn() {
  const spots = [
    { x: -11, z: 0 },
    { x: 11, z: 0 },
    { x: 0, z: -11 },
    { x: 0, z: 11 },
    { x: -3.5, z: -11 },
    { x: 3.5, z: 11 }
  ];
  const minPlayerDistance = PLAYER_RADIUS * 2 + 1;
  const availableSpots = spots.filter((spot) => Array.from(players.values()).every((player) => !player.alive
    || Math.hypot(spot.x - player.x, spot.z - player.z) >= minPlayerDistance));
  if (availableSpots.length > 0) {
    return availableSpots[Math.floor(Math.random() * availableSpots.length)];
  }

  const maxRadius = MOVE_LIMIT - 0.5;
  for (let attempt = 0; attempt < 500; attempt++) {
    const x = (Math.random() * 2 - 1) * maxRadius;
    const z = (Math.random() * 2 - 1) * maxRadius;
    if (isValidRespawnSpot(x, z, { id: null })
      && Array.from(players.values()).every((player) => !player.alive
        || Math.hypot(x - player.x, z - player.z) >= minPlayerDistance)) {
      return { x, z };
    }
  }

  return spots.reduce((best, spot) => {
    const nearestPlayer = Math.min(...Array.from(players.values())
      .filter((player) => player.alive)
      .map((player) => Math.hypot(spot.x - player.x, spot.z - player.z)));
    if (!best || nearestPlayer > best.nearestPlayer) return { ...spot, nearestPlayer };
    return best;
  }, null);
}

function isValidRespawnSpot(x, z, player) {
  if (Math.abs(x) > MOVE_LIMIT || Math.abs(z) > MOVE_LIMIT) return false;
  if (Math.hypot(x, z) < TREE_TRUNK_BASE_RADIUS + PLAYER_RADIUS + 0.1) return false;
  if (Math.hypot(x - SHOP_ZONE.x, z - SHOP_ZONE.z) < SHOP_ZONE.radius + 1) return false;

  const bunkerClearance = BUNKER_HALF_SIZE + WALL_THICKNESS * 0.5 + PLAYER_RADIUS;
  for (const bunker of bunkers) {
    const dx = x - bunker.x;
    const dz = z - bunker.z;
    const c = Math.cos(bunker.rotY);
    const s = Math.sin(bunker.rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) < bunkerClearance && Math.abs(lz) < bunkerClearance) return false;
  }

  for (const other of players.values()) {
    if (other.id === player.id || !other.alive) continue;
    if (Math.hypot(x - other.x, z - other.z) < PLAYER_RADIUS * 2 + 1) return false;
  }
  return true;
}

function randomRespawn(player) {
  const minDeathDistance = 5;
  const maxRadius = MOVE_LIMIT - 0.5;

  for (let attempt = 0; attempt < 500; attempt++) {
    const x = (Math.random() * 2 - 1) * maxRadius;
    const z = (Math.random() * 2 - 1) * maxRadius;
    if (Math.hypot(x - player.x, z - player.z) < minDeathDistance) continue;
    if (isValidRespawnSpot(x, z, player)) return { x, z };
  }

  const safeSpots = [];
  for (let x = -maxRadius; x <= maxRadius; x += 1) {
    for (let z = -maxRadius; z <= maxRadius; z += 1) {
      if (Math.hypot(x - player.x, z - player.z) < minDeathDistance) continue;
      if (isValidRespawnSpot(x, z, player)) safeSpots.push({ x, z });
    }
  }
  if (safeSpots.length > 0) return safeSpots[Math.floor(Math.random() * safeSpots.length)];

  throw new Error(`Unable to find a safe respawn location for player ${player.id}`);
}

function createInitialWeaponsState() {
  const owned = {};
  const ammo = {};
  const ballCounts = {
    std_ball: 0,
    heavy_ball: 0,
    bomb: 0
  };
  for (const w of WEAPON_LIST) {
    owned[w.id] = false;
    ammo[w.id] = { mag: 0, reserve: 0 };
  }
  return { owned, ammo, ballCounts };
}

function createInitialWeaponSaveState() {
  return {
    active: true,
    deaths: 0,
    deathsRemaining: 3,
    lost: false
  };
}

function getWeaponSaveStatus(player) {
  return { ...player.weaponSave };
}

function broadcastWeaponSaveStatus(player, change = 'updated') {
  io.emit('weaponSaveUpdate', {
    playerId: player.id,
    status: getWeaponSaveStatus(player),
    change
  });
}

function clearPurchasedWeapons(player) {
  for (const weapon of WEAPON_LIST) {
    player.ownedWeapons[weapon.id] = false;
    const ammo = player.ammoState[weapon.id];
    if (ammo) {
      ammo.mag = 0;
      ammo.reserve = 0;
    }
    if (weapon.kind === 'ball' || weapon.kind === 'bomb') {
      player.ballCounts[weapon.id] = 0;
    }
  }
  player.activeWeapon = null;
  player.reloadingUntil = 0;
  player.reloadTargetWeapon = null;
}

function handleWeaponSaveDeath(player) {
  const state = player.weaponSave || createInitialWeaponSaveState();
  state.active = true;
  state.deaths = (Number(state.deaths) || 0) + 1;

  if (state.deaths >= 3) {
    clearPurchasedWeapons(player);
    player.weaponSave = {
      active: true,
      deaths: 0,
      deathsRemaining: 3,
      lost: true
    };
    syncPlayerEconomy(player);
    broadcastWeaponSaveStatus(player, 'lost');
    return;
  }

  state.deathsRemaining = Math.max(0, 3 - state.deaths);
  state.lost = false;
  player.weaponSave = state;
  broadcastWeaponSaveStatus(player, 'updated');
}

function getActiveWeaponCount(p) {
  if (!p.activeWeapon) return 0;
  const w = WEAPONS[p.activeWeapon];
  if (!w) return 0;
  if (w.kind === 'ball' || w.kind === 'bomb') {
    return p.ballCounts[w.id] || 0;
  }
  const st = p.ammoState[w.id] || { mag: 0, reserve: 0 };
  return st.mag + st.reserve;
}

function syncPlayerEconomy(p) {
  const socket = io.sockets.sockets.get(p.id);
  if (!socket) return;
  socket.emit('economyUpdate', {
    coins: p.coins,
    activeWeapon: p.activeWeapon,
    ownedWeapons: p.ownedWeapons,
    ammoState: p.ammoState,
    ballCounts: p.ballCounts,
    reloadingUntil: p.reloadingUntil
  });
}

function awardCoins(p, amount) {
  if (!p || amount <= 0) return;
  p.coins += amount;
  syncPlayerEconomy(p);
}

function dropPlayerMoney(player) {
  const amount = player.coins;
  if (amount <= 0) return;

  player.coins = 0;
  const drop = {
    id: `money_${moneyDropSeq++}`,
    x: player.x,
    y: 0,
    z: player.z,
    amount
  };
  moneyDrops.set(drop.id, drop);
  syncPlayerEconomy(player);
}

function collectCoinDrop(player, drops, pickupRadius, eventName) {
  if (!player.alive) return;
  for (const [dropId, drop] of drops.entries()) {
    if (Math.hypot(player.x - drop.x, player.z - drop.z) > pickupRadius) continue;
    if (!drops.delete(dropId)) continue;
    player.coins += drop.amount;
    syncPlayerEconomy(player);
    io.emit(eventName, { dropId, playerId: player.id, amount: drop.amount });
    return;
  }
}

function emitDamageAudioFeedback(target, attacker) {
  const eventId = damageAudioSeq++;
  const position = {
    x: target.x,
    y: Math.max(0.5, (target.eyeHeight || 1.55) * 0.55),
    z: target.z
  };

  if (attacker && attacker.id !== target.id) {
    io.to(attacker.id).emit('damageAudio', { eventId, type: 'hit-confirm' });
  }
  io.to(target.id).emit('damageAudio', { eventId, type: 'victim-hit' });

  const nearbyListeners = attacker && attacker.id !== target.id
    ? [attacker.id, target.id]
    : target.id;
  io.except(nearbyListeners).emit('damageAudio', {
    eventId,
    type: 'impact',
    position
  });
}

function isNearShop(p) {
  return Math.hypot(p.x - SHOP_ZONE.x, p.z - SHOP_ZONE.z) <= SHOP_ZONE.radius;
}

function startReloadIfPossible(p, now) {
  const w = WEAPONS[p.activeWeapon];
  if (!w || w.kind !== 'gun') return false;
  if (p.reloadingUntil > now) return true;
  const st = p.ammoState[w.id];
  if (!st || st.mag >= w.magSize || st.reserve <= 0) return false;
  p.reloadingUntil = now + w.reloadMs;
  p.reloadTargetWeapon = w.id;
  io.emit('playerReload', { playerId: p.id, durationMs: w.reloadMs });
  syncPlayerEconomy(p);
  return true;
}

function finishReloadIfReady(p, now) {
  if (!p.reloadingUntil || now < p.reloadingUntil) return;
  const wId = p.reloadTargetWeapon || p.activeWeapon;
  const w = WEAPONS[wId];
  p.reloadingUntil = 0;
  p.reloadTargetWeapon = null;
  if (!w || w.kind !== 'gun') {
    syncPlayerEconomy(p);
    return;
  }
  const st = p.ammoState[w.id];
  if (st) {
    const needed = Math.max(0, w.magSize - st.mag);
    const take = Math.min(needed, st.reserve);
    st.mag += take;
    st.reserve -= take;
  }
  syncPlayerEconomy(p);
}

function computeShotgunDamage(weapon, proj) {
  const baseDmg = weapon.damage || 45;
  const minDmg = weapon.minDamage ?? 16;
  const startDist = weapon.falloffStartDist ?? 5.5;
  const endDist = weapon.falloffEndDist ?? 22;
  const dist = Math.hypot(proj.x - proj.startX, proj.y - proj.startY, proj.z - proj.startZ);
  if (dist <= startDist) return baseDmg;
  if (dist >= endDist) return minDmg;
  const t = (dist - startDist) / Math.max(0.001, endDist - startDist);
  return Math.max(minDmg, Math.round(baseDmg + (minDmg - baseDmg) * t));
}

function resolveTreePlayerCollision(prevX, prevZ, nextX, nextZ) {
  const collisionRadius = TREE_TRUNK_BASE_RADIUS + PLAYER_RADIUS;
  const dx = nextX - prevX;
  const dz = nextZ - prevZ;
  const startDist = Math.hypot(prevX, prevZ);

  if (startDist < collisionRadius) {
    const moveDist = Math.hypot(dx, dz);
    const nx = startDist > 0.0001 ? prevX / startDist : (moveDist > 0.0001 ? -dx / moveDist : 1);
    const nz = startDist > 0.0001 ? prevZ / startDist : (moveDist > 0.0001 ? -dz / moveDist : 0);
    return {
      x: nx * (collisionRadius + 0.005),
      z: nz * (collisionRadius + 0.005)
    };
  }

  const segmentLengthSq = dx * dx + dz * dz;
  if (segmentLengthSq === 0) return { x: nextX, z: nextZ };

  const closestT = Math.max(0, Math.min(1, -(prevX * dx + prevZ * dz) / segmentLengthSq));
  const closestX = prevX + dx * closestT;
  const closestZ = prevZ + dz * closestT;
  if (Math.hypot(closestX, closestZ) >= collisionRadius) return { x: nextX, z: nextZ };

  const b = 2 * (prevX * dx + prevZ * dz);
  const c = prevX * prevX + prevZ * prevZ - collisionRadius * collisionRadius;
  const discriminant = b * b - 4 * segmentLengthSq * c;
  if (discriminant < 0) return { x: nextX, z: nextZ };

  const hitT = Math.max(0, Math.min(1, (-b - Math.sqrt(discriminant)) / (2 * segmentLengthSq)));
  const hitX = prevX + dx * hitT;
  const hitZ = prevZ + dz * hitT;
  const hitDist = Math.hypot(hitX, hitZ) || 1;
  const safeRadius = collisionRadius + 0.005;
  return {
    x: hitX / hitDist * safeRadius,
    z: hitZ / hitDist * safeRadius
  };
}

function detectWallCollision(x, y, z, radius) {
  const roomInner = ROOM_HALF_SPAN - ROOM_WALL_THICK * 0.5;
  const roomLimit = roomInner - radius;
  if (x >= roomLimit) {
    return { nx: -1, ny: 0, nz: 0, pushX: roomLimit - x, pushZ: 0 };
  }
  if (x <= -roomLimit) {
    return { nx: 1, ny: 0, nz: 0, pushX: -roomLimit - x, pushZ: 0 };
  }
  if (z >= roomLimit) {
    return { nx: 0, ny: 0, nz: -1, pushX: 0, pushZ: roomLimit - z };
  }
  if (z <= -roomLimit) {
    return { nx: 0, ny: 0, nz: 1, pushX: 0, pushZ: -roomLimit - z };
  }

  if (y + radius > 0 && y - radius < TREE_TRUNK_HEIGHT) {
    const lowestOverlapY = Math.max(0, y - radius);
    const trunkRadiusAtOverlap = TREE_TRUNK_BASE_RADIUS
      + (TREE_TRUNK_TOP_RADIUS - TREE_TRUNK_BASE_RADIUS) * (lowestOverlapY / TREE_TRUNK_HEIGHT);
    const collisionRadius = trunkRadiusAtOverlap + radius;
    const dist = Math.hypot(x, z);
    if (dist < collisionRadius) {
      const nx = dist > 0.0001 ? x / dist : 1;
      const nz = dist > 0.0001 ? z / dist : 0;
      const push = collisionRadius - dist + 0.005;
      return {
        nx,
        ny: 0,
        nz,
        pushX: nx * push,
        pushZ: nz * push
      };
    }
  }

  if (y + radius < 0 || y - radius > BUNKER_ROOF_HEIGHT + BUNKER_ROOF_THICKNESS + 0.5) return null;

  const half = BUNKER_HALF_SIZE;
  const halfWallT = WALL_THICKNESS * 0.5;
  const extHalf = half + halfWallT + radius;
  const structuresActive = isBunkerStructureActive();

  for (const b of bunkers) {
    if (Math.abs(x - b.x) > extHalf + 0.5 || Math.abs(z - b.z) > extHalf + 0.5) continue;

    const rotY = b.rotY ?? yawFacingCenter(b.x, b.z);
    const dx = x - b.x;
    const dz = z - b.z;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;

    let localNx = 0;
    let localNz = 0;
    let pushLx = 0;
    let pushLz = 0;
    let minPen = Infinity;

    const frontMinX = -(half + halfWallT + radius);
    const frontMaxX = half + halfWallT + radius;
    const frontMinZ = -half - halfWallT - radius;
    const frontMaxZ = -half + halfWallT + radius;
    if (lx >= frontMinX && lx <= frontMaxX && lz >= frontMinZ && lz <= frontMaxZ) {
      const dToMinZ = lz - frontMinZ;
      const dToMaxZ = frontMaxZ - lz;
      const pen = Math.min(dToMinZ, dToMaxZ);
      if (pen < minPen) {
        minPen = pen;
        if (dToMinZ < dToMaxZ) {
          localNx = 0;
          localNz = -1;
          pushLz = -dToMinZ - 0.005;
        } else {
          localNx = 0;
          localNz = 1;
          pushLz = dToMaxZ + 0.005;
        }
      }
    }

    const leftMinX = -half - halfWallT - radius;
    const leftMaxX = -half + halfWallT + radius;
    const leftMinZ = -half - halfWallT - radius;
    const leftMaxZ = half + halfWallT + radius;
    if (lx >= leftMinX && lx <= leftMaxX && lz >= leftMinZ && lz <= leftMaxZ) {
      const dToMinX = lx - leftMinX;
      const dToMaxX = leftMaxX - lx;
      const pen = Math.min(dToMinX, dToMaxX);
      if (pen < minPen) {
        minPen = pen;
        pushLz = 0;
        if (dToMinX < dToMaxX) {
          localNx = -1;
          localNz = 0;
          pushLx = -dToMinX - 0.005;
        } else {
          localNx = 1;
          localNz = 0;
          pushLx = dToMaxX + 0.005;
        }
      }
    }

    const rightMinX = half - halfWallT - radius;
    const rightMaxX = half + halfWallT + radius;
    const rightMinZ = -half - halfWallT - radius;
    const rightMaxZ = half + halfWallT + radius;
    if (lx >= rightMinX && lx <= rightMaxX && lz >= rightMinZ && lz <= rightMaxZ) {
      const dToMinX = lx - rightMinX;
      const dToMaxX = rightMaxX - lx;
      const pen = Math.min(dToMinX, dToMaxX);
      if (pen < minPen) {
        minPen = pen;
        pushLz = 0;
        if (dToMinX < dToMaxX) {
          localNx = -1;
          localNz = 0;
          pushLx = -dToMinX - 0.005;
        } else {
          localNx = 1;
          localNz = 0;
          pushLx = dToMaxX + 0.005;
        }
      }
    }

    // Closed bunker door at lz = +half (only when firestorm warning/active)
    if (structuresActive && !b.doorOpen && y - radius <= BUNKER_WALL_HEIGHT) {
      const dMinX = -half - halfWallT - radius;
      const dMaxX = half + halfWallT + radius;
      const dMinZ = half - halfWallT - radius;
      const dMaxZ = half + halfWallT + radius;
      if (lx >= dMinX && lx <= dMaxX && lz >= dMinZ && lz <= dMaxZ) {
        const dToMinZ = lz - dMinZ;
        const dToMaxZ = dMaxZ - lz;
        const pen = Math.min(dToMinZ, dToMaxZ);
        if (pen < minPen) {
          minPen = pen;
          pushLx = 0;
          if (dToMinZ < dToMaxZ) {
            localNx = 0;
            localNz = -1;
            pushLz = -dToMinZ - 0.005;
          } else {
            localNx = 0;
            localNz = 1;
            pushLz = dToMaxZ + 0.005;
          }
        }
      }
    }

    // Bunker roof collision (only when firestorm warning/active)
    if (structuresActive) {
      const roofBottom = BUNKER_ROOF_HEIGHT - BUNKER_ROOF_THICKNESS * 0.5;
      const roofTop = BUNKER_ROOF_HEIGHT + BUNKER_ROOF_THICKNESS * 0.5;
      const openFrac = Math.max(0, Math.min(1, (Number(b.roofOpenPercent) || 0) / 100));
      if (openFrac < 0.999 && y + radius >= roofBottom && y - radius <= roofTop) {
        const roofSpan = half + halfWallT;
        if (Math.abs(lx) <= roofSpan + radius && Math.abs(lz) <= roofSpan + radius) {
          const openHalfX = roofSpan * openFrac;
          const inOpenHole = Math.abs(lx) < openHalfX;
          if (!inOpenHole) {
            const ny = y >= BUNKER_ROOF_HEIGHT ? 1 : -1;
            return { nx: 0, ny, nz: 0, pushX: 0, pushZ: 0 };
          }
        }
      }
    }

    if (minPen < Infinity) {
      const worldNx = localNx * c + localNz * s;
      const worldNz = -localNx * s + localNz * c;
      const worldPushX = pushLx * c + pushLz * s;
      const worldPushZ = -pushLx * s + pushLz * c;
      const len = Math.hypot(worldNx, worldNz) || 1;
      return {
        nx: worldNx / len,
        ny: 0,
        nz: worldNz / len,
        pushX: worldPushX,
        pushZ: worldPushZ
      };
    }
  }

  return null;
}

function reflectProjectile(proj, nx, ny, nz, restitutionScale) {
  const vn = proj.vx * nx + proj.vy * ny + proj.vz * nz;
  if (vn < 0) {
    const rest = Math.max(0.2, Math.min(0.95, (proj.restitution ?? 0.74) * restitutionScale));
    proj.vx -= (1 + rest) * vn * nx;
    proj.vy -= (1 + rest) * vn * ny;
    proj.vz -= (1 + rest) * vn * nz;

    proj.omegaX += (Math.random() - 0.5) * 6 + nz * 4;
    proj.omegaY += (Math.random() - 0.5) * 5;
    proj.omegaZ += (Math.random() - 0.5) * 6 - nx * 4;
  }
}

function spawnGroundBall(weaponId, x, z) {
  if (weaponId !== 'std_ball' && weaponId !== 'heavy_ball') return;
  const limit = ROOM_HALF_SPAN - ROOM_WALL_THICK * 0.5 - 0.35;
  const clampedX = Math.max(-limit, Math.min(limit, x));
  const clampedZ = Math.max(-limit, Math.min(limit, z));
  const id = `gb_${groundSeq++}`;
  groundBalls.set(id, {
    id,
    weaponId,
    x: clampedX,
    y: weaponId === 'heavy_ball' ? 0.25 : 0.2,
    z: clampedZ,
    createdAt: Date.now()
  });
}

function computeKnockbackDir(proj, target) {
  const vx = Number(proj.vx) || 0;
  const vz = Number(proj.vz) || 0;
  const hLen = Math.hypot(vx, vz);
  if (hLen > 0.25) {
    return { kx: vx / hLen, kz: vz / hLen };
  }
  const dx = target.x - proj.x;
  const dz = target.z - proj.z;
  const dLen = Math.hypot(dx, dz) || 1;
  return { kx: dx / dLen, kz: dz / dLen };
}

function applyDamageToPlayer(target, attacker, dmg, proj, now, customKbDir = null) {
  if (!target || !target.alive) return;
  const wasAlive = target.alive;
  const previousHp = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlashUntil = now + 220;

  const kb = customKbDir || computeKnockbackDir(proj, target);
  const strength = proj.kind === 'bomb'
    ? 1.25
    : (proj.kind === 'ball'
        ? (proj.weaponId === 'heavy_ball' ? 1.05 : 0.72)
        : (proj.weaponId === 'shotgun' ? 0.95 : 0.58));

  const actualDamage = Math.max(0, previousHp - target.hp);
  if (attacker && attacker.id !== target.id) {
    if (firestorm.phase === 'active' && actualDamage > 0) {
      const fireBonus = actualDamage * FIRESTORM_COINS_PER_DMG;
      firestorm.damageByPlayer.set(attacker.id, (firestorm.damageByPlayer.get(attacker.id) || 0) + actualDamage);
      firestorm.coinsEarnedByPlayer.set(attacker.id, (firestorm.coinsEarnedByPlayer.get(attacker.id) || 0) + fireBonus);
      awardCoins(attacker, fireBonus);
    } else {
      awardCoins(attacker, 2);
    }
  }

  io.emit('playerHit', {
    targetId: target.id,
    attackerId: attacker ? attacker.id : proj.ownerId,
    hp: target.hp,
    weaponId: proj.weaponId,
    damage: dmg,
    knockback: {
      x: kb.kx * strength,
      z: kb.kz * strength,
      hop: 0.24 * Math.min(1.3, strength)
    }
  });
  if (target.hp < previousHp) emitDamageAudioFeedback(target, attacker);

  if (target.hp <= 0 && wasAlive) {
    target.alive = false;
    target.respawnAt = now + 3000;
    dropPlayerMoney(target);
    handleWeaponSaveDeath(target);
    if (attacker && attacker.id !== target.id) {
      const lastKillAt = attacker.recentKills.get(target.id) || 0;
      const killReward = now - lastKillAt < 12000 ? 6 : 18;
      attacker.recentKills.set(target.id, now);
      awardCoins(attacker, killReward);
      io.emit('playerKill', {
        killerId: attacker.id,
        killerName: attacker.name,
        victimId: target.id,
        victimName: target.name
      });
    }
  }
}

function detonateBomb(proj, now) {
  const wDef = WEAPONS[proj.weaponId] || WEAPONS.bomb;
  const radius = wDef.blastRadius || 4.4;
  const maxDmg = wDef.damage || 55;
  const minDmg = wDef.minDamage ?? 18;
  const attacker = players.get(proj.ownerId);

  io.emit('bombExplode', {
    x: proj.x,
    y: proj.y,
    z: proj.z,
    radius
  });

  for (const target of players.values()) {
    if (!target.alive) continue;
    const dist = Math.hypot(target.x - proj.x, target.z - proj.z);
    if (dist <= radius) {
      const falloff = 1 - dist / Math.max(0.1, radius);
      const dmg = Math.max(minDmg, Math.round(minDmg + (maxDmg - minDmg) * falloff));
      const dx = target.x - proj.x;
      const dz = target.z - proj.z;
      const len = Math.hypot(dx, dz) || 1;
      applyDamageToPlayer(target, attacker, dmg, proj, now, { kx: dx / len, kz: dz / len });
    }
  }
}

io.on('connection', (socket) => {
  const spawn = randomSpawn();
  const color = COLORS[colorIdx++ % COLORS.length];
  const initW = createInitialWeaponsState();

  const player = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    color,
    x: spawn.x,
    z: spawn.z,
    yaw: 0,
    eyeHeight: 1.55,
    crouchRatio: 0,
    hp: 100,
    stamina: MAX_STAMINA,
    isExhausted: false,
    isMoving: false,
    isSprinting: false,
    lastStaminaTick: Date.now(),
    coins: 10,
    activeWeapon: null,
    ownedWeapons: initW.owned,
    ammoState: initW.ammo,
    ballCounts: initW.ballCounts,
    reloadingUntil: 0,
    reloadTargetWeapon: null,
    lastShotAt: 0,
    pendingThrow: false,
    hitFlashUntil: 0,
    alive: true,
    respawnAt: 0,
    lastSurvivalTick: Date.now(),
    recentKills: new Map(),
    weaponSave: createInitialWeaponSaveState()
  };

  players.set(socket.id, player);
  assignBunkerToPlayer(socket.id);

  socket.emit('initState', {
    bgmState: getSharedBgmState(),
    id: socket.id,
    lightsOn,
    bunkers: getPublicBunkers(),
    firestorm: getPublicFirestorm(),
    shopZone: SHOP_ZONE,
    weaponsCatalog: WEAPON_LIST,
    players: Object.fromEntries(players),
    balls: [],
    groundBalls: Array.from(groundBalls.values()),
    appleDrops: Array.from(appleDrops.values()),
    moneyDrops: Array.from(moneyDrops.values()),
    randomCoinDrops: Array.from(randomCoinDrops.values()),
    weaponSaveStates: Array.from(players.values(), (p) => ({
      playerId: p.id,
      status: getWeaponSaveStatus(p)
    })),
    economy: {
      coins: player.coins,
      activeWeapon: player.activeWeapon,
      ownedWeapons: player.ownedWeapons,
      ammoState: player.ammoState,
      ballCounts: player.ballCounts,
      reloadingUntil: player.reloadingUntil
    }
  });

  socket.on('setName', (rawName) => {
    const clean = String(rawName || '').trim().slice(0, 16);
    if (clean) {
      const prev = player.name;
      player.name = clean;
      io.emit('chatMessage', {
        system: true,
        text: `${prev} با نام «${clean}» وارد بازی شد.`
      });
    }
  });

  socket.on('toggleLights', (nextState) => {
    if (typeof nextState === 'boolean') {
      lightsOn = nextState;
    } else {
      lightsOn = !lightsOn;
    }
    io.emit('lightsState', lightsOn);
  });

  socket.on('updateState', (data) => {
    if (!data || !player.alive) return;
    const x = Number(data.x);
    const z = Number(data.z);
    const yaw = Number(data.yaw);
    const eyeHeight = Number(data.eyeHeight);
    const crouchRatio = Number(data.crouchRatio);

    const nextX = Number.isFinite(x) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x)) : player.x;
    const nextZ = Number.isFinite(z) ? Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z)) : player.z;
    const resolved = resolveTreePlayerCollision(player.x, player.z, nextX, nextZ);
    player.x = resolved.x;
    player.z = resolved.z;
    if (Math.hypot(resolved.x - nextX, resolved.z - nextZ) > 0.001) {
      socket.emit('positionCorrection', {
        x: resolved.x,
        z: resolved.z,
        seq: Number.isSafeInteger(data.seq) ? data.seq : null
      });
    }
    if (Number.isFinite(yaw)) player.yaw = yaw;
    if (Number.isFinite(eyeHeight)) player.eyeHeight = Math.max(0.45, Math.min(1.8, eyeHeight));
    if (Number.isFinite(crouchRatio)) player.crouchRatio = Math.max(0, Math.min(1, crouchRatio));
    player.isMoving = Boolean(data.isMoving);
    player.isSprinting = Boolean(data.isSprinting) && player.isMoving && player.stamina > 0 && !player.isExhausted;
  });

  socket.on('selectWeapon', (weaponId) => {
    if (!player.alive) return;
    const w = WEAPONS[weaponId];
    if (!w) return;
    if (w.kind === 'ball' || w.kind === 'bomb') {
      if ((player.ballCounts[weaponId] || 0) <= 0) {
        socket.emit('shopResult', { ok: false, message: `از این ${w.name} در دسترس نداری؛ از بازار بخر.` });
        return;
      }
      player.ownedWeapons[weaponId] = true;
    } else if (!player.ownedWeapons[weaponId]) {
      return;
    }
    player.reloadingUntil = 0;
    player.reloadTargetWeapon = null;
    player.activeWeapon = weaponId;
    syncPlayerEconomy(player);
  });

  socket.on('buyItem', (payload) => {
    if (!payload) {
      socket.emit('shopResult', { ok: false, message: 'درخواست خرید معتبر نیست.' });
      return;
    }
    if (!player.alive) {
      socket.emit('shopResult', { ok: false, message: 'برای خرید باید زنده باشی.' });
      return;
    }
    if (!isNearShop(player)) {
      socket.emit('shopResult', { ok: false, message: 'برای خرید باید کنار بازار کوچک باشی!' });
      return;
    }

    const type = payload.type;
    const weaponId = payload.weaponId;
    const w = WEAPONS[weaponId];
    if (!w) {
      socket.emit('shopResult', { ok: false, message: 'این آیتم در فروشگاه موجود نیست.' });
      return;
    }

    if (type === 'weapon') {
      if (w.kind === 'ball' || w.kind === 'bomb') {
        if (player.coins < w.price) {
          socket.emit('shopResult', { ok: false, message: `سکه کافی نیست! (${w.price} سکه لازم است)` });
          return;
        }
        player.coins -= w.price;
        player.ballCounts[weaponId] = (player.ballCounts[weaponId] || 0) + 1;
        player.ownedWeapons[weaponId] = true;
        player.activeWeapon = weaponId;
        syncPlayerEconomy(player);
        socket.emit('shopResult', {
          ok: true,
          message: `۱ دونه ${w.name} خریدی! (موجودی: ${player.ballCounts[weaponId]})`
        });
        return;
      }

      if (player.ownedWeapons[weaponId]) {
        player.activeWeapon = weaponId;
        syncPlayerEconomy(player);
        socket.emit('shopResult', { ok: true, message: `${w.name} در دست انتخاب شد.` });
        return;
      }
      if (player.coins < w.price) {
        socket.emit('shopResult', { ok: false, message: `سکه کافی نیست! (${w.price} سکه لازم است)` });
        return;
      }
      player.coins -= w.price;
      player.ownedWeapons[weaponId] = true;
      player.activeWeapon = weaponId;

      if (w.kind === 'gun') {
        const st = player.ammoState[weaponId];
        const initialAmmo = Math.min(w.maxReserve, w.packSize);
        const toMag = Math.min(w.magSize, initialAmmo);
        st.mag = toMag;
        st.reserve = Math.max(0, initialAmmo - toMag);
      }

      syncPlayerEconomy(player);
      socket.emit('shopResult', { ok: true, message: `${w.name} خریداری شد!` });
      return;
    }

    if (type === 'ammo') {
      if (w.kind !== 'gun') {
        socket.emit('shopResult', { ok: false, message: 'توپ‌ها و بمب خشاب/تیر ندارند؛ هر ۱ دونه را جداگانه بخر.' });
        return;
      }
      if (!player.ownedWeapons[weaponId]) {
        socket.emit('shopResult', { ok: false, message: `ابتدا خودِ «${w.name}» را بخر.` });
        return;
      }
      const st = player.ammoState[weaponId];
      if (st.mag + st.reserve >= w.maxReserve + w.magSize) {
        socket.emit('shopResult', { ok: false, message: 'ظرفیت تیر این سلاح پر است!' });
        return;
      }
      if (player.coins < w.packPrice) {
        socket.emit('shopResult', { ok: false, message: `سکه کافی نیست! (${w.packPrice} سکه لازم است)` });
        return;
      }
      player.coins -= w.packPrice;
      st.reserve = Math.min(w.maxReserve, st.reserve + w.packSize);
      if (st.mag === 0 && st.reserve > 0) {
        const moveToMag = Math.min(w.magSize, st.reserve);
        st.mag = moveToMag;
        st.reserve -= moveToMag;
      }
      syncPlayerEconomy(player);
      socket.emit('shopResult', { ok: true, message: `+${w.packSize} تیر برای ${w.name} خریدی!` });
      return;
    }
    socket.emit('shopResult', { ok: false, message: 'نوع درخواست خرید معتبر نیست.' });
  });

  socket.on('pickupGroundBall', (ballId) => {
    if (!player.alive) return;
    let targetBall = ballId ? groundBalls.get(ballId) : null;

    if (!targetBall) {
      let bestDist = PICKUP_MAX_DIST;
      for (const gb of groundBalls.values()) {
        const d = Math.hypot(gb.x - player.x, gb.z - player.z);
        if (d <= bestDist) {
          bestDist = d;
          targetBall = gb;
        }
      }
    } else {
      const d = Math.hypot(targetBall.x - player.x, targetBall.z - player.z);
      if (d > PICKUP_MAX_DIST) targetBall = null;
    }

    if (!targetBall) return;
    groundBalls.delete(targetBall.id);
    const wId = targetBall.weaponId;
    player.ballCounts[wId] = (player.ballCounts[wId] || 0) + 1;
    player.ownedWeapons[wId] = true;
    if (!player.activeWeapon || getActiveWeaponCount(player) <= 0) {
      player.activeWeapon = wId;
    }
    syncPlayerEconomy(player);
    const w = WEAPONS[wId];
    socket.emit('shopResult', {
      ok: true,
      message: `۱ دونه ${w ? w.name : 'توپ'} از زمین برداشتی! (موجودی: ${player.ballCounts[wId]})`
    });
  });

  socket.on('reloadWeapon', () => {
    if (!player.alive) return;
    startReloadIfPossible(player, Date.now());
  });

  socket.on('throwBall', (data) => {
    const now = Date.now();
    finishReloadIfReady(player, now);

    if (!player.alive || !data) return;
    if (player.reloadingUntil > now) return;

    const w = WEAPONS[player.activeWeapon];
    if (!w) {
      socket.emit('shopResult', { ok: false, message: 'ابتدا از بازار یک سلاح یا توپ بخر!' });
      return;
    }

    if (now - player.lastShotAt < w.cooldownMs) return;

    const rawCharge = Number(data.chargeRatio);
    const chargeRatio = Number.isFinite(rawCharge) ? Math.max(0, Math.min(1, rawCharge)) : 0;

    let effectiveDamage = w.damage;
    if (w.id === 'bow' && w.maxDamage) {
      effectiveDamage = Math.round(w.damage + (w.maxDamage - w.damage) * chargeRatio);
    }

    if (w.kind === 'ball' || w.kind === 'bomb') {
      const count = player.ballCounts[w.id] || 0;
      if (count <= 0) {
        player.ownedWeapons[w.id] = false;
        socket.emit('shopResult', { ok: false, message: `${w.name} تمام شد! از بازار بخر.` });
        syncPlayerEconomy(player);
        return;
      }
      player.ballCounts[w.id] = count - 1;
      if (player.ballCounts[w.id] <= 0) {
        player.ownedWeapons[w.id] = false;
      }
      syncPlayerEconomy(player);
    } else if (w.kind === 'gun') {
      const st = player.ammoState[w.id];
      if (!st || st.mag <= 0) {
        const started = startReloadIfPossible(player, now);
        if (!started) {
          socket.emit('shopResult', { ok: false, message: `تیرِ ${w.name} تمام شد! از بازار تیر بخر.` });
        }
        return;
      }
      st.mag -= 1;
      syncPlayerEconomy(player);
      if (st.mag === 0 && st.reserve > 0) {
        startReloadIfPossible(player, now);
      }
    }

    player.lastShotAt = now;
    player.pendingThrow = true;

    const wallLimit = ROOM_HALF_SPAN - ROOM_WALL_THICK * 0.5 - (w.radius || 0.2) - 0.05;
    const rawX = Number.isFinite(Number(data.x)) ? Number(data.x) : player.x;
    const rawY = Number.isFinite(Number(data.y)) ? Number(data.y) : player.eyeHeight;
    const rawZ = Number.isFinite(Number(data.z)) ? Number(data.z) : player.z;
    const vx = Number.isFinite(Number(data.vx)) ? Number(data.vx) : 0;
    const vy = Number.isFinite(Number(data.vy)) ? Number(data.vy) : 0;
    const vz = Number.isFinite(Number(data.vz)) ? Number(data.vz) : 0;

    const startX = Math.max(-wallLimit, Math.min(wallLimit, rawX));
    const startZ = Math.max(-wallLimit, Math.min(wallLimit, rawZ));
    const startY = Math.max(w.radius || 0.2, Math.min(CEILING_HEIGHT - (w.radius || 0.2) - 0.05, rawY));

    const projId = `p_${projSeq++}`;
    projectiles.set(projId, {
      id: projId,
      ownerId: socket.id,
      weaponId: w.id,
      kind: w.kind,
      damage: effectiveDamage,
      toleranceRadius: w.toleranceRadius || 0,
      hitRadius: w.hitRadius || 0.44,
      radius: w.radius || 0.2,
      gravity: w.gravity,
      restitution: w.restitution || 0.74,
      rollingFriction: w.rollingFriction || 2.0,
      fuseAt: w.kind === 'bomb' ? now + (w.fuseMs || 1400) : 0,
      bounces: 0,
      startX,
      startY,
      startZ,
      x: startX,
      y: startY,
      z: startZ,
      vx,
      vy,
      vz,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      omegaX: (Math.random() - 0.5) * 8,
      omegaY: (Math.random() - 0.5) * 6,
      omegaZ: (Math.random() - 0.5) * 8,
      createdAt: now,
      hitPlayers: new Set()
    });

    io.emit('playerThrow', { playerId: socket.id, weaponId: w.id });
  });

  socket.on('chatMessage', (payload) => {
    const text = typeof payload === 'string'
      ? payload.trim()
      : String(payload?.text || '').trim();
    if (!text) return;

    let replyTo = null;
    if (payload && typeof payload === 'object' && payload.replyTo) {
      const rName = String(payload.replyTo.name || '').trim().slice(0, 20);
      const rText = String(payload.replyTo.text || '').trim().slice(0, 50);
      if (rName && rText) {
        replyTo = { name: rName, text: rText };
      }
    }

    io.emit('chatMessage', {
      id: socket.id,
      name: player.name,
      color: player.color,
      text: text.slice(0, 120),
      replyTo
    });
  });

  socket.on('toggleBunkerDoor', () => {
    if (!player.alive) return;
    if (!isBunkerStructureActive()) return;
    const b = getPlayerOwnedBunker(socket.id);
    if (!b) return;
    b.doorOpen = !b.doorOpen;
    io.emit('bunkersUpdate', getPublicBunkers());
  });

  socket.on('setBunkerRoof', (rawPercent) => {
    if (!player.alive) return;
    if (!isBunkerStructureActive()) return;
    const b = getPlayerOwnedBunker(socket.id);
    if (!b) return;
    const val = Number(rawPercent);
    if (!Number.isFinite(val)) return;
    b.roofOpenPercent = Math.max(0, Math.min(100, Math.round(val)));
    io.emit('bunkersUpdate', getPublicBunkers());
  });

  socket.on('fireBunkerMg', (data) => {
    const now = Date.now();
    if (!player.alive) return;
    if (firestorm.phase !== 'active') return;
    const b = getPlayerOwnedBunker(socket.id);
    if (!b) return;
    if (!isPositionInsideBunker(player.x, player.z, b)) return;
    if ((b.roofOpenPercent || 0) <= 0) return;
    if ((b.mgAmmo || 0) <= 0) return;
    if (now - (b.lastMgShotAt || 0) < BUNKER_MG_COOLDOWN_MS) return;

    b.mgAmmo -= 1;
    b.lastMgShotAt = now;

    const dirX = Number(data?.dx);
    const dirY = Number(data?.dy);
    const dirZ = Number(data?.dz);
    const dLen = Math.hypot(dirX, dirY, dirZ) || 1;
    const nx = Number.isFinite(dirX) ? dirX / dLen : Math.sin(player.yaw);
    const ny = Number.isFinite(dirY) ? dirY / dLen : 0.15;
    const nz = Number.isFinite(dirZ) ? dirZ / dLen : -Math.cos(player.yaw);

    const startX = Number.isFinite(Number(data?.x)) ? Number(data.x) : b.x;
    const startY = Number.isFinite(Number(data?.y)) ? Number(data.y) : BUNKER_ROOF_HEIGHT + 0.1;
    const startZ = Number.isFinite(Number(data?.z)) ? Number(data.z) : b.z;

    const projId = `p_${projSeq++}`;
    projectiles.set(projId, {
      id: projId,
      ownerId: socket.id,
      weaponId: 'm4',
      kind: 'gun',
      damage: BUNKER_MG_DAMAGE,
      toleranceRadius: 0,
      hitRadius: 0.48,
      radius: 0.11,
      gravity: 1.5,
      restitution: 0.2,
      rollingFriction: 2.0,
      fuseAt: 0,
      bounces: 0,
      startX,
      startY,
      startZ,
      x: startX,
      y: startY,
      z: startZ,
      vx: nx * BUNKER_MG_SPEED,
      vy: ny * BUNKER_MG_SPEED,
      vz: nz * BUNKER_MG_SPEED,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      omegaX: 0,
      omegaY: 0,
      omegaZ: 0,
      createdAt: now,
      hitPlayers: new Set()
    });
    io.emit('playerThrow', { playerId: socket.id, weaponId: 'm4' });
    io.emit('bunkersUpdate', getPublicBunkers());
  });

  socket.on('disconnect', () => {
    const leftName = player.name;
    releaseBunkerForPlayer(socket.id);
    players.delete(socket.id);
    io.emit('bunkersUpdate', getPublicBunkers());
    io.emit('playerLeft', socket.id);
    io.emit('chatMessage', {
      system: true,
      text: `${leftName} از بازی خارج شد.`
    });
  });
});

setInterval(() => {
  const now = Date.now();
  updateFirestormLifecycle(now);
  spawnApplesIfDue(now);
  spawnRandomCoinsIfDue(now);
  const dt = 0.05;
  const SUBSTEPS = 4;
  const subDt = dt / SUBSTEPS;

  for (const p of players.values()) {
    finishReloadIfReady(p, now);

    if (p.alive) {
      const staminaDt = Math.max(0, Math.min(0.25, (now - p.lastStaminaTick) / 1000));
      p.lastStaminaTick = now;
      if (staminaDt > 0) {
        if (p.isSprinting && p.isMoving && p.stamina > 0) {
          p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN_PER_SEC * staminaDt);
          if (p.stamina <= 0) {
            p.isSprinting = false;
            p.isExhausted = true;
          }
        } else if (p.isMoving) {
          p.stamina = Math.min(MAX_STAMINA, p.stamina + STAMINA_REGEN_WALK_PER_SEC * staminaDt);
          if (p.stamina >= 15) p.isExhausted = false;
        } else {
          p.stamina = Math.min(MAX_STAMINA, p.stamina + STAMINA_REGEN_IDLE_PER_SEC * staminaDt);
          if (p.stamina >= 15) p.isExhausted = false;
        }
      }
    }

    if (p.alive && firestorm.phase === 'active') {
      const ownBunker = getPlayerOwnedBunker(p.id);
      const isSafe = Boolean(ownBunker && isPositionInsideBunker(p.x, p.z, ownBunker) && !ownBunker.doorOpen);
      if (!isSafe) {
        const fireDmg = FIRESTORM_DMG_PER_SEC * dt;
        const prevHp = p.hp;
        p.hp = Math.max(0, p.hp - fireDmg);
        p.hitFlashUntil = now + 220;
        if (p.hp <= 0 && prevHp > 0) {
          p.alive = false;
          p.respawnAt = now + 3000;
          dropPlayerMoney(p);
          handleWeaponSaveDeath(p);
          io.emit('chatMessage', {
            system: true,
            text: `🔥 ${p.name} در آتش‌سوزی سراسری سوخت!`
          });
        }
      }
    }

    if (p.alive && now - p.lastSurvivalTick >= 18000) {
      p.lastSurvivalTick = now;
      awardCoins(p, 1);
    }

    if (!p.alive && p.respawnAt && now >= p.respawnAt) {
      const sp = randomRespawn(p);
      p.x = sp.x;
      p.z = sp.z;
      p.hp = 100;
      p.stamina = MAX_STAMINA;
      p.isExhausted = false;
      p.isMoving = false;
      p.isSprinting = false;
      p.lastStaminaTick = now;
      p.alive = true;
      p.respawnAt = 0;
      p.reloadingUntil = 0;
      p.reloadTargetWeapon = null;
      p.hitFlashUntil = 0;
      p.lastSurvivalTick = now;
      for (const w of WEAPON_LIST) {
        if (w.kind === 'gun' && p.ownedWeapons[w.id]) {
          const st = p.ammoState[w.id];
          if (st.mag === 0 && st.reserve > 0) {
            const take = Math.min(w.magSize, st.reserve);
            st.mag = take;
            st.reserve -= take;
          }
        }
      }
      syncPlayerEconomy(p);
      io.emit('playerRespawn', {
        id: p.id,
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        hp: p.hp,
        stamina: p.stamina
      });
    }

    if (p.alive && p.hp < 100 && appleDrops.size > 0) {
      for (const [appleId, apple] of appleDrops.entries()) {
        if (p.hp >= 100) break;
        if (Math.hypot(p.x - apple.x, p.z - apple.z) > 1.35) continue;
        const healed = Math.min(apple.heal, 100 - p.hp);
        if (healed <= 0) continue;
        p.hp += healed;
        appleDrops.delete(appleId);
        io.emit('applePicked', { appleId, playerId: p.id, hp: p.hp, healed });
      }
    }

    collectCoinDrop(p, moneyDrops, 1.35, 'moneyDropPicked');
    collectCoinDrop(p, randomCoinDrops, 1.25, 'randomCoinPicked');
  }

  for (const [id, proj] of projectiles.entries()) {
    let gunHitObstacle = false;
    let ballSettledOnGround = false;

    for (let step = 0; step < SUBSTEPS; step++) {
      proj.vy -= proj.gravity * subDt;
      if (proj.kind === 'ball' || proj.kind === 'bomb') {
        const drag = Math.max(0, 1 - 0.14 * subDt);
        proj.vx *= drag;
        proj.vz *= drag;
      }

      proj.x += proj.vx * subDt;
      proj.y += proj.vy * subDt;
      proj.z += proj.vz * subDt;

      if (proj.y + proj.radius >= CEILING_HEIGHT) {
        proj.y = CEILING_HEIGHT - proj.radius;
        if (proj.kind === 'ball' || proj.kind === 'bomb') {
          reflectProjectile(proj, 0, -1, 0, 0.86);
          proj.bounces += 1;
        } else {
          gunHitObstacle = true;
          break;
        }
      }

      const hitWall = detectWallCollision(proj.x, proj.y, proj.z, proj.radius);
      if (hitWall) {
        if (proj.kind === 'ball' || proj.kind === 'bomb') {
          proj.x += hitWall.pushX;
          proj.z += hitWall.pushZ;
          reflectProjectile(proj, hitWall.nx, hitWall.ny, hitWall.nz, 0.92);
          proj.bounces += 1;
        } else {
          gunHitObstacle = true;
          break;
        }
      }

      if (proj.y - proj.radius <= 0) {
        proj.y = proj.radius;
        if (proj.kind === 'ball' || proj.kind === 'bomb') {
          if (proj.vy < -1.8) {
            reflectProjectile(proj, 0, 1, 0, 0.88);
            proj.vx *= 0.86;
            proj.vz *= 0.86;
            proj.bounces += 1;
          } else {
            proj.vy = 0;
            const horizSpeed = Math.hypot(proj.vx, proj.vz);
            if (horizSpeed > 0.05) {
              const decel = Math.min(horizSpeed, proj.rollingFriction * subDt);
              const factor = (horizSpeed - decel) / horizSpeed;
              proj.vx *= factor;
              proj.vz *= factor;
              proj.omegaX = proj.vz / proj.radius;
              proj.omegaZ = -proj.vx / proj.radius;
            } else {
              proj.vx = 0;
              proj.vz = 0;
              proj.omegaX = 0;
              proj.omegaY = 0;
              proj.omegaZ = 0;
              if (proj.kind === 'ball') {
                ballSettledOnGround = true;
                break;
              }
            }
          }
        } else {
          gunHitObstacle = true;
          break;
        }
      }

      proj.rotX += proj.omegaX * subDt;
      proj.rotY += proj.omegaY * subDt;
      proj.rotZ += proj.omegaZ * subDt;

      if (proj.kind === 'gun') {
        let hitGunPlayer = false;
        const wDef = WEAPONS[proj.weaponId];
        for (const target of players.values()) {
          if (!target.alive || target.id === proj.ownerId || proj.hitPlayers.has(target.id)) continue;
          const bodyTop = 1.65 * (1 - (target.crouchRatio || 0) * 0.42);
          const bodyCenterY = bodyTop * 0.5;
          const horizDist = Math.hypot(proj.x - target.x, proj.z - target.z);
          const vertDist = Math.abs(proj.y - bodyCenterY);
          if (horizDist <= proj.hitRadius && vertDist <= (bodyTop * 0.5 + 0.2)) {
            proj.hitPlayers.add(target.id);
            const dmg = proj.weaponId === 'shotgun' && wDef
              ? computeShotgunDamage(wDef, proj)
              : proj.damage;
            const attacker = players.get(proj.ownerId);
            applyDamageToPlayer(target, attacker, dmg, proj, now);
            hitGunPlayer = true;
            break;
          }
        }
        if (hitGunPlayer) {
          projectiles.delete(id);
          gunHitObstacle = false;
          break;
        }
      }
    }

    if (!projectiles.has(id)) continue;

    if (gunHitObstacle) {
      projectiles.delete(id);
      continue;
    }

    if (proj.kind === 'bomb' && proj.fuseAt && now >= proj.fuseAt) {
      detonateBomb(proj, now);
      projectiles.delete(id);
      continue;
    }

    if (ballSettledOnGround) {
      spawnGroundBall(proj.weaponId, proj.x, proj.z);
      projectiles.delete(id);
      continue;
    }

    if (proj.kind === 'ball') {
      for (const target of players.values()) {
        if (!target.alive || target.id === proj.ownerId || proj.hitPlayers.has(target.id)) continue;

        const bodyTop = 1.65 * (1 - (target.crouchRatio || 0) * 0.42);
        const horizDist = Math.hypot(proj.x - target.x, proj.z - target.z);
        const isHit = horizDist <= proj.toleranceRadius && proj.y >= -0.1 && proj.y <= bodyTop + 0.5;

        if (isHit) {
          proj.hitPlayers.add(target.id);
          const attacker = players.get(proj.ownerId);
          applyDamageToPlayer(target, attacker, proj.damage, proj, now);
        }
      }
    }

    const expired = now - proj.createdAt > 7500;
    if (expired) {
      if (proj.kind === 'ball') {
        spawnGroundBall(proj.weaponId, proj.x, proj.z);
      }
      projectiles.delete(id);
    }
  }

  const syncPlayers = [];
  for (const p of players.values()) {
    if (!p.alive) continue;
    syncPlayers.push({
      id: p.id,
      name: p.name,
      hp: p.hp,
      stamina: Math.round(p.stamina * 100) / 100,
      color: p.color,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      crouchRatio: p.crouchRatio,
      activeWeapon: p.activeWeapon,
      hasItemInHand: getActiveWeaponCount(p) > 0,
      reloading: p.reloadingUntil > now,
      hurtFlash: p.hitFlashUntil > now,
      threw: p.pendingThrow,
      weaponSave: getWeaponSaveStatus(p)
    });
    p.pendingThrow = false;
  }

  const syncBalls = Array.from(projectiles.values()).map((pr) => ({
    id: pr.id,
    x: pr.x,
    y: pr.y,
    z: pr.z,
    rotX: pr.rotX,
    rotY: pr.rotY,
    rotZ: pr.rotZ,
    weaponId: pr.weaponId
  }));

  io.emit('worldSync', {
    lightsOn,
    firestorm: getPublicFirestorm(now),
    bunkers: getPublicBunkers(),
    players: syncPlayers,
    balls: syncBalls,
    groundBalls: Array.from(groundBalls.values()),
    appleDrops: Array.from(appleDrops.values()),
    moneyDrops: Array.from(moneyDrops.values()),
    randomCoinDrops: Array.from(randomCoinDrops.values()),
    weaponSaveStates: Array.from(players.values(), (p) => ({
      playerId: p.id,
      status: getWeaponSaveStatus(p)
    }))
  });
}, 50);

const BGM_PLAYLIST_COUNT = 4;
const BGM_DEFAULT_TRACK_DURATION_SEC = 120;
const BGM_STARTED_AT_MS = Date.now();

function getSharedBgmState(nowMs = Date.now()) {
  const elapsedSec = Math.max(0, (nowMs - BGM_STARTED_AT_MS) / 1000);
  const cycleDurationSec = BGM_PLAYLIST_COUNT * BGM_DEFAULT_TRACK_DURATION_SEC;
  const cyclePosSec = elapsedSec % cycleDurationSec;
  const trackIndex = Math.floor(cyclePosSec / BGM_DEFAULT_TRACK_DURATION_SEC) % BGM_PLAYLIST_COUNT;
  const trackOffsetSec = cyclePosSec % BGM_DEFAULT_TRACK_DURATION_SEC;
  return {
    serverNowMs: nowMs,
    anchorStartedAtMs: BGM_STARTED_AT_MS,
    trackCount: BGM_PLAYLIST_COUNT,
    defaultTrackDurationSec: BGM_DEFAULT_TRACK_DURATION_SEC,
    trackIndex,
    trackOffsetSec
  };
}

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

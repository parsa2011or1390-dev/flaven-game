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
  if (!p || p.isBot) return;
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

  if (y + radius < 0 || y - radius > BUNKER_WALL_HEIGHT) return null;

  const half = BUNKER_HALF_SIZE;
  const halfWallT = WALL_THICKNESS * 0.5;
  const extHalf = half + halfWallT + radius;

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

  if (attacker && attacker.id !== target.id) awardCoins(attacker, 2);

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
  socket.isAdmin = false;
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

  socket.emit('initState', {
    bgmState: getSharedBgmState(),
    id: socket.id,
    isAdmin: Boolean(socket.isAdmin),
    botState: getAdminBotSnapshot(),
    botDifficulties: BOT_DIFFICULTIES,
    lightsOn,
    bunkers,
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

  socket.on('setName', (rawName, rawAdminPass) => {
    const clean = String(rawName || '').trim().slice(0, 16);
    if (clean) {
      const prev = player.name;
      player.name = clean;
      io.emit('chatMessage', {
        system: true,
        text: `${prev} با نام «${clean}» وارد بازی شد.`
      });
    }
    if (typeof rawAdminPass === 'string' && rawAdminPass.length > 0) {
      verifyAndGrantAdmin(socket, rawAdminPass);
    }
  });

  socket.on('adminAuth', (rawPass) => {
    verifyAndGrantAdmin(socket, rawPass);
  });

  socket.on('adminAddBot', (payload) => {
    if (!socket.isAdmin) {
      socket.emit('adminActionResult', { ok: false, message: 'دسترسی غیرمجاز: شما ادمین نیستید.' });
      return;
    }
    const level = Number(payload?.level) || 3;
    const res = addSmartBot(level);
    socket.emit('adminActionResult', res);
  });

  socket.on('adminRemoveBot', (payload) => {
    if (!socket.isAdmin) {
      socket.emit('adminActionResult', { ok: false, message: 'دسترسی غیرمجاز: شما ادمین نیستید.' });
      return;
    }
    const botId = typeof payload === 'string' ? payload : payload?.botId;
    const res = removeSmartBot(botId);
    socket.emit('adminActionResult', res);
  });

  socket.on('adminSetBotDifficulty', (payload) => {
    if (!socket.isAdmin) {
      socket.emit('adminActionResult', { ok: false, message: 'دسترسی غیرمجاز: شما ادمین نیستید.' });
      return;
    }
    const botId = payload?.botId;
    const level = Number(payload?.level);
    const res = setSmartBotDifficulty(botId, level);
    socket.emit('adminActionResult', res);
  });
  socket.on('adminGetBots', () => {
    if (!socket.isAdmin) {
      socket.emit('adminActionResult', { ok: false, message: 'دسترسی غیرمجاز: شما ادمین نیستید.' });
      return;
    }
    socket.emit('adminActionResult', {
      ok: true,
      message: 'فهرست بات‌ها به‌روزرسانی شد.',
      botState: getAdminBotSnapshot()
    });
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
    if (typeof notifyBotsOfSound === 'function') {
      notifyBotsOfSound(player.id, startX, startZ, w.kind === 'gun' ? 24 : 13, now);
    }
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

  socket.on('disconnect', () => {
    const leftName = player.name;
    players.delete(socket.id);
    io.emit('playerLeft', socket.id);
    io.emit('chatMessage', {
      system: true,
      text: `${leftName} از بازی خارج شد.`
    });
  });
});

setInterval(() => {
  const now = Date.now();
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

  stepSmartBots(now, dt);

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

// ============================================================================
// ADMIN AUTHENTICATION & SMART BOT AI MODULE (Server-Authoritative)
// ============================================================================
const ADMIN_SECRET_PASS = 'adminpros';
const MAX_BOTS = 7;
const MAX_TOTAL_ENTITIES = 8;

const BOT_PERSONALITIES = [
  { id: 'rusher', aggression: 1.78, caution: 0.34, flankerBias: 1.12, coverAffinity: 0.42, disengageBias: 0.18, lightControlBias: 0.45, pathReuseBias: 0.9, greedBias: 1.15 },
  { id: 'tactical', aggression: 1.45, caution: 0.56, flankerBias: 1.2, coverAffinity: 0.72, disengageBias: 0.32, lightControlBias: 0.85, pathReuseBias: 1.05, greedBias: 1.25 },
  { id: 'flanker', aggression: 1.62, caution: 0.44, flankerBias: 1.78, coverAffinity: 0.58, disengageBias: 0.24, lightControlBias: 0.95, pathReuseBias: 0.82, greedBias: 1.2 },
  { id: 'marksman', aggression: 1.38, caution: 0.62, flankerBias: 0.98, coverAffinity: 0.68, disengageBias: 0.35, lightControlBias: 0.68, pathReuseBias: 1.15, greedBias: 1.3 }
];

const BOT_DIFFICULTIES = {
  1: { level: 1, label: 'مبتدی', aimSpreadRad: 0.21, reactionMs: 560, thinkIntervalMs: 260, fovRad: Math.PI * 0.95, sightRange: 28, hearingScale: 0.65, memoryMs: 3800, leadFactor: 0.45, strafeChance: 0.32, coverSeekHp: 11, retreatHp: 7, dodgeSkill: 0.14, preferredRange: 7.4, burstChance: 0.72, fireRateScale: 1.3, mistakeChance: 0.18, hesitationChance: 0.02, badBuyChance: 0.02, pickupAwareness: 0.78, pickupScanRange: 26, shopSkill: 0.72, crouchSkill: 0.14, lightSkill: 0.12, tacticAdapt: 0.32, disengageSkill: 0.08, targetSwitchSkill: 0.3, pathQuality: 0.5, pathNodesMax: 130, humanErrorRate: 0.22, teamCoord: 0.24 },
  2: { level: 2, label: 'ضعیف', aimSpreadRad: 0.155, reactionMs: 430, thinkIntervalMs: 225, fovRad: Math.PI * 1.05, sightRange: 30, hearingScale: 0.78, memoryMs: 4600, leadFactor: 0.62, strafeChance: 0.46, coverSeekHp: 14, retreatHp: 9, dodgeSkill: 0.24, preferredRange: 7.8, burstChance: 0.8, fireRateScale: 1.18, mistakeChance: 0.13, hesitationChance: 0.015, badBuyChance: 0.01, pickupAwareness: 0.86, pickupScanRange: 29, shopSkill: 0.82, crouchSkill: 0.24, lightSkill: 0.22, tacticAdapt: 0.45, disengageSkill: 0.14, targetSwitchSkill: 0.44, pathQuality: 0.64, pathNodesMax: 165, humanErrorRate: 0.16, teamCoord: 0.36 },
  3: { level: 3, label: 'معمولی', aimSpreadRad: 0.1, reactionMs: 310, thinkIntervalMs: 185, fovRad: Math.PI * 1.15, sightRange: 32, hearingScale: 0.9, memoryMs: 5500, leadFactor: 0.78, strafeChance: 0.62, coverSeekHp: 17, retreatHp: 11, dodgeSkill: 0.38, preferredRange: 8.2, burstChance: 0.87, fireRateScale: 1.09, mistakeChance: 0.09, hesitationChance: 0.01, badBuyChance: 0.0, pickupAwareness: 0.92, pickupScanRange: 32, shopSkill: 0.9, crouchSkill: 0.38, lightSkill: 0.38, tacticAdapt: 0.6, disengageSkill: 0.22, targetSwitchSkill: 0.6, pathQuality: 0.78, pathNodesMax: 205, humanErrorRate: 0.11, teamCoord: 0.54 },
  4: { level: 4, label: 'خوب', aimSpreadRad: 0.064, reactionMs: 220, thinkIntervalMs: 155, fovRad: Math.PI * 1.24, sightRange: 34, hearingScale: 1.02, memoryMs: 6400, leadFactor: 0.9, strafeChance: 0.76, coverSeekHp: 20, retreatHp: 13, dodgeSkill: 0.54, preferredRange: 8.6, burstChance: 0.92, fireRateScale: 1.03, mistakeChance: 0.06, hesitationChance: 0.005, badBuyChance: 0.0, pickupAwareness: 0.96, pickupScanRange: 35, shopSkill: 0.95, crouchSkill: 0.54, lightSkill: 0.58, tacticAdapt: 0.75, disengageSkill: 0.3, targetSwitchSkill: 0.76, pathQuality: 0.88, pathNodesMax: 250, humanErrorRate: 0.075, teamCoord: 0.72 },
  5: { level: 5, label: 'حرفه‌ای', aimSpreadRad: 0.04, reactionMs: 165, thinkIntervalMs: 135, fovRad: Math.PI * 1.32, sightRange: 36, hearingScale: 1.12, memoryMs: 7200, leadFactor: 0.97, strafeChance: 0.86, coverSeekHp: 22, retreatHp: 15, dodgeSkill: 0.68, preferredRange: 9.0, burstChance: 0.95, fireRateScale: 1.0, mistakeChance: 0.04, hesitationChance: 0.0, badBuyChance: 0.0, pickupAwareness: 0.98, pickupScanRange: 38, shopSkill: 0.98, crouchSkill: 0.68, lightSkill: 0.74, tacticAdapt: 0.87, disengageSkill: 0.38, targetSwitchSkill: 0.88, pathQuality: 0.94, pathNodesMax: 290, humanErrorRate: 0.05, teamCoord: 0.84 },
  6: { level: 6, label: 'بسیار حرفه‌ای', aimSpreadRad: 0.026, reactionMs: 130, thinkIntervalMs: 118, fovRad: Math.PI * 1.38, sightRange: 38, hearingScale: 1.2, memoryMs: 8000, leadFactor: 1.01, strafeChance: 0.92, coverSeekHp: 24, retreatHp: 16, dodgeSkill: 0.8, preferredRange: 9.4, burstChance: 0.97, fireRateScale: 0.98, mistakeChance: 0.025, hesitationChance: 0.0, badBuyChance: 0.0, pickupAwareness: 1.0, pickupScanRange: 40, shopSkill: 0.99, crouchSkill: 0.78, lightSkill: 0.88, tacticAdapt: 0.94, disengageSkill: 0.44, targetSwitchSkill: 0.94, pathQuality: 0.98, pathNodesMax: 330, humanErrorRate: 0.032, teamCoord: 0.94 },
  7: { level: 7, label: 'فوق‌حرفه‌ای', aimSpreadRad: 0.017, reactionMs: 100, thinkIntervalMs: 105, fovRad: Math.PI * 1.45, sightRange: 40, hearingScale: 1.28, memoryMs: 9000, leadFactor: 1.04, strafeChance: 0.96, coverSeekHp: 26, retreatHp: 18, dodgeSkill: 0.88, preferredRange: 9.8, burstChance: 0.99, fireRateScale: 0.96, mistakeChance: 0.015, hesitationChance: 0.0, badBuyChance: 0.0, pickupAwareness: 1.0, pickupScanRange: 44, shopSkill: 1.0, crouchSkill: 0.86, lightSkill: 0.95, tacticAdapt: 0.98, disengageSkill: 0.5, targetSwitchSkill: 0.98, pathQuality: 1.0, pathNodesMax: 360, humanErrorRate: 0.02, teamCoord: 0.99 }
};

// Lightweight Navigation Grid (A* with caching for Render-friendly CPU budget)
const NAV_CELL_SIZE = 1.5;
const NAV_GRID_MIN = -16.5;
const NAV_GRID_DIM = Math.floor((16.5 * 2) / NAV_CELL_SIZE) + 1; // 23x23
let navWalkableGrid = null;
const navPathCache = new Map();

function isPointBlockedForNav(x, z) {
  if (Math.abs(x) > ARENA_LIMIT - 0.65 || Math.abs(z) > ARENA_LIMIT - 0.65) return true;
  if (Math.hypot(x, z) < TREE_TRUNK_BASE_RADIUS + PLAYER_RADIUS + 0.32) return true;
  const bunkerClearance = BUNKER_HALF_SIZE + WALL_THICKNESS * 0.5 + PLAYER_RADIUS + 0.32;
  for (const b of bunkers) {
    const rotY = b.rotY ?? yawFacingCenter(b.x, b.z);
    const dx = x - b.x;
    const dz = z - b.z;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) < bunkerClearance && Math.abs(lz) < bunkerClearance) return true;
  }
  return false;
}

function ensureNavGrid() {
  if (navWalkableGrid) return navWalkableGrid;
  navWalkableGrid = new Uint8Array(NAV_GRID_DIM * NAV_GRID_DIM);
  for (let gz = 0; gz < NAV_GRID_DIM; gz++) {
    const z = NAV_GRID_MIN + gz * NAV_CELL_SIZE;
    for (let gx = 0; gx < NAV_GRID_DIM; gx++) {
      const x = NAV_GRID_MIN + gx * NAV_CELL_SIZE;
      navWalkableGrid[gz * NAV_GRID_DIM + gx] = isPointBlockedForNav(x, z) ? 0 : 1;
    }
  }
  return navWalkableGrid;
}

function worldToNavCell(x, z) {
  const gx = Math.max(0, Math.min(NAV_GRID_DIM - 1, Math.round((x - NAV_GRID_MIN) / NAV_CELL_SIZE)));
  const gz = Math.max(0, Math.min(NAV_GRID_DIM - 1, Math.round((z - NAV_GRID_MIN) / NAV_CELL_SIZE)));
  return { gx, gz };
}

function navCellToWorld(gx, gz) {
  return {
    x: NAV_GRID_MIN + gx * NAV_CELL_SIZE,
    z: NAV_GRID_MIN + gz * NAV_CELL_SIZE
  };
}

function findNearestWalkableCell(gx, gz, grid) {
  if (grid[gz * NAV_GRID_DIM + gx]) return { gx, gz };
  for (let r = 1; r <= 3; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = gx + dx, nz = gz + dz;
        if (nx < 0 || nz < 0 || nx >= NAV_GRID_DIM || nz >= NAV_GRID_DIM) continue;
        if (grid[nz * NAV_GRID_DIM + nx]) return { gx: nx, gz: nz };
      }
    }
  }
  return { gx, gz };
}

function findNavPathAStar(startX, startZ, goalX, goalZ, maxNodes = 220, now = Date.now()) {
  const grid = ensureNavGrid();
  const sRaw = worldToNavCell(startX, startZ);
  const gRaw = worldToNavCell(goalX, goalZ);
  const s = findNearestWalkableCell(sRaw.gx, sRaw.gz, grid);
  const g = findNearestWalkableCell(gRaw.gx, gRaw.gz, grid);

  if (s.gx === g.gx && s.gz === g.gz) {
    return [{ x: goalX, z: goalZ }];
  }

  const cacheKey = `${s.gx},${s.gz}->${g.gx},${g.gz}`;
  const cached = navPathCache.get(cacheKey);
  if (cached && now - cached.at < 2500) {
    return cached.points.map((p) => ({ x: p.x, z: p.z }));
  }

  const total = NAV_GRID_DIM * NAV_GRID_DIM;
  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const fScore = new Float32Array(total);
  fScore.fill(1e9);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const open = [];

  const startIdx = s.gz * NAV_GRID_DIM + s.gx;
  const goalIdx = g.gz * NAV_GRID_DIM + g.gx;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(g.gx - s.gx, g.gz - s.gz);
  open.push(startIdx);

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
  ];

  let expanded = 0;
  let bestIdx = startIdx;
  let bestH = fScore[startIdx];

  while (open.length > 0 && expanded < maxNodes) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
    }
    const current = open[bestPos];
    open.splice(bestPos, 1);
    if (closed[current]) continue;
    closed[current] = 1;
    expanded++;

    if (current === goalIdx) {
      bestIdx = goalIdx;
      break;
    }

    const cx = current % NAV_GRID_DIM;
    const cz = (current - cx) / NAV_GRID_DIM;
    const hCur = Math.hypot(g.gx - cx, g.gz - cz);
    if (hCur < bestH) {
      bestH = hCur;
      bestIdx = current;
    }

    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const nz = cz + dirs[d][1];
      if (nx < 0 || nz < 0 || nx >= NAV_GRID_DIM || nz >= NAV_GRID_DIM) continue;
      const nIdx = nz * NAV_GRID_DIM + nx;
      if (closed[nIdx] || !grid[nIdx]) continue;
      if (dirs[d][0] !== 0 && dirs[d][1] !== 0) {
        if (!grid[cz * NAV_GRID_DIM + nx] || !grid[nz * NAV_GRID_DIM + cx]) continue;
      }
      const tentative = gScore[current] + dirs[d][2];
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + Math.hypot(g.gx - nx, g.gz - nz);
        open.push(nIdx);
      }
    }
  }

  const cells = [];
  let cur = bestIdx;
  let guard = 0;
  while (cur !== -1 && cur !== startIdx && guard < 200) {
    const cx = cur % NAV_GRID_DIM;
    const cz = (cur - cx) / NAV_GRID_DIM;
    cells.push(navCellToWorld(cx, cz));
    cur = cameFrom[cur];
    guard++;
  }
  cells.reverse();
  cells.push({ x: goalX, z: goalZ });

  // Simple line-of-sight string pulling for natural movement
  const smoothed = [];
  let i = 0;
  while (i < cells.length) {
    let furthest = i;
    for (let j = cells.length - 1; j > i; j--) {
      if (hasBotLineOfSight(i === 0 ? startX : cells[i - 1].x, i === 0 ? startZ : cells[i - 1].z, cells[j].x, cells[j].z)) {
        furthest = j;
        break;
      }
    }
    smoothed.push(cells[furthest]);
    i = furthest + 1;
  }

  if (navPathCache.size > 128) {
    const oldest = navPathCache.keys().next().value;
    navPathCache.delete(oldest);
  }
  navPathCache.set(cacheKey, { at: now, points: smoothed });
  return smoothed;
}

const botRegistry = new Map();
const playerVelocityTracker = new Map();
const enemyPatternTracker = new Map();
let botIdSeq = 1;
let globalBotLightToggleAt = 0;

const MAP_SCAN_ZONES = [
  { x: -11.5, z: -11.5 }, { x: 11.5, z: -11.5 }, { x: 11.5, z: 11.5 }, { x: -11.5, z: 11.5 },
  { x: 0, z: -12.5 }, { x: 0, z: 12.5 }, { x: -12.5, z: 0 }, { x: 12.5, z: 0 },
  { x: -5.5, z: -5.5 }, { x: 5.5, z: -5.5 }, { x: 5.5, z: 5.5 }, { x: -5.5, z: 5.5 }
];

function verifyAndGrantAdmin(socket, rawPass) {
  const pass = String(rawPass || '').trim();
  if (!pass) return;
  if (pass === ADMIN_SECRET_PASS) {
    socket.isAdmin = true;
    socket.emit('adminAuthResult', { ok: true, message: 'ورود ادمین تأیید شد. پنل مدیریت فعال است.', botState: getAdminBotSnapshot(), botDifficulties: BOT_DIFFICULTIES });
  } else {
    socket.isAdmin = false;
    socket.emit('adminAuthResult', { ok: false, message: 'رمز ادمین نادرست است. به‌عنوان بازیکن عادی وارد شدید.' });
  }
}

function getNextBotDisplayName() {
  const usedNames = new Set(Array.from(players.values()).map((p) => p.name));
  let idx = 1;
  while (usedNames.has(`Bot ${idx}`)) idx++;
  return `Bot ${idx}`;
}

function clampBotDifficulty(level) {
  const num = Math.round(Number(level) || 3);
  return Math.max(1, Math.min(7, num));
}

function getAdminBotSnapshot() {
  const list = [];
  for (const [botId, meta] of botRegistry.entries()) {
    const p = players.get(botId);
    if (!p) continue;
    const diff = BOT_DIFFICULTIES[meta.difficulty] || BOT_DIFFICULTIES[3];
    list.push({
      id: botId,
      name: p.name,
      difficulty: diff.level,
      difficultyLabel: diff.label,
      personality: meta.personality?.id || 'tactical',
      tactic: meta.activeTactic || 'hunt',
      hp: p.hp,
      coins: p.coins,
      alive: p.alive,
      weapon: p.activeWeapon
    });
  }
  return { count: list.length, maxBots: MAX_BOTS, bots: list };
}

function broadcastBotListUpdate(note = '') {
  io.emit('botListUpdate', { botState: getAdminBotSnapshot(), note });
}

function cellKeyForPos(x, z) {
  return `${Math.max(-6, Math.min(6, Math.round(x / 3)))},${Math.max(-6, Math.min(6, Math.round(z / 3)))}`;
}

function recordTrafficSample(meta, x, z, now, weight = 1) {
  const key = cellKeyForPos(x, z);
  const entry = meta.trafficMap.get(key) || { score: 0, updatedAt: now };
  entry.score = Math.min(25, entry.score * 0.75 + weight);
  entry.updatedAt = now;
  meta.trafficMap.set(key, entry);
  if (meta.trafficMap.size > 48) {
    const oldestKey = meta.trafficMap.keys().next().value;
    meta.trafficMap.delete(oldestKey);
  }
}

function recordDamageZone(meta, x, z, now) {
  meta.damageZones.push({ x, z, at: now });
  if (meta.damageZones.length > 10) meta.damageZones.shift();
}

function getDamagePenaltyAt(meta, x, z, now, radius = 3.0) {
  let penalty = 0;
  for (const dz of meta.damageZones) {
    const age = now - dz.at;
    if (age > 24000) continue;
    const d = Math.hypot(x - dz.x, z - dz.z);
    if (d < radius) {
      penalty += (1 - d / radius) * (1 - age / 24000) * 12;
    }
  }
  return penalty;
}

function updateObservableEnemyPattern(target, now) {
  if (!target || !target.alive) return null;
  let rec = enemyPatternTracker.get(target.id);
  const sector = cellKeyForPos(target.x, target.z);
  const vel = playerVelocityTracker.get(target.id) || { vx: 0, vz: 0, ax: 0, az: 0 };
  const speed = Math.hypot(vel.vx, vel.vz);

  if (!rec) {
    rec = {
      lastSector: sector,
      sectorVisits: new Map([[sector, 1]]),
      lastHp: target.hp,
      lastVx: vel.vx,
      lastVz: vel.vz,
      dirChangeRate: 0,
      retreatCount: 0,
      aggressiveCount: 0,
      lastSampleAt: now,
      predictedEscapePos: null
    };
    enemyPatternTracker.set(target.id, rec);
    return rec;
  }

  if (now - rec.lastSampleAt >= 220) {
    const dtSec = Math.max(0.05, (now - rec.lastSampleAt) / 1000);
    const prevSpeed = Math.hypot(rec.lastVx || 0, rec.lastVz || 0);
    if (prevSpeed > 1.0 && speed > 1.0) {
      const dot = ((rec.lastVx || 0) * vel.vx + (rec.lastVz || 0) * vel.vz) / (prevSpeed * speed);
      const turnSeverity = Math.max(0, (1 - dot) * 0.5);
      rec.dirChangeRate = rec.dirChangeRate * 0.62 + (turnSeverity / dtSec) * 0.38;
    } else {
      rec.dirChangeRate *= 0.68;
    }
    rec.lastVx = vel.vx;
    rec.lastVz = vel.vz;
    rec.lastSampleAt = now;
    if (sector !== rec.lastSector) {
      rec.sectorVisits.set(sector, (rec.sectorVisits.get(sector) || 0) + 1);
      rec.lastSector = sector;
    }
    if (target.hp < rec.lastHp - 15 && speed > 3.8) {
      rec.retreatCount++;
      const norm = speed || 1;
      rec.predictedEscapePos = {
        x: Math.max(-MOVE_LIMIT + 1, Math.min(MOVE_LIMIT - 1, target.x + (vel.vx / norm) * 5.8)),
        z: Math.max(-MOVE_LIMIT + 1, Math.min(MOVE_LIMIT - 1, target.z + (vel.vz / norm) * 5.8)),
        at: now
      };
    } else if (speed > 4.8 && target.hp > 55) {
      rec.aggressiveCount++;
    }
    rec.lastHp = target.hp;
  }
  return rec;
}

function getBotBallInventoryCount(bot) {
  return (bot.ballCounts.std_ball || 0) + (bot.ballCounts.heavy_ball || 0) + (bot.ballCounts.bomb || 0);
}

function getBotGunAmmoCount(bot) {
  let sum = 0;
  for (const id of ['m4', 'shotgun', 'bow', 'pistol', 'rpg']) {
    if (!bot.ownedWeapons[id]) continue;
    const st = bot.ammoState[id];
    if (st) sum += (st.mag || 0) + (st.reserve || 0);
  }
  return sum;
}

function selectBestAvailableBotWeapon(bot, distToTarget = null) {
  const hasAmmo = (id) => {
    const w = WEAPONS[id];
    if (!w) return false;
    if (w.kind === 'ball' || w.kind === 'bomb') return (bot.ballCounts[id] || 0) > 0;
    const st = bot.ammoState[id];
    return Boolean(st && (st.mag + st.reserve) > 0);
  };

  let priority;
  if (distToTarget !== null && distToTarget <= 7.5) {
    priority = ['shotgun', 'm4', 'pistol', 'bomb', 'heavy_ball', 'std_ball', 'bow', 'rpg'];
  } else if (distToTarget !== null && distToTarget >= 14.5) {
    priority = ['bow', 'm4', 'pistol', 'rpg', 'shotgun', 'heavy_ball', 'std_ball', 'bomb'];
  } else {
    priority = ['m4', 'bow', 'pistol', 'shotgun', 'rpg', 'bomb', 'heavy_ball', 'std_ball'];
  }

  for (const wId of priority) {
    if (!hasAmmo(wId)) continue;
    const w = WEAPONS[wId];
    if (w.kind === 'ball' || w.kind === 'bomb') bot.ownedWeapons[wId] = true;
    bot.activeWeapon = wId;
    return wId;
  }
  bot.activeWeapon = null;
  return null;
}

function getBotTotalUsableAmmo(bot) {
  return getBotBallInventoryCount(bot) + getBotGunAmmoCount(bot);
}

function getDesiredBotGunTarget(bot, personality) {
  const gunOrder = personality.id === 'marksman'
    ? ['bow', 'm4', 'shotgun', 'rpg', 'pistol']
    : (personality.id === 'rusher'
        ? ['shotgun', 'm4', 'rpg', 'pistol', 'bow']
        : (personality.id === 'flanker'
            ? ['m4', 'shotgun', 'bow', 'pistol', 'rpg']
            : ['m4', 'bow', 'shotgun', 'pistol', 'rpg']));

  // Prefer saving for high-impact primary weapons first instead of wasting coins early
  const unownedStrong = ['m4', 'shotgun', 'bow', 'rpg'].find((id) => !bot.ownedWeapons[id] && gunOrder.includes(id));
  const bestInOrder = gunOrder.find((id) => !bot.ownedWeapons[id]);
  if (!bestInOrder) return null;

  // If bot already has enough coins for pistol (40) and owns zero guns, buy pistol or keep saving if close to stronger gun
  if (!bot.ownedWeapons.pistol && bestInOrder !== 'pistol') {
    const strongPrice = WEAPONS[bestInOrder].price;
    if (bot.coins >= strongPrice) return bestInOrder;
    if (bot.coins >= WEAPONS.pistol.price && strongPrice - bot.coins > 15) return 'pistol';
    return bestInOrder;
  }
  return unownedStrong || bestInOrder;
}

function executeLegitimateBotShopPurchase(bot, diff, personality) {
  if (!bot.alive || !isNearShop(bot)) return false;

  const ownedGuns = ['rpg', 'shotgun', 'm4', 'bow', 'pistol'].filter((id) => bot.ownedWeapons[id]);
  const hasAnyGun = ownedGuns.length > 0;
  const totalGunAmmo = getBotGunAmmoCount(bot);
  const totalBallCount = getBotBallInventoryCount(bot);

  // 1. Refill ammo for strong owned guns when low
  for (const gId of ownedGuns) {
    const w = WEAPONS[gId];
    const st = bot.ammoState[gId];
    if (!w || !st) continue;
    const totalAmmo = st.mag + st.reserve;
    const needsAmmo = totalAmmo <= Math.max(4, Math.floor(w.magSize * 0.55));
    if (needsAmmo && bot.coins >= w.packPrice) {
      bot.coins -= w.packPrice;
      st.reserve = Math.min(w.maxReserve, st.reserve + w.packSize);
      if (st.mag === 0 && st.reserve > 0) {
        const moveToMag = Math.min(w.magSize, st.reserve);
        st.mag = moveToMag;
        st.reserve -= moveToMag;
      }
      bot.activeWeapon = gId;
      return true;
    }
  }

  // 2. Buy planned stronger gun (core economic goal)
  const targetGunId = getDesiredBotGunTarget(bot, personality);
  if (targetGunId && !bot.ownedWeapons[targetGunId]) {
    const w = WEAPONS[targetGunId];
    if (bot.coins >= w.price) {
      bot.coins -= w.price;
      bot.ownedWeapons[targetGunId] = true;
      bot.activeWeapon = targetGunId;
      const st = bot.ammoState[targetGunId];
      const initialAmmo = Math.min(w.maxReserve, w.packSize);
      const toMag = Math.min(w.magSize, initialAmmo);
      st.mag = toMag;
      st.reserve = Math.max(0, initialAmmo - toMag);
      return true;
    }
  }

  // 3. NEVER waste coins on balls if ground balls exist or bot already has any ammo/ball!
  // Only buy a single ball in strict emergency: 0 gun ammo, 0 balls, no ground balls on map, and cannot afford pistol
  const hasGroundBallsOnMap = groundBalls.size > 0;
  const strictEmergency = (!hasAnyGun || totalGunAmmo <= 0) && totalBallCount <= 0 && !hasGroundBallsOnMap;
  if (strictEmergency && bot.coins < WEAPONS.pistol.price) {
    const emergencyOrder = bot.coins >= WEAPONS.bomb.price ? ['bomb', 'heavy_ball', 'std_ball'] : ['heavy_ball', 'std_ball'];
    for (const bId of emergencyOrder) {
      const w = WEAPONS[bId];
      if (w && bot.coins >= w.price) {
        bot.coins -= w.price;
        bot.ballCounts[bId] = (bot.ballCounts[bId] || 0) + 1;
        bot.ownedWeapons[bId] = true;
        bot.activeWeapon = bId;
        return true;
      }
    }
  }

  return false;
}

function addSmartBot(requestedLevel = 3) {
  if (botRegistry.size >= MAX_BOTS || players.size >= MAX_TOTAL_ENTITIES) {
    return { ok: false, message: `ظرفیت مجاز تکمیل است (حداکثر ${MAX_BOTS} بات و ${MAX_TOTAL_ENTITIES} موجودیت کل).` };
  }
  const difficulty = clampBotDifficulty(requestedLevel);
  const spawn = randomSpawn();
  const color = COLORS[colorIdx++ % COLORS.length];
  const initW = createInitialWeaponsState();
  const botId = `bot_${botIdSeq++}`;
  const botName = getNextBotDisplayName();
  const personality = BOT_PERSONALITIES[(botIdSeq + difficulty) % BOT_PERSONALITIES.length];
  const now = Date.now();
  const botPlayer = {
    id: botId, isBot: true, botDifficulty: difficulty, name: botName, color, x: spawn.x, z: spawn.z,
    yaw: Math.random() * Math.PI * 2, eyeHeight: 1.55, crouchRatio: 0, hp: 100, stamina: MAX_STAMINA,
    isExhausted: false, isMoving: false, isSprinting: false, lastStaminaTick: now, coins: 10,
    activeWeapon: null, ownedWeapons: initW.owned, ammoState: initW.ammo, ballCounts: initW.ballCounts,
    reloadingUntil: 0, reloadTargetWeapon: null, lastShotAt: 0, pendingThrow: false, hitFlashUntil: 0,
    alive: true, respawnAt: 0, lastSurvivalTick: now, recentKills: new Map(), weaponSave: createInitialWeaponSaveState()
  };
  players.set(botId, botPlayer);
  const firstZone = MAP_SCAN_ZONES[botIdSeq % MAP_SCAN_ZONES.length];
  botRegistry.set(botId, {
    id: botId, difficulty, personality, activeTactic: 'hunt',
    nextThinkAt: now + Math.random() * 90, targetId: null, targetAcquiredAt: 0, targetLockedUntil: 0,
    lastSeenPos: null, lastSeenVel: { vx: 0, vz: 0 }, lastSeenAt: 0, heardPos: null, heardAt: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1, nextStrafeFlipAt: now + 850 + Math.random() * 1000,
    moveGoalX: firstZone.x, moveGoalZ: firstZone.z,
    scanZoneIdx: botIdSeq % MAP_SCAN_ZONES.length, scanSweepPhase: Math.random() * Math.PI * 2,
    pathWaypoints: [], pathGoalX: null, pathGoalZ: null, pathComputedAt: 0,
    velX: 0, velZ: 0, stuckTime: 0, pausedUntil: 0, buyingUntil: 0, nextShopAllowedAt: 0,
    pickingBallId: null, pickingUntil: 0, desiredYaw: botPlayer.yaw, desiredPitch: 0,
    wantsFire: false, burstRemaining: 0, wantsSprint: true, targetCrouch: 0, crouchHoldUntil: 0,
    nextLightToggleAt: now + 5000 + Math.random() * 7000, wasAlive: true, lastKnownHp: 100,
    disengageUntil: 0, lastEngagementAt: 0, lastTactic: 'hunt', repeatedTacticCount: 0,
    trafficMap: new Map(), damageZones: [], tacticStats: { push: 0, flank: 0, cover: 0, retreat: 0 }
  });
  const diffLabel = BOT_DIFFICULTIES[difficulty].label;
  io.emit('chatMessage', { system: true, text: `${botName} (سطح ${difficulty}: ${diffLabel} | ${personality.id}) وارد بازی شد.` });
  broadcastBotListUpdate(`${botName} اضافه شد.`);
  return { ok: true, message: `${botName} با سطح سختی ${difficulty} (${diffLabel}) اضافه شد.`, botState: getAdminBotSnapshot() };
}

function removeSmartBot(botId) {
  let targetId = botId;
  if (!targetId && botRegistry.size > 0) {
    const keys = Array.from(botRegistry.keys());
    targetId = keys[keys.length - 1];
  }
  if (!targetId || !botRegistry.has(targetId)) return { ok: false, message: 'بات مورد نظر یافت نشد یا باتی در بازی نیست.' };
  const p = players.get(targetId);
  const removedName = p ? p.name : targetId;
  botRegistry.delete(targetId);
  players.delete(targetId);
  playerVelocityTracker.delete(targetId);
  io.emit('playerLeft', targetId);
  io.emit('chatMessage', { system: true, text: `${removedName} توسط ادمین از بازی حذف شد.` });
  broadcastBotListUpdate(`${removedName} حذف شد.`);
  return { ok: true, message: `${removedName} با موفقیت حذف شد.`, botState: getAdminBotSnapshot() };
}

function setSmartBotDifficulty(botId, requestedLevel) {
  if (!botId || !botRegistry.has(botId)) return { ok: false, message: 'بات انتخاب‌شده وجود ندارد.' };
  const difficulty = clampBotDifficulty(requestedLevel);
  const meta = botRegistry.get(botId);
  meta.difficulty = difficulty;
  const p = players.get(botId);
  if (p) p.botDifficulty = difficulty;
  const diffLabel = BOT_DIFFICULTIES[difficulty].label;
  broadcastBotListUpdate(`سطح دشواری ${p ? p.name : botId} تغییر کرد.`);
  return { ok: true, message: `سطح دشواری ${p ? p.name : botId} به «${difficulty} - ${diffLabel}» تغییر یافت.`, botState: getAdminBotSnapshot() };
}

function notifyBotsOfSound(sourcePlayerId, sx, sz, baseRadius, now) {
  if (botRegistry.size === 0) return;
  for (const [botId, meta] of botRegistry.entries()) {
    if (botId === sourcePlayerId) continue;
    const bot = players.get(botId);
    if (!bot || !bot.alive) continue;
    const diff = BOT_DIFFICULTIES[meta.difficulty] || BOT_DIFFICULTIES[3];
    if (Math.hypot(sx - bot.x, sz - bot.z) <= baseRadius * diff.hearingScale * 1.2) {
      meta.heardPos = { x: sx, z: sz };
      meta.heardAt = now;
      recordTrafficSample(meta, sx, sz, now, 1.8);
    }
  }
}

function segmentIntersectsCircle(x1, z1, x2, z2, cx, cz, r) {
  const dx = x2 - x1, dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(x1 - cx, z1 - cz) <= r;
  const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cz - z1) * dz) / lenSq));
  return Math.hypot((x1 + dx * t) - cx, (z1 + dz * t) - cz) <= r;
}

function segmentIntersectsLocalBox(x1, z1, x2, z2, minX, maxX, minZ, maxZ) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dz = z2 - z1;
  const checks = [[-dx, x1 - minX], [dx, maxX - x1], [-dz, z1 - minZ], [dz, maxZ - z1]];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-7) { if (q < 0) return false; }
    else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1;
}

function hasBotLineOfSight(ax, az, bx, bz) {
  if (segmentIntersectsCircle(ax, az, bx, bz, 0, 0, TREE_TRUNK_BASE_RADIUS + 0.08)) return false;
  const half = BUNKER_HALF_SIZE, halfT = WALL_THICKNESS * 0.5;
  for (const b of bunkers) {
    const rotY = b.rotY ?? yawFacingCenter(b.x, b.z);
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const dx1 = ax - b.x, dz1 = az - b.z, dx2 = bx - b.x, dz2 = bz - b.z;
    const lx1 = dx1 * c - dz1 * s, lz1 = dx1 * s + dz1 * c, lx2 = dx2 * c - dz2 * s, lz2 = dx2 * s + dz2 * c;
    if (
      segmentIntersectsLocalBox(lx1, lz1, lx2, lz2, -(half + halfT), half + halfT, -(half + halfT), -half + halfT) ||
      segmentIntersectsLocalBox(lx1, lz1, lx2, lz2, -(half + halfT), -half + halfT, -(half + halfT), half + halfT) ||
      segmentIntersectsLocalBox(lx1, lz1, lx2, lz2, half - halfT, half + halfT, -(half + halfT), half + halfT)
    ) return false;
  }
  return true;
}

function isEntityInBotFov(bot, targetX, targetZ, diff, isCurrentTarget = false) {
  const dx = targetX - bot.x, dz = targetZ - bot.z;
  if (Math.hypot(dx, dz) < 5.5) return true;
  let delta = Math.atan2(-dx, -dz) - bot.yaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) <= (diff.fovRad * 0.5) * (isCurrentTarget ? 1.35 : 1.08);
}

function findNearestTacticalCover(bot, threatX, threatZ, meta, now) {
  let bestSpot = null, bestScore = -Infinity;
  const personality = meta.personality || BOT_PERSONALITIES[1];
  for (const b of bunkers) {
    const awayX = b.x - threatX, awayZ = b.z - threatZ, len = Math.hypot(awayX, awayZ) || 1;
    const coverX = Math.max(-MOVE_LIMIT + 0.8, Math.min(MOVE_LIMIT - 0.8, b.x + (awayX / len) * 2.35));
    const coverZ = Math.max(-MOVE_LIMIT + 0.8, Math.min(MOVE_LIMIT - 0.8, b.z + (awayZ / len) * 2.35));
    if (!isValidRespawnSpot(coverX, coverZ, bot)) continue;
    const penalty = getDamagePenaltyAt(meta, coverX, coverZ, now, 3.0);
    const hiddenBonus = !hasBotLineOfSight(threatX, threatZ, coverX, coverZ) ? 18 : 0;
    const score = (hiddenBonus * personality.coverAffinity) - Math.hypot(coverX - bot.x, coverZ - bot.z) - penalty;
    if (score > bestScore) { bestScore = score; bestSpot = { x: coverX, z: coverZ }; }
  }
  const tLen = Math.hypot(threatX, threatZ) || 1;
  const treeCoverX = (-threatX / tLen) * 1.7, treeCoverZ = (-threatZ / tLen) * 1.7;
  if (isValidRespawnSpot(treeCoverX, treeCoverZ, bot)) {
    const penalty = getDamagePenaltyAt(meta, treeCoverX, treeCoverZ, now, 2.5);
    const score = 14 * personality.coverAffinity - Math.hypot(treeCoverX - bot.x, treeCoverZ - bot.z) - penalty;
    if (score > bestScore) bestSpot = { x: treeCoverX, z: treeCoverZ };
  }
  return bestSpot;
}

function getNearbyTeammateCrowdPenalty(bot, x, z, diff) {
  let pen = 0;
  for (const [otherBotId, otherMeta] of botRegistry.entries()) {
    if (otherBotId === bot.id) continue;
    const mate = players.get(otherBotId);
    if (!mate || !mate.alive) continue;
    const dMate = Math.hypot(x - mate.x, z - mate.z);
    if (dMate < 2.6) pen += (2.6 - dMate) * 5.5 * diff.teamCoord;
    if (otherMeta.moveGoalX !== undefined && Math.hypot(x - otherMeta.moveGoalX, z - otherMeta.moveGoalZ) < 2.4) {
      pen += 4.5 * diff.teamCoord;
    }
  }
  return pen;
}

function selectTacticalDestination(bot, meta, diff, personality, target, dist, mode, now) {
  const candidates = [];
  const tx = target.x, tz = target.z;
  const toBotX = bot.x - tx, toBotZ = bot.z - tz;
  const baseAngle = Math.atan2(toBotZ, toBotX);
  const w = WEAPONS[bot.activeWeapon];
  const optRange = w && w.id === 'shotgun'
    ? 5.6
    : (w && w.kind === 'ball'
        ? Math.min(8.2, diff.preferredRange * 0.88)
        : (w && w.id === 'bow' ? 13.5 : diff.preferredRange));

  const offsets = mode === 'flank'
    ? [meta.strafeDir * 1.1, meta.strafeDir * 1.65, -meta.strafeDir * 1.15]
    : (mode === 'peek'
        ? [meta.strafeDir * 0.48, -meta.strafeDir * 0.48, 0]
        : [0, meta.strafeDir * 0.55, -meta.strafeDir * 0.55]);

  for (const angOff of offsets) {
    const ang = baseAngle + angOff;
    const r = mode === 'disengage' ? Math.min(MOVE_LIMIT - 1.2, dist + 5.8) : optRange;
    const cx = Math.max(-MOVE_LIMIT + 0.8, Math.min(MOVE_LIMIT - 0.8, tx + Math.cos(ang) * r));
    const cz = Math.max(-MOVE_LIMIT + 0.8, Math.min(MOVE_LIMIT - 0.8, tz + Math.sin(ang) * r));
    if (!isValidRespawnSpot(cx, cz, bot)) continue;
    const los = hasBotLineOfSight(tx, tz, cx, cz);
    const dmgPen = getDamagePenaltyAt(meta, cx, cz, now, 3.2);
    const matePen = getNearbyTeammateCrowdPenalty(bot, cx, cz, diff);
    const distFromBot = Math.hypot(cx - bot.x, cz - bot.z);
    let score = -distFromBot * 0.6 - dmgPen - matePen;
    if (mode === 'disengage') score += los ? -24 : 18;
    else if (mode === 'peek') score += los ? 13 : -4;
    else score += los ? 10 : -1;
    candidates.push({ x: cx, z: cz, score });
  }

  if (mode === 'cover_reload' || mode === 'disengage') {
    const cover = findNearestTacticalCover(bot, tx, tz, meta, now);
    if (cover) {
      const los = hasBotLineOfSight(tx, tz, cover.x, cover.z);
      const dmgPen = getDamagePenaltyAt(meta, cover.x, cover.z, now, 3.0);
      const matePen = getNearbyTeammateCrowdPenalty(bot, cover.x, cover.z, diff);
      const score = -Math.hypot(cover.x - bot.x, cover.z - bot.z) * 0.55 - dmgPen - matePen + (los ? -26 : 24);
      candidates.push({ x: cover.x, z: cover.z, score });
    }
  }

  if (candidates.length === 0) {
    return { x: tx, z: tz };
  }
  candidates.sort((a, b) => b.score - a.score);
  if (diff.level <= 2 && candidates.length > 1 && Math.random() < diff.humanErrorRate * 0.45) {
    return { x: candidates[1].x, z: candidates[1].z };
  }
  return { x: candidates[0].x, z: candidates[0].z };
}

function evaluateTargetCandidates(bot, meta, diff, personality, now) {
  let bestTarget = null, bestScore = -Infinity, bestDist = Infinity;
  let teammatesEngagingCurrent = 0;
  for (const [otherBotId, otherMeta] of botRegistry.entries()) {
    if (otherBotId !== bot.id && otherMeta.targetId === meta.targetId) teammatesEngagingCurrent++;
  }

  for (const candidate of players.values()) {
    if (candidate.id === bot.id || !candidate.alive) continue;
    const dist = Math.hypot(candidate.x - bot.x, candidate.z - bot.z);
    if (dist > diff.sightRange) continue;
    const isCurrent = candidate.id === meta.targetId;
    if (!isEntityInBotFov(bot, candidate.x, candidate.z, diff, isCurrent)) continue;
    if (!hasBotLineOfSight(bot.x, bot.z, candidate.x, candidate.z)) continue;

    let threat = 2.5;
    if (candidate.activeWeapon === 'rpg') threat = 8.5;
    else if (candidate.activeWeapon === 'shotgun') threat = dist < 9.5 ? 7.5 : 3.5;
    else if (candidate.activeWeapon === 'm4') threat = 5.5;

    const rangeFit = 13 - Math.abs(dist - diff.preferredRange) * 0.5;
    const lowHpBonus = (100 - candidate.hp) * (0.14 + diff.targetSwitchSkill * 0.2);
    const hpAdvantage = bot.hp > candidate.hp + 20 ? 4.5 : 0;
    const stickiness = isCurrent && now < meta.targetLockedUntil ? (10.5 * (1 - diff.targetSwitchSkill * 0.3)) : 0;
    const overlapPen = (!isCurrent && teammatesEngagingCurrent >= 1 && diff.level >= 4) ? 4.5 * diff.teamCoord : 0;
    const noise = (Math.random() - 0.5) * (diff.mistakeChance * 10);

    const score = rangeFit + threat + lowHpBonus + hpAdvantage + stickiness - overlapPen - dist * 0.42 + noise;
    if (score > bestScore) { bestScore = score; bestTarget = candidate; bestDist = dist; }
  }
  return { bestTarget, bestDist };
}

function evaluateSmartCollectibles(bot, meta, diff, personality, hasEnemy, activeDist) {
  const ballCount = getBotBallInventoryCount(bot);
  const gunAmmo = getBotGunAmmoCount(bot);
  const hasGun = ['m4', 'shotgun', 'bow', 'pistol', 'rpg'].some((id) => bot.ownedWeapons[id]);
  const totalAmmo = ballCount + gunAmmo;
  const outOfAmmo = totalAmmo <= 0;

  // Smart satiation threshold: if bot has plenty of balls (e.g. >= 5) and a working gun, don't obsess over distant balls
  const ballNeedWeight = outOfAmmo
    ? 42
    : (ballCount < 3
        ? (hasGun ? 22 : 34)
        : (ballCount < 5 ? (hasGun ? 10 : 20) : 2));

  const targetGunId = getDesiredBotGunTarget(bot, personality);
  const targetGunPrice = targetGunId ? WEAPONS[targetGunId].price : 40;
  const coinsNeeded = Math.max(0, targetGunPrice - bot.coins);
  const coinNeedWeight = (coinsNeeded > 0 ? 18 + Math.min(14, (bot.coins / Math.max(1, targetGunPrice)) * 14) : 11) * (personality.greedBias || 1.15);

  const scanRange = diff.pickupScanRange || 34;
  let best = null;
  let bestScore = -Infinity;

  // 1. Ground Balls (High priority when low/empty; works even around corners via A* pathfinding!)
  if (ballNeedWeight > 3) {
    for (const gb of groundBalls.values()) {
      const d = Math.hypot(gb.x - bot.x, gb.z - bot.z);
      if (d > scanRange) continue;
      // Avoid picking balls right in the face of an active close enemy unless completely out of ammo
      if (hasEnemy && !outOfAmmo && d > 6.5) continue;
      const los = hasBotLineOfSight(bot.x, bot.z, gb.x, gb.z);
      const typeBonus = gb.weaponId === 'bomb' ? 7 : (gb.weaponId === 'heavy_ball' ? 4 : 1.5);
      const sc = ballNeedWeight + typeBonus - d * (los ? 0.65 : 0.9);
      if (sc > bestScore) {
        bestScore = sc;
        best = { kind: 'ball', id: gb.id, x: gb.x, z: gb.z, dist: d, score: sc };
      }
    }
  }

  // 2. Money Drops & Random Coins (Active economic collection)
  for (const drop of moneyDrops.values()) {
    const d = Math.hypot(drop.x - bot.x, drop.z - bot.z);
    if (d > scanRange) continue;
    if (hasEnemy && activeDist < 12 && d > 5.0) continue;
    const los = hasBotLineOfSight(bot.x, bot.z, drop.x, drop.z);
    const sc = coinNeedWeight + drop.amount * 1.45 - d * (los ? 0.6 : 0.85);
    if (sc > bestScore) {
      bestScore = sc;
      best = { kind: 'coin', id: drop.id, x: drop.x, z: drop.z, dist: d, score: sc };
    }
  }

  for (const drop of randomCoinDrops.values()) {
    const d = Math.hypot(drop.x - bot.x, drop.z - bot.z);
    if (d > scanRange) continue;
    if (hasEnemy && activeDist < 12 && d > 5.0) continue;
    const los = hasBotLineOfSight(bot.x, bot.z, drop.x, drop.z);
    const sc = coinNeedWeight * 0.92 + drop.amount * 1.35 - d * (los ? 0.6 : 0.85);
    if (sc > bestScore) {
      bestScore = sc;
      best = { kind: 'coin', id: drop.id, x: drop.x, z: drop.z, dist: d, score: sc };
    }
  }

  // 3. Health Apples when injured
  if (bot.hp < 82) {
    for (const apple of appleDrops.values()) {
      const d = Math.hypot(apple.x - bot.x, apple.z - bot.z);
      if (d > 26) continue;
      if (hasEnemy && activeDist < 9 && d > 4.5) continue;
      const los = hasBotLineOfSight(bot.x, bot.z, apple.x, apple.z);
      const sc = (100 - bot.hp) * 0.45 - d * (los ? 0.65 : 0.9);
      if (sc > bestScore) {
        bestScore = sc;
        best = { kind: 'apple', id: apple.id, x: apple.x, z: apple.z, dist: d, score: sc };
      }
    }
  }

  return best;
}

function resolveBotBunkerAndPlayerCollisions(bot, prevX, prevZ, nextX, nextZ) {
  let x = nextX, z = nextZ;
  const hit = detectWallCollision(x, 0.5, z, PLAYER_RADIUS);
  if (hit) {
    x = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x + hit.pushX));
    z = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z + hit.pushZ));
  }
  const minSep = PLAYER_RADIUS * 2.08;
  for (const other of players.values()) {
    if (other.id === bot.id || !other.alive) continue;
    const dx = x - other.x, dz = z - other.z, dist = Math.hypot(dx, dz);
    if (dist > 0.0001 && dist < minSep) {
      const push = (minSep - dist) * 0.5;
      x = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x + (dx / dist) * push));
      z = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z + (dz / dist) * push));
    }
  }
  return { x, z };
}

function maybeToggleLightsByBot(bot, meta, diff, bestTarget, bestDist, now) {
  if (diff.lightSkill < 0.15) return;
  if (now < meta.nextLightToggleAt || now < globalBotLightToggleAt) return;
  const personality = meta.personality || BOT_PERSONALITIES[1];
  const triggerProb = diff.lightSkill * personality.lightControlBias * 0.35;
  if (Math.random() > triggerProb) return;

  let desiredLights = lightsOn;
  if (bestTarget && bestDist < 17) {
    const hasLongGun = bot.ownedWeapons.bow || bot.ownedWeapons.m4;
    if (lightsOn && (bot.hp < 45 || personality.id === 'flanker' || hasLongGun)) {
      desiredLights = false;
    } else if (!lightsOn && bot.hp > 70 && bestDist < 8.5 && personality.id === 'rusher') {
      desiredLights = true;
    }
  } else if (!lightsOn && meta.targetId === null && Math.random() < 0.5) {
    desiredLights = true;
  }

  if (desiredLights !== lightsOn) {
    lightsOn = desiredLights;
    globalBotLightToggleAt = now + Math.max(4500, 12000 - diff.level * 900);
    meta.nextLightToggleAt = now + 11000 + Math.random() * 9000;
    io.emit('lightsState', lightsOn);
  }
}

function computeBotBallisticPrediction(bot, target, w, diff, chargeRatio) {
  const vel = playerVelocityTracker.get(target.id) || { vx: 0, vz: 0, ax: 0, az: 0 };
  const pattern = enemyPatternTracker.get(target.id);
  const targetSpeed = Math.hypot(vel.vx, vel.vz);
  const isStationary = targetSpeed < 0.85;

  const projSpeed = Math.max(9, (w.chargeable && w.maxSpeed)
    ? (w.speed + (w.maxSpeed - w.speed) * chargeRatio)
    : (w.speed || 25));

  const jukeFactor = pattern ? Math.min(0.4, pattern.dirChangeRate * 0.12) : 0;
  const leadAuthority = isStationary
    ? 0.18
    : Math.max(0.28, diff.leadFactor * (1 - jukeFactor * (1 - diff.tacticAdapt * 0.65)));

  // 3-iteration ballistic intercept solver (accounts for flight distance + velocity + subtle acceleration)
  let predX = target.x;
  let predZ = target.z;
  let flightTime = Math.hypot(predX - bot.x, predZ - bot.z) / projSpeed;

  for (let iter = 0; iter < 3; iter++) {
    const tLead = Math.min(1.65, flightTime) * leadAuthority;
    const accelWeight = (diff.level >= 4 && !isStationary) ? 0.25 * diff.tacticAdapt : 0;
    const rawX = target.x + vel.vx * tLead + 0.5 * (vel.ax || 0) * tLead * tLead * accelWeight;
    const rawZ = target.z + vel.vz * tLead + 0.5 * (vel.az || 0) * tLead * tLead * accelWeight;
    predX = Math.max(-MOVE_LIMIT + 0.4, Math.min(MOVE_LIMIT - 0.4, rawX));
    predZ = Math.max(-MOVE_LIMIT + 0.4, Math.min(MOVE_LIMIT - 0.4, rawZ));
    flightTime = Math.hypot(predX - bot.x, predZ - bot.z) / projSpeed;
  }

  // Scaled human-like inaccuracy by difficulty level (level 7 is near-pinpoint)
  const errScale = isStationary ? 0.12 : (0.28 + (targetSpeed / 9.5) * 0.36);
  const errRadius = Math.max(0.02, (1 - diff.level / 7.5) * errScale * 0.85);
  const aimX = predX + (Math.random() - 0.5) * errRadius;
  const aimZ = predZ + (Math.random() - 0.5) * errRadius;
  const aimDx = aimX - bot.x;
  const aimDz = aimZ - bot.z;
  const horizDist = Math.max(0.25, Math.hypot(aimDx, aimDz));

  const targetCenterY = 1.02 * (1 - (target.crouchRatio || 0) * 0.42);
  const gravity = w.gravity || 2.5;
  // Exact kinematic pitch compensation for gravity drop over flightTime
  const dropCompensation = 0.5 * gravity * flightTime * flightTime;
  const desiredPitch = Math.max(-0.55, Math.min(0.68, Math.atan2((targetCenterY - bot.eyeHeight) + dropCompensation, horizDist)));
  const desiredYaw = Math.atan2(-aimDx, -aimDz);

  return { desiredYaw, desiredPitch, flightTime, horizDist, targetSpeed, isStationary };
}

function executeBotAttack(bot, meta, diff, now) {
  if (meta.buyingUntil > now || meta.pickingUntil > now) return;
  let w = WEAPONS[bot.activeWeapon];
  if (!w || getActiveWeaponCount(bot) <= 0) {
    const switched = selectBestAvailableBotWeapon(bot);
    w = switched ? WEAPONS[switched] : null;
  }
  if (!w || bot.reloadingUntil > now) return;
  if (now - bot.lastShotAt < w.cooldownMs * diff.fireRateScale) return;

  if (w.kind === 'ball' || w.kind === 'bomb') {
    const count = bot.ballCounts[w.id] || 0;
    if (count <= 0) { bot.ownedWeapons[w.id] = false; selectBestAvailableBotWeapon(bot); return; }
    bot.ballCounts[w.id] = count - 1;
    if (bot.ballCounts[w.id] <= 0) bot.ownedWeapons[w.id] = false;
  } else if (w.kind === 'gun') {
    const st = bot.ammoState[w.id];
    if (!st || st.mag <= 0) {
      if (!startReloadIfPossible(bot, now)) selectBestAvailableBotWeapon(bot);
      return;
    }
    st.mag -= 1;
    if (st.mag === 0 && st.reserve > 0) startReloadIfPossible(bot, now);
  }

  bot.lastShotAt = now;
  bot.pendingThrow = true;
  if (meta.burstRemaining > 0) meta.burstRemaining -= 1;

  const crouchBonus = bot.crouchRatio * 0.24;
  const tgt = meta.targetId ? players.get(meta.targetId) : null;
  const tgtVel = tgt ? (playerVelocityTracker.get(tgt.id) || { vx: 0, vz: 0 }) : { vx: 0, vz: 0 };
  const tgtSpeed = Math.hypot(tgtVel.vx, tgtVel.vz);
  const precisionMult = tgtSpeed < 1.0 ? (0.52 - diff.level * 0.03) : (0.95 + Math.min(0.3, tgtSpeed * 0.04) * (1 - diff.level * 0.07));
  const effectiveSpread = Math.max(0.012, diff.aimSpreadRad * precisionMult * (1 - crouchBonus) * (bot.isMoving ? 1.12 : 0.82));
  const chargeRatio = w.chargeable ? Math.min(1, 0.55 + (diff.level / 7) * 0.45) : 0;
  const speed = w.chargeable && w.maxSpeed ? w.speed + (w.maxSpeed - w.speed) * chargeRatio : w.speed;
  const effectiveDamage = (w.id === 'bow' && w.maxDamage) ? Math.round(w.damage + (w.maxDamage - w.damage) * chargeRatio) : w.damage;

  const shotYaw = bot.yaw + (Math.random() - 0.5) * 2 * effectiveSpread;
  const shotPitch = Math.max(-0.55, Math.min(0.68, meta.desiredPitch + (Math.random() - 0.5) * 1.15 * effectiveSpread));
  const dirX = -Math.sin(shotYaw) * Math.cos(shotPitch), dirY = Math.sin(shotPitch), dirZ = -Math.cos(shotYaw) * Math.cos(shotPitch);
  const wallLimit = ROOM_HALF_SPAN - ROOM_WALL_THICK * 0.5 - (w.radius || 0.2) - 0.05;
  const startX = Math.max(-wallLimit, Math.min(wallLimit, bot.x + dirX * 0.52));
  const startZ = Math.max(-wallLimit, Math.min(wallLimit, bot.z + dirZ * 0.52));
  const startY = Math.max(w.radius || 0.2, Math.min(CEILING_HEIGHT - (w.radius || 0.2) - 0.05, bot.eyeHeight - 0.1));
  const projId = `p_${projSeq++}`;
  projectiles.set(projId, {
    id: projId, ownerId: bot.id, weaponId: w.id, kind: w.kind, damage: effectiveDamage,
    toleranceRadius: w.toleranceRadius || 0, hitRadius: w.hitRadius || 0.44, radius: w.radius || 0.2,
    gravity: w.gravity, restitution: w.restitution || 0.74, rollingFriction: w.rollingFriction || 2.0,
    fuseAt: w.kind === 'bomb' ? now + (w.fuseMs || 1400) : 0, bounces: 0, startX, startY, startZ,
    x: startX, y: startY, z: startZ, vx: dirX * speed, vy: dirY * speed, vz: dirZ * speed,
    rotX: 0, rotY: 0, rotZ: 0, omegaX: (Math.random() - 0.5) * 8, omegaY: (Math.random() - 0.5) * 6,
    omegaZ: (Math.random() - 0.5) * 8, createdAt: now, hitPlayers: new Set()
  });
  io.emit('playerThrow', { playerId: bot.id, weaponId: w.id });
  notifyBotsOfSound(bot.id, startX, startZ, w.kind === 'gun' ? 24 : 13, now);
}

function updateBotNavigationPath(bot, meta, diff, now) {
  const goalChanged = meta.pathGoalX === null
    || Math.hypot(meta.moveGoalX - meta.pathGoalX, meta.moveGoalZ - meta.pathGoalZ) > 1.8;
  const stale = now - meta.pathComputedAt > (950 - diff.level * 65);
  if (!goalChanged && !stale && meta.pathWaypoints.length > 0) return;

  meta.pathGoalX = meta.moveGoalX;
  meta.pathGoalZ = meta.moveGoalZ;
  meta.pathComputedAt = now;

  if (diff.pathQuality >= 0.45 && hasBotLineOfSight(bot.x, bot.z, meta.moveGoalX, meta.moveGoalZ)) {
    meta.pathWaypoints = [{ x: meta.moveGoalX, z: meta.moveGoalZ }];
    return;
  }
  const nodesBudget = diff.level <= 2 ? Math.round(diff.pathNodesMax * 0.7) : diff.pathNodesMax;
  meta.pathWaypoints = findNavPathAStar(bot.x, bot.z, meta.moveGoalX, meta.moveGoalZ, nodesBudget, now);
}

function stepSmartBots(now, dt) {
  for (const p of players.values()) {
    if (!p.alive) { playerVelocityTracker.delete(p.id); continue; }
    const prev = playerVelocityTracker.get(p.id);
    if (prev) {
      const elapsed = Math.max(0.01, (now - prev.t) / 1000);
      const rawVx = Math.max(-12, Math.min(12, (p.x - prev.x) / elapsed));
      const rawVz = Math.max(-12, Math.min(12, (p.z - prev.z) / elapsed));
      const nextVx = prev.vx * 0.5 + rawVx * 0.5;
      const nextVz = prev.vz * 0.5 + rawVz * 0.5;
      prev.ax = Math.max(-18, Math.min(18, (nextVx - prev.vx) / elapsed)) * 0.35 + (prev.ax || 0) * 0.65;
      prev.az = Math.max(-18, Math.min(18, (nextVz - prev.vz) / elapsed)) * 0.35 + (prev.az || 0) * 0.65;
      prev.vx = nextVx;
      prev.vz = nextVz;
      prev.x = p.x; prev.z = p.z; prev.t = now;
    } else {
      playerVelocityTracker.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, ax: 0, az: 0, t: now });
    }
    updateObservableEnemyPattern(p, now);
  }
  if (botRegistry.size === 0) return;

  for (const [botId, meta] of botRegistry.entries()) {
    const bot = players.get(botId);
    if (!bot) { botRegistry.delete(botId); continue; }
    const personality = meta.personality || BOT_PERSONALITIES[1];

    if (bot.alive && !meta.wasAlive) {
      selectBestAvailableBotWeapon(bot);
      meta.targetId = null; meta.lastSeenPos = null; meta.heardPos = null; meta.stuckTime = 0;
      meta.buyingUntil = 0; meta.pickingUntil = 0; meta.pickingBallId = null; meta.lastKnownHp = bot.hp;
      meta.targetCrouch = 0; meta.crouchHoldUntil = 0; meta.burstRemaining = 0; meta.disengageUntil = 0;
      meta.pathWaypoints = []; meta.pathGoalX = null;
      if (meta.activeTactic === 'push') meta.tacticStats.push -= 1;
      else if (meta.activeTactic === 'flank') meta.tacticStats.flank -= 1;
    }
    meta.wasAlive = bot.alive;
    if (!bot.alive) { bot.isMoving = false; bot.isSprinting = false; meta.velX = 0; meta.velZ = 0; continue; }

    const diff = BOT_DIFFICULTIES[meta.difficulty] || BOT_DIFFICULTIES[3];

    // Complete ground ball pickup
    if (meta.pickingBallId && meta.pickingUntil > 0 && now >= meta.pickingUntil) {
      const gb = groundBalls.get(meta.pickingBallId);
      meta.pickingBallId = null; meta.pickingUntil = 0;
      if (gb && Math.hypot(gb.x - bot.x, gb.z - bot.z) <= PICKUP_MAX_DIST && hasBotLineOfSight(bot.x, bot.z, gb.x, gb.z)) {
        groundBalls.delete(gb.id);
        bot.ballCounts[gb.weaponId] = (bot.ballCounts[gb.weaponId] || 0) + 1;
        bot.ownedWeapons[gb.weaponId] = true;
        if (!bot.activeWeapon || getActiveWeaponCount(bot) <= 0) bot.activeWeapon = gb.weaponId;
      }
    }

    // Complete shop transaction
    if (meta.buyingUntil > 0 && now >= meta.buyingUntil) {
      meta.buyingUntil = 0; meta.nextShopAllowedAt = now + 3800;
      if (isNearShop(bot)) { executeLegitimateBotShopPurchase(bot, diff, personality); selectBestAvailableBotWeapon(bot); }
    }

    // Reactive damage handling (aggressive counter-response, minimal cowardly retreat)
    if (bot.hp < meta.lastKnownHp) {
      const dmgTaken = meta.lastKnownHp - bot.hp;
      recordDamageZone(meta, bot.x, bot.z, now);
      meta.pausedUntil = 0; meta.buyingUntil = 0; meta.pickingUntil = 0; meta.pickingBallId = null;
      meta.nextThinkAt = Math.min(meta.nextThinkAt, now + Math.round(diff.reactionMs * 0.35));
      const criticalHp = bot.hp <= diff.retreatHp;
      if (criticalHp && diff.disengageSkill > 0.1 && Math.random() < (0.35 + diff.disengageSkill * 0.35) * personality.disengageBias) {
        meta.disengageUntil = Math.max(meta.disengageUntil, now + 750 + Math.random() * 550);
      } else if (dmgTaken >= 65 && bot.hp < diff.coverSeekHp && Math.random() < diff.disengageSkill * personality.disengageBias * 0.35) {
        meta.disengageUntil = Math.max(meta.disengageUntil, now + 550 + Math.random() * 450);
      }
      if (diff.crouchSkill > 0.35 && now >= meta.crouchHoldUntil) {
        meta.targetCrouch = bot.hp < 35 ? 0.85 : 0.45;
        meta.crouchHoldUntil = now + 650 + Math.random() * 650;
      }
    }
    meta.lastKnownHp = bot.hp;

    if (now >= meta.nextThinkAt) {
      meta.nextThinkAt = now + diff.thinkIntervalMs + Math.random() * 40;
      meta.scanSweepPhase = (meta.scanSweepPhase || 0) + 0.55;

      const { bestTarget, bestDist } = evaluateTargetCandidates(bot, meta, diff, personality, now);
      if (bestTarget) {
        if (meta.targetId === bestTarget.id && Math.random() < diff.mistakeChance * 0.04) {
          meta.targetId = null;
        } else {
          if (meta.targetId !== bestTarget.id) {
            meta.targetId = bestTarget.id;
            meta.targetAcquiredAt = now;
            meta.targetLockedUntil = now + 1300;
          }
          const prevVel = playerVelocityTracker.get(bestTarget.id) || { vx: 0, vz: 0 };
          meta.lastSeenPos = { x: bestTarget.x, z: bestTarget.z };
          meta.lastSeenVel = { vx: prevVel.vx, vz: prevVel.vz };
          meta.lastSeenAt = now;
          meta.lastEngagementAt = now;
          meta.heardPos = null;
          recordTrafficSample(meta, bestTarget.x, bestTarget.z, now, 2.2);
        }
      } else if (meta.lastSeenPos && now - meta.lastSeenAt > diff.memoryMs) {
        meta.targetId = null; meta.lastSeenPos = null;
      }

      const activeTarget = meta.targetId ? players.get(meta.targetId) : null;
      const activeTargetAlive = Boolean(activeTarget && activeTarget.alive);
      const activeDist = activeTargetAlive ? Math.hypot(activeTarget.x - bot.x, activeTarget.z - bot.z) : bestDist;

      maybeToggleLightsByBot(bot, meta, diff, activeTargetAlive ? activeTarget : null, activeDist, now);

      if (now >= meta.nextStrafeFlipAt) {
        meta.strafeDir = Math.random() < 0.5 ? -1 : 1;
        meta.nextStrafeFlipAt = now + 750 + Math.random() * 1200;
      }

      let dodgeVecX = 0, dodgeVecZ = 0;
      if (diff.dodgeSkill > 0.12) {
        for (const proj of projectiles.values()) {
          if (proj.ownerId === bot.id) continue;
          const dx = bot.x - proj.x, dz = bot.z - proj.z, d = Math.hypot(dx, dz);
          if (d < 8.2) {
            const pSpeed = Math.hypot(proj.vx, proj.vz);
            if (pSpeed > 1 && (dx * proj.vx + dz * proj.vz) / (d * pSpeed) > 0.72 && Math.random() < diff.dodgeSkill) {
              dodgeVecX += (-proj.vz / pSpeed) * meta.strafeDir * 3.8;
              dodgeVecZ += (proj.vx / pSpeed) * meta.strafeDir * 3.8;
            }
          }
        }
      }

      selectBestAvailableBotWeapon(bot, activeTargetAlive ? activeDist : null);
      const totalUsableAmmo = getBotTotalUsableAmmo(bot);
      const outOfAmmo = totalUsableAmmo <= 0;
      const lowStamina = bot.isExhausted || bot.stamina < 22;
      const isReloading = bot.reloadingUntil > now;
      const lowHp = bot.hp <= diff.coverSeekHp * personality.caution;

      const ownedGuns = ['rpg', 'shotgun', 'm4', 'bow', 'pistol'].filter((id) => bot.ownedWeapons[id]);
      const hasAnyGun = ownedGuns.length > 0;
      const targetGunId = getDesiredBotGunTarget(bot, personality);
      const canBuyTargetGun = Boolean(targetGunId && !bot.ownedWeapons[targetGunId] && bot.coins >= WEAPONS[targetGunId].price);
      const canBuyAmmoForOwnedGun = ownedGuns.some((id) => {
        const w = WEAPONS[id];
        const st = bot.ammoState[id];
        return st && (st.mag + st.reserve) <= Math.max(4, Math.floor(w.magSize * 0.5)) && bot.coins >= w.packPrice;
      });
      const canEmergencyShopBall = !hasAnyGun && outOfAmmo && groundBalls.size === 0 && bot.coins >= WEAPONS.std_ball.price;
      const wantsToShop = !activeTargetAlive && now >= meta.nextShopAllowedAt && (
        canBuyTargetGun || canBuyAmmoForOwnedGun || canEmergencyShopBall
      );

      const bestCollectible = (Math.random() < diff.pickupAwareness)
        ? evaluateSmartCollectibles(bot, meta, diff, personality, activeTargetAlive, activeDist)
        : null;

      // Instant pickup trigger when within reach of a ground ball
      if (bestCollectible && bestCollectible.kind === 'ball' && bestCollectible.dist <= PICKUP_MAX_DIST - 0.12 && meta.pickingUntil <= now) {
        meta.pickingBallId = bestCollectible.id;
        meta.pickingUntil = now + Math.max(240, 520 - diff.level * 35);
      }

      let nextTactic = 'hunt';
      if (meta.buyingUntil > now || meta.pickingUntil > now) {
        nextTactic = meta.pickingUntil > now ? 'pickup' : 'shop';
        meta.moveGoalX = bot.x; meta.moveGoalZ = bot.z;
        meta.wantsSprint = false; meta.targetCrouch = 0;
      } else if (wantsToShop && isNearShop(bot) && !activeTargetAlive) {
        nextTactic = 'shop';
        meta.buyingUntil = now + Math.max(950, 2100 - diff.level * 150);
        meta.moveGoalX = bot.x; meta.moveGoalZ = bot.z;
        meta.wantsSprint = false; meta.targetCrouch = 0;
      } else if (outOfAmmo && bestCollectible && bestCollectible.kind === 'ball') {
        // Priority #1 when out of ammo: grab ground ball immediately instead of buying
        nextTactic = 'pickup';
        meta.moveGoalX = bestCollectible.x; meta.moveGoalZ = bestCollectible.z;
        meta.wantsSprint = !lowStamina && bot.stamina > 26;
        meta.targetCrouch = 0;
      } else if (activeTargetAlive && !outOfAmmo) {
        const canEmergencySprint = !lowStamina && bot.stamina > 24;
        const enemyWeak = activeTarget.hp <= 45;
        const shouldDisengage = (now < meta.disengageUntil && bot.hp <= diff.retreatHp && !enemyWeak);
        const shouldCoverReload = isReloading && bot.hp <= diff.coverSeekHp && activeDist < 12 && !enemyWeak;

        if (shouldDisengage) {
          nextTactic = 'retreat';
          meta.tacticStats.retreat += 1;
          const dest = selectTacticalDestination(bot, meta, diff, personality, activeTarget, activeDist, 'disengage', now);
          meta.moveGoalX = dest.x + dodgeVecX * 0.35;
          meta.moveGoalZ = dest.z + dodgeVecZ * 0.35;
          meta.wantsSprint = canEmergencySprint;
          meta.targetCrouch = !hasBotLineOfSight(activeTarget.x, activeTarget.z, bot.x, bot.z) ? 0.6 : 0.15;
        } else if (shouldCoverReload || (lowHp && !enemyWeak && diff.level >= 3 && Math.random() < 0.55)) {
          nextTactic = 'cover';
          meta.tacticStats.cover += 1;
          const dest = selectTacticalDestination(bot, meta, diff, personality, activeTarget, activeDist, 'cover_reload', now);
          meta.moveGoalX = dest.x + dodgeVecX * 0.3;
          meta.moveGoalZ = dest.z + dodgeVecZ * 0.3;
          meta.wantsSprint = canEmergencySprint && !isReloading;
          meta.targetCrouch = !hasBotLineOfSight(activeTarget.x, activeTarget.z, bot.x, bot.z) ? 0.55 : 0.2;
        } else {
          const repeatPenalty = meta.repeatedTacticCount >= 3 && diff.level >= 4 ? 0.65 : 1.0;
          const shouldFlank = diff.level >= 3 && activeDist > 6.5 && Math.random() < diff.tacticAdapt * personality.flankerBias * 0.52 * repeatPenalty;
          const mode = enemyWeak ? 'push' : (shouldFlank ? 'flank' : (activeDist > 13 && personality.id === 'marksman' ? 'peek' : 'push'));
          nextTactic = mode;
          if (mode === 'flank') meta.tacticStats.flank += 1;
          else meta.tacticStats.push += 1;
          const dest = selectTacticalDestination(bot, meta, diff, personality, activeTarget, activeDist, mode, now);
          meta.moveGoalX = dest.x + dodgeVecX * 0.25;
          meta.moveGoalZ = dest.z + dodgeVecZ * 0.25;
          meta.wantsSprint = !lowStamina && bot.stamina > 28 && (enemyWeak || activeDist > diff.preferredRange * 0.8 || personality.aggression > 1.4);
          if (now >= meta.crouchHoldUntil && Math.random() < diff.crouchSkill * 0.28) {
            meta.targetCrouch = activeDist > 13.5 ? 0.45 : 0.18;
            meta.crouchHoldUntil = now + 500 + Math.random() * 700;
          } else if (now >= meta.crouchHoldUntil) {
            meta.targetCrouch = 0;
          }
        }
      } else if (bestCollectible && bestCollectible.score > 4) {
        // Smart prioritization: collect high-value balls, coins, or healing apples
        nextTactic = 'pickup';
        meta.moveGoalX = bestCollectible.x; meta.moveGoalZ = bestCollectible.z;
        meta.wantsSprint = !lowStamina && bot.stamina > 34 && (bestCollectible.dist > 4.2 || bestCollectible.kind === 'ball');
        meta.targetCrouch = 0;
      } else if (wantsToShop && Math.random() < diff.shopSkill) {
        nextTactic = 'shop';
        meta.moveGoalX = SHOP_ZONE.x + (Math.random() - 0.5) * 1.8;
        meta.moveGoalZ = SHOP_ZONE.z + (Math.random() - 0.5) * 1.8;
        meta.wantsSprint = !lowStamina && bot.stamina > 36;
        meta.targetCrouch = 0;
      } else if (meta.lastSeenPos && now - meta.lastSeenAt <= diff.memoryMs && !outOfAmmo) {
        // Active pursuit of last known enemy position + predicted escape route
        nextTactic = 'search';
        const pattern = enemyPatternTracker.get(meta.targetId);
        const ageSec = Math.min(1.6, (now - meta.lastSeenAt) / 1000);
        let searchX = meta.lastSeenPos.x + meta.lastSeenVel.vx * ageSec * 0.55;
        let searchZ = meta.lastSeenPos.z + meta.lastSeenVel.vz * ageSec * 0.55;
        if (diff.level >= 4 && pattern && pattern.predictedEscapePos && now - pattern.predictedEscapePos.at < 4000) {
          searchX = searchX * 0.45 + pattern.predictedEscapePos.x * 0.55;
          searchZ = searchZ * 0.45 + pattern.predictedEscapePos.z * 0.55;
        }
        meta.moveGoalX = searchX;
        meta.moveGoalZ = searchZ;
        meta.wantsSprint = !lowStamina && bot.stamina > 38;
        meta.targetCrouch = 0;
      } else if (meta.heardPos && now - meta.heardAt <= 3200 && !outOfAmmo) {
        nextTactic = 'investigate';
        meta.moveGoalX = meta.heardPos.x; meta.moveGoalZ = meta.heardPos.z;
        meta.wantsSprint = !lowStamina && bot.stamina > 42;
        meta.targetCrouch = 0;
      } else {
        // Active Hunter Sweep: never idle aimlessly—continuously sweep the arena for enemies, ground balls, and coins
        nextTactic = 'hunt';
        const reachedGoal = Math.hypot(meta.moveGoalX - bot.x, meta.moveGoalZ - bot.z) < 1.85;
        if (reachedGoal || meta.stuckTime > 0.6) {
          let chosen = null;

          // 1. If any ground ball exists anywhere on the map and bot has < 5 balls, head toward it
          if (groundBalls.size > 0 && getBotBallInventoryCount(bot) < 5) {
            let nearestGb = null, nearestGbDist = Infinity;
            for (const gb of groundBalls.values()) {
              const d = Math.hypot(gb.x - bot.x, gb.z - bot.z);
              if (d < nearestGbDist) { nearestGbDist = d; nearestGb = gb; }
            }
            if (nearestGb) chosen = { x: nearestGb.x, z: nearestGb.z };
          }

          // 2. Otherwise actively hunt toward enemy traffic hotspots or live players across the arena
          if (!chosen && diff.level >= 2) {
            let bestHuntScore = -Infinity;
            for (const candidate of players.values()) {
              if (candidate.id === bot.id || !candidate.alive) continue;
              const d = Math.hypot(candidate.x - bot.x, candidate.z - bot.z);
              // Higher difficulty levels sense distant combat movement faster
              const senseRadius = 24 + diff.level * 3.5;
              if (d <= senseRadius) {
                const sc = (100 - candidate.hp) * 0.25 - d * 0.45 + (diff.level * 1.5);
                if (sc > bestHuntScore) {
                  bestHuntScore = sc;
                  chosen = {
                    x: candidate.x + (Math.random() - 0.5) * Math.max(1.2, 6 - diff.level * 0.7),
                    z: candidate.z + (Math.random() - 0.5) * Math.max(1.2, 6 - diff.level * 0.7)
                  };
                }
              }
            }
          }

          // 3. Otherwise rotate systematically through MAP_SCAN_ZONES
          if (!chosen) {
            meta.scanZoneIdx = ((meta.scanZoneIdx || 0) + 1 + (Math.random() < 0.25 ? 1 : 0)) % MAP_SCAN_ZONES.length;
            const zone = MAP_SCAN_ZONES[meta.scanZoneIdx];
            chosen = {
              x: zone.x + (Math.random() - 0.5) * 2.2,
              z: zone.z + (Math.random() - 0.5) * 2.2
            };
          }

          meta.moveGoalX = chosen.x;
          meta.moveGoalZ = chosen.z;
          meta.stuckTime = 0;
        }
        meta.wantsSprint = !lowStamina && bot.stamina > 46;
        meta.targetCrouch = 0;
      }

      if (nextTactic === meta.lastTactic) meta.repeatedTacticCount++;
      else { meta.lastTactic = nextTactic; meta.repeatedTacticCount = 1; }
      meta.activeTactic = nextTactic;

      meta.moveGoalX = Math.max(-MOVE_LIMIT + 0.6, Math.min(MOVE_LIMIT - 0.6, meta.moveGoalX));
      meta.moveGoalZ = Math.max(-MOVE_LIMIT + 0.6, Math.min(MOVE_LIMIT - 0.6, meta.moveGoalZ));
      updateBotNavigationPath(bot, meta, diff, now);

      if (activeTargetAlive && !outOfAmmo && !isReloading && meta.activeTactic !== 'retreat' && meta.buyingUntil <= now && meta.pickingUntil <= now) {
        const w = WEAPONS[bot.activeWeapon] || WEAPONS.pistol;
        const chargeRatio = w.chargeable ? Math.min(1, 0.55 + (diff.level / 7) * 0.45) : 0;
        const pred = computeBotBallisticPrediction(bot, activeTarget, w, diff, chargeRatio);
        meta.desiredYaw = pred.desiredYaw;
        meta.desiredPitch = pred.desiredPitch;

        const effectiveReactionMs = pred.isStationary ? diff.reactionMs * 0.6 : diff.reactionMs;
        const maxEffectiveDist = w.id === 'shotgun' ? 18 : (w.kind === 'ball' ? 22 : 33);
        const yawAlignment = Math.abs(Math.atan2(Math.sin(meta.desiredYaw - bot.yaw), Math.cos(meta.desiredYaw - bot.yaw)));
        const alignedEnough = pred.isStationary ? yawAlignment < 0.42 : yawAlignment < 0.68;

        if (now - meta.targetAcquiredAt >= effectiveReactionMs && activeDist <= maxEffectiveDist && alignedEnough && Math.random() < (pred.isStationary ? Math.min(0.99, diff.burstChance + 0.08) : diff.burstChance)) {
          meta.burstRemaining = w.autoFire ? Math.max(2, Math.min(6, 2 + Math.floor(diff.level * 0.55))) : 1;
        }
        meta.wantsFire = meta.burstRemaining > 0;
      } else {
        meta.wantsFire = false;
        meta.burstRemaining = 0;
        const wp = meta.pathWaypoints[0] || { x: meta.moveGoalX, z: meta.moveGoalZ };
        const gDx = wp.x - bot.x, gDz = wp.z - bot.z;
        if (Math.hypot(gDx, gDz) > 0.3) {
          // Subtle active head-scan while patrolling/hunting to spot enemies & ground balls wider
          const baseMoveYaw = Math.atan2(-gDx, -gDz);
          const scanOffset = (meta.activeTactic === 'hunt') ? Math.sin(meta.scanSweepPhase || 0) * 0.42 : 0;
          meta.desiredYaw = baseMoveYaw + scanOffset;
        }
        meta.desiredPitch = 0;
      }
    }

    let yawDiff = meta.desiredYaw - bot.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const turnSpeed = 5.8 + diff.level * 1.55;
    bot.yaw += Math.max(-turnSpeed * dt, Math.min(turnSpeed * dt, yawDiff));

    const clampedCrouch = Math.max(0, Math.min(1, meta.targetCrouch));
    bot.crouchRatio += (clampedCrouch - bot.crouchRatio) * Math.min(1, dt * 10);
    bot.eyeHeight = 1.55 + (0.62 - 1.55) * bot.crouchRatio;

    while (meta.pathWaypoints.length > 1 && Math.hypot(meta.pathWaypoints[0].x - bot.x, meta.pathWaypoints[0].z - bot.z) < 0.85) {
      meta.pathWaypoints.shift();
    }
    const steerPoint = meta.pathWaypoints[0] || { x: meta.moveGoalX, z: meta.moveGoalZ };
    const gDx = steerPoint.x - bot.x, gDz = steerPoint.z - bot.z, gDist = Math.hypot(gDx, gDz);
    const goalDist = Math.hypot(meta.moveGoalX - bot.x, meta.moveGoalZ - bot.z);

    if (goalDist > 0.35 && gDist > 0.15 && meta.buyingUntil <= now && meta.pickingUntil <= now) {
      bot.isMoving = true;
      bot.isSprinting = meta.wantsSprint && bot.stamina > 0 && !bot.isExhausted;
      const speed = 6.2 * (1 - bot.crouchRatio * 0.35) * (bot.isSprinting ? (bot.stamina > 20 ? 1.55 : 1.25) : 1.0) * (bot.isExhausted ? 0.78 : (bot.stamina < 20 ? 0.9 : 1.0));
      const desiredVx = (gDx / gDist) * speed;
      const desiredVz = (gDz / gDist) * speed;
      const accel = Math.min(1, dt * (7.8 + diff.level * 0.75));
      meta.velX += (desiredVx - meta.velX) * accel;
      meta.velZ += (desiredVz - meta.velZ) * accel;

      const prevX = bot.x, prevZ = bot.z;
      const resTree = resolveTreePlayerCollision(
        prevX,
        prevZ,
        Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, prevX + meta.velX * dt)),
        Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, prevZ + meta.velZ * dt))
      );
      const resAll = resolveBotBunkerAndPlayerCollisions(bot, prevX, prevZ, resTree.x, resTree.z);
      bot.x = resAll.x; bot.z = resAll.z;

      if (Math.hypot(bot.x - prevX, bot.z - prevZ) < speed * dt * 0.26) {
        meta.stuckTime += dt;
        if (meta.stuckTime > 0.45) {
          meta.strafeDir *= -1;
          meta.targetCrouch = 0;
          meta.pathWaypoints = [];
          meta.pathGoalX = null;
          meta.moveGoalX = Math.max(-MOVE_LIMIT + 1, Math.min(MOVE_LIMIT - 1, bot.x + (-gDz / gDist) * meta.strafeDir * 4.8));
          meta.moveGoalZ = Math.max(-MOVE_LIMIT + 1, Math.min(MOVE_LIMIT - 1, bot.z + (gDx / gDist) * meta.strafeDir * 4.8));
          meta.stuckTime = 0;
        }
      } else {
        meta.stuckTime = Math.max(0, meta.stuckTime - dt * 0.5);
      }
    } else {
      bot.isMoving = false; bot.isSprinting = false;
      meta.velX *= 0.6; meta.velZ *= 0.6;
    }

    if (meta.wantsFire && meta.burstRemaining > 0) executeBotAttack(bot, meta, diff, now);
  }
}

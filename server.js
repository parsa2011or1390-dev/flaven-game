const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const ARENA_LIMIT = 18;
const BUNKER_HALF_SIZE = 1.6;
const WALL_THICKNESS = 0.25;
const PLAYER_RADIUS = 0.42;
const MOVE_LIMIT = ARENA_LIMIT - PLAYER_RADIUS;

// بازار کوچک در گوشه زمین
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
    damage: 2,
    price: 5,
    toleranceRadius: 0.78,
    cooldownMs: 320,
    speed: 18,
    gravity: 16
  },
  heavy_ball: {
    id: 'heavy_ball',
    slot: 2,
    name: 'توپ سنگین',
    kind: 'ball',
    damage: 5,
    price: 15,
    toleranceRadius: 1.05,
    cooldownMs: 480,
    speed: 14.5,
    gravity: 21
  },
  pistol: {
    id: 'pistol',
    slot: 3,
    name: 'کلت',
    kind: 'gun',
    damage: 15,
    price: 40,
    packSize: 10,
    packPrice: 8,
    magSize: 10,
    maxReserve: 40,
    reloadMs: 950,
    cooldownMs: 240,
    speed: 38,
    gravity: 2.5,
    hitRadius: 0.44
  },
  bow: {
    id: 'bow',
    slot: 4,
    name: 'تیرکمون',
    kind: 'gun',
    damage: 22,
    price: 55,
    packSize: 8,
    packPrice: 10,
    magSize: 1,
    maxReserve: 24,
    reloadMs: 750,
    cooldownMs: 520,
    speed: 32,
    gravity: 7.5,
    hitRadius: 0.42
  },
  m4: {
    id: 'm4',
    slot: 5,
    name: 'رگباری M4',
    kind: 'gun',
    damage: 12,
    price: 75,
    packSize: 20,
    packPrice: 15,
    magSize: 20,
    maxReserve: 80,
    reloadMs: 1200,
    cooldownMs: 115,
    speed: 44,
    gravity: 1.8,
    hitRadius: 0.44
  },
  shotgun: {
    id: 'shotgun',
    slot: 6,
    name: 'شاتگان',
    kind: 'gun',
    damage: 45,
    price: 100,
    packSize: 5,
    packPrice: 12,
    magSize: 5,
    maxReserve: 20,
    reloadMs: 1350,
    cooldownMs: 720,
    speed: 34,
    gravity: 4.5,
    hitRadius: 0.44
  }
};

const WEAPON_LIST = Object.values(WEAPONS).sort((a, b) => a.slot - b.slot);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules/three')));

const bunkers = [
  { id: 'b1', x: -7, z: -7 },
  { id: 'b2', x: 7, z: -7 },
  { id: 'b3', x: -7, z: 7 },
  { id: 'b4', x: 7, z: 7 }
];

const COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7', '#06b6d4'];
let colorIdx = 0;

const players = new Map();
const projectiles = new Map();
let projSeq = 1;
let lightsOn = true;

function randomSpawn() {
  const spots = [
    { x: -11, z: 0 },
    { x: 11, z: 0 },
    { x: 0, z: -11 },
    { x: 0, z: 11 },
    { x: -3.5, z: -11 },
    { x: 3.5, z: 11 }
  ];
  return spots[Math.floor(Math.random() * spots.length)];
}

function createInitialWeaponsState() {
  const owned = {};
  const ammo = {};
  for (const w of WEAPON_LIST) {
    owned[w.id] = false;
    ammo[w.id] = { mag: 0, reserve: 0 };
  }
  return { owned, ammo };
}

function syncPlayerEconomy(p) {
  const socket = io.sockets.sockets.get(p.id);
  if (!socket) return;
  socket.emit('economyUpdate', {
    coins: p.coins,
    activeWeapon: p.activeWeapon,
    ownedWeapons: p.ownedWeapons,
    ammoState: p.ammoState,
    reloadingUntil: p.reloadingUntil
  });
}

function awardCoins(p, amount) {
  if (!p || amount <= 0) return;
  p.coins += amount;
  syncPlayerEconomy(p);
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

function resolveBunkerWallHit(x, y, z) {
  if (y > 1.2) return false;
  const half = BUNKER_HALF_SIZE;
  const pad = WALL_THICKNESS * 0.5 + 0.16;
  for (const b of bunkers) {
    if (Math.abs(x - b.x) > half + 2 || Math.abs(z - b.z) > half + 2) continue;
    const dx = x - b.x;
    const dz = z - b.z;
    const frontHit = Math.abs(dx) <= half + pad && Math.abs(dz - (-half)) <= pad;
    const leftHit = dz >= -half - pad && dz <= half + pad && Math.abs(dx - (-half)) <= pad;
    const rightHit = dz >= -half - pad && dz <= half + pad && Math.abs(dx - half) <= pad;
    if (frontHit || leftHit || rightHit) return true;
  }
  return false;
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
    coins: 10,
    activeWeapon: null,
    ownedWeapons: initW.owned,
    ammoState: initW.ammo,
    reloadingUntil: 0,
    reloadTargetWeapon: null,
    lastShotAt: 0,
    pendingThrow: false,
    alive: true,
    respawnAt: 0,
    lastSurvivalTick: Date.now(),
    recentKills: new Map()
  };

  players.set(socket.id, player);

  socket.emit('initState', {
    id: socket.id,
    lightsOn,
    bunkers,
    shopZone: SHOP_ZONE,
    weaponsCatalog: WEAPON_LIST,
    players: Object.fromEntries(players),
    balls: [],
    economy: {
      coins: player.coins,
      activeWeapon: player.activeWeapon,
      ownedWeapons: player.ownedWeapons,
      ammoState: player.ammoState,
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

    if (Number.isFinite(x)) player.x = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, x));
    if (Number.isFinite(z)) player.z = Math.max(-MOVE_LIMIT, Math.min(MOVE_LIMIT, z));
    if (Number.isFinite(yaw)) player.yaw = yaw;
    if (Number.isFinite(eyeHeight)) player.eyeHeight = Math.max(0.45, Math.min(1.8, eyeHeight));
    if (Number.isFinite(crouchRatio)) player.crouchRatio = Math.max(0, Math.min(1, crouchRatio));
  });

  socket.on('selectWeapon', (weaponId) => {
    if (!player.alive) return;
    if (weaponId === null) {
      player.activeWeapon = null;
      player.reloadingUntil = 0;
      player.reloadTargetWeapon = null;
      syncPlayerEconomy(player);
      return;
    }
    const w = WEAPONS[weaponId];
    if (!w || !player.ownedWeapons[weaponId]) return;
    player.reloadingUntil = 0;
    player.reloadTargetWeapon = null;
    player.activeWeapon = weaponId;
    syncPlayerEconomy(player);
  });

  socket.on('buyItem', (payload) => {
    if (!player.alive || !payload) return;
    if (!isNearShop(player)) {
      socket.emit('shopResult', { ok: false, message: 'برای خرید باید کنار بازار کوچک باشی!' });
      return;
    }

    const type = payload.type;
    const weaponId = payload.weaponId;
    const w = WEAPONS[weaponId];
    if (!w) return;

    if (type === 'weapon') {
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
        socket.emit('shopResult', { ok: false, message: 'توپ‌ها نیازی به خرید تیر ندارند.' });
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
    }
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
      socket.emit('shopResult', { ok: false, message: 'ابتدا از بازار یک سلاح بخر و انتخاب کن!' });
      return;
    }

    if (now - player.lastShotAt < w.cooldownMs) return;

    if (w.kind === 'gun') {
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

    const x = Number.isFinite(Number(data.x)) ? Number(data.x) : player.x;
    const y = Number.isFinite(Number(data.y)) ? Number(data.y) : player.eyeHeight;
    const z = Number.isFinite(Number(data.z)) ? Number(data.z) : player.z;
    const vx = Number.isFinite(Number(data.vx)) ? Number(data.vx) : 0;
    const vy = Number.isFinite(Number(data.vy)) ? Number(data.vy) : 0;
    const vz = Number.isFinite(Number(data.vz)) ? Number(data.vz) : 0;

    const projId = `p_${projSeq++}`;
    projectiles.set(projId, {
      id: projId,
      ownerId: socket.id,
      weaponId: w.id,
      kind: w.kind,
      damage: w.damage,
      toleranceRadius: w.toleranceRadius || 0,
      hitRadius: w.hitRadius || 0.44,
      gravity: w.gravity,
      x,
      y,
      z,
      vx,
      vy,
      vz,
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
  const dt = 0.05;

  for (const p of players.values()) {
    finishReloadIfReady(p, now);

    if (p.alive && now - p.lastSurvivalTick >= 18000) {
      p.lastSurvivalTick = now;
      awardCoins(p, 1);
    }

    if (!p.alive && p.respawnAt && now >= p.respawnAt) {
      const sp = randomSpawn();
      p.x = sp.x;
      p.z = sp.z;
      p.hp = 100;
      p.alive = true;
      p.respawnAt = 0;
      p.reloadingUntil = 0;
      p.reloadTargetWeapon = null;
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
        hp: p.hp
      });
    }
  }

  for (const [id, proj] of projectiles.entries()) {
    proj.vy -= proj.gravity * dt;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.z += proj.vz * dt;

    let hitSomething = false;

    for (const target of players.values()) {
      if (!target.alive || target.id === proj.ownerId || proj.hitPlayers.has(target.id)) continue;

      const bodyBottom = 0;
      const bodyTop = 1.65 * (1 - (target.crouchRatio || 0) * 0.42);
      const bodyCenterY = (bodyBottom + bodyTop) * 0.5;
      const horizDist = Math.hypot(proj.x - target.x, proj.z - target.z);
      const vertDist = Math.abs(proj.y - bodyCenterY);

      let isHit = false;
      if (proj.kind === 'ball') {
        // توپ استاندارد و توپ سنگین: تلورانس نزدیک بودن هم دمیج می‌دهد
        const maxR = proj.toleranceRadius;
        isHit = horizDist <= maxR && proj.y >= -0.2 && proj.y <= bodyTop + 0.55;
      } else {
        // تیرکمون، کلت، رگباری، شاتگان: فقط برخورد دقیق با بدن بازیکن
        isHit = horizDist <= proj.hitRadius && vertDist <= (bodyTop * 0.5 + 0.22);
      }

      if (isHit) {
        proj.hitPlayers.add(target.id);
        const wasAlive = target.alive;
        target.hp = Math.max(0, target.hp - proj.damage);

        const attacker = players.get(proj.ownerId);
        if (attacker) {
          awardCoins(attacker, 2);
        }

        io.emit('playerHit', {
          targetId: target.id,
          attackerId: proj.ownerId,
          hp: target.hp,
          weaponId: proj.weaponId
        });

        if (target.hp <= 0 && wasAlive) {
          target.alive = false;
          target.respawnAt = now + 3000;
          if (attacker) {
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

        if (proj.kind === 'gun') {
          hitSomething = true;
          break;
        }
      }
    }

    if (!hitSomething && resolveBunkerWallHit(proj.x, proj.y, proj.z)) {
      hitSomething = true;
    }

    if (
      hitSomething ||
      proj.y <= 0.16 ||
      Math.abs(proj.x) > ARENA_LIMIT + 1 ||
      Math.abs(proj.z) > ARENA_LIMIT + 1 ||
      now - proj.createdAt > 5000
    ) {
      projectiles.delete(id);
    }
  }

  const syncPlayers = [];
  for (const p of players.values()) {
    if (!p.alive) continue;
    syncPlayers.push({
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      crouchRatio: p.crouchRatio,
      activeWeapon: p.activeWeapon,
      reloading: p.reloadingUntil > now,
      threw: p.pendingThrow
    });
    p.pendingThrow = false;
  }

  const syncBalls = Array.from(projectiles.values()).map((pr) => ({
    id: pr.id,
    x: pr.x,
    y: pr.y,
    z: pr.z,
    weaponId: pr.weaponId
  }));

  io.emit('worldSync', {
    lightsOn,
    players: syncPlayers,
    balls: syncBalls
  });
}, 50);

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

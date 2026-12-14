const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use(
  '/three',
  express.static(path.join(__dirname, 'node_modules', 'three'))
);

const ARENA_LIMIT = 18;
const CEILING_Y = 6.2;
const PLAYER_RADIUS = 0.42;
const BALL_RADIUS = 0.22;
const BUNKER_WALL_HEIGHT = 1.15;
const BUNKER_HALF_SIZE = 1.6;
const WALL_THICKNESS = 0.25;

const PLAYER_COLORS = ['#38bdf8', '#f97316', '#a855f7', '#22c55e', '#eab308', '#ec4899'];
let colorIdx = 0;

let roomLightsOn = true;

function yawFacingCenter(x, z) {
  const toCenterX = -x;
  const toCenterZ = -z;
  return Math.atan2(-toCenterX, -toCenterZ);
}

const bunkers = [
  { id: 'b1', x: -9, z: 0, rotY: yawFacingCenter(-9, 0), owner: null },
  { id: 'b2', x: 0, z: -9, rotY: yawFacingCenter(0, -9), owner: null },
  { id: 'b3', x: 9, z: 0, rotY: yawFacingCenter(9, 0), owner: null },
  { id: 'b4', x: 0, z: 9, rotY: yawFacingCenter(0, 9), owner: null }
];

const players = new Map();
const balls = new Map();
let ballCounter = 1;

function toLocalBunker(x, z, bunker) {
  const dx = x - bunker.x;
  const dz = z - bunker.z;
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function toWorldBunker(lx, lz, bunker) {
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return { x: bunker.x + (lx * c + lz * s), z: bunker.z + (-lx * s + lz * c) };
}

function rotateVecToWorld(vx, vz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { vx: vx * c + vz * s, vz: -vx * s + vz * c };
}

function rotateVecToLocal(vx, vz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { lvx: vx * c - vz * s, lvz: vx * s + vz * c };
}

function resolveBallBunkerCollisions(b) {
  if (b.y - BALL_RADIUS > BUNKER_WALL_HEIGHT) return;

  const half = BUNKER_HALF_SIZE;
  const minDist = WALL_THICKNESS / 2 + BALL_RADIUS;

  for (const bunker of bunkers) {
    if (Math.hypot(b.x - bunker.x, b.z - bunker.z) > half + 2.5) continue;

    const { lx, lz } = toLocalBunker(b.x, b.z, bunker);
    let { lvx, lvz } = rotateVecToLocal(b.vx, b.vz, bunker.rotY);
    let newLx = lx;
    let newLz = lz;
    let hit = false;

    if (Math.abs(lx) <= half + minDist && Math.abs(lz - (-half)) < minDist) {
      newLz = lz <= -half ? -half - minDist : -half + minDist;
      lvz = -lvz * 0.65;
      lvx *= 0.82;
      hit = true;
    }

    if (lz >= -half - minDist && lz <= half && Math.abs(lx - (-half)) < minDist) {
      newLx = lx <= -half ? -half - minDist : -half + minDist;
      lvx = -lvx * 0.65;
      lvz *= 0.82;
      hit = true;
    }

    if (lz >= -half - minDist && lz <= half && Math.abs(lx - half) < minDist) {
      newLx = lx >= half ? half + minDist : half - minDist;
      lvx = -lvx * 0.65;
      lvz *= 0.82;
      hit = true;
    }

    if (hit) {
      const worldPos = toWorldBunker(newLx, newLz, bunker);
      const worldVel = rotateVecToWorld(lvx, lvz, bunker.rotY);
      b.x = Math.max(-ARENA_LIMIT + BALL_RADIUS, Math.min(ARENA_LIMIT - BALL_RADIUS, worldPos.x));
      b.z = Math.max(-ARENA_LIMIT + BALL_RADIUS, Math.min(ARENA_LIMIT - BALL_RADIUS, worldPos.z));
      b.vx = worldVel.vx;
      b.vz = worldVel.vz;
    }
  }
}

function resolvePlayerCollisionsServer(activePlayer) {
  const minSep = PLAYER_RADIUS * 2;
  for (const other of players.values()) {
    if (other.id === activePlayer.id || !other.alive) continue;
    const dx = activePlayer.x - other.x;
    const dz = activePlayer.z - other.z;
    const dist = Math.hypot(dx, dz);
    if (dist < minSep) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      const overlap = minSep - dist;
      activePlayer.x = Math.max(
        -ARENA_LIMIT + PLAYER_RADIUS,
        Math.min(ARENA_LIMIT - PLAYER_RADIUS, activePlayer.x + nx * overlap)
      );
      activePlayer.z = Math.max(
        -ARENA_LIMIT + PLAYER_RADIUS,
        Math.min(ARENA_LIMIT - PLAYER_RADIUS, activePlayer.z + nz * overlap)
      );
    }
  }
}

function randomSpawn() {
  const angle = Math.random() * Math.PI * 2;
  const dist = 3 + Math.random() * 6;
  return {
    x: Math.max(-ARENA_LIMIT + PLAYER_RADIUS, Math.min(ARENA_LIMIT - PLAYER_RADIUS, Math.cos(angle) * dist)),
    z: Math.max(-ARENA_LIMIT + PLAYER_RADIUS, Math.min(ARENA_LIMIT - PLAYER_RADIUS, Math.sin(angle) * dist)),
    yaw: angle + Math.PI
  };
}

function seedBalls() {
  balls.clear();
  const initialCoords = [
    { x: -3.2, z: 2.5 },
    { x: 3.2, z: 2.5 },
    { x: 0, z: -2.2 },
    { x: -7.5, z: -5.5 },
    { x: 7.5, z: 5.5 }
  ];
  for (const pt of initialCoords) {
    const id = `ball_${ballCounter++}`;
    balls.set(id, {
      id,
      x: pt.x,
      y: BALL_RADIUS,
      z: pt.z,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null,
      active: false,
      lastHitTargetId: null,
      lastHitAt: 0
    });
  }
}

seedBalls();

function updateBunkerOwners() {
  let changed = false;
  for (const b of bunkers) {
    let occupier = null;
    for (const p of players.values()) {
      if (!p.alive) continue;
      if (Math.hypot(p.x - b.x, p.z - b.z) <= 2.1) {
        occupier = p.id;
        break;
      }
    }
    if (occupier && b.owner !== occupier) {
      b.owner = occupier;
      changed = true;
    }
  }
  if (changed) {
    io.emit('bunkersUpdate', bunkers);
  }
}

io.on('connection', (socket) => {
  const spawn = randomSpawn();
  const player = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    color: PLAYER_COLORS[colorIdx++ % PLAYER_COLORS.length],
    x: spawn.x,
    z: spawn.z,
    yaw: spawn.yaw,
    eyeHeight: 1.55,
    crouchRatio: 0,
    hp: 100,
    ammo: 5,
    alive: true
  };
  players.set(socket.id, player);

  const playersObj = {};
  for (const [id, p] of players.entries()) {
    playersObj[id] = p;
  }

  socket.emit('initState', {
    id: socket.id,
    lightsOn: roomLightsOn,
    bunkers,
    players: playersObj,
    balls: Array.from(balls.values())
  });

  socket.broadcast.emit('chatMessage', {
    system: true,
    text: `${player.name} وارد بازی شد.`
  });

  socket.on('setName', (rawName) => {
    const clean = String(rawName || '').trim().slice(0, 16);
    if (clean) {
      player.name = clean;
    }
  });

  socket.on('toggleLights', (nextState) => {
    if (typeof nextState === 'boolean') {
      roomLightsOn = nextState;
    } else {
      roomLightsOn = !roomLightsOn;
    }
    io.emit('lightsState', roomLightsOn);
  });

  socket.on('updateState', (data) => {
    if (!data || !player.alive) return;
    if (typeof data.x === 'number' && Number.isFinite(data.x)) {
      player.x = Math.max(-ARENA_LIMIT + PLAYER_RADIUS, Math.min(ARENA_LIMIT - PLAYER_RADIUS, data.x));
    }
    if (typeof data.z === 'number' && Number.isFinite(data.z)) {
      player.z = Math.max(-ARENA_LIMIT + PLAYER_RADIUS, Math.min(ARENA_LIMIT - PLAYER_RADIUS, data.z));
    }
    if (typeof data.yaw === 'number' && Number.isFinite(data.yaw)) {
      player.yaw = data.yaw;
    }
    if (typeof data.eyeHeight === 'number' && Number.isFinite(data.eyeHeight)) {
      player.eyeHeight = Math.max(0.5, Math.min(1.8, data.eyeHeight));
    }
    if (typeof data.crouchRatio === 'number' && Number.isFinite(data.crouchRatio)) {
      player.crouchRatio = Math.max(0, Math.min(1, data.crouchRatio));
    }
    resolvePlayerCollisionsServer(player);
    updateBunkerOwners();
  });

  socket.on('throwBall', (shot) => {
    if (!player.alive || player.ammo <= 0 || !shot) return;
    player.ammo -= 1;
    socket.emit('ammoUpdate', player.ammo);

    const sx = Math.max(-ARENA_LIMIT + BALL_RADIUS, Math.min(ARENA_LIMIT - BALL_RADIUS, Number(shot.x) || player.x));
    const sy = Math.max(BALL_RADIUS, Math.min(CEILING_Y - BALL_RADIUS, Number(shot.y) || player.eyeHeight));
    const sz = Math.max(-ARENA_LIMIT + BALL_RADIUS, Math.min(ARENA_LIMIT - BALL_RADIUS, Number(shot.z) || player.z));

    let vx = Number(shot.vx) || 0;
    let vy = Number(shot.vy) || 2;
    let vz = Number(shot.vz) || 0;

    const speed = Math.hypot(vx, vy, vz);
    if (speed > 0.1) {
      const dirX = vx / speed;
      const dirY = vy / speed;
      const dirZ = vz / speed;

      let bestTarget = null;
      let bestAlignment = 0.965;

      for (const candidate of players.values()) {
        if (!candidate.alive || candidate.id === socket.id) continue;
        const crouchRatio = Math.max(0, Math.min(1, Number(candidate.crouchRatio) || 0));
        const targetHeight = (candidate.eyeHeight || 1.55) * (1 - crouchRatio * 0.45) + 0.35;
        const toX = candidate.x - sx;
        const toY = targetHeight - sy;
        const toZ = candidate.z - sz;
        const dist = Math.hypot(toX, toY, toZ);
        if (dist < 1.2 || dist > 26) continue;

        const alignment = (dirX * toX + dirY * toY + dirZ * toZ) / dist;
        if (alignment > bestAlignment) {
          bestAlignment = alignment;
          bestTarget = { x: candidate.x, y: targetHeight, z: candidate.z, dist };
        }
      }

      if (bestTarget) {
        const blend = 0.28;
        const aimX = bestTarget.x - sx;
        const aimY = bestTarget.y - sy + 0.5 * 18 * (bestTarget.dist / speed);
        const aimZ = bestTarget.z - sz;
        const aimLen = Math.hypot(aimX, aimY, aimZ) || 1;

        const mixedX = dirX * (1 - blend) + (aimX / aimLen) * blend;
        const mixedY = dirY * (1 - blend) + (aimY / aimLen) * blend;
        const mixedZ = dirZ * (1 - blend) + (aimZ / aimLen) * blend;
        const mixedLen = Math.hypot(mixedX, mixedY, mixedZ) || 1;

        vx = (mixedX / mixedLen) * speed;
        vy = (mixedY / mixedLen) * speed;
        vz = (mixedZ / mixedLen) * speed;
      }
    }

    const id = `ball_${ballCounter++}`;
    balls.set(id, {
      id,
      x: sx,
      y: sy,
      z: sz,
      vx,
      vy,
      vz,
      ownerId: socket.id,
      active: true,
      lastHitTargetId: null,
      lastHitAt: 0
    });
  });

  socket.on('pickupBall', (ballId) => {
    if (!player.alive) return;
    const b = balls.get(ballId);
    if (!b) return;
    const dist = Math.hypot(b.x - player.x, b.z - player.z);
    if (dist <= 2.6 && b.y <= 1.5) {
      balls.delete(ballId);
      player.ammo += 1;
      socket.emit('ammoUpdate', player.ammo);
    }
  });

  socket.on('chatMessage', (payload) => {
    const text =
      typeof payload === 'string'
        ? payload.trim()
        : String(payload?.text || '').trim();
    if (!text) return;

    const replyTo =
      payload && typeof payload === 'object' && payload.replyTo && payload.replyTo.name && payload.replyTo.text
        ? {
            name: String(payload.replyTo.name).slice(0, 20),
            text: String(payload.replyTo.text).slice(0, 45)
          }
        : null;

    io.emit('chatMessage', {
      name: player.name,
      color: player.color,
      text: text.slice(0, 120),
      replyTo
    });
  });

  socket.on('disconnect', () => {
    players.delete(socket.id);
    io.emit('playerLeft', socket.id);
    io.emit('chatMessage', {
      system: true,
      text: `${player.name} از بازی خارج شد.`
    });
  });
});

setInterval(() => {
  const now = Date.now();
  const dt = 0.04;
  const gravity = 18;
  const wallMin = -ARENA_LIMIT + BALL_RADIUS;
  const wallMax = ARENA_LIMIT - BALL_RADIUS;
  const ceilingLimit = CEILING_Y - BALL_RADIUS;

  for (const b of balls.values()) {
    if (!b.active) continue;

    b.vy -= gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    if (b.x < wallMin) {
      b.x = wallMin;
      b.vx = Math.abs(b.vx) * 0.65;
    } else if (b.x > wallMax) {
      b.x = wallMax;
      b.vx = -Math.abs(b.vx) * 0.65;
    }

    if (b.z < wallMin) {
      b.z = wallMin;
      b.vz = Math.abs(b.vz) * 0.65;
    } else if (b.z > wallMax) {
      b.z = wallMax;
      b.vz = -Math.abs(b.vz) * 0.65;
    }

    if (b.y > ceilingLimit) {
      b.y = ceilingLimit;
      if (b.vy > 0) {
        b.vy = -b.vy * 0.55;
      }
    }

    resolveBallBunkerCollisions(b);

    if (b.y <= BALL_RADIUS) {
      b.y = BALL_RADIUS;
      if (Math.abs(b.vy) > 1.5) {
        b.vy = -b.vy * 0.45;
        b.vx *= 0.78;
        b.vz *= 0.78;
      } else {
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.active = false;
      }
    }

    for (const target of players.values()) {
      if (!target.alive || target.id === b.ownerId) continue;
      if (b.lastHitTargetId === target.id && now - b.lastHitAt < 450) continue;

      const crouchRatio = Math.max(0, Math.min(1, Number(target.crouchRatio) || 0));
      const effectiveTopY = (target.eyeHeight || 1.55) + 0.25 - crouchRatio * 0.25;
      const dist = Math.hypot(b.x - target.x, b.z - target.z);
      const hitRadius = PLAYER_RADIUS + BALL_RADIUS + 0.24;

      if (dist <= hitRadius && b.y <= effectiveTopY && b.y >= 0.05) {
        b.lastHitTargetId = target.id;
        b.lastHitAt = now;

        // کمانه کردن توپ به سمت بیرون از بدن دشمن (مثل برخورد به دیوار)
        const nx = dist > 0.0001 ? (b.x - target.x) / dist : 1;
        const nz = dist > 0.0001 ? (b.z - target.z) / dist : 0;
        const pushDist = hitRadius + 0.04;
        b.x = Math.max(wallMin, Math.min(wallMax, target.x + nx * pushDist));
        b.z = Math.max(wallMin, Math.min(wallMax, target.z + nz * pushDist));

        const speedAlongNormal = b.vx * nx + b.vz * nz;
        const bounceFactor = 0.65;
        if (speedAlongNormal < 0) {
          b.vx = (b.vx - (1 + bounceFactor) * speedAlongNormal * nx) * 0.8;
          b.vz = (b.vz - (1 + bounceFactor) * speedAlongNormal * nz) * 0.8;
        } else {
          const currentSpeed = Math.hypot(b.vx, b.vz) || 8;
          b.vx = nx * currentSpeed * 0.55;
          b.vz = nz * currentSpeed * 0.55;
        }
        b.vy = Math.max(2.2, Math.abs(b.vy) * 0.55 + 1.5);

        target.hp = Math.max(0, target.hp - 25);
        io.emit('playerHit', { targetId: target.id, hp: target.hp });

        if (target.hp <= 0 && target.alive) {
          target.alive = false;
          const attacker = players.get(b.ownerId);
          io.emit('chatMessage', {
            system: true,
            text: `${attacker ? attacker.name : 'یک بازیکن'} توانست ${target.name} را حذف کند!`
          });

          setTimeout(() => {
            if (!players.has(target.id)) return;
            const nextSpawn = randomSpawn();
            target.x = nextSpawn.x;
            target.z = nextSpawn.z;
            target.yaw = nextSpawn.yaw;
            target.hp = 100;
            target.ammo = 5;
            target.crouchRatio = 0;
            target.alive = true;
            io.emit('playerRespawn', target);
          }, 3000);
        }
        break;
      }
    }
  }

  if (balls.size < 3) {
    const id = `ball_${ballCounter++}`;
    balls.set(id, {
      id,
      x: (Math.random() - 0.5) * 20,
      y: BALL_RADIUS,
      z: (Math.random() - 0.5) * 20,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null,
      active: false,
      lastHitTargetId: null,
      lastHitAt: 0
    });
  }

  io.emit('worldSync', {
    lightsOn: roomLightsOn,
    players: Array.from(players.values()),
    balls: Array.from(balls.values())
  });
}, 40);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

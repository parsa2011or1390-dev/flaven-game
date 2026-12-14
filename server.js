const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/three', express.static(path.join(__dirname, 'node_modules/three')));

// ۳ پناهگاه در قالب مثلث متعادل رو به مرکز (0, 0)
const RAW_BUNKERS = [
  { id: 'b1', x: 0, z: -8.5 },
  { id: 'b2', x: 7.5, z: 5.5 },
  { id: 'b3', x: -7.5, z: 5.5 }
];

const BUNKERS = RAW_BUNKERS.map((b) => ({
  ...b,
  rotY: Math.atan2(b.x, b.z),
  owner: null
}));

const BUNKER_WALL_HEIGHT = 1.15;
const BUNKER_HALF_SIZE = 1.6;
const WALL_THICKNESS = 0.25;
const PLAYER_RADIUS = 0.42;
const ARENA_LIMIT = 18;

const players = {};
const balls = [];
let ballSeq = 1;

function sanitizeText(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function toLocal(x, z, bunker) {
  const dx = x - bunker.x;
  const dz = z - bunker.z;
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c
  };
}

function toWorld(lx, lz, bunker) {
  const c = Math.cos(bunker.rotY);
  const s = Math.sin(bunker.rotY);
  return {
    x: bunker.x + (lx * c + lz * s),
    z: bunker.z + (-lx * s + lz * c)
  };
}

function isInsideBunkerZone(x, z, bunker) {
  const { lx, lz } = toLocal(x, z, bunker);
  return Math.abs(lx) <= BUNKER_HALF_SIZE && Math.abs(lz) <= BUNKER_HALF_SIZE;
}

function resolveBunkerCollisions(prevX, prevZ, nextX, nextZ) {
  let x = nextX;
  let z = nextZ;
  const half = BUNKER_HALF_SIZE;
  const minDist = WALL_THICKNESS / 2 + PLAYER_RADIUS;

  for (const bunker of BUNKERS) {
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

function getPlayerBunker(x, z) {
  for (const b of BUNKERS) {
    if (isInsideBunkerZone(x, z, b)) return b;
  }
  return null;
}

function isPlayerProtected(player) {
  const b = getPlayerBunker(player.x, player.z);
  if (!b) return false;
  return player.eyeHeight <= BUNKER_WALL_HEIGHT + 0.08;
}

function findFreeBunker() {
  const occupiedIds = new Set(
    Object.values(players)
      .filter((p) => p.hp > 0)
      .map((p) => p.currentBunkerId)
      .filter(Boolean)
  );
  return BUNKERS.find((b) => !occupiedIds.has(b.id)) || BUNKERS[0];
}

function releaseOwnerIfNeeded(socketId) {
  let changed = false;
  for (const b of BUNKERS) {
    if (b.owner === socketId) {
      b.owner = null;
      changed = true;
    }
  }
  return changed;
}

io.on('connection', (socket) => {
  const startBunker = findFreeBunker();
  if (!startBunker.owner) startBunker.owner = socket.id;

  const spawnPos = toWorld(0, 0.3, startBunker);

  players[socket.id] = {
    id: socket.id,
    name: `بازیکن-${socket.id.slice(0, 4)}`,
    x: spawnPos.x,
    z: spawnPos.z,
    yaw: startBunker.rotY,
    eyeHeight: 1.55,
    hp: 100,
    ammo: 5,
    currentBunkerId: startBunker.id,
    color: `hsl(${Math.floor(Math.random() * 360)}, 75%, 55%)`
  };

  socket.emit('initState', {
    id: socket.id,
    bunkers: BUNKERS,
    players,
    balls
  });

  io.emit('bunkersUpdate', BUNKERS);

  socket.on('setName', (rawName) => {
    const p = players[socket.id];
    if (!p) return;
    const clean = sanitizeText(rawName, 16);
    if (clean) {
      p.name = clean;
      io.emit('chatMessage', {
        system: true,
        text: `${p.name} وارد بازی شد`
      });
    }
  });

  socket.on('chatMessage', (rawPayload) => {
    const p = players[socket.id];
    if (!p) return;

    const rawText = typeof rawPayload === 'string' ? rawPayload : rawPayload?.text;
    const text = sanitizeText(rawText, 120);
    if (!text) return;

    let replyTo = null;
    if (rawPayload && typeof rawPayload === 'object' && rawPayload.replyTo) {
      const rName = sanitizeText(rawPayload.replyTo.name, 16);
      const rText = sanitizeText(rawPayload.replyTo.text, 45);
      if (rName && rText) {
        replyTo = { name: rName, text: rText };
      }
    }

    io.emit('chatMessage', {
      id: socket.id,
      name: p.name,
      color: p.color,
      text,
      replyTo
    });
  });

  socket.on('updateState', (data) => {
    const p = players[socket.id];
    if (!p || p.hp <= 0 || !data) return;

    const rawX = Number(data.x);
    const rawZ = Number(data.z);
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return;

    let nextX = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, rawX));
    let nextZ = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, rawZ));

    const collided = resolveBunkerCollisions(p.x, p.z, nextX, nextZ);
    nextX = collided.x;
    nextZ = collided.z;

    const targetBunker = getPlayerBunker(nextX, nextZ);

    if (targetBunker) {
      const someoneInside = Object.values(players).some(
        (other) =>
          other.id !== socket.id &&
          other.hp > 0 &&
          isInsideBunkerZone(other.x, other.z, targetBunker)
      );

      if (someoneInside) {
        nextX = p.x;
        nextZ = p.z;
        p.currentBunkerId = getPlayerBunker(nextX, nextZ)?.id || null;
      } else {
        let bunkerChanged = false;
        if (p.currentBunkerId && p.currentBunkerId !== targetBunker.id) {
          const prevBunker = BUNKERS.find((b) => b.id === p.currentBunkerId);
          if (prevBunker && prevBunker.owner === socket.id) {
            prevBunker.owner = null;
            bunkerChanged = true;
          }
        }
        if (targetBunker.owner !== socket.id) {
          targetBunker.owner = socket.id;
          bunkerChanged = true;
        }
        p.currentBunkerId = targetBunker.id;
        if (bunkerChanged) io.emit('bunkersUpdate', BUNKERS);
      }
    } else {
      if (p.currentBunkerId) {
        const prevBunker = BUNKERS.find((b) => b.id === p.currentBunkerId);
        if (prevBunker && prevBunker.owner === socket.id) {
          prevBunker.owner = null;
          io.emit('bunkersUpdate', BUNKERS);
        }
      }
      p.currentBunkerId = null;
    }

    p.x = nextX;
    p.z = nextZ;

    const nextYaw = Number(data.yaw);
    if (Number.isFinite(nextYaw)) p.yaw = nextYaw;

    const nextEye = Number(data.eyeHeight);
    if (Number.isFinite(nextEye)) {
      p.eyeHeight = Math.max(0.45, Math.min(1.65, nextEye));
    }
  });

  socket.on('throwBall', (throwData) => {
    const p = players[socket.id];
    if (!p || p.hp <= 0 || p.ammo <= 0 || !throwData) return;

    p.ammo -= 1;
    const ball = {
      id: `ball_${ballSeq++}`,
      ownerId: socket.id,
      x: Number.isFinite(Number(throwData.x)) ? Number(throwData.x) : p.x,
      y: Number.isFinite(Number(throwData.y)) ? Number(throwData.y) : p.eyeHeight,
      z: Number.isFinite(Number(throwData.z)) ? Number(throwData.z) : p.z,
      vx: Number.isFinite(Number(throwData.vx)) ? Number(throwData.vx) : 0,
      vy: Number.isFinite(Number(throwData.vy)) ? Number(throwData.vy) : 0,
      vz: Number.isFinite(Number(throwData.vz)) ? Number(throwData.vz) : 0,
      activeHit: true,
      age: 0
    };

    if (balls.length >= 60) {
      balls.shift();
    }
    balls.push(ball);
    socket.emit('ammoUpdate', p.ammo);
  });

  socket.on('pickupBall', (ballId) => {
    const p = players[socket.id];
    if (!p || p.hp <= 0) return;

    const idx = balls.findIndex((b) => b.id === ballId);
    if (idx !== -1) {
      const ball = balls[idx];
      const dist = Math.hypot(ball.x - p.x, ball.z - p.z);
      if (dist <= 2.6) {
        balls.splice(idx, 1);
        p.ammo += 1;
        socket.emit('ammoUpdate', p.ammo);
      }
    }
  });

  socket.on('disconnect', () => {
    const leftName = players[socket.id]?.name;
    releaseOwnerIfNeeded(socket.id);
    delete players[socket.id];
    io.emit('playerLeft', socket.id);
    io.emit('bunkersUpdate', BUNKERS);
    if (leftName) {
      io.emit('chatMessage', {
        system: true,
        text: `${leftName} از بازی خارج شد`
      });
    }
  });
});

setInterval(() => {
  const dt = 1 / 30;
  const gravity = -16;

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    b.age += dt;
    if (b.age > 15) {
      balls.splice(i, 1);
      continue;
    }

    const prevX = b.x;
    const prevZ = b.z;

    b.vy += gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    if (b.y <= 0.22) {
      b.y = 0.22;
      b.vy = Math.abs(b.vy) * 0.55;
      b.vx *= 0.82;
      b.vz *= 0.82;
      if (Math.hypot(b.vx, b.vz) < 1.2) b.activeHit = false;
    }

    if (b.y <= BUNKER_WALL_HEIGHT) {
      for (const bunker of BUNKERS) {
        const wasInside = isInsideBunkerZone(prevX, prevZ, bunker);
        const nowInside = isInsideBunkerZone(b.x, b.z, bunker);
        if (wasInside !== nowInside) {
          b.x = prevX;
          b.z = prevZ;
          b.vx *= -0.5;
          b.vz *= -0.5;
          break;
        }
      }
    }

    if (b.activeHit) {
      for (const p of Object.values(players)) {
        if (p.id === b.ownerId || p.hp <= 0) continue;
        const horizDist = Math.hypot(b.x - p.x, b.z - p.z);
        const vertMatch = b.y >= 0.2 && b.y <= p.eyeHeight + 0.2;

        if (horizDist <= 0.65 && vertMatch) {
          b.activeHit = false;
          b.vx *= 0.35;
          b.vz *= 0.35;

          if (!isPlayerProtected(p)) {
            p.hp = Math.max(0, p.hp - 25);
            io.emit('playerHit', { targetId: p.id, hp: p.hp });

            if (p.hp === 0) {
              releaseOwnerIfNeeded(p.id);
              io.emit('bunkersUpdate', BUNKERS);

              setTimeout(() => {
                if (!players[p.id]) return;
                const respBunker = findFreeBunker();
                if (!respBunker.owner) respBunker.owner = p.id;
                const rPos = toWorld(0, 0.3, respBunker);

                p.hp = 100;
                p.ammo = 5;
                p.x = rPos.x;
                p.z = rPos.z;
                p.yaw = respBunker.rotY;
                p.eyeHeight = 1.55;
                p.currentBunkerId = respBunker.id;

                io.emit('bunkersUpdate', BUNKERS);
                io.emit('playerRespawn', p);
              }, 3000);
            }
          }
          break;
        }
      }
    }
  }

  io.emit('worldSync', {
    players: Object.values(players).map((p) => ({
      id: p.id,
      name: p.name,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      eyeHeight: p.eyeHeight,
      hp: p.hp,
      currentBunkerId: p.currentBunkerId,
      color: p.color,
      protected: isPlayerProtected(p)
    })),
    balls: balls.map((b) => ({ id: b.id, x: b.x, y: b.y, z: b.z }))
  });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Flaven Server running on port ${PORT}`);
});

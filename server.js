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
const PLAYER_COLORS = ['#38bdf8', '#f97316', '#a855f7', '#22c55e', '#eab308', '#ec4899'];
let colorIdx = 0;

let roomLightsOn = true;

// ۴ پناهگاه با فاصله بیشتر از مرکز (9 متر)
const bunkers = [
  { id: 'b1', x: -9, z: 0, rotY: 0, owner: null },
  { id: 'b2', x: 0, z: -9, rotY: 0, owner: null },
  { id: 'b3', x: 9, z: 0, rotY: 0, owner: null },
  { id: 'b4', x: 0, z: 9, rotY: 0, owner: null }
];

const players = new Map();
const balls = new Map();
let ballCounter = 1;

function randomSpawn() {
  const angle = Math.random() * Math.PI * 2;
  const dist = 4 + Math.random() * 8;
  return {
    x: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Math.cos(angle) * dist)),
    z: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Math.sin(angle) * dist)),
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
      y: 0.22,
      z: pt.z,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null,
      active: false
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
      player.x = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, data.x));
    }
    if (typeof data.z === 'number' && Number.isFinite(data.z)) {
      player.z = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, data.z));
    }
    if (typeof data.yaw === 'number' && Number.isFinite(data.yaw)) {
      player.yaw = data.yaw;
    }
    if (typeof data.eyeHeight === 'number' && Number.isFinite(data.eyeHeight)) {
      player.eyeHeight = Math.max(0.5, Math.min(1.8, data.eyeHeight));
    }
    updateBunkerOwners();
  });

  socket.on('throwBall', (shot) => {
    if (!player.alive || player.ammo <= 0 || !shot) return;
    player.ammo -= 1;
    socket.emit('ammoUpdate', player.ammo);

    const id = `ball_${ballCounter++}`;
    balls.set(id, {
      id,
      x: Number(shot.x) || player.x,
      y: Number(shot.y) || player.eyeHeight,
      z: Number(shot.z) || player.z,
      vx: Number(shot.vx) || 0,
      vy: Number(shot.vy) || 2,
      vz: Number(shot.vz) || 0,
      ownerId: socket.id,
      active: true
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
  const dt = 0.04;
  const gravity = 18;

  for (const [id, b] of balls.entries()) {
    if (!b.active) continue;

    b.vy -= gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    if (b.x < -ARENA_LIMIT || b.x > ARENA_LIMIT) {
      b.vx *= -0.7;
      b.x = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, b.x));
    }
    if (b.z < -ARENA_LIMIT || b.z > ARENA_LIMIT) {
      b.vz *= -0.7;
      b.z = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, b.z));
    }

    if (b.y <= 0.22) {
      b.y = 0.22;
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
      const dist = Math.hypot(b.x - target.x, b.z - target.z);
      if (dist <= 0.65 && b.y <= target.eyeHeight + 0.25 && b.y >= 0.1) {
        target.hp = Math.max(0, target.hp - 25);
        io.emit('playerHit', { targetId: target.id, hp: target.hp });
        balls.delete(id);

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
      y: 0.22,
      z: (Math.random() - 0.5) * 20,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null,
      active: false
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

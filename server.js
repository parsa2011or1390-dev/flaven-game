
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const ARENA = 18;
const TICK_RATE = 30;

app.use(express.static("public"));

const players = new Map();
const projectiles = [];
const groundBalls = [];

const weapons = {
  ball: {
    name: "Standard Ball",
    price: 0,
    damage: 18,
    cooldown: 500,
    speed: 16,
    ammo: Infinity
  },
  pistol: {
    name: "Pistol",
    price: 100,
    damage: 25,
    cooldown: 350,
    speed: 38,
    ammo: 12
  },
  shotgun: {
    name: "Shotgun",
    price: 250,
    damage: 12,
    cooldown: 900,
    speed: 30,
    ammo: 6
  },
  rifle: {
    name: "Rifle",
    price: 450,
    damage: 15,
    cooldown: 120,
    speed: 48,
    ammo: 30
  },
  bow: {
    name: "Bow",
    price: 200,
    damage: 40,
    cooldown: 900,
    speed: 25,
    ammo: 1
  },
  bomb: {
    name: "Bomb",
    price: 300,
    damage: 45,
    cooldown: 1400,
    speed: 12,
    ammo: 3
  }
};

function randomSpawn() {
  return {
    x: Math.random() * 24 - 12,
    z: Math.random() * 24 - 12
  };
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    health: p.health,
    color: p.color,
    kills: p.kills,
    weapon: p.weapon
  };
}

function createPlayer(socket, name) {
  const spawn = randomSpawn();

  return {
    id: socket.id,
    name: String(name || "Player").slice(0, 18),
    x: spawn.x,
    y: 0,
    z: spawn.z,
    yaw: 0,
    health: 100,
    color: Math.floor(Math.random() * 0xffffff),
    kills: 0,
    deaths: 0,
    coins: 100,
    weapon: "ball",
    owned: ["ball"],
    ammo: {
      ball: Infinity
    },
    lastShot: 0,
    alive: true,
    lastMove: Date.now()
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function respawn(p) {
  const spawn = randomSpawn();

  p.x = spawn.x;
  p.z = spawn.z;
  p.y = 0;
  p.health = 100;
  p.alive = true;
}

function broadcastPlayers() {
  const data = [...players.values()].map(publicPlayer);
  io.emit("playersUpdate", data);
}

function killPlayer(attacker, victim) {
  if (!victim.alive) return;

  victim.alive = false;
  victim.health = 0;
  victim.deaths++;

  if (attacker && attacker.id !== victim.id) {
    attacker.kills++;
    attacker.coins += 25;
  }

  io.emit("playerKilled", {
    killer: attacker?.id || null,
    victim: victim.id
  });

  setTimeout(() => {
    if (players.has(victim.id)) {
      respawn(victim);
      io.to(victim.id).emit("respawned");
    }
  }, 2500);
}

function damagePlayer(attacker, victim, damage) {
  if (!victim.alive) return;
  if (attacker.id === victim.id) return;

  victim.health -= damage;

  io.emit("playerDamaged", {
    attacker: attacker.id,
    victim: victim.id,
    damage,
    health: Math.max(0, victim.health)
  });

  if (victim.health <= 0) {
    killPlayer(attacker, victim);
  }
}

io.on("connection", socket => {
  socket.on("joinGame", name => {
    if (players.size >= 12) {
      socket.emit("serverFull");
      return;
    }

    const player = createPlayer(socket, name);
    players.set(socket.id, player);

    socket.emit("initialState", {
      id: player.id,
      weapons,
      players: [...players.values()].map(publicPlayer),
      groundBalls
    });

    io.emit("playerJoined", publicPlayer(player));
    broadcastPlayers();
  });

  socket.on("move", data => {
    const p = players.get(socket.id);
    if (!p || !p.alive || !data) return;

    const now = Date.now();
    const elapsed = Math.min((now - p.lastMove) / 1000, 0.1);
    p.lastMove = now;

    const nx = Number(data.x);
    const nz = Number(data.z);
    const yaw = Number(data.yaw);

    if (![nx, nz, yaw].every(Number.isFinite)) return;

    // Basic movement sanity check
    const maxDistance = 8 * elapsed + 0.8;

    const moved = Math.hypot(nx - p.x, nz - p.z);

    if (moved > maxDistance) return;

    p.x = clamp(nx, -ARENA, ARENA);
    p.z = clamp(nz, -ARENA, ARENA);
    p.yaw = yaw;
  });

  socket.on("selectWeapon", id => {
    const p = players.get(socket.id);
    if (!p || !weapons[id]) return;
    if (!p.owned.includes(id)) return;

    p.weapon = id;
    socket.emit("weaponSelected", id);
  });

  socket.on("buyWeapon", id => {
    const p = players.get(socket.id);
    const weapon = weapons[id];

    if (!p || !weapon) return;
    if (p.owned.includes(id)) return;
    if (p.coins < weapon.price) return;

    p.coins -= weapon.price;
    p.owned.push(id);
    p.ammo[id] = weapon.ammo;
    p.weapon = id;

    socket.emit("economyUpdate", {
      coins: p.coins,
      owned: p.owned,
      ammo: p.ammo,
      weapon: p.weapon
    });
  });

  socket.on("shoot", data => {
    const p = players.get(socket.id);
    if (!p || !p.alive || !data) return;

    const weapon = weapons[p.weapon];
    if (!weapon) return;

    const now = Date.now();

    if (now - p.lastShot < weapon.cooldown) return;
    p.lastShot = now;

    if (p.weapon !== "ball") {
      if ((p.ammo[p.weapon] || 0) <= 0) {
        socket.emit("emptyAmmo");
        return;
      }

      p.ammo[p.weapon]--;
    }

    let dx = Number(data.dx);
    let dz = Number(data.dz);

    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;

    const length = Math.hypot(dx, dz);
    if (length < 0.001) return;

    dx /= length;
    dz /= length;

    const projectile = {
      id: crypto.randomUUID(),
      owner: p.id,
      weapon: p.weapon,
      x: p.x,
      y: 1.4,
      z: p.z,
      dx,
      dz,
      speed: weapon.speed,
      damage: weapon.damage,
      born: now,
      bomb: p.weapon === "bomb"
    };

    projectiles.push(projectile);

    io.emit("projectileCreated", projectile);
  });

  socket.on("pickupBall", id => {
    const p = players.get(socket.id);
    if (!p) return;

    const index = groundBalls.findIndex(b => b.id === id);
    if (index === -1) return;

    const ball = groundBalls[index];

    if (distance(p, ball) > 2.5) return;

    groundBalls.splice(index, 1);

    p.coins += 2;
    io.emit("ballPickedUp", id);

    socket.emit("economyUpdate", {
      coins: p.coins,
      owned: p.owned,
      ammo: p.ammo,
      weapon: p.weapon
    });
  });

  socket.on("reload", () => {
    const p = players.get(socket.id);
    if (!p) return;

    const weapon = weapons[p.weapon];
    if (!weapon || weapon.ammo === Infinity) return;

    p.ammo[p.weapon] = weapon.ammo;

    socket.emit("ammoUpdated", {
      weapon: p.weapon,
      ammo: p.ammo[p.weapon]
    });
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    io.emit("playerLeft", socket.id);
    broadcastPlayers();
  });
});

function updateProjectiles(dt) {
  const now = Date.now();

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const b = projectiles[i];

    b.x += b.dx * b.speed * dt;
    b.z += b.dz * b.speed * dt;

    let remove = false;

    if (Math.abs(b.x) > ARENA || Math.abs(b.z) > ARENA) {
      remove = true;
    }

    if (now - b.born > 4000) {
      remove = true;
    }

    for (const victim of players.values()) {
      if (!victim.alive || victim.id === b.owner) continue;

      if (Math.hypot(victim.x - b.x, victim.z - b.z) < 0.8) {
        const attacker = players.get(b.owner);

        if (attacker) {
          damagePlayer(attacker, victim, b.damage);
        }

        remove = true;
        break;
      }
    }

    if (remove) {
      if (b.weapon === "ball") {
        groundBalls.push({
          id: b.id,
          x: b.x,
          z: b.z,
          created: now
        });

        io.emit("groundBallCreated", groundBalls[groundBalls.length - 1]);
      }

      projectiles.splice(i, 1);
    }
  }
}

setInterval(() => {
  updateProjectiles(1 / TICK_RATE);

  for (let i = groundBalls.length - 1; i >= 0; i--) {
    if (Date.now() - groundBalls[i].created > 45000) {
      const id = groundBalls[i].id;
      groundBalls.splice(i, 1);
      io.emit("ballRemoved", id);
    }
  }

  io.emit("worldUpdate", {
    projectiles,
    groundBalls
  });
}, 1000 / TICK_RATE);

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    players: players.size,
    uptime: process.uptime()
  });
});

server.listen(PORT, () => {
  console.log(`Flaven server listening on ${PORT}`);
});

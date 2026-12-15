const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const TICK_RATE = 30;
const DT = 1 / TICK_RATE;

const ARENA_LIMIT = 24;
const PLAYER_RADIUS = 0.55;
const BUNKER_HALF_SIZE = 2.1;
const BUNKER_WALL_HEIGHT = 2.4;
const WALL_THICKNESS = 0.35;
const MAX_GROUND_BALLS = 250;

const WEAPONS = {
  std_ball: {
    id: 'std_ball',
    name: 'توپ استاندارد',
    kind: 'ball',
    damage: 24,
    speed: 22,
    upwardVy: 4.5,
    gravity: 16,
    radius: 0.2,
    headshotMult: 1.25
  },
  heavy_ball: {
    id: 'heavy_ball',
    name: 'توپ سنگین',
    kind: 'ball',
    damage: 38,
    speed: 18,
    upwardVy: 5.2,
    gravity: 19,
    radius: 0.25,
    headshotMult: 1.35
  },
  bomb: {
    id: 'bomb',
    name: 'بمب پرتابی',
    kind: 'bomb',
    damage: 55,
    speed: 16,
    upwardVy: 6.5,
    gravity: 17,
    radius: 0.22,
    fuseMs: 1400,
    blastRadius: 5.2,
    headshotMult: 1.0
  },
  pistol: {
    id: 'pistol',
    name: 'تپانچه',
    kind: 'gun',
    damage: 22,
    speed: 46,
    upwardVy: 0.5,
    gravity: 4,
    radius: 0.08,
    headshotMult: 1.75
  },
  shotgun: {
    id: 'shotgun',
    name: 'شات‌گان',
    kind: 'gun',
    damage: 18,
    speed: 40,
    upwardVy: 0.6,
    gravity: 6,
    radius: 0.08,
    headshotMult: 1.45
  }
};

const BUNKERS = [
  { id: 'b1', x: -8, z: -8, yaw: Math.PI * 0.25 },
  { id: 'b2', x: 8, z: -8, yaw: -Math.PI * 0.25 },
  { id: 'b3', x: -8, z: 8, yaw: Math.PI * 0.75 },
  { id: 'b4', x: 8, z: 8, yaw: -Math.PI * 0.75 },
  { id: 'b5', x: 0, z: 0, yaw: 0 }
];

const players = new Map();
const balls = [];
let groundBalls = [];
let nextPlayerId = 1;
let nextBallId = 1;
let nextGroundBallId = 1;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function clampPosition(x, z, margin = PLAYER_RADIUS) {
  const limit = ARENA_LIMIT - margin;
  return {
    x: clamp(x, -limit, limit),
    z: clamp(z, -limit, limit)
  };
}

function toLocalBunker(wx, wz, bunker) {
  const dx = wx - bunker.x;
  const dz = wz - bunker.z;
  const cos = Math.cos(-bunker.yaw);
  const sin = Math.sin(-bunker.yaw);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos
  };
}

function toWorldBunker(lx, lz, bunker) {
  const cos = Math.cos(bunker.yaw);
  const sin = Math.sin(bunker.yaw);
  return {
    x: bunker.x + (lx * cos - lz * sin),
    z: bunker.z + (lx * sin + lz * cos)
  };
}

function spawnGroundBall(x, z, weaponId = 'std_ball') {
  const safeWeaponId = weaponId === 'heavy_ball' ? 'heavy_ball' : 'std_ball';
  const clamped = clampPosition(x, z, 0.3);

  if (groundBalls.length >= MAX_GROUND_BALLS) {
    groundBalls = groundBalls.slice(-(MAX_GROUND_BALLS - 1));
  }

  groundBalls.push({
    id: `gb_${nextGroundBallId++}`,
    weaponId: safeWeaponId,
    x: clamped.x,
    y: safeWeaponId === 'heavy_ball' ? 0.25 : 0.2,
    z: clamped.z,
    createdAt: Date.now()
  });
}

function seedInitialGroundBalls() {
  groundBalls = [];
  const spots = [
    { x: -4, z: 0, w: 'std_ball' },
    { x: 4, z: 0, w: 'std_ball' },
    { x: 0, z: -5, w: 'heavy_ball' },
    { x: 0, z: 5, w: 'std_ball' }
  ];
  for (const s of spots) {
    spawnGroundBall(s.x, s.z, s.w);
  }
}

function createPlayer(name = 'Player') {
  const id = `p_${nextPlayerId++}`;
  const angle = Math.random() * Math.PI * 2;
  const radius = 10 + Math.random() * 6;
  const pos = clampPosition(Math.cos(angle) * radius, Math.sin(angle) * radius);

  return {
    id,
    name: String(name || 'Player').slice(0, 20),
    x: pos.x,
    y: 0,
    z: pos.z,
    vx: 0,
    vy: 0,
    vz: 0,
    kbVx: 0,
    kbVz: 0,
    yaw: Math.atan2(-pos.x, -pos.z),
    pitch: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    crouchRatio: 0,
    weaponId: 'std_ball',
    score: 0,
    deaths: 0,
    lastShotAt: 0,
    lastSeen: Date.now()
  };
}

function applyDamageToPlayer({
  victim,
  attacker,
  rawDamage,
  dirX,
  dirZ,
  kbFactor = 1,
  isHeadshot = false,
  now = Date.now()
}) {
  if (!victim || !victim.alive || victim.hp <= 0) return;

  victim.hp = Math.max(0, victim.hp - rawDamage);

  const len = Math.hypot(dirX, dirZ) || 1;
  victim.kbVx += (dirX / len) * 5.5 * kbFactor;
  victim.kbVz += (dirZ / len) * 5.5 * kbFactor;
  if (victim.y <= 0.01) {
    victim.vy = Math.max(victim.vy, 2.5 * Math.min(1.3, kbFactor));
  }

  if (victim.hp <= 0) {
    victim.alive = false;
    victim.deaths += 1;
    victim.respawnAt = now + 3000;
    if (attacker && attacker.id !== victim.id) {
      attacker.score += isHeadshot ? 150 : 100;
    }
  }
}

function detonateBomb(bomb, now = Date.now()) {
  for (const p of players.values()) {
    if (!p.alive || p.hp <= 0) continue;
    const dx = p.x - bomb.x;
    const dz = p.z - bomb.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= bomb.blastRadius) {
      const falloff = Math.max(0.2, 1 - dist / bomb.blastRadius);
      const dmg = Math.max(8, Math.round(bomb.damage * falloff));
      const len = dist || 1;
      applyDamageToPlayer({
        victim: p,
        attacker: players.get(bomb.ownerId),
        rawDamage: dmg,
        dirX: dx / len,
        dirZ: dz / len,
        kbFactor: 1.6 * falloff,
        weaponName: bomb.weaponName,
        now
      });
    }
  }
}

function throwOrFire(player, payload = {}) {
  const now = Date.now();
  const weaponId = WEAPONS[payload.weaponId]
    ? payload.weaponId
    : WEAPONS[player.weaponId]
    ? player.weaponId
    : 'std_ball';
  const w = WEAPONS[weaponId];

  const cooldown = w.kind === 'gun' ? 220 : 340;
  if (now - player.lastShotAt < cooldown) return;
  player.lastShotAt = now;

  const yaw = typeof payload.yaw === 'number' && Number.isFinite(payload.yaw) ? payload.yaw : player.yaw;
  const pitch =
    typeof payload.pitch === 'number' && Number.isFinite(payload.pitch)
      ? clamp(payload.pitch, -1.2, 1.2)
      : player.pitch;
  player.yaw = yaw;
  player.pitch = pitch;

  const forwardX = -Math.sin(yaw) * Math.cos(pitch);
  const forwardY = Math.sin(pitch);
  const forwardZ = -Math.cos(yaw) * Math.cos(pitch);

  const eyeHeight = 1.65 * (1 - (player.crouchRatio || 0) * 0.42);
  const startX = player.x + -Math.sin(yaw) * 0.7;
  const startY = Math.max(0.45, eyeHeight + forwardY * 0.45);
  const startZ = player.z + -Math.cos(yaw) * 0.7;

  balls.push({
    id: `b_${nextBallId++}`,
    ownerId: player.id,
    weaponId: w.id,
    weaponName: w.name,
    kind: w.kind,
    x: startX,
    y: startY,
    z: startZ,
    vx: forwardX * w.speed + player.vx * 0.25,
    vy: forwardY * w.speed + w.upwardVy,
    vz: forwardZ * w.speed + player.vz * 0.25,
    gravity: w.gravity,
    radius: w.radius,
    damage: w.damage,
    headshotMult: w.headshotMult,
    detonateAt: w.kind === 'bomb' ? now + w.fuseMs : 0,
    blastRadius: w.blastRadius || 0,
    rotX: 0,
    rotZ: 0,
    bounces: 0,
    groundedTime: 0,
    lastHitPlayerId: null,
    lastHitAt: 0,
    createdAt: now
  });
}

function stepPhysics(dt = DT) {
  const now = Date.now();

  for (const [id, p] of players.entries()) {
    if (now - p.lastSeen > 15000) {
      players.delete(id);
      continue;
    }

    if (!p.alive) {
      if (p.respawnAt && now >= p.respawnAt) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 10 + Math.random() * 6;
        const pos = clampPosition(Math.cos(angle) * radius, Math.sin(angle) * radius);
        p.x = pos.x;
        p.y = 0;
        p.z = pos.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.kbVx = 0;
        p.kbVz = 0;
        p.hp = p.maxHp;
        p.alive = true;
        p.respawnAt = 0;
      }
      continue;
    }

    p.kbVx *= Math.pow(0.02, dt);
    p.kbVz *= Math.pow(0.02, dt);
    if (Math.abs(p.kbVx) < 0.05) p.kbVx = 0;
    if (Math.abs(p.kbVz) < 0.05) p.kbVz = 0;

    p.x += p.kbVx * dt;
    p.z += p.kbVz * dt;

    p.vy -= 22 * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
    }

    const clamped = clampPosition(p.x, p.z);
    p.x = clamped.x;
    p.z = clamped.z;
  }

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];

    if (b.kind === 'bomb' && b.detonateAt > 0 && now >= b.detonateAt) {
      detonateBomb(b, now);
      balls.splice(i, 1);
      continue;
    }

    const prevX = b.x;
    const prevZ = b.z;

    b.vy -= b.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    b.rotX += (b.vz / Math.max(0.08, b.radius)) * dt;
    b.rotZ -= (b.vx / Math.max(0.08, b.radius)) * dt;

    if (b.x - b.radius < -ARENA_LIMIT) {
      b.x = -ARENA_LIMIT + b.radius;
      b.vx = Math.abs(b.vx) * 0.72;
    } else if (b.x + b.radius > ARENA_LIMIT) {
      b.x = ARENA_LIMIT - b.radius;
      b.vx = -Math.abs(b.vx) * 0.72;
    }

    if (b.z - b.radius < -ARENA_LIMIT) {
      b.z = -ARENA_LIMIT + b.radius;
      b.vz = Math.abs(b.vz) * 0.72;
    } else if (b.z + b.radius > ARENA_LIMIT) {
      b.z = ARENA_LIMIT - b.radius;
      b.vz = -Math.abs(b.vz) * 0.72;
    }

    for (const bunker of BUNKERS) {
      if (b.y - b.radius > BUNKER_WALL_HEIGHT) continue;
      if (
        Math.abs(b.x - bunker.x) > BUNKER_HALF_SIZE + 0.6 ||
        Math.abs(b.z - bunker.z) > BUNKER_HALF_SIZE + 0.6
      ) {
        continue;
      }
      const { lx, lz } = toLocalBunker(b.x, b.z, bunker);
      const half = BUNKER_HALF_SIZE;
      const wt = WALL_THICKNESS * 0.5 + b.radius;

      let hitWall = false;
      let nLx = lx;
      let nLz = lz;

      if (Math.abs(lx) <= half + wt && Math.abs(lz - -half) < wt) {
        nLz = lz <= -half ? -half - wt : -half + wt;
        hitWall = true;
      } else if (lz >= -half - wt && lz <= half + wt && Math.abs(lx - -half) < wt) {
        nLx = lx <= -half ? -half - wt : -half + wt;
        hitWall = true;
      } else if (lz >= -half - wt && lz <= half + wt && Math.abs(lx - half) < wt) {
        nLx = lx >= half ? half + wt : half - wt;
        hitWall = true;
      }

      if (hitWall) {
        const worldPos = toWorldBunker(nLx, nLz, bunker);
        b.x = worldPos.x;
        b.z = worldPos.z;
        b.vx *= -0.65;
        b.vz *= -0.65;
      }
    }

    let hitGround = false;
    if (b.y - b.radius <= 0) {
      b.y = b.radius;
      hitGround = true;

      if (b.kind === 'bomb') {
        b.vy = Math.abs(b.vy) * 0.35;
        b.vx *= 0.65;
        b.vz *= 0.65;
      } else if (b.kind === 'gun') {
        balls.splice(i, 1);
        continue;
      } else {
        b.vy = Math.abs(b.vy) * 0.68;
        b.vx *= 0.82;
        b.vz *= 0.82;
        if (b.vy < 1.1) {
          b.vy = 0;
        }
      }
    }

    let hitPlayer = null;
    let isHeadshot = false;
    for (const p of players.values()) {
      if (!p.alive || p.hp <= 0) continue;
      if (p.id === b.ownerId && now - b.createdAt < 150) continue;
      if (b.kind === 'ball' && b.lastHitPlayerId === p.id && now - (b.lastHitAt || 0) < 450) continue;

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
      const kbFactor = b.weaponId === 'heavy_ball' ? 1.35 : b.kind === 'gun' ? 0.5 : 0.9;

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
        b.lastHitPlayerId = hitPlayer.id;
        b.lastHitAt = now;
        const outX = b.x - hitPlayer.x;
        const outZ = b.z - hitPlayer.z;
        const outLen = Math.hypot(outX, outZ) || 1;
        const bounceSpeed = Math.max(3.0, Math.min(14, Math.hypot(b.vx, b.vz) * 0.55));
        b.vx = (outX / outLen) * bounceSpeed;
        b.vz = (outZ / outLen) * bounceSpeed;
        b.vy = Math.max(1.8, Math.abs(b.vy) * 0.55);
        const clampedOut = clampPosition(
          hitPlayer.x + (outX / outLen) * (PLAYER_RADIUS + b.radius + 0.1),
          hitPlayer.z + (outZ / outLen) * (PLAYER_RADIUS + b.radius + 0.1),
          b.radius
        );
        b.x = clampedOut.x;
        b.z = clampedOut.z;
        b.groundedTime = 0;
        continue;
      }

      balls.splice(i, 1);
      continue;
    }

    if (b.kind === 'ball') {
      const horizSpeed = Math.hypot(b.vx, b.vz);
      if (hitGround && Math.abs(b.vy) < 1.2 && horizSpeed < 2.2) {
        b.groundedTime += dt;
      } else {
        b.groundedTime = 0;
      }

      if (b.groundedTime >= 0.35) {
        spawnGroundBall(b.x, b.z, b.weaponId);
        balls.splice(i, 1);
      }
    }
  }
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res, urlPath) {
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
  };

  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (pathname === '/api/join' && req.method === 'POST') {
    try {
      const body = await parseJsonBody(req);
      const player = createPlayer(body.name);
      players.set(player.id, player);
      return sendJson(res, 200, { playerId: player.id, player });
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON' });
    }
  }

  if (pathname === '/api/update' && req.method === 'POST') {
    try {
      const body = await parseJsonBody(req);
      const player = players.get(body.playerId);
      if (!player) return sendJson(res, 404, { error: 'Player not found' });

      player.lastSeen = Date.now();
      if (player.alive) {
        if (typeof body.x === 'number' && typeof body.z === 'number') {
          const clamped = clampPosition(body.x, body.z);
          player.x = clamped.x + player.kbVx * DT;
          player.z = clamped.z + player.kbVz * DT;
          const finalPos = clampPosition(player.x, player.z);
          player.x = finalPos.x;
          player.z = finalPos.z;
        }
        if (typeof body.vx === 'number') player.vx = clamp(body.vx, -20, 20);
        if (typeof body.vz === 'number') player.vz = clamp(body.vz, -20, 20);
        if (typeof body.yaw === 'number') player.yaw = body.yaw;
        if (typeof body.pitch === 'number') player.pitch = clamp(body.pitch, -1.2, 1.2);
        if (typeof body.crouchRatio === 'number') player.crouchRatio = clamp(body.crouchRatio, 0, 1);
      }
      if (typeof body.weaponId === 'string' && WEAPONS[body.weaponId]) {
        player.weaponId = body.weaponId;
      }
      if (body.shoot) {
        throwOrFire(player, body);
      }
      if (typeof body.pickupGroundBallId === 'string') {
        const idx = groundBalls.findIndex((g) => g.id === body.pickupGroundBallId);
        if (idx !== -1) {
          const gb = groundBalls[idx];
          groundBalls.splice(idx, 1);
          player.weaponId = gb.weaponId;
        }
      }

      return sendJson(res, 200, { ok: true, player });
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON' });
    }
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    const pid = parsedUrl.searchParams.get('playerId');
    if (pid && players.has(pid)) {
      players.get(pid).lastSeen = Date.now();
    }

    return sendJson(res, 200, {
      now: Date.now(),
      players: Array.from(players.values()),
      balls,
      groundBalls,
      bunkers: BUNKERS
    });
  }

  if (pathname === '/api/reset-balls' && req.method === 'POST') {
    balls.length = 0;
    seedInitialGroundBalls();
    return sendJson(res, 200, { ok: true, groundBalls });
  }

  serveStatic(req, res, pathname);
});

seedInitialGroundBalls();
setInterval(() => stepPhysics(DT), 1000 / TICK_RATE);

server.listen(PORT, '0.0.0.0', () => {
  const token = crypto.randomBytes(3).toString('hex');
  console.log(`Server running on http://0.0.0.0:${PORT} (session ${token})`);
});

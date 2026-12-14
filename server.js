<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="icon" href="data:," />
  <title>Flaven 3D</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      overflow: hidden;
      background: #1b2433;
      color: #f3f4f6;
      font-family: Tahoma, sans-serif;
      user-select: none;
      -webkit-user-select: none;
    }
    input {
      user-select: text;
      -webkit-user-select: text;
      font-family: Tahoma, sans-serif;
    }
    #hud {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 10;
    }
    .hud-box {
      position: absolute;
      background: rgba(24, 34, 48, 0.72);
      border: 1px solid rgba(226, 232, 240, 0.22);
      border-radius: 10px;
      padding: 8px 14px;
      font-size: 13px;
      backdrop-filter: blur(4px);
    }
    #stats {
      top: 14px;
      right: 14px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 152px;
    }
    #controls-top {
      top: 14px;
      left: 14px;
      display: flex;
      gap: 8px;
      pointer-events: auto;
    }
    button {
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 12px;
      cursor: pointer;
    }
    button:hover { background: #1d4ed8; }
    #crosshair {
      position: fixed;
      top: 50%;
      left: 50%;
      width: 18px;
      height: 18px;
      margin: -9px 0 0 -9px;
      border: 1.5px solid rgba(226, 232, 240, 0.65);
      border-radius: 50%;
      z-index: 10;
      pointer-events: none;
    }
    #crosshair::after {
      content: '';
      position: absolute;
      top: 50%;
      left: 50%;
      width: 4px;
      height: 4px;
      margin: -2px 0 0 -2px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.8);
    }
    #msg {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(17, 24, 39, 0.88);
      padding: 8px 16px;
      border-radius: 10px;
      font-size: 12px;
      z-index: 10;
      pointer-events: none;
      text-align: center;
      max-width: 92vw;
    }

    #name-modal {
      position: fixed;
      inset: 0;
      background: rgba(10, 14, 22, 0.86);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 30;
    }
    #name-card {
      background: #1e2636;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 14px;
      padding: 20px;
      width: 90%;
      max-width: 320px;
      text-align: center;
    }
    #name-card h3 { margin: 0 0 12px; font-size: 16px; }
    #name-input {
      width: 100%;
      padding: 9px 12px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: #111827;
      color: #fff;
      font-size: 14px;
      margin-bottom: 12px;
      outline: none;
    }
    #name-submit { width: 100%; padding: 9px; font-size: 14px; }

    #shop-modal {
      position: fixed;
      inset: 0;
      background: rgba(9, 13, 22, 0.78);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 25;
    }
    #shop-modal.open { display: flex; }
    #shop-card {
      background: #1a2436;
      border: 1px solid rgba(96, 165, 250, 0.35);
      border-radius: 14px;
      padding: 16px;
      width: 94%;
      max-width: 540px;
      max-height: 84vh;
      overflow-y: auto;
    }
    .shop-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.12);
      padding-bottom: 8px;
    }
    .shop-header h3 { margin: 0; font-size: 15px; }
    .shop-coins {
      background: rgba(250, 204, 21, 0.16);
      color: #fde047;
      border: 1px solid rgba(250, 204, 21, 0.35);
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: bold;
    }
    .shop-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 10px;
      padding: 8px 10px;
      margin-bottom: 8px;
      font-size: 12px;
    }
    .shop-info { display: flex; flex-direction: column; gap: 2px; }
    .shop-sub { color: #94a3b8; font-size: 11px; }
    .shop-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .btn-buy { background: #16a34a; }
    .btn-buy:hover { background: #15803d; }
    .btn-ammo { background: #d97706; }
    .btn-ammo:hover { background: #b45309; }
    .btn-equip { background: #2563eb; }
    .btn-close { background: #475569; }
    .btn-close:hover { background: #334155; }

    #chat-box {
      position: fixed;
      bottom: 68px;
      right: 14px;
      width: 280px;
      z-index: 15;
      pointer-events: none;
    }
    #chat-messages {
      max-height: 150px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 6px;
      font-size: 12px;
    }
    .chat-line {
      background: rgba(15, 20, 30, 0.72);
      padding: 5px 8px;
      border-radius: 6px;
      word-break: break-word;
      cursor: pointer;
      pointer-events: auto;
      border: 1px solid transparent;
    }
    .chat-line:hover { border-color: rgba(96, 165, 250, 0.45); }
    .chat-sys {
      color: #9ca3af;
      font-style: italic;
      cursor: default;
      pointer-events: none;
    }
    .chat-reply-quote {
      font-size: 11px;
      color: #cbd5e1;
      background: rgba(255, 255, 255, 0.07);
      border-right: 2px solid #60a5fa;
      padding: 2px 6px;
      margin-bottom: 3px;
      border-radius: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #reply-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      background: rgba(30, 41, 59, 0.92);
      border-right: 3px solid #60a5fa;
      border-radius: 6px;
      padding: 4px 8px;
      margin-bottom: 5px;
      font-size: 11px;
      color: #e2e8f0;
      pointer-events: auto;
    }
    #reply-bar.active { display: flex; }
    #reply-cancel {
      background: transparent;
      color: #fca5a5;
      padding: 0 4px;
      font-size: 13px;
      line-height: 1;
    }
    #reply-cancel:hover { background: transparent; color: #f87171; }
    #chat-form {
      display: flex;
      gap: 6px;
      pointer-events: auto;
    }
    #chat-input {
      flex: 1;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: rgba(17, 24, 39, 0.88);
      color: #fff;
      font-size: 12px;
      outline: none;
    }

    #touch-controls {
      position: fixed;
      inset: 0;
      z-index: 9;
      pointer-events: none;
      display: none;
    }
    .touch-pad {
      position: absolute;
      bottom: 24px;
      width: 120px;
      height: 120px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.2);
      pointer-events: auto;
      touch-action: none;
    }
    #stick { left: 24px; }
    #look-area {
      position: absolute;
      top: 0;
      right: 0;
      width: 55%;
      height: 100%;
      pointer-events: auto;
      touch-action: none;
    }
    #fire-btn {
      position: absolute;
      bottom: 36px;
      left: 165px;
      width: 68px;
      height: 68px;
      border-radius: 50%;
      background: rgba(220, 38, 38, 0.82);
      font-size: 13px;
      pointer-events: auto;
      touch-action: none;
    }
    #crouch-btn {
      position: absolute;
      bottom: 118px;
      left: 174px;
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: rgba(55, 65, 81, 0.85);
      font-size: 11px;
      pointer-events: auto;
      touch-action: none;
    }
    #pickup-btn {
      position: absolute;
      bottom: 36px;
      left: 245px;
      width: 62px;
      height: 62px;
      border-radius: 50%;
      background: rgba(16, 185, 129, 0.85);
      font-size: 12px;
      pointer-events: auto;
      touch-action: none;
    }
    @media (hover: none) and (pointer: coarse) {
      #touch-controls { display: block; }
    }
  </style>
</head>
<body>
  <div id="name-modal">
    <form id="name-card">
      <h3>اسمت رو وارد کن</h3>
      <input id="name-input" type="text" maxlength="16" placeholder="مثلاً: پارسا" autocomplete="off" />
      <button id="name-submit" type="submit">شروع بازی</button>
    </form>
  </div>

  <div id="shop-modal">
    <div id="shop-card">
      <div class="shop-header">
        <h3>بازار کوچک سلاح و مهمات</h3>
        <div class="shop-coins">سکه: <span id="shop-coins-val">10</span></div>
      </div>
      <div id="shop-items"></div>
      <div style="text-align:left; margin-top:8px;">
        <button id="shop-close-btn" class="btn-close" type="button">بستن (B / ESC)</button>
      </div>
    </div>
  </div>

  <div id="hud">
    <div id="stats" class="hud-box">
      <div>جان: <strong id="hp-val">100</strong></div>
      <div>سکه: <strong id="coins-val" style="color:#fde047;">10</strong></div>
      <div>سلاح: <strong id="weapon-val">ندارد</strong></div>
      <div>تعداد / تیر: <strong id="ammo-val">-</strong></div>
      <div>حذف‌ها: <strong id="kills-val">0</strong></div>
      <div>نشستن: <strong id="crouch-val">0%</strong></div>
    </div>
    <div id="controls-top" class="hud-box">
      <button id="shop-open-btn" type="button">بازار (B)</button>
      <button id="reload-btn" type="button">ریلود (R)</button>
      <button id="sens-btn" type="button">حساسیت: نرمال</button>
    </div>
  </div>

  <div id="chat-box">
    <div id="chat-messages"></div>
    <div id="reply-bar">
      <span id="reply-preview"></span>
      <button id="reply-cancel" type="button" title="لغو ریپلای">×</button>
    </div>
    <form id="chat-form">
      <input id="chat-input" type="text" maxlength="120" placeholder="Enter یا T برای چت..." autocomplete="off" />
      <button type="submit">ارسال</button>
    </form>
  </div>

  <div id="crosshair"></div>
  <div id="msg">1-6 سلاح • B بازار • E برداشتن توپ • R ریلود • Shift+WASD دویدن • F چراغ</div>

  <div id="touch-controls">
    <div id="look-area"></div>
    <div id="stick" class="touch-pad"></div>
    <button id="crouch-btn">نشستن</button>
    <button id="fire-btn">شلیک</button>
    <button id="pickup-btn">برداشتن</button>
  </div>

  <script src="/socket.io/socket.io.js"></script>
  <script type="importmap">
    {
      "imports": {
        "three": "/three/build/three.module.js"
      }
    }
  </script>
  <script type="module">
    import * as THREE from 'three';

    const STORAGE_KEY = 'flaven_save_v1';
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const state = {
      kills: Number(saved.kills) || 0,
      sensIndex: Number(saved.sensIndex) || 1,
      playerName: typeof saved.playerName === 'string' ? saved.playerName : ''
    };
    const sensitivities = [0.0014, 0.0022, 0.0034];
    const sensNames = ['کم', 'نرمال', 'زیاد'];

    const EYE_STAND = 1.55;
    const EYE_CROUCH = 0.62;
    const PICKUP_MAX_DIST = 2.4;

    const hpEl = document.getElementById('hp-val');
    const coinsEl = document.getElementById('coins-val');
    const shopCoinsEl = document.getElementById('shop-coins-val');
    const weaponEl = document.getElementById('weapon-val');
    const ammoEl = document.getElementById('ammo-val');
    const killsEl = document.getElementById('kills-val');
    const crouchEl = document.getElementById('crouch-val');
    const msgEl = document.getElementById('msg');
    const sensBtn = document.getElementById('sens-btn');
    const shopOpenBtn = document.getElementById('shop-open-btn');
    const reloadBtn = document.getElementById('reload-btn');
    const shopModal = document.getElementById('shop-modal');
    const shopItemsEl = document.getElementById('shop-items');
    const shopCloseBtn = document.getElementById('shop-close-btn');

    const nameModal = document.getElementById('name-modal');
    const nameCard = document.getElementById('name-card');
    const nameInput = document.getElementById('name-input');
    const chatMessages = document.getElementById('chat-messages');
    const replyBar = document.getElementById('reply-bar');
    const replyPreview = document.getElementById('reply-preview');
    const replyCancel = document.getElementById('reply-cancel');
    const chatForm = document.getElementById('chat-form');
    const chatInput = document.getElementById('chat-input');

    let activeReply = null;
    let shopZone = { x: -13.5, z: -13.5, radius: 3.6 };
    let weaponsCatalog = [];

    const econ = {
      coins: 10,
      activeWeapon: null,
      ownedWeapons: {},
      ammoState: {},
      ballCounts: { std_ball: 0, heavy_ball: 0 },
      reloadingUntil: 0
    };

    function getWeaponById(id) {
      return weaponsCatalog.find((w) => w.id === id) || null;
    }

    function getWeaponCount(w) {
      if (!w) return 0;
      if (w.kind === 'ball') return econ.ballCounts[w.id] || 0;
      const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
      return st.mag + st.reserve;
    }

    function updateEconomyHud() {
      coinsEl.textContent = econ.coins;
      shopCoinsEl.textContent = econ.coins;

      const w = getWeaponById(econ.activeWeapon);
      if (!w) {
        weaponEl.textContent = 'ندارد';
        ammoEl.textContent = '-';
      } else {
        weaponEl.textContent = `[${w.slot}] ${w.name}`;
        if (w.kind === 'ball') {
          const cnt = econ.ballCounts[w.id] || 0;
          ammoEl.textContent = `${cnt} دونه`;
        } else {
          const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };
          const isReloading = econ.reloadingUntil > Date.now();
          ammoEl.textContent = isReloading
            ? 'در حال ریلود...'
            : `${st.mag} / ${st.reserve}`;
        }
      }

      if (shopModal.classList.contains('open')) {
        renderShopItems();
      }
    }

    function renderShopItems() {
      shopItemsEl.innerHTML = '';
      for (const w of weaponsCatalog) {
        const isBall = w.kind === 'ball';
        const ballCnt = econ.ballCounts[w.id] || 0;
        const owned = isBall ? ballCnt > 0 : Boolean(econ.ownedWeapons[w.id]);
        const equipped = econ.activeWeapon === w.id;
        const st = econ.ammoState[w.id] || { mag: 0, reserve: 0 };

        const row = document.createElement('div');
        row.className = 'shop-row';

        const info = document.createElement('div');
        info.className = 'shop-info';
        const hitNote = isBall
          ? `پرتابیِ تک‌تایی، قل‌خور و برگشتی • موجودی: ${ballCnt} دونه • با E از زمین برداشته می‌شود`
          : 'فقط برخورد دقیق با بدن';

        info.innerHTML = `
          <div><strong>[${w.slot}] ${w.name}</strong> — دمیج: <strong>${w.damage}</strong></div>
          <div class="shop-sub">${hitNote} • قیمت: ${w.price} سکه${
            w.kind === 'gun' ? ` • تیر (${st.mag}/${st.reserve}): بسته ${w.packSize}تایی = ${w.packPrice} سکه` : ''
          }</div>
        `;

        const actions = document.createElement('div');
        actions.className = 'shop-actions';

        if (isBall) {
          const buyOneBtn = document.createElement('button');
          buyOneBtn.type = 'button';
          buyOneBtn.className = 'btn-buy';
          buyOneBtn.textContent = `خرید ۱ دونه (${w.price})`;
          buyOneBtn.disabled = econ.coins < w.price;
          buyOneBtn.addEventListener('click', () => {
            socket.emit('buyItem', { type: 'weapon', weaponId: w.id });
          });
          actions.appendChild(buyOneBtn);

          if (ballCnt > 0 && !equipped) {
            const eqBtn = document.createElement('button');
            eqBtn.type = 'button';
            eqBtn.className = 'btn-equip';
            eqBtn.textContent = 'انتخاب';
            eqBtn.addEventListener('click', () => {
              socket.emit('selectWeapon', w.id);
            });
            actions.appendChild(eqBtn);
          } else if (equipped && ballCnt > 0) {
            const badge = document.createElement('span');
            badge.style.color = '#60a5fa';
            badge.style.fontSize = '11px';
            badge.textContent = 'در دست';
            actions.appendChild(badge);
          }
        } else {
          if (!owned) {
            const buyBtn = document.createElement('button');
            buyBtn.type = 'button';
            buyBtn.className = 'btn-buy';
            buyBtn.textContent = `خرید (${w.price})`;
            buyBtn.disabled = econ.coins < w.price;
            buyBtn.addEventListener('click', () => {
              socket.emit('buyItem', { type: 'weapon', weaponId: w.id });
            });
            actions.appendChild(buyBtn);
          } else if (!equipped) {
            const eqBtn = document.createElement('button');
            eqBtn.type = 'button';
            eqBtn.className = 'btn-equip';
            eqBtn.textContent = 'انتخاب';
            eqBtn.addEventListener('click', () => {
              socket.emit('selectWeapon', w.id);
            });
            actions.appendChild(eqBtn);
          } else {
            const badge = document.createElement('span');
            badge.style.color = '#60a5fa';
            badge.style.fontSize = '11px';
            badge.textContent = 'در دست';
            actions.appendChild(badge);
          }

          const ammoBtn = document.createElement('button');
          ammoBtn.type = 'button';
          ammoBtn.className = 'btn-ammo';
          ammoBtn.textContent = `+${w.packSize} تیر (${w.packPrice})`;
          ammoBtn.disabled = !owned || econ.coins < w.packPrice;
          ammoBtn.addEventListener('click', () => {
            socket.emit('buyItem', { type: 'ammo', weaponId: w.id });
          });
          actions.appendChild(ammoBtn);
        }

        row.appendChild(info);
        row.appendChild(actions);
        shopItemsEl.appendChild(row);
      }
    }

    function openShop() {
      if (!me.joined || !me.alive) return;
      keys.clear();
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      renderShopItems();
      shopModal.classList.add('open');
    }

    function closeShop() {
      shopModal.classList.remove('open');
      if (me.joined && !isTyping() && !('ontouchstart' in window)) {
        renderer.domElement.requestPointerLock?.();
      }
    }

    shopOpenBtn.addEventListener('click', () => {
      if (shopModal.classList.contains('open')) closeShop();
      else openShop();
    });
    shopCloseBtn.addEventListener('click', closeShop);
    reloadBtn.addEventListener('click', () => socket.emit('reloadWeapon'));

    function setReplyTarget(target) {
      activeReply = target ? { name: target.name, text: target.text.slice(0, 45) } : null;
      if (activeReply) {
        replyPreview.textContent = `ریپلای به ${activeReply.name}: ${activeReply.text}`;
        replyBar.classList.add('active');
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
        chatInput.focus();
      } else {
        replyPreview.textContent = '';
        replyBar.classList.remove('active');
      }
    }

    replyCancel.addEventListener('click', () => setReplyTarget(null));

    nameInput.value = state.playerName;
    nameInput.focus();

    killsEl.textContent = state.kills;
    sensBtn.textContent = `حساسیت: ${sensNames[state.sensIndex]}`;

    function saveLocal() {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function isTyping() {
      const active = document.activeElement;
      return active === nameInput || active === chatInput;
    }

    sensBtn.addEventListener('click', () => {
      state.sensIndex = (state.sensIndex + 1) % sensitivities.length;
      sensBtn.textContent = `حساسیت: ${sensNames[state.sensIndex]}`;
      saveLocal();
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x2a394f);
    scene.fog = new THREE.Fog(0x2a394f, 30, 65);

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 120);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    document.body.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x243447, 1.55);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
    dirLight.position.set(8, 16, 10);
    scene.add(dirLight);

    const fpRig = new THREE.Group();
    camera.add(fpRig);

    const fpArmPivot = new THREE.Group();
    fpArmPivot.position.set(0.32, -0.31, -0.4);
    fpArmPivot.rotation.set(0.38, -0.2, 0.08);
    fpRig.add(fpArmPivot);

    const fpSkinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
    const fpSleeveMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 });
    const fpGunMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.4 });
    const fpMagMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });

    const fpUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.09), fpSleeveMat);
    fpUpperArm.position.set(0, -0.03, 0.03);
    fpArmPivot.add(fpUpperArm);

    const fpLowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.22, 0.082), fpSkinMat);
    fpLowerArm.position.set(0, -0.22, -0.02);
    fpArmPivot.add(fpLowerArm);

    const fpHeldBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
    );
    fpHeldBall.position.set(-0.015, -0.3, -0.085);
    fpArmPivot.add(fpHeldBall);

    const fpGunGroup = new THREE.Group();
    fpGunGroup.position.set(-0.02, -0.31, -0.14);
    const fpGunBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.28), fpGunMat);
    fpGunGroup.add(fpGunBody);
    const fpGunMag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.07), fpMagMat);
    fpGunMag.position.set(0, -0.09, -0.02);
    fpGunGroup.add(fpGunMag);
    fpArmPivot.add(fpGunGroup);

    let fpSwingProgress = 0;

    function triggerFirstPersonSwing() {
      fpSwingProgress = 0.001;
    }

    function triggerOtherPlayerSwing(playerId) {
      const mesh = otherMeshes.get(playerId);
      if (mesh && mesh.userData) {
        mesh.userData.swingProgress = 0.001;
      }
      const target = otherTargets.get(playerId);
      if (target) {
        target.pendingSwing = true;
      }
    }

    function triggerOtherPlayerReload(playerId) {
      const mesh = otherMeshes.get(playerId);
      if (mesh && mesh.userData) {
        mesh.userData.reloadProgress = 0.001;
      }
    }

    function updateFirstPersonHand(dt, moveSpeedRatio, crouchRatio, alive, joined) {
      const visible = Boolean(alive && joined);
      fpRig.visible = visible;
      if (!visible) return;

      const w = getWeaponById(econ.activeWeapon);
      const count = getWeaponCount(w);
      const isBall = w?.kind === 'ball' && count > 0;
      const isGun = w?.kind === 'gun';

      fpHeldBall.visible = Boolean(isBall);
      if (isBall) {
        if (w.id === 'heavy_ball') {
          fpHeldBall.material.color.setHex(0xf97316);
          fpHeldBall.scale.setScalar(1.25);
        } else {
          fpHeldBall.material.color.setHex(0xfacc15);
          fpHeldBall.scale.setScalar(1.0);
        }
      }
      fpGunGroup.visible = Boolean(isGun);

      let mcSwingX = 0;
      let mcSwingY = 0;
      let mcSwingZ = 0;
      let mcRotX = 0;
      let mcRotY = 0;
      let mcRotZ = 0;

      if (fpSwingProgress > 0) {
        fpSwingProgress += dt * 4.5;
        if (fpSwingProgress >= 1) {
          fpSwingProgress = 0;
        } else {
          const p = fpSwingProgress;
          const wave = Math.sin(p * Math.PI);
          const sharpDown = Math.sin(Math.pow(p, 0.65) * Math.PI);

          mcSwingX = -sharpDown * 0.17;
          mcSwingY = -wave * 0.09;
          mcSwingZ = -sharpDown * 0.12;

          mcRotX = -sharpDown * 0.68;
          mcRotY = sharpDown * 0.52;
          mcRotZ = sharpDown * 0.4;
        }
      }

      const now = Date.now();
      const isReloading = econ.reloadingUntil > now;
      let reloadDropY = 0;
      let reloadTiltZ = 0;
      let magDropY = 0;

      if (isReloading) {
        const cycle = (now % 450) / 450;
        const dip = Math.sin(cycle * Math.PI);
        reloadDropY = -0.14 * dip;
        reloadTiltZ = -0.35 * dip;
        magDropY = -0.07 * dip;
      }
      fpGunMag.position.y = -0.09 + magDropY;

      const walkCycle = performance.now() * 0.009 * Math.max(0.2, moveSpeedRatio);
      const bobX = moveSpeedRatio > 0.05 ? Math.cos(walkCycle * 0.5) * 0.016 * moveSpeedRatio : 0;
      const bobY = moveSpeedRatio > 0.05 ? Math.abs(Math.sin(walkCycle)) * 0.02 * moveSpeedRatio : 0;
      const crouchOffsetY = -crouchRatio * 0.05;

      fpArmPivot.position.set(
        0.32 + bobX + mcSwingX,
        -0.31 - bobY + crouchOffsetY + mcSwingY + reloadDropY,
        -0.4 + mcSwingZ
      );
      fpArmPivot.rotation.set(
        0.38 + crouchRatio * 0.1 + mcRotX,
        -0.2 + mcRotY,
        0.08 + mcRotZ + reloadTiltZ
      );
    }

    const BUNKER_WALL_HEIGHT = 1.15;
    const BUNKER_HALF_SIZE = 1.6;
    const WALL_THICKNESS = 0.25;
    const PLAYER_RADIUS = 0.42;
    const ARENA_LIMIT = 18;
    const MOVE_LIMIT = ARENA_LIMIT - PLAYER_RADIUS;

    let lightsOn = true;
    let ceilingOnMat = null;
    let ceilingOffMat = null;
    let ceilingMeshRef = null;
    const glowingFixtureMeshes = [];
    let fixtureOnMat = null;
    let fixtureOffMat = null;
    const switchRockers = [];
    let lastSwitchToggleAt = 0;

    const innerBoundary = ARENA_LIMIT;
    const roomWallThick = 0.5;
    const roomSpan = innerBoundary + roomWallThick * 0.5;

    const WALL_SWITCHES = [
      { x: 0, y: 1.35, z: -innerBoundary + 0.15, rotY: 0 },
      { x: innerBoundary - 0.15, y: 1.35, z: 0, rotY: -Math.PI / 2 },
      { x: -innerBoundary + 0.15, y: 1.35, z: 0, rotY: Math.PI / 2 }
    ];

    function applyRoomLights(isOn) {
      lightsOn = Boolean(isOn);
      if (lightsOn) {
        scene.background.setHex(0x2a394f);
        scene.fog.color.setHex(0x2a394f);
        hemiLight.intensity = 1.55;
        dirLight.intensity = 1.25;
        if (ceilingMeshRef && ceilingOnMat) ceilingMeshRef.material = ceilingOnMat;
        for (const mesh of glowingFixtureMeshes) {
          if (fixtureOnMat) mesh.material = fixtureOnMat;
        }
        for (const rocker of switchRockers) {
          rocker.rotation.x = -0.22;
        }
      } else {
        scene.background.setHex(0x16202e);
        scene.fog.color.setHex(0x16202e);
        hemiLight.intensity = 0.42;
        dirLight.intensity = 0.26;
        if (ceilingMeshRef && ceilingOffMat) ceilingMeshRef.material = ceilingOffMat;
        for (const mesh of glowingFixtureMeshes) {
          if (fixtureOffMat) mesh.material = fixtureOffMat;
        }
        for (const rocker of switchRockers) {
          rocker.rotation.x = 0.22;
        }
      }
    }

    function getNearestWallSwitch() {
      let best = null;
      let bestDist = 3.2;
      for (const sw of WALL_SWITCHES) {
        const d = Math.hypot(me.x - sw.x, me.z - sw.z);
        if (d <= bestDist) {
          bestDist = d;
          best = sw;
        }
      }
      return best;
    }

    function requestToggleRoomLights() {
      const now = performance.now();
      if (now - lastSwitchToggleAt < 180) return;
      if (!getNearestWallSwitch()) return;
      lastSwitchToggleAt = now;
      const nextState = !lightsOn;
      applyRoomLights(nextState);
      socket.emit('toggleLights', nextState);
    }

    function createReferenceFloorTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#334257';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(10, 10);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    function createLowerWallPanelTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 512, 128);
      for (let x = 0; x < 512; x += 64) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, 6, 62, 104);
      }
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 110, 512, 12);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.fillRect(0, 122, 512, 6);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.repeat.set(5, 1);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    function createReferenceCeilingTexture(lit) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = lit ? '#2ec4d6' : '#15607a';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = lit ? 'rgba(255, 255, 255, 0.22)' : 'rgba(165, 243, 252, 0.14)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 512; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(18, 18);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(roomSpan * 2, roomSpan * 2),
      new THREE.MeshStandardMaterial({
        map: createReferenceFloorTexture(),
        roughness: 0.86,
        metalness: 0.04
      })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const shopVisualGroup = new THREE.Group();
    function buildShopBooth() {
      shopVisualGroup.clear();
      shopVisualGroup.position.set(shopZone.x, 0, shopZone.z);

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(shopZone.radius, shopZone.radius, 0.05, 32),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 })
      );
      pad.position.y = 0.025;
      shopVisualGroup.add(pad);

      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.95, 0.8),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
      );
      counter.position.set(0, 0.475, -1.1);
      shopVisualGroup.add(counter);

      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.45, 0.18),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x713f12, roughness: 0.4 })
      );
      sign.position.set(0, 2.3, -1.1);
      shopVisualGroup.add(sign);

      const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.3, 12);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 });
      for (const px of [-1.2, 1.2]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(px, 1.15, -1.1);
        shopVisualGroup.add(post);
      }

      scene.add(shopVisualGroup);
    }
    buildShopBooth();

    function buildReferenceRoom() {
      const roomGroup = new THREE.Group();
      const totalHeight = 6.2;
      const lowerHeight = 1.65;
      const upperHeight = totalHeight - lowerHeight;
      const span = roomSpan;

      const upperWallMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.88, metalness: 0.04 });
      const lowerPanelMat = new THREE.MeshStandardMaterial({ map: createLowerWallPanelTexture(), roughness: 0.78, metalness: 0.08 });
      const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.12 });

      ceilingOnMat = new THREE.MeshStandardMaterial({ map: createReferenceCeilingTexture(true), roughness: 0.8, metalness: 0.04 });
      ceilingOffMat = new THREE.MeshStandardMaterial({ map: createReferenceCeilingTexture(false), roughness: 0.88, metalness: 0.04 });

      fixtureOnMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 1.7,
        roughness: 0.2
      });
      fixtureOffMat = new THREE.MeshStandardMaterial({
        color: 0x15607a,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.75
      });

      const nsUpperGeo = new THREE.BoxGeometry(span * 2 + roomWallThick, upperHeight, roomWallThick);
      const ewUpperGeo = new THREE.BoxGeometry(roomWallThick, upperHeight, span * 2);
      const nsLowerGeo = new THREE.BoxGeometry(span * 2 + roomWallThick, lowerHeight, roomWallThick);
      const ewLowerGeo = new THREE.BoxGeometry(roomWallThick, lowerHeight, span * 2);
      const railNsGeo = new THREE.BoxGeometry(span * 2, 0.07, 0.1);
      const railEwGeo = new THREE.BoxGeometry(0.1, 0.07, span * 2);
      const ceilingGeo = new THREE.PlaneGeometry(span * 2 + roomWallThick, span * 2 + roomWallThick);

      const northUpper = new THREE.Mesh(nsUpperGeo, upperWallMat);
      northUpper.position.set(0, lowerHeight + upperHeight / 2, -span);
      roomGroup.add(northUpper);
      const southUpper = new THREE.Mesh(nsUpperGeo, upperWallMat);
      southUpper.position.set(0, lowerHeight + upperHeight / 2, span);
      roomGroup.add(southUpper);
      const eastUpper = new THREE.Mesh(ewUpperGeo, upperWallMat);
      eastUpper.position.set(span, lowerHeight + upperHeight / 2, 0);
      roomGroup.add(eastUpper);
      const westUpper = new THREE.Mesh(ewUpperGeo, upperWallMat);
      westUpper.position.set(-span, lowerHeight + upperHeight / 2, 0);
      roomGroup.add(westUpper);

      const northLower = new THREE.Mesh(nsLowerGeo, lowerPanelMat);
      northLower.position.set(0, lowerHeight / 2, -span);
      roomGroup.add(northLower);
      const southLower = new THREE.Mesh(nsLowerGeo, lowerPanelMat);
      southLower.position.set(0, lowerHeight / 2, span);
      roomGroup.add(southLower);
      const eastLower = new THREE.Mesh(ewLowerGeo, lowerPanelMat);
      eastLower.position.set(span, lowerHeight / 2, 0);
      roomGroup.add(eastLower);
      const westLower = new THREE.Mesh(ewLowerGeo, lowerPanelMat);
      westLower.position.set(-span, lowerHeight / 2, 0);
      roomGroup.add(westLower);

      const railN = new THREE.Mesh(railNsGeo, railMat);
      railN.position.set(0, lowerHeight, -innerBoundary + 0.05);
      roomGroup.add(railN);
      const railS = new THREE.Mesh(railNsGeo, railMat);
      railS.position.set(0, lowerHeight, innerBoundary - 0.05);
      roomGroup.add(railS);
      const railE = new THREE.Mesh(railEwGeo, railMat);
      railE.position.set(innerBoundary - 0.05, lowerHeight, 0);
      roomGroup.add(railE);
      const railW = new THREE.Mesh(railEwGeo, railMat);
      railW.position.set(-innerBoundary + 0.05, lowerHeight, 0);
      roomGroup.add(railW);

      ceilingMeshRef = new THREE.Mesh(ceilingGeo, ceilingOnMat);
      ceilingMeshRef.rotation.x = Math.PI / 2;
      ceilingMeshRef.position.set(0, totalHeight, 0);
      roomGroup.add(ceilingMeshRef);

      glowingFixtureMeshes.length = 0;
      const lampGeo = new THREE.BoxGeometry(1.9, 0.04, 1.9);
      for (const gx of [-6.75, 0, 6.75]) {
        for (const gz of [-6.75, 0, 6.75]) {
          const lamp = new THREE.Mesh(lampGeo, fixtureOnMat);
          lamp.position.set(gx, totalHeight - 0.025, gz);
          roomGroup.add(lamp);
          glowingFixtureMeshes.push(lamp);
        }
      }

      switchRockers.length = 0;
      const plateGeo = new THREE.BoxGeometry(0.24, 0.34, 0.04);
      const plateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
      const rockerGeo = new THREE.BoxGeometry(0.11, 0.16, 0.05);
      const rockerMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 });

      for (const sw of WALL_SWITCHES) {
        const switchGroup = new THREE.Group();
        switchGroup.position.set(sw.x, sw.y, sw.z);
        switchGroup.rotation.y = sw.rotY;
        const plateMesh = new THREE.Mesh(plateGeo, plateMat);
        switchGroup.add(plateMesh);
        const rockerMesh = new THREE.Mesh(rockerGeo, rockerMat);
        rockerMesh.position.set(0, 0, 0.03);
        rockerMesh.rotation.x = -0.22;
        switchGroup.add(rockerMesh);
        switchRockers.push(rockerMesh);
        roomGroup.add(switchGroup);
      }

      scene.add(roomGroup);
    }
    buildReferenceRoom();

    const GRAY_TRIM_COLOR = 0x64748b;
    const BLUE_TRIM_COLOR = 0x3b82f6;

    function yawFacingCenter(x, z) {
      const toCenterX = -x;
      const toCenterZ = -z;
      return Math.atan2(-toCenterX, -toCenterZ);
    }

    let bunkers = [];
    const bunkerMeshes = new Map();
    const bunkerBottomMats = new Map();

    function isPositionInsideBunker(x, z, bunker) {

// 核心游戏循环与玩法逻辑（含资源经济、漂浮战利品、火药桶、尤里卡时刻、过载重甩与潮汐浪涌）
window.AC = window.AC || {};

class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;
    this.physics = new AC.PhysicsWorld();
    this.renderer = new AC.GameRenderer(canvas);

    this.mode = 'title'; // title | playing | upgrade | paused | victory | defeat
    this.difficulty = 'normal'; // easy | normal | challenge
    this.hellMode = false; // 地狱模式独立开关
    this.startWaveNum = 1; // 隐藏选关器起始波次
    this.pendingCatchupUpgrades = 0; // 选关跳波后待补选的工坊强化次数
    this.skin = 'classic'; // classic | pottery (古希腊黑绘陶瓶)
    this.lastTime = 0;
    this.rafId = null;

    this.pointer = { x: 640, y: 400, down: false, active: false };
    this.keys = {};

    this.resetState();
    this._bindEvents();
    this.renderer.resize();
  }

  resetState() {
    this.wave = 1;
    this.waveTimer = 0;
    this.spawnQueue = [];
    this.waveClearing = false;
    this.waveClearDelay = 0;

    this.wallHp = AC.CONFIG.WALL_MAX_HP;
    this.wallMaxHp = AC.CONFIG.WALL_MAX_HP;
    this.score = 0;
    this.sunkCount = 0;
    this.comboCount = 0;
    this.comboTimer = 0;

    // 给少量初始资源，让第一波结束后就能立刻体验锻造爽感
    this.resources = { wood: 20, iron: 15, ingenuity: 10 };
    this.upgrades = {};
    this.cityModules = {}; // 主城各模块等级

    // 主动技能冷却
    this.mirrorCooldown = 0;
    this.mirrorMaxCooldown = 8.5;
    this.mirrorBeam = null;
    this.springCooldown = 0;
    this.springMaxCooldown = 7.0;
    this.oilCooldown = 0;
    this.rainCooldown = 0;
    this.oilZones = []; // 海面燃烧火油区
    this.rainQueue = []; // 分批齐射箭雨队列

    // 尤里卡时刻（满槽大招）
    this.eureka = 0; // 0..100
    this.eurekaTimer = 0;
    this.eurekaAutoBeamTimer = 0;

    // 甜区二段过载
    this.sweetCharge = 0; // 0, 1, 2 (2=过载重甩)

    // 大浪周期预警
    this.surgeTimer = 16;
    this.surgeActive = false;
    this.surgeDuration = 0;

    // 漂浮战利品与海面交互物（火药桶 / 补给箱）
    this.loots = [];
    this.seaItems = [];
    this.seaItemTimer = 7.5;
    this.shockwaves = [];

    // 物理实体
    this.nextShipId = 1;
    this.ships = [];
    this.projectiles = [];
    this.friendlyProjectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shakeMag = 0;
    this.hitStopTimer = 0;
    this.screenFlash = 0;

    // 城墙固定炮塔（挑战模式分列中央城墙左右两侧，略高于垛口不遮挡）
    const dual = this.isDualSea();
    this.turrets = AC.CONFIG.TURRET_SLOTS.map((slot, idx) => ({
      ...slot,
      x: dual ? (idx === 0 ? AC.CONFIG.DUAL_WALL_RIGHT_X - 24 : AC.CONFIG.DUAL_WALL_LEFT_X + 24) : slot.x,
      y: dual ? 290 : slot.y,
      built: idx === 0,
      destroyed: false,
      level: idx === 0 ? 1 : 0,
      hp: idx === 0 ? slot.maxHp : 0,
      timer: 0.6 + idx * 0.5,
      recoil: 0,
    }));

    // 张力状态
    this.tension = 0;
    this.sweetSpotCooldown = 0;
    this.grabGraceTimer = 0;
    this.rightClickCooldown = 0;
    this.pulling = false;

    const pivotX = dual ? AC.CONFIG.DUAL_CRANE_PIVOT_X : AC.CONFIG.CRANE_PIVOT_X;
    const pivotY = dual ? AC.CONFIG.DUAL_CRANE_PIVOT_Y : AC.CONFIG.CRANE_PIVOT_Y;
    const initLen = dual ? AC.CONFIG.DUAL_BOOM_LEN : AC.CONFIG.BOOM_BASE_LEN;
    const tip = {
      x: pivotX + Math.cos(-0.22) * initLen,
      y: pivotY + Math.sin(-0.22) * initLen,
    };
    this.crane = {
      state: 'idle', // idle | dropping | hooked | retracting
      dualSea: dual,
      pivotX,
      pivotY,
      boomAngle: -0.22,
      targetBoomAngle: -0.22,
      boomLen: initLen,
      targetBoomLen: initLen,
      chainLen: 118,
      clawX: tip.x,
      clawY: tip.y + 118,
      clawVx: 0,
      clawVy: 0,
      clawAngle: 0,
      prevTipX: tip.x,
      prevTipY: tip.y,
      gearAngle: 0,
      counterweightOffset: 0,
      reloadTimer: 0,
      hookedShips: [],
    };
  }

  start() {
    this.lastTime = performance.now();
    this._lastErrTime = 0;
    const loop = (now) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      try {
        this.update(dt);
        this.renderer.render(this);
      } catch (err) {
        if (now - this._lastErrTime > 2000) {
          this._lastErrTime = now;
          console.error('[ArchimedesClaw] frame error:', err);
        }
      } finally {
        this.rafId = requestAnimationFrame(loop);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setDifficulty(diffId) {
    if (AC.CONFIG.DIFFICULTY[diffId]) {
      this.difficulty = diffId;
      // 在标题界面切换模式时同步刷新背景中的城墙、吊臂支点与炮塔位置
      if (this.mode === 'title') {
        this.resetState();
      }
    }
  }

  setHellMode(enabled) {
    this.hellMode = Boolean(enabled);
  }

  setSkin(skinId) {
    const valid = ['classic', 'pottery', 'medieval', 'codex'];
    this.skin = valid.includes(skinId) ? skinId : 'classic';
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('skin-pottery', 'skin-medieval', 'skin-codex');
      if (this.skin !== 'classic') {
        document.body.classList.add(`skin-${this.skin}`);
      }
    }
    try { localStorage.setItem('ac_skin', this.skin); } catch (_) {}
  }

  getSkin() {
    return this.skin || 'classic';
  }

  isPottery() {
    return this.skin === 'pottery';
  }

  getDiff() {
    const base = AC.CONFIG.DIFFICULTY[this.difficulty] || AC.CONFIG.DIFFICULTY.normal;
    if (!this.hellMode) return base;
    const h = AC.CONFIG.HELL_MOD;
    return {
      ...base,
      name: `${base.name}·🔥地狱`,
      spawnDelayMult: base.spawnDelayMult * h.spawnDelayMult,
      enemyHpMult: base.enemyHpMult * h.enemyHpMult,
      enemySpeedMult: base.enemySpeedMult * h.enemySpeedMult,
      enemyDpsMult: base.enemyDpsMult * h.enemyDpsMult,
      sapperFireMult: base.sapperFireMult * h.sapperFireMult,
      tensionMult: base.tensionMult * h.tensionMult,
      fireshipWallDmg: Math.round((base.fireshipWallDmg || 26) * h.fireshipWallDmgMult),
      extraSkiffEvery: 1,
    };
  }

  scaleCost(costObj, mult = 1) {
    if (!costObj || mult === 1) return costObj;
    const out = {};
    for (const [k, v] of Object.entries(costObj)) {
      out[k] = Math.ceil(v * mult);
    }
    return out;
  }

  getUpgradeCost(def, lv) {
    const base = def.cost ? def.cost(lv) : null;
    return this.hellMode ? this.scaleCost(base, AC.CONFIG.HELL_MOD.upgradeCostMult) : base;
  }

  getTurretBuildCost(t) {
    return this.hellMode ? this.scaleCost(t.buildCost, AC.CONFIG.HELL_MOD.turretCostMult) : t.buildCost;
  }

  isDualSea() {
    return Boolean(this.getDiff().dualSea);
  }

  setStartWave(waveNum) {
    this.startWaveNum = Math.max(1, Math.min(AC.CONFIG.MAX_WAVES, Number(waveNum) || 1));
  }

  // 存档 / 读档（localStorage）
  getSaveInfo() {
    try {
      const raw = localStorage.getItem('ac_save_v1');
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.wave) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  saveGame(silent = false) {
    if (this.mode !== 'playing' && this.mode !== 'paused' && this.mode !== 'upgrade') return false;
    try {
      const payload = {
        v: 1,
        savedAt: Date.now(),
        difficulty: this.difficulty,
        hellMode: this.hellMode,
        wave: this.wave,
        wallHp: this.wallHp,
        wallMaxHp: this.wallMaxHp,
        score: this.score,
        sunkCount: this.sunkCount,
        eureka: this.eureka,
        resources: { ...this.resources },
        upgrades: { ...this.upgrades },
        cityModules: { ...this.cityModules },
        turrets: this.turrets.map((t) => ({
          id: t.id,
          built: t.built,
          destroyed: t.destroyed,
          level: t.level,
          hp: t.hp,
          maxHp: t.maxHp,
        })),
      };
      localStorage.setItem('ac_save_v1', JSON.stringify(payload));
      if (!silent) {
        this.ui.showToast(`💾 已存档（第 ${this.wave} 波 · ${this.getDiff().name}）`, 2.2);
        AC.sound.playLootPickup();
      }
      if (this.ui && this.ui.refreshSaveButton) this.ui.refreshSaveButton(this);
      return true;
    } catch (_) {
      return false;
    }
  }

  clearSave() {
    try { localStorage.removeItem('ac_save_v1'); } catch (_) {}
    if (this.ui && this.ui.refreshSaveButton) this.ui.refreshSaveButton(this);
  }

  loadSavedGame() {
    const data = this.getSaveInfo();
    if (!data) {
      this.ui.showToast('暂无可用存档！', 2.0);
      return;
    }
    AC.sound.unlock();
    this.setDifficulty(data.difficulty || 'normal');
    this.setHellMode(Boolean(data.hellMode));
    this.resetState();
    this.pendingCatchupUpgrades = 0;

    this.wallMaxHp = data.wallMaxHp || AC.CONFIG.WALL_MAX_HP;
    this.wallHp = Math.max(1, Math.min(this.wallMaxHp, data.wallHp || this.wallMaxHp));
    this.score = data.score || 0;
    this.sunkCount = data.sunkCount || 0;
    this.eureka = data.eureka || 0;
    if (data.resources) this.resources = { ...this.resources, ...data.resources };
    if (data.upgrades) this.upgrades = { ...data.upgrades };
    if (data.cityModules) this.cityModules = { ...data.cityModules };
    if (Array.isArray(data.turrets)) {
      data.turrets.forEach((st) => {
        const target = this.turrets[st.id];
        if (target) {
          target.built = Boolean(st.built);
          target.destroyed = Boolean(st.destroyed);
          target.level = st.level || 0;
          target.maxHp = st.maxHp || target.maxHp;
          target.hp = Math.min(target.maxHp, st.hp || 0);
        }
      });
    }

    this.mode = 'playing';
    this.ui.hideAllOverlays();
    this.startWave(Math.max(1, Math.min(AC.CONFIG.MAX_WAVES, data.wave || 1)));
    this.ui.showToast(`📂 已读取存档：第 ${this.wave} 波（${this.getDiff().name}）`, 3.2);
  }

  startNewGame() {
    AC.sound.unlock();
    this.resetState();
    const sw = this.startWaveNum || 1;
    // 选关跳波时按波次补发资源，并允许在开战前补选对应次数的工坊强化！
    if (sw > 1) {
      this.resources.wood += (sw - 1) * 36;
      this.resources.iron += (sw - 1) * 28;
      this.resources.ingenuity += (sw - 1) * 24;
      this.pendingCatchupUpgrades = sw - 1;
      this.wave = sw;
      this.mode = 'upgrade';
      this.ui.hideAllOverlays();
      this.ui.showUpgradeModal(this);
      this.ui.showToast(`🔑 跳至第 ${sw} 波：请先补选 ${sw - 1} 次工坊强化（也可随时跳过直接开战）`, 4.0);
      return;
    }
    this.pendingCatchupUpgrades = 0;
    this.mode = 'playing';
    this.startWave(1);
    this.saveGame(true);
    this.ui.hideAllOverlays();
    const diffName = this.getDiff().name;
    const msg = this.isDualSea()
      ? `【挑战模式 · 第 1 波】左右两侧同时来袭！小心爆破船与母舰！`
      : `【${diffName}模式 · 第 1 波】保护炮塔，小心纵火爆破船撞墙！`;
    this.ui.showToast(msg, 4.5);
  }

  togglePause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.ui.showPause(true);
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.ui.showPause(false);
    }
  }

  returnToTitle() {
    this.resetState();
    this.mode = 'title';
    this.ui.showTitle();
  }

  startWave(waveNum) {
    this.wave = waveNum;
    const diff = this.getDiff();
    const waveDef = AC.WAVES[Math.min(waveNum - 1, AC.WAVES.length - 1)];
    const ampMult = this.hellMode ? AC.CONFIG.HELL_MOD.waveAmpMult : 1.0;
    this.physics.setWaveParams(waveDef.waveAmp * ampMult, waveDef.waveSpeed * (this.hellMode ? 1.18 : 1.0));
    this.physics.setSurgeMultiplier(1.0);
    this.surgeActive = false;
    this.surgeTimer = this.hellMode ? 11 + Math.random() * 4 : 15 + Math.random() * 5;
    this.waveTimer = 0;
    this.waveClearing = false;
    this.waveClearDelay = 0;
    this.spawnQueue = waveDef.spawns.map((s) => ({
      ...s,
      delay: s.delay * diff.spawnDelayMult,
    }));
    // 正常/挑战/地狱模式额外增派舰队
    if (diff.extraSkiffEvery > 0 && (this.hellMode || waveNum >= 2)) {
      const extraCount = this.hellMode
        ? Math.min(8, 2 + Math.floor(waveNum * 0.7))
        : Math.min(4, Math.floor(waveNum / 2));
      for (let i = 0; i < extraCount; i++) {
        let extraType = i % 2 === 0 ? 'skiff' : 'ladder';
        if (this.hellMode) {
          if (i % 4 === 3 && waveNum >= 3) extraType = 'tower';
          else if (i % 4 === 2) extraType = 'sapper';
          else if (i % 3 === 1 && waveNum >= 2) extraType = 'fireship';
        } else if (waveNum >= 4 && i === extraCount - 1) {
          extraType = 'sapper';
        }
        this.spawnQueue.push({
          type: extraType,
          delay: (this.hellMode ? 1.4 : 2.2) + i * (this.hellMode ? 1.9 : 2.8),
        });
      }
      this.spawnQueue.sort((a, b) => a.delay - b.delay);
    }
    this.seaItemTimer = this.hellMode ? 5.2 : 6.5;
    this.ui.updateWaveBanner(`第 ${waveNum} / ${AC.CONFIG.MAX_WAVES} 波 · ${waveDef.title}（${diff.name}）`);
  }

  getCityLv(modId) {
    return this.cityModules ? (this.cityModules[modId] || 0) : 0;
  }

  getCityModuleCost(modDef, lv) {
    const base = modDef.cost ? modDef.cost(lv) : null;
    return this.hellMode ? this.scaleCost(base, AC.CONFIG.HELL_MOD.upgradeCostMult * 0.85) : base;
  }

  isPointOnCitadel(x, y) {
    // 仅限城墙偏上方的“🏛️ 主城”铭牌区域（避开移动端左下固定摇杆区）
    const bx = this.isDualSea()
      ? (AC.CONFIG.DUAL_WALL_LEFT_X + AC.CONFIG.DUAL_WALL_RIGHT_X) * 0.5
      : 128;
    const by = this.isDualSea() ? AC.CONFIG.WALL_TOP_Y + 36 : AC.CONFIG.WALL_TOP_Y + 34;
    const halfW = 62;
    const halfH = 20;
    return Math.abs(x - bx) <= halfW && Math.abs(y - by) <= halfH;
  }

  openCitadel() {
    if (this.mode !== 'playing') return;
    this.mode = 'citadel';
    this.pointer.down = false;
    this.ui.showCitadelModal(this);
  }

  closeCitadel() {
    if (this.mode !== 'citadel') return;
    this.mode = 'playing';
    this.ui.hideCitadelModal();
    this.saveGame(true);
  }

  upgradeCityModule(modId) {
    const def = AC.CONFIG.CITY_MODULES.find((m) => m.id === modId);
    if (!def) return;
    const lv = this.getCityLv(modId);
    if (lv >= def.maxLevel) {
      this.ui.showToast(`${def.name}已达满级！`, 1.8);
      return;
    }
    const cost = this.getCityModuleCost(def, lv);
    if (!this.canAfford(cost)) {
      this.ui.showToast('资源不足，无法升级该主城模块！', 2.0);
      return;
    }
    this.spendResources(cost);
    this.cityModules[modId] = lv + 1;
    AC.sound.playUpgrade();

    if (modId === 'masonry') {
      this.wallMaxHp += 25;
      this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 25);
    } else if (modId === 'armory') {
      for (const t of this.turrets) {
        t.maxHp += 20;
        if (t.built && !t.destroyed) t.hp = t.maxHp;
      }
    }

    this.ui.showToast(`🏛️ ${def.name} 升至 Lv.${lv + 1}！`, 2.2);
    this.ui.showCitadelModal(this);
    this.ui.updateHUD(this);
  }

  getMaxTension() {
    const lv = this.upgrades.tempered_chain || 0;
    const winchLv = this.getCityLv('winch');
    return AC.CONFIG.BASE_MAX_TENSION * (1 + lv * 0.4 + winchLv * 0.15);
  }

  getGrabRadius() {
    const lv = this.upgrades.barbed_claw || 0;
    return AC.CONFIG.CLAW_RADIUS_BASE * (1 + lv * 0.28);
  }

  getMaxHookCount() {
    return (this.upgrades.twin_hooks || 0) > 0 ? 2 : 1;
  }

  getSnapCooldown() {
    const lv = this.upgrades.tempered_chain || 0;
    return Math.max(0.95, AC.CONFIG.SNAP_COOLDOWN - lv * 0.35);
  }

  getHoistSpeed() {
    const lv = this.upgrades.counterweight || 0;
    const winchLv = this.getCityLv('winch');
    const eurekaMult = this.eurekaTimer > 0 ? 1.9 : 1.0;
    return 155 * (1 + lv * 0.35 + winchLv * 0.15) * eurekaMult;
  }

  getFlingMultiplier() {
    const lv = this.upgrades.counterweight || 0;
    return 1.0 + lv * 0.45;
  }

  addEureka(amount) {
    if (this.eurekaTimer > 0) return;
    const acadMult = 1 + this.getCityLv('academy') * 0.18;
    const scaled = amount * acadMult * (this.hellMode ? AC.CONFIG.HELL_MOD.eurekaGainMult : 1.0);
    const wasReady = this.eureka >= 100;
    this.eureka = Math.min(100, this.eureka + scaled);
    if (!wasReady && this.eureka >= 100) {
      this.ui.showToast('💡 尤里卡时刻就绪！按 F 键开启狂暴无限张力模式！', 3.5);
      AC.sound.playSweetSpot();
    }
  }

  triggerEureka() {
    if (this.mode !== 'playing' || this.eureka < 100 || this.eurekaTimer > 0) return;
    this.eureka = 0;
    this.eurekaTimer = this.hellMode ? AC.CONFIG.HELL_MOD.eurekaDuration : 6.5;
    this.eurekaAutoBeamTimer = 0.2;
    this.tension = 0;
    this.screenFlash = 0.55;
    this.shakeMag = Math.max(this.shakeMag, 10);
    AC.sound.playEureka();
    this.addFloatingText(AC.CONFIG.WORLD_W * 0.52, 220, 'EUREKA! 尤里卡狂暴!', '#ffe866', 36);
    this.ui.showToast('无限张力 · 双倍起吊 · 铜镜自动扫射！', 3.5);
  }

  // 局内即时花资源修墙 (R)
  repairWallInstant() {
    if (this.mode !== 'playing') return;
    const cost = 20;
    if (this.resources.wood < cost) {
      this.ui.showToast(`木材不足（需要 🪵${cost} 木）`, 2.0);
      return;
    }
    if (this.wallHp >= this.wallMaxHp) {
      this.ui.showToast('城墙耐久已满，无需修缮！', 1.8);
      return;
    }
    this.resources.wood -= cost;
    this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 18);
    this.addFloatingText(AC.CONFIG.WALL_RIGHT_X - 40, AC.CONFIG.WALL_TOP_Y - 20, '+18 城墙修复', '#8ce99a', 22);
    this.spawnSparks(AC.CONFIG.WALL_RIGHT_X - 30, AC.CONFIG.WALL_TOP_Y + 40, 14, '#8ce99a');
    AC.sound.playUpgrade();
  }

  canAfford(costObj) {
    if (!costObj) return true;
    for (const [k, v] of Object.entries(costObj)) {
      if ((this.resources[k] || 0) < v) return false;
    }
    return true;
  }

  spendResources(costObj) {
    if (!costObj) return;
    for (const [k, v] of Object.entries(costObj)) {
      this.resources[k] = Math.max(0, (this.resources[k] || 0) - v);
    }
  }

  spawnShip(typeId, forcedDir = null, customPos = null) {
    const def = AC.SHIP_TYPES[typeId];
    if (!def) return;
    const diff = this.getDiff();
    const dual = this.isDualSea();
    const dir = forcedDir !== null ? forcedDir : (dual && Math.random() < 0.5 ? 1 : -1);
    const spawnX = customPos
      ? customPos.x
      : (dir === -1
        ? AC.CONFIG.WORLD_W + def.width * 0.6 + Math.random() * 50
        : -def.width * 0.6 - Math.random() * 50);
    const waveY = this.physics.getWaveHeight(spawnX);

    // 波次递增成长：后期波次敌船更肉、更快、拆墙更痛
    const waveGrowthHp = 1 + Math.max(0, this.wave - 1) * (this.hellMode ? 0.14 : 0.10);
    const waveGrowthSpd = 1 + Math.max(0, this.wave - 1) * 0.025;
    const waveGrowthDps = 1 + Math.max(0, this.wave - 1) * 0.06;

    // 后期精锐铁甲：普通小艇/云梯/工兵船从第5波（地狱第3波）起有几率披挂青铜护甲
    const armorStartWave = this.hellMode ? 3 : 5;
    const canBeElite = !customPos && !def.hasTower && !def.isFireship && this.wave >= armorStartWave;
    const eliteChance = Math.min(0.65, (this.wave - armorStartWave + 1) * (this.hellMode ? 0.16 : 0.11));
    const isArmoredElite = canBeElite && Math.random() < eliteChance;

    const scaledHp = Math.round(def.hp * diff.enemyHpMult * waveGrowthHp * (isArmoredElite ? 1.35 : 1.0));
    const ship = {
      ...def,
      id: this.nextShipId++,
      type: typeId,
      dualSea: dual,
      dir,
      isArmoredElite,
      weight: def.weight * (isArmoredElite ? 1.3 : 1.0),
      speed: def.speed * diff.enemySpeedMult * waveGrowthSpd,
      wallDps: def.wallDps * diff.enemyDpsMult * waveGrowthDps,
      fireCooldown: def.fireCooldown ? def.fireCooldown * diff.sapperFireMult : 0,
      x: spawnX,
      y: customPos ? customPos.y : (waveY - def.height * 0.14),
      vx: customPos ? (customPos.vx || dir * def.speed) : (dir * def.speed * 0.5),
      vy: customPos ? (customPos.vy || -120) : 0,
      angle: 0,
      angVel: 0,
      maxHp: scaledHp,
      hp: scaledHp,
      armorBroken: !(def.armor > 0 || isArmoredElite),
      splitHalfDone: false,
      sailBurned: false,
      burnTimer: 0,
      burnTick: 0,
      ladderBroken: false,
      atWall: false,
      hooked: false,
      thrown: Boolean(customPos),
      overcharged: false,
      sinking: false,
      sinkTimer: 0,
      sinkRotDir: Math.random() < 0.5 ? -1 : 1,
      peakY: waveY,
      alpha: 1,
      trail: [],
      fireTimer: def.isSapper ? (2.5 + Math.random() * 2.0) : 0,
      preferredRange: def.isSapper
        ? (dir === -1
          ? (dual ? 920 + Math.random() * 210 : def.stopRangeMin + Math.random() * (def.stopRangeMax - def.stopRangeMin))
          : (150 + Math.random() * 210))
        : 0,
      hitCooldowns: {},
    };
    this.ships.push(ship);
    if (def.isMothership) {
      this.ui.showToast('⚠️ 罗马重装母舰登场！砸开船舱会分裂出突击小艇！', 3.5);
    }
    return ship;
  }

  _spawnMothershipSplits(parent, count, label) {
    this.addFloatingText(parent.x, parent.y - 72, label, '#ffd43b', 25);
    this.spawnWoodSplinters(parent.x, parent.y, 18);
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) * 0.5) * 62;
      const childType = (this.hellMode && i === count - 1 && count >= 3) ? 'fireship' : 'skiff';
      this.spawnShip(childType, parent.dir, {
        x: Math.max(80, Math.min(AC.CONFIG.WORLD_W - 80, parent.x + spread)),
        y: parent.y - 26,
        vx: parent.dir * 85 + spread * 1.4,
        vy: -175 - Math.random() * 65,
      });
    }
  }

  spawnSeaItem() {
    // 三个模式统一将原“火药桶”替换为“爆破船”，补给箱保留
    if (Math.random() < 0.68) {
      this.spawnShip('fireship');
      this.addFloatingText(this.isDualSea() ? AC.CONFIG.WORLD_W * 0.5 : AC.CONFIG.WORLD_W - 180, AC.CONFIG.SEA_BASE_Y - 72, '纵火爆破船逼近!', '#ff922b', 22);
      return;
    }
    const dual = this.isDualSea();
    const fromLeft = dual && Math.random() < 0.5;
    const spawnX = fromLeft ? -40 : AC.CONFIG.WORLD_W + 40;
    const item = {
      id: this.nextShipId++,
      kind: 'supply_crate',
      width: 40,
      height: 34,
      x: spawnX,
      y: this.physics.getWaveHeight(spawnX) - 8,
      vx: fromLeft ? 42 : -42,
      vy: 0,
      angle: 0,
      angVel: 0,
      weight: 0.45,
      hp: 1,
      maxHp: 1,
      hooked: false,
      thrown: false,
      sinking: false,
      isItem: true,
      peakY: this.physics.getWaveHeight(spawnX),
      trail: [],
    };
    this.seaItems.push(item);
    this.addFloatingText(fromLeft ? 150 : AC.CONFIG.WORLD_W - 150, AC.CONFIG.SEA_BASE_Y - 56, '补给箱漂来!', '#8ce99a', 19);
  }

  _spawnLootDrop(x, y, loot) {
    const entries = [
      { kind: 'wood', amount: loot.wood, color: '#d4a373', icon: '木' },
      { kind: 'iron', amount: loot.iron, color: '#adb5bd', icon: '铁' },
      { kind: 'ingenuity', amount: loot.ingenuity, color: '#ffd43b', icon: '灵' },
    ];
    entries.forEach((e, idx) => {
      if (!e.amount || e.amount <= 0) return;
      this.loots.push({
        kind: e.kind,
        amount: e.amount,
        color: e.color,
        icon: e.icon,
        x: x + (idx - 1) * 18,
        y: y - 10,
        vx: (idx - 1) * 55 + (Math.random() - 0.5) * 35,
        vy: -140 - Math.random() * 80,
        life: 16,
        bobPhase: Math.random() * Math.PI * 2,
      });
    });
  }

  _collectLoot(loot) {
    this.resources[loot.kind] = (this.resources[loot.kind] || 0) + loot.amount;
    this.addFloatingText(loot.x, loot.y - 20, `+${loot.amount}${loot.icon}`, loot.color, 18);
    this.spawnSparks(loot.x, loot.y, 6, loot.color);
    AC.sound.playLootPickup();
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.renderer.resize());

    this.canvas.addEventListener('pointermove', (e) => {
      const pt = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.active = true;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      AC.sound.unlock();
      const pt = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.active = true;

      if (this.mode !== 'playing') return;

      if (e.button === 2) {
        e.preventDefault();
        // 仅在勾住战舰且过保护期时轻点右键触发处决/甩出（请勿按住右键拖拽，以免触发浏览器手势）
        if (this.crane.state === 'hooked' && this.grabGraceTimer <= 0 && this.rightClickCooldown <= 0) {
          this.rightClickCooldown = 0.32;
          this.releaseOrExecute();
        }
        return;
      }

      // 单击主城石墙（空爪状态下）：进入主城模块升级界面
      if (e.button === 0 && this.crane.state === 'idle' && this.isPointOnCitadel(pt.x, pt.y)) {
        this.openCitadel();
        return;
      }

      this.pointer.down = true;
      this.handlePrimaryPress();
    });

    window.addEventListener('pointerup', () => {
      this.pointer.down = false;
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.mode === 'playing') {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      this.keys[code] = true;

      if (this.mode !== 'playing') {
        if (code === 'Escape' && this.mode === 'paused') this.togglePause();
        else if (code === 'Escape' && this.mode === 'citadel') this.closeCitadel();
        return;
      }

      if (code === 'Space') {
        AC.sound.unlock();
        this.handlePrimaryPress();
      } else if (code === 'KeyS' || code === 'ArrowDown' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyX') {
        if (this.crane.state === 'hooked' && this.grabGraceTimer <= 0) this.releaseOrExecute();
      } else if (code === 'KeyE') {
        this.triggerMirrorBeam();
      } else if (code === 'KeyQ') {
        this.triggerTorsionSpring();
      } else if (code === 'KeyG') {
        this.triggerOilSlick();
      } else if (code === 'KeyV') {
        this.triggerArrowRain();
      } else if (code === 'KeyF') {
        this.triggerEureka();
      } else if (code === 'KeyR') {
        this.repairWallInstant();
      } else if (code === 'Digit1') {
        this.manageTurret(0);
      } else if (code === 'Digit2') {
        this.manageTurret(1);
      } else if (code === 'Escape' || code === 'KeyP') {
        this.togglePause();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  handlePrimaryPress() {
    if (this.crane.reloadTimer > 0) return;

    if (this.crane.state === 'idle') {
      this.crane.state = 'dropping';
      AC.sound.playDrop();
    } else if (this.crane.state === 'hooked') {
      const tRatio = this.tension / this.getMaxTension();
      if (this.eurekaTimer > 0 || (tRatio >= AC.CONFIG.SWEET_LOW && tRatio <= AC.CONFIG.SWEET_HIGH)) {
        if (this.sweetSpotCooldown <= 0) {
          this.sweetSpotCooldown = 0.45;
          this.crane.chainLen = Math.max(AC.CONFIG.CHAIN_MIN_LEN, this.crane.chainLen - 38);
          this.crane.clawVy -= 200;
          this.tension = Math.max(0, this.tension - this.getMaxTension() * 0.14);
          this.sweetCharge = Math.min(2, this.sweetCharge + 1);
          this.addEureka(9);

          if (this.sweetCharge >= 2) {
            this.addFloatingText(this.crane.clawX, this.crane.clawY - 34, '过载重甩就绪!!', '#ffe866', 25);
            this.spawnSparks(this.crane.clawX, this.crane.clawY, 16, '#ffe066');
            this.screenFlash = Math.max(this.screenFlash, 0.18);
            AC.sound.playOvercharge();
          } else {
            this.addFloatingText(this.crane.clawX, this.crane.clawY - 26, '杠杆蓄力! (1/2)', '#ffe066', 20);
            this.spawnSparks(this.crane.clawX, this.crane.clawY, 9, '#ffd43b');
            AC.sound.playSweetSpot();
          }
        }
      }
    }
  }

  releaseOrExecute() {
    if (this.crane.hookedShips.length === 0) {
      if (this.crane.state === 'dropping') this.crane.state = 'retracting';
      return;
    }

    const flingMult = this.getFlingMultiplier();
    const twinBonus = (this.upgrades.twin_hooks || 0) >= 2 ? 1.4 : 1.0;
    const tRatio = Math.max(0, Math.min(1, this.tension / this.getMaxTension()));
    const inSweetRelease = tRatio >= AC.CONFIG.SWEET_LOW && tRatio <= AC.CONFIG.SWEET_HIGH;
    const shipInWater = Boolean(this.crane.shipInWater);
    const isOver = this.sweetCharge >= 2 || this.eurekaTimer > 0 || (inSweetRelease && !shipInWater);
    const tensionPower = shipInWater ? 0.62 : (0.78 + tRatio * 0.58);
    const surgeBoost = this.surgeActive ? 1.25 : 1.0;

    for (const s of this.crane.hookedShips) {
      s.hooked = false;
      s.thrown = true;
      s.overcharged = isOver && !s.isItem;
      s.peakY = Math.min(s.y, this.crane.clawY);

      const waveY = this.physics.getWaveHeight(s.x);
      const liftHeight = waveY - s.y;
      const horizSpeed = Math.abs(this.crane.clawVx);

      if (isOver || (!shipInWater && horizSpeed > 125)) {
        const dir = this.crane.clawVx >= -25 ? 1 : -1;
        const speedBase = isOver ? (this.sweetCharge >= 2 ? 780 : 660) : Math.min(820, Math.max(410, horizSpeed * 1.9));
        s.vx = dir * speedBase * flingMult * twinBonus * surgeBoost * tensionPower;
        s.vy = Math.min(-195, this.crane.clawVy * 0.78 - (isOver ? 145 : 110));
        s.angVel = dir * (isOver ? 6.5 : 4.0);
        if (isOver) {
          const overLabel = this.sweetCharge >= 2 || this.eurekaTimer > 0 ? '过载重甩!!' : '黄金张力重甩!';
          this.addFloatingText(s.x, s.y - 42, overLabel, '#ffe866', 28);
          this.hitStopTimer = 0.045;
          this.screenFlash = Math.max(this.screenFlash, 0.24);
          this.addEureka(6);
          AC.sound.playOvercharge();
        } else {
          this.addFloatingText(s.x, s.y - 36, '保龄球甩击!', '#ffb74d', 22);
          AC.sound.playFling();
        }
      } else if (liftHeight > 74) {
        s.vx = this.crane.clawVx * 0.75 + 50;
        s.vy = Math.max(130, this.crane.clawVy + 180);
        s.angVel = 2.6;
        this.addFloatingText(s.x, s.y - 36, '高空处决!', '#ff7f50', 22);
        AC.sound.playDrop();
      } else {
        s.vx = this.crane.clawVx * 0.95;
        s.vy = this.crane.clawVy + 60;
        s.angVel = 0.8;
        if (shipInWater && !s.isItem) {
          this.addFloatingText(s.x, s.y - 36, '未吊离水面，甩力不足!', '#adb5bd', 18);
        }
      }

      if (!s.isItem && (this.upgrades.greek_fire || 0) > 0) {
        s.burnTimer = Math.max(s.burnTimer, 5.0);
        s.fireReleaseArmed = true;
      }
    }

    this.sweetCharge = 0;
    this.sweetHoldTimer = 0;
    this.crane.hookedShips = [];
    this.crane.state = 'retracting';
    this.tension = Math.max(0, this.tension * 0.3);
  }

  triggerTorsionSpring() {
    const lv = this.upgrades.torsion_spring || 0;
    if (lv <= 0 || this.springCooldown > 0) return;
    if (this.crane.hookedShips.length === 0) {
      this.ui.showToast('请先勾住一艘战舰或油桶再发动弹簧弹射！', 2.0);
      return;
    }

    const acadCdMult = Math.max(0.5, 1 - this.getCityLv('academy') * 0.10);
    this.springCooldown = Math.max(2.6, (this.springMaxCooldown - (lv - 1) * 1.1) * acadCdMult);
    const speed = 820 * (1 + (lv - 1) * 0.25);

    for (const s of this.crane.hookedShips) {
      s.hooked = false;
      s.thrown = true;
      s.overcharged = true;
      s.vx = speed;
      s.vy = -310;
      s.angVel = 7.8;
      s.peakY = s.y - 90;
      this.addFloatingText(s.x, s.y - 42, '弹簧弹射!!', '#ffd43b', 28);
      this.spawnSparks(s.x, s.y, 18, '#ffd43b');
      if (!s.isItem && (this.upgrades.greek_fire || 0) > 0) {
        s.burnTimer = Math.max(s.burnTimer, 6.0);
        s.fireReleaseArmed = true;
      }
    }

    this.sweetCharge = 0;
    this.crane.hookedShips = [];
    this.crane.state = 'retracting';
    this.tension = 0;
    this.shakeMag = Math.max(this.shakeMag, 12);
    this.hitStopTimer = 0.04;
    AC.sound.playSpring();
  }

  getTacticalSkillCost(skillId) {
    const def = AC.CONFIG.TACTICAL_SKILLS[skillId];
    if (!def) return null;
    return this.hellMode ? this.scaleCost(def.cost, 1.3) : def.cost;
  }

  // 主动技能：向海面倾倒火油并点燃 (G)
  triggerOilSlick() {
    if (this.mode !== 'playing') return;
    const def = AC.CONFIG.TACTICAL_SKILLS.oil_slick;
    if (this.oilCooldown > 0) return;
    const cost = this.getTacticalSkillCost('oil_slick');
    if (!this.canAfford(cost)) {
      this.ui.showToast(`倾倒火油需要 🪵${cost.wood}木 + 💡${cost.ingenuity}灵感！`, 2.2);
      return;
    }

    this.spendResources(cost);
    const acadCd = Math.max(0.6, 1 - this.getCityLv('academy') * 0.08);
    this.oilCooldown = def.cooldown * acadCd;

    // 优先倒在铁爪瞄准海面（若靠城墙太近则自动选敌船最密集处）
    let targetX = this.crane.clawX;
    if (this.ships.length > 0 && (!this.isDualSea() && targetX < AC.CONFIG.WALL_RIGHT_X + 120)) {
      const alive = this.ships.filter((s) => !s.sinking);
      if (alive.length > 0) targetX = alive[0].x;
    }
    targetX = Math.max(120, Math.min(AC.CONFIG.WORLD_W - 120, targetX));

    this.oilZones.push({
      x: targetX,
      width: def.width,
      timer: def.duration,
      maxTimer: def.duration,
      dps: def.dps * (1 + this.getCityLv('academy') * 0.15),
      tick: 0,
    });

    this.spawnFireBurst(targetX, this.physics.getWaveHeight(targetX) - 6, 30);
    this.shockwaves.push({ x: targetX, y: this.physics.getWaveHeight(targetX), r: 16, maxR: def.width * 0.65, color: '#ff7b24', life: 0.45, maxLife: 0.45 });
    this.addFloatingText(targetX, this.physics.getWaveHeight(targetX) - 62, '🔥 希腊火海!', '#ff922b', 28);
    this.shakeMag = Math.max(this.shakeMag, 8);
    AC.sound.playFireExplosion();
  }

  // 主动技能：漫天火矢箭雨齐射 (V)
  triggerArrowRain() {
    if (this.mode !== 'playing') return;
    const def = AC.CONFIG.TACTICAL_SKILLS.arrow_rain;
    if (this.rainCooldown > 0) return;
    const cost = this.getTacticalSkillCost('arrow_rain');
    if (!this.canAfford(cost)) {
      this.ui.showToast(`漫天箭雨需要 🪵${cost.wood}木 + ⛓️${cost.iron}铁！`, 2.2);
      return;
    }

    this.spendResources(cost);
    const acadCd = Math.max(0.6, 1 - this.getCityLv('academy') * 0.08);
    this.rainCooldown = def.cooldown * acadCd;

    // 决定箭雨中心区域：优先打击敌船所在区域或铁爪瞄准区
    let centerX = this.crane.clawX;
    const alive = this.ships.filter((s) => !s.sinking);
    if (alive.length > 0) {
      // 若鼠标不在海面就瞄准敌船群平均位置
      if (!this.isDualSea() && centerX < AC.CONFIG.WALL_RIGHT_X + 140) {
        centerX = alive.reduce((acc, s) => acc + s.x, 0) / alive.length;
      }
    }
    centerX = Math.max(140, Math.min(AC.CONFIG.WORLD_W - 140, centerX));

    const dmgScale = (1 + this.getCityLv('armory') * 0.15) * (this.hellMode ? 0.78 : 1.0);
    for (let i = 0; i < def.count; i++) {
      this.rainQueue.push({
        delay: (i / def.count) * 0.85 + Math.random() * 0.08,
        targetX: centerX + (Math.random() - 0.5) * 340,
        damage: def.damage * dmgScale,
      });
    }
    this.rainQueue.sort((a, b) => a.delay - b.delay);

    this.addFloatingText(centerX, 240, '🏹 漫天箭雨!!', '#ffe066', 30);
    this.shakeMag = Math.max(this.shakeMag, 6);
    AC.sound.playFling();
  }

  _updateOilZones(dt) {
    for (let i = this.oilZones.length - 1; i >= 0; i--) {
      const z = this.oilZones[i];
      z.timer -= dt;
      z.tick += dt;
      if (Math.random() < dt * 16) {
        const fx = z.x + (Math.random() - 0.5) * z.width;
        const fy = this.physics.getWaveHeight(fx) - 2;
        this.particles.push({
          x: fx, y: fy,
          vx: (Math.random() - 0.5) * 26,
          vy: -45 - Math.random() * 55,
          size: 5 + Math.random() * 6,
          color: Math.random() < 0.5 ? '#ff6d1f' : '#ffd147',
          life: 0.32 + Math.random() * 0.25,
          maxLife: 0.57,
          gravity: -40,
        });
      }
      if (z.tick >= 0.35) {
        z.tick = 0;
        const halfW = z.width * 0.5;
        for (const s of this.ships) {
          if (s.sinking || s.hooked || s.thrown) continue;
          if (Math.abs(s.x - z.x) <= halfW + s.width * 0.35) {
            s.burnTimer = Math.max(s.burnTimer, 4.0);
            s.sailBurned = true;
            this.damageShip(s, z.dps * 0.35, '#ff922b', true);
          }
        }
      }
      if (z.timer <= 0) this.oilZones.splice(i, 1);
    }
  }

  _updateRainQueue(dt) {
    if (this.rainQueue.length === 0) return;
    const pivotX = this.isDualSea() ? AC.CONFIG.DUAL_CRANE_PIVOT_X : AC.CONFIG.WALL_RIGHT_X - 28;
    const pivotY = AC.CONFIG.WALL_TOP_Y - 10;
    for (let i = this.rainQueue.length - 1; i >= 0; i--) {
      this.rainQueue[i].delay -= dt;
      if (this.rainQueue[i].delay <= 0) {
        const item = this.rainQueue.splice(i, 1)[0];
        const tx = Math.max(40, Math.min(AC.CONFIG.WORLD_W - 40, item.targetX));
        const ty = this.physics.getWaveHeight(tx);
        const flightT = 0.72 + Math.random() * 0.22;
        const g = 720;
        const vx = (tx - pivotX) / flightT;
        const vy = (ty - pivotY - 0.5 * g * flightT * flightT) / flightT;
        this.friendlyProjectiles.push({
          kind: 'rain_arrow',
          x: pivotX + (Math.random() - 0.5) * 32,
          y: pivotY + (Math.random() - 0.5) * 18,
          vx,
          vy,
          gravity: g,
          damage: item.damage,
          splashRadius: 0,
          life: 2.0,
        });
        if (Math.random() < 0.28) AC.sound.playDrop();
      }
    }
  }

  triggerMirrorBeam(freeAuto = false) {
    const lv = this.upgrades.bronze_mirror || 0;
    if (!freeAuto && (lv <= 0 || this.mirrorCooldown > 0)) return;

    const candidates = this.ships.filter((s) => !s.sinking);
    if (candidates.length === 0) return;

    candidates.sort((a, b) => {
      const score = (s) => (s.hasTower && !s.armorBroken ? 1000 : 0) + (s.hasLadder && !s.ladderBroken ? 400 : 0) + s.hp;
      return score(b) - score(a);
    });
    const target = candidates[0];

    if (!freeAuto) {
      const acadCdMult = Math.max(0.5, 1 - this.getCityLv('academy') * 0.10);
      this.mirrorCooldown = Math.max(3.0, (this.mirrorMaxCooldown - (lv - 1) * 1.4) * acadCdMult);
    }
    this.mirrorBeam = {
      x1: this.isDualSea() ? AC.CONFIG.DUAL_CRANE_PIVOT_X : 112,
      y1: AC.CONFIG.TOWER_TOP_Y - 50,
      x2: target.x,
      y2: target.y - 18,
      timer: 0.65,
      maxTimer: 0.65,
    };

    const effLv = Math.max(1, lv);
    const dmg = (34 + (effLv - 1) * 24) * (1 + this.getCityLv('academy') * 0.15);
    target.burnTimer = Math.max(target.burnTimer, 6.5 + effLv * 1.5);
    target.sailBurned = true;
    if (target.hasTower && !target.armorBroken) {
      target.armorBroken = true;
      this.addFloatingText(target.x, target.y - 68, '烈阳破甲!', '#ffe066', 25);
    } else {
      this.addFloatingText(target.x, target.y - 54, freeAuto ? '尤里卡烈阳!' : '烈阳焚帆!', '#ff9838', 22);
    }

    this.damageShip(target, dmg, '#ffba3b');
    this.spawnFireBurst(target.x, target.y - 16, 20);
    this.shockwaves.push({ x: target.x, y: target.y - 10, r: 10, maxR: 75, color: '#ffe066', life: 0.35, maxLife: 0.35 });
    this.shakeMag = Math.max(this.shakeMag, 7);
    AC.sound.playMirror();
  }

  _detonateFireship(ship, hitWall = false) {
    if (ship.sinking) return;
    ship.sinking = true;
    ship.hp = 0;
    ship.hooked = false;
    ship.atWall = false;
    this.crane.hookedShips = this.crane.hookedShips.filter((s) => s !== ship);

    const blastR = 195;
    this.spawnFireBurst(ship.x, ship.y, 44);
    this.spawnWaterGeyser(ship.x, this.physics.getWaveHeight(ship.x), 1.45);
    this.shockwaves.push({ x: ship.x, y: ship.y, r: 14, maxR: blastR, color: '#ff7024', life: 0.48, maxLife: 0.48 });
    this.shakeMag = Math.max(this.shakeMag, 16);
    this.screenFlash = 0.4;
    this.hitStopTimer = 0.06;
    AC.sound.playFireExplosion();

    if (hitWall) {
      const dmg = this.getDiff().fireshipWallDmg || 26;
      this.wallHp = Math.max(0, this.wallHp - dmg);
      this.addFloatingText(ship.x, ship.y - 54, `爆破船撞墙! -${dmg}`, '#ff5d47', 28);
      // 同时炸伤城墙炮塔
      for (const t of this.turrets) {
        if (t.built && !t.destroyed) this.damageTurret(t, Math.round(dmg * 0.65), true);
      }
      return;
    }

    this.addFloatingText(ship.x, ship.y - 52, '爆破船引爆敌阵!!', '#ff922b', 30);
    this.addEureka(16);
    const enemyBlastDmg = Math.round(92 * (this.hellMode ? AC.CONFIG.HELL_MOD.fireshipEnemyDmgMult : 1.0));
    let hits = 0;
    for (const s of this.ships) {
      if (s !== ship && !s.sinking && Math.abs(s.x - ship.x) < blastR) {
        hits++;
        s.burnTimer = Math.max(s.burnTimer, 7.0);
        s.sailBurned = true;
        if (s.hasTower && (!this.hellMode || Math.random() < 0.65)) s.armorBroken = true;
        this.damageShip(s, enemyBlastDmg, '#ff922b');
        s.vy = -220;
        s.vx += (s.x >= ship.x ? 1 : -1) * 220;
        s.thrown = true;
        s.peakY = s.y;
      }
    }
    this.score += hits * 140;
  }

  update(dt) {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    this.physics.time += dt * AC.CONFIG.WAVE_TIME_SCALE;
    this.physics.stepRipples(dt);
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
    this.screenFlash = Math.max(0, this.screenFlash - dt * 1.4);

    if (this.mode === 'title') {
      this.crane.boomAngle = -0.22 + Math.sin(this.physics.time * 0.65) * 0.06;
      this.crane.boomLen = AC.CONFIG.BOOM_BASE_LEN;
      this.crane.chainLen = 135;
      this.physics.updateClawPendulum(this.crane, dt);
      this._updateParticles(dt);
      return;
    }

    if (this.mode !== 'playing') return;

    this.sweetSpotCooldown = Math.max(0, this.sweetSpotCooldown - dt);
    this.grabGraceTimer = Math.max(0, this.grabGraceTimer - dt);
    this.rightClickCooldown = Math.max(0, this.rightClickCooldown - dt);
    this.mirrorCooldown = Math.max(0, this.mirrorCooldown - dt);
    this.springCooldown = Math.max(0, this.springCooldown - dt);
    this.oilCooldown = Math.max(0, this.oilCooldown - dt);
    this.rainCooldown = Math.max(0, this.rainCooldown - dt);
    if (this.mirrorBeam) {
      this.mirrorBeam.timer -= dt;
      if (this.mirrorBeam.timer <= 0) this.mirrorBeam = null;
    }

    // 尤里卡狂暴持续更新
    if (this.eurekaTimer > 0) {
      this.eurekaTimer = Math.max(0, this.eurekaTimer - dt);
      this.tension = 0;
      this.eurekaAutoBeamTimer -= dt;
      if (this.eurekaAutoBeamTimer <= 0) {
        this.eurekaAutoBeamTimer = 1.35;
        this.triggerMirrorBeam(true);
      }
    }

    // 大浪周期预警
    if (!this.surgeActive) {
      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.surgeActive = true;
        this.surgeDuration = 5.5;
        this.physics.setSurgeMultiplier(1.95);
        this.ui.showToast('🌊 巨浪来袭！借浪尖甩出可获得超远抛射加成！', 3.0);
      }
    } else {
      this.surgeDuration -= dt;
      if (this.surgeDuration <= 0) {
        this.surgeActive = false;
        this.surgeTimer = 16 + Math.random() * 5;
        this.physics.setSurgeMultiplier(1.0);
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    // 波次刷怪
    this.waveTimer += dt;
    while (this.spawnQueue.length > 0 && this.waveTimer >= this.spawnQueue[0].delay) {
      const next = this.spawnQueue.shift();
      this.spawnShip(next.type);
    }

    // 定期刷漂浮油桶/补给箱
    this.seaItemTimer -= dt;
    if (this.seaItemTimer <= 0 && this.seaItems.length < 2) {
      this.spawnSeaItem();
      this.seaItemTimer = 11 + Math.random() * 5;
    }

    this._updateCrane(dt);
    this._updateShips(dt);
    this._updateSeaItems(dt);
    this._updateLoots(dt);

    // 多米诺保龄球碰撞（若任一方为爆破船，直接引爆；若敌船顶撞挂着的肉盾船，猛飙张力+撞碎肉盾！）
    this.physics.resolveShipCollisions(this.ships, (a, b, relSpeed, cx, cy, isHookedRam) => {
      if (a.isFireship) {
        this._detonateFireship(a, false);
        return;
      }
      if (b.isFireship) {
        this._detonateFireship(b, false);
        return;
      }
      if (isHookedRam) {
        const hookedShip = a.hooked ? a : b;
        const rammer = a.hooked ? b : a;
        const heavy = rammer.hasTower || rammer.isMothership;
        const tensionSpike = (heavy ? 36 : 26) * this.getDiff().tensionMult;
        if (this.eurekaTimer <= 0) {
          this.tension = Math.min(this.getMaxTension(), this.tension + tensionSpike);
          if (this.tension >= this.getMaxTension()) {
            this._snapChain();
          }
        }
        this.damageShip(hookedShip, heavy ? 38 : 24, '#ff6b57');
        this.damageShip(rammer, 8, '#ffba75', true);
        this.addFloatingText(cx, cy - 34, `撞角顶击! +${Math.round(tensionSpike)}张力`, '#ff6b57', 20);
        this.spawnSparks(cx, cy, 10, '#ff6b57');
        this.spawnWoodSplinters(cx, cy, 8);
        this.shakeMag = Math.max(this.shakeMag, 7);
        AC.sound.playWoodBreak(false);
        return;
      }
      const flingMult = this.getFlingMultiplier();
      const overMult = a.overcharged || b.overcharged ? 1.8 : 1.0;
      const hellFling = this.hellMode ? AC.CONFIG.HELL_MOD.flingDmgMult : 1.0;
      const baseDmg = Math.min(180, relSpeed * 0.165 * flingMult * overMult * hellFling);
      this.damageShip(a, baseDmg * 0.35, '#ffba75');
      this.damageShip(b, baseDmg, a.overcharged ? '#ffe866' : '#ff9f43');

      // 吊在半空甩船当流星锤撞击时，也会对铁链造成真实冲击张力
      if ((a.hooked || b.hooked) && this.eurekaTimer <= 0) {
        this.tension = Math.min(this.getMaxTension(), this.tension + 15 * this.getDiff().tensionMult);
        if (this.tension >= this.getMaxTension()) {
          this._snapChain();
          return;
        }
      }

      if (!b.armorBroken && relSpeed > 240) {
        b.armorBroken = true;
        this.addFloatingText(b.x, b.y - 68, '撞裂护甲!', '#ffd43b', 24);
      }

      this.comboCount++;
      this.comboTimer = 3.5;
      this.addEureka(8 + Math.min(10, this.comboCount * 2));

      const label = this.comboCount >= 4 ? `舰队毁灭者 x${this.comboCount}!`
        : this.comboCount === 3 ? '破浪保龄 x3!'
          : this.comboCount === 2 ? '连环撞击 x2!'
            : '重击!';
      this.addFloatingText(cx, cy - 34, label, this.comboCount >= 3 ? '#ffe866' : '#ffb74d', 22 + Math.min(10, this.comboCount * 3));

      this.score += Math.round(75 * this.comboCount);
      this.spawnWoodSplinters(cx, cy, 14);
      this.shockwaves.push({ x: cx, y: cy, r: 8, maxR: 62 + this.comboCount * 12, color: a.overcharged ? '#ffe866' : '#f5d08a', life: 0.28, maxLife: 0.28 });
      this.shakeMag = Math.max(this.shakeMag, Math.min(14, relSpeed * 0.02));
      this.hitStopTimer = a.overcharged ? 0.05 : 0.032;
      AC.sound.playComboHit(this.comboCount);
      AC.sound.playWoodBreak(relSpeed > 340);
    });

    this._updateProjectiles(dt);
    this._updateTurrets(dt);
    this._updateOilZones(dt);
    this._updateRainQueue(dt);
    this._updateFriendlyProjectiles(dt);
    this._updateParticles(dt);
    this._updateShockwaves(dt);
    this._updateFloatingTexts(dt);

    // 胜负与波次结算
    if (this.wallHp <= 0) {
      this.wallHp = 0;
      this.mode = 'defeat';
      this.clearSave();
      this.ui.showEndModal(false, this);
      return;
    }

    const aliveShips = this.ships.filter((s) => !s.sinking).length;
    if (this.spawnQueue.length === 0 && aliveShips === 0) {
      if (!this.waveClearing) {
        this.waveClearing = true;
        this.waveClearDelay = 1.3;
        // 自动回收海面所有剩余漂浮战利品 + 港口贸易所每波税收
        for (const l of this.loots) {
          this.resources[l.kind] = (this.resources[l.kind] || 0) + l.amount;
        }
        this.loots = [];
        const treasLv = this.getCityLv('treasury');
        if (treasLv > 0) {
          this.resources.wood += treasLv * 12;
          this.resources.iron += treasLv * 9;
          this.resources.ingenuity += treasLv * 8;
          this.addFloatingText(AC.CONFIG.WORLD_W * 0.56, 305, `主城税收 +${treasLv * 12}木/+${treasLv * 9}铁/+${treasLv * 8}灵`, '#a9e34b', 20);
        }
        AC.sound.playWaveClear();
        this.addFloatingText(AC.CONFIG.WORLD_W * 0.56, 260, `第 ${this.wave} 波击退!`, '#ffe89e', 34);
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          if (this.wave >= AC.CONFIG.MAX_WAVES) {
            this.mode = 'victory';
            this.clearSave();
            try { localStorage.setItem('ac_cleared_v1', '1'); } catch (_) {}
            this.ui.showEndModal(true, this);
          } else {
            this.mode = 'upgrade';
            this.ui.showUpgradeModal(this);
          }
        }
      }
    }

    this.ui.updateHUD(this);
  }

  _updateCrane(dt) {
    const c = this.crane;
    const pivotX = c.pivotX !== undefined ? c.pivotX : AC.CONFIG.CRANE_PIVOT_X;
    const pivotY = c.pivotY !== undefined ? c.pivotY : AC.CONFIG.CRANE_PIVOT_Y;

    if (this.pointer.active) {
      if (this.isDualSea()) {
        // 挑战模式：吊臂可 180° 左右自由摆头，经由上方平滑跨过中央城墙（不向下穿墙）
        const dx = this.pointer.x - pivotX;
        const dy = this.pointer.y - pivotY;
        const desiredLen = Math.min(AC.CONFIG.BOOM_MAX_LEN * 0.9, Math.max(195, Math.hypot(dx, Math.min(60, dy)) * 0.94));
        const safeDx = Math.abs(dx) < 28 ? (dx >= 0 ? 28 : -28) : dx;
        let desiredAngle = Math.atan2(dy - 120, safeDx);
        // 限制吊臂只走上半圆弧 [-PI - 0.25, +0.25]，左右换边时永远从塔顶上方掠过
        if (desiredAngle > 0.25 && desiredAngle < Math.PI * 0.5) desiredAngle = 0.25;
        if (desiredAngle >= Math.PI * 0.5 && desiredAngle < Math.PI - 0.25) desiredAngle = Math.PI - 0.25;
        if (desiredAngle > Math.PI * 0.5) desiredAngle -= Math.PI * 2; // 映射到 [-PI - 0.25, -PI + 0.25]
        c.targetBoomLen = desiredLen;
        c.targetBoomAngle = desiredAngle;
      } else {
        const dx = Math.max(120, this.pointer.x - pivotX);
        const dy = this.pointer.y - pivotY;
        const desiredLen = Math.min(AC.CONFIG.BOOM_MAX_LEN, Math.max(AC.CONFIG.BOOM_MIN_LEN, Math.hypot(dx, Math.min(80, dy)) * 0.92));
        const desiredAngle = Math.min(AC.CONFIG.BOOM_MAX_ANGLE, Math.max(AC.CONFIG.BOOM_MIN_ANGLE, Math.atan2(dy - 140, dx)));
        c.targetBoomLen = desiredLen;
        c.targetBoomAngle = desiredAngle;
      }
    }

    const breeze = Math.sin(this.physics.time * 1.15) * 0.018;
    const prevAngle = c.boomAngle;
    const deltaA = c.targetBoomAngle + breeze - c.boomAngle;
    // 勾住大型重舰时吊臂抬升与摆动会有真实的惯性阻滞感
    let cargoSizeMass = 0;
    if (c.hookedShips.length > 0) {
      for (const s of c.hookedShips) {
        if (s.isItem) {
          cargoSizeMass += 0.45;
        } else {
          const w = this.physics.getShipEffectiveWeight(s);
          const hullScale = Math.sqrt(((s.width || 74) * (s.height || 32)) / 2368);
          cargoSizeMass += w * (0.65 + 0.35 * hullScale);
        }
      }
    }
    const boomAgility = c.hookedShips.length > 0 ? Math.max(0.45, 1 / (0.82 + cargoSizeMass * 0.25)) : 1.0;
    c.boomAngle += deltaA * Math.min(1, dt * 8.5 * boomAgility);
    c.boomLen += (c.targetBoomLen - c.boomLen) * Math.min(1, dt * 9.0 * boomAgility);
    c.gearAngle += (c.boomAngle - prevAngle) * 3.5;
    c.counterweightOffset = this.upgrades.counterweight || 0;

    if (c.reloadTimer > 0) {
      c.reloadTimer = Math.max(0, c.reloadTimer - dt);
      this.tension = Math.max(0, this.tension - 80 * dt);
      if (c.reloadTimer <= 0) {
        c.state = 'idle';
        c.chainLen = 110;
        const tip = this.physics.getBoomTip(c);
        c.clawX = tip.x;
        c.clawY = tip.y + c.chainLen;
        c.clawVx = 0;
        c.clawVy = 0;
      }
      return;
    }

    this.pulling = (this.pointer.down || this.keys.Space || this.keys.KeyW || this.keys.ArrowUp) && c.state === 'hooked';

    if (c.state === 'idle') {
      c.chainLen += (115 - c.chainLen) * Math.min(1, dt * 6.0);
      this.tension = Math.max(0, this.tension - 48 * dt);
      this.sweetCharge = 0;
    } else if (c.state === 'dropping') {
      c.chainLen = Math.min(AC.CONFIG.CHAIN_MAX_LEN, c.chainLen + 490 * dt);
      this.tension = Math.max(0, this.tension - 30 * dt);
      this._tryGrabShip();

      if (c.state === 'dropping' && (c.clawY >= AC.CONFIG.SEA_BASE_Y + 95 || c.chainLen >= AC.CONFIG.CHAIN_MAX_LEN)) {
        AC.sound.playSplash(0.35);
        this.spawnWaterSplash(c.clawX, this.physics.getWaveHeight(c.clawX), 8);
        c.state = 'retracting';
      }
    } else if (c.state === 'retracting') {
      c.chainLen = Math.max(115, c.chainLen - 390 * dt);
      this.tension = Math.max(0, this.tension - 55 * dt);
      this.sweetCharge = 0;
      if (c.chainLen <= 122) c.state = 'idle';
    } else if (c.state === 'hooked') {
      c.hookedShips = c.hookedShips.filter((s) => !s.sinking && (s.isItem || s.hp > 0));
      if (c.hookedShips.length === 0) {
        c.state = 'retracting';
        return;
      }

      const maxT = this.getMaxTension();
      const totalWeight = c.hookedShips.reduce((sum, s) => sum + (s.isItem ? 0.45 : this.physics.getShipEffectiveWeight(s)), 0);
      // 综合船只重量与船体尺寸（越大越重的战舰，提拉/急拉/水阻产生的张力越剧烈）
      const sizeFactor = c.hookedShips.reduce((sum, s) => {
        if (s.isItem) return sum + 0.45;
        const w = this.physics.getShipEffectiveWeight(s);
        const hullScale = Math.sqrt(((s.width || 74) * (s.height || 32)) / 2368);
        return sum + w * (0.65 + 0.35 * hullScale);
      }, 0);
      const waveEnergy = this.physics.getWaveEnergy(c.clawX);
      const twinFactor = (this.upgrades.twin_hooks || 0) > 0 && c.hookedShips.length === 1 ? 0.85 : 1.0;
      const diffTension = this.getDiff().tensionMult;
      const shipInWater = Boolean(c.shipInWater);
      const dragSpeed = Math.abs(c.tipVx || 0) + Math.abs(c.clawVx) * 0.65;
      const upLiftSpeed = Math.max(c.tipUpSpeed || 0, Math.max(0, -(c.clawVy || 0)));
      const tipAccel = c.tipAccel || 0;

      if (this.pulling) {
        // 长按收绳：快速把船拉离水面，同时拉升张力；在金色甜区持续长按自动蓄满【过载重甩】！
        const hoist = (this.getHoistSpeed() * (shipInWater ? 1.18 : 1.0)) / Math.max(0.75, Math.sqrt(sizeFactor));
        c.chainLen = Math.max(AC.CONFIG.CHAIN_MIN_LEN, c.chainLen - hoist * dt);
        c.gearAngle -= 4.2 * dt;

        if (this.eurekaTimer <= 0) {
          const tensionGain = (18 + sizeFactor * 25) * waveEnergy * twinFactor * diffTension;
          this.tension = Math.min(maxT, this.tension + tensionGain * dt);
          if (this.tension / maxT > 0.65) AC.sound.playCreak(this.tension / maxT);
        }

        const tRatioNow = this.tension / maxT;
        if (this.sweetCharge < 2 && (this.eurekaTimer > 0 || (tRatioNow >= AC.CONFIG.SWEET_LOW && tRatioNow <= AC.CONFIG.SWEET_HIGH))) {
          this.sweetHoldTimer = (this.sweetHoldTimer || 0) + dt;
          if (this.sweetHoldTimer >= 0.42) {
            this.sweetHoldTimer = 0;
            this.sweetCharge = Math.min(2, this.sweetCharge + 1);
            this.addEureka(8);
            if (this.sweetCharge >= 2) {
              this.addFloatingText(c.clawX, c.clawY - 34, '满力过载就绪!!', '#ffe866', 25);
              this.spawnSparks(c.clawX, c.clawY, 16, '#ffe066');
              this.screenFlash = Math.max(this.screenFlash, 0.16);
              AC.sound.playOvercharge();
            } else {
              this.addFloatingText(c.clawX, c.clawY - 26, '张力蓄力 (1/2)', '#ffe066', 20);
              this.spawnSparks(c.clawX, c.clawY, 9, '#ffd43b');
              AC.sound.playSweetSpot();
            }
          }
        }
      } else {
        this.sweetHoldTimer = 0;
        // 不按左键时：悬空吊着船仍有按船体大小/重量计算的重力基底张力（绝不归零），且绳索会逐渐下滑
        const baseFloor = shipInWater
          ? Math.min(maxT * 0.18, sizeFactor * 7 * diffTension)
          : Math.min(maxT * 0.46, (10 + sizeFactor * 17) * diffTension);
        const decay = 36 - Math.min(16, sizeFactor * 6.5);
        if (this.tension > baseFloor) {
          this.tension = Math.max(baseFloor, this.tension - decay * dt);
        } else if (this.eurekaTimer <= 0) {
          this.tension = Math.min(baseFloor, this.tension + 26 * dt);
        }
        const slipResist = 1 - Math.min(0.65, (this.upgrades.barbed_claw || 0) * 0.22);
        const slipSpeed = shipInWater ? 20 : 34;
        c.chainLen = Math.min(AC.CONFIG.CHAIN_MAX_LEN, c.chainLen + totalWeight * slipSpeed * slipResist * dt);
      }

      // 物理动力学张力（F = m*(g + a) + 水阻 + 离心）：
      // 1) 焦点往上拉提船同样产生张力（拉出水面时更有吸力加成）
      // 2) 拉得越快、加速度越大、船体越大越重，张力飙升越剧烈！
      if (this.eurekaTimer <= 0) {
        if (upLiftSpeed > 22) {
          const waterSuction = shipInWater ? 1.45 : 1.0;
          const liftStrain = (upLiftSpeed - 22) * 0.15 * sizeFactor * waterSuction * waveEnergy * twinFactor * diffTension;
          this.tension = Math.min(maxT, this.tension + liftStrain * dt);
          if (shipInWater && Math.random() < dt * 7) {
            this.spawnWaterSplash(c.clawX, this.physics.getWaveHeight(c.clawX), 2);
          }
        }

        if (tipAccel > 360) {
          const accelStrain = Math.min(110, (tipAccel - 360) * 0.028 * sizeFactor * twinFactor * diffTension);
          this.tension = Math.min(maxT, this.tension + accelStrain * dt);
        }

        if (shipInWater && dragSpeed > 65) {
          const waterDragStrain = (dragSpeed - 65) * 0.09 * sizeFactor * diffTension;
          this.tension = Math.min(maxT, this.tension + waterDragStrain * dt);
          if (Math.random() < dt * 8) {
            this.spawnWaterSplash(c.clawX, this.physics.getWaveHeight(c.clawX), 2);
          }
        } else if (!shipInWater && Math.abs(c.clawVx) > 165) {
          const swingStrain = (Math.abs(c.clawVx) - 165) * 0.032 * sizeFactor * diffTension;
          this.tension = Math.min(maxT, this.tension + swingStrain * dt);
        }

        if (this.tension / maxT >= AC.CONFIG.DANGER_LEVEL) {
          this.shakeMag = Math.max(this.shakeMag, 1.8);
          AC.sound.playCreak(this.tension / maxT);
        }
      }

      if (this.eurekaTimer <= 0 && this.tension >= maxT) {
        this._snapChain();
        return;
      }

      if ((this.upgrades.greek_fire || 0) > 0) {
        for (const s of c.hookedShips) {
          if (!s.isItem) s.burnTimer = Math.max(s.burnTimer, 2.5);
        }
      }

      if ((this.upgrades.twin_hooks || 0) > 0 && c.hookedShips.length === 1 && !c.hookedShips[0].isItem) {
        const s = c.hookedShips[0];
        if (s.weight >= 1.1) {
          this.damageShip(s, (10 + (this.upgrades.twin_hooks - 1) * 6) * dt, '#ffb74d', true);
        }
      }
    }

    this.physics.updateClawPendulum(c, dt);

    if (c.hookedShips.length > 0) {
      c.hookedShips.forEach((s, idx) => {
        const offset = c.hookedShips.length === 2 ? (idx === 0 ? -34 : 34) : 0;
        s.x = c.clawX + offset;
        s.y = c.clawY + s.height * 0.52;
        s.vx = c.clawVx;
        s.vy = c.clawVy;
        const targetAng = Math.max(-0.55, Math.min(0.55, -c.clawVx * 0.0012));
        s.angle += (targetAng - s.angle) * Math.min(1, dt * 8);
      });
    }
  }

  _tryGrabShip() {
    const c = this.crane;
    const radius = this.getGrabRadius();
    const maxHooks = this.getMaxHookCount();

    // 1. 优先检测攻城云梯撕裂
    for (const s of this.ships) {
      if (s.sinking || s.hooked || !s.hasLadder || s.ladderBroken || !s.atWall) continue;
      const ladderTipX = s.x - s.width * 0.5 - 40;
      const ladderTipY = s.y - 64;
      if (Math.hypot(c.clawX - ladderTipX, c.clawY - ladderTipY) < radius + 34) {
        s.ladderBroken = true;
        s.atWall = false;
        this.damageShip(s, 46 + (this.upgrades.barbed_claw || 0) * 14, '#ffe066');
        this.addFloatingText(ladderTipX, ladderTipY - 22, '撕裂云梯! +150', '#ffe066', 25);
        this.score += 150;
        this.addEureka(16);
        this.spawnWoodSplinters(ladderTipX, ladderTipY, 20);
        this.shakeMag = Math.max(this.shakeMag, 9);
        AC.sound.playWoodBreak(true);
        c.state = 'retracting';
        return;
      }
    }

    // 2. 检测海面油桶/补给箱
    for (const item of this.seaItems) {
      if (item.sinking || item.hooked) continue;
      if (Math.hypot(c.clawX - item.x, c.clawY - item.y) < radius + 28) {
        if (item.kind === 'supply_crate') {
          item.sinking = true;
          this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 14);
          this._spawnLootDrop(item.x, item.y, { wood: 14, iron: 10, ingenuity: 10 });
          this.addFloatingText(item.x, item.y - 32, '补给箱! +14城墙', '#8ce99a', 23);
          this.spawnSparks(item.x, item.y, 14, '#8ce99a');
          AC.sound.playUpgrade();
          c.state = 'retracting';
          return;
        }
        item.hooked = true;
        c.hookedShips.push(item);
        c.state = 'hooked';
        this.grabGraceTimer = 0.35;
        c.chainLen = Math.hypot(c.clawX - this.physics.getBoomTip(c).x, c.clawY - this.physics.getBoomTip(c).y);
        AC.sound.playGrab();
        return;
      }
    }

    // 3. 抓取罗马战舰
    for (const s of this.ships) {
      if (s.sinking || s.hooked || c.hookedShips.length >= maxHooks) continue;
      const hitX = Math.abs(c.clawX - s.x) < s.width * 0.48 + radius;
      const hitY = Math.abs(c.clawY - s.y) < s.height * 0.65 + radius;
      if (hitX && hitY) {
        s.hooked = true;
        s.thrown = false;
        s.overcharged = false;
        s.atWall = false;
        c.hookedShips.push(s);
        c.state = 'hooked';
        this.grabGraceTimer = 0.35;
        c.chainLen = Math.hypot(c.clawX - this.physics.getBoomTip(c).x, c.clawY - this.physics.getBoomTip(c).y);
        AC.sound.playGrab();
        this.spawnSparks(s.x, s.y - 8, 8, '#ffd43b');

        if (maxHooks === 2 && s.weight <= 0.95 && c.hookedShips.length < 2) {
          for (const other of this.ships) {
            if (other === s || other.sinking || other.hooked || other.weight > 1.0) continue;
            if (Math.abs(other.x - s.x) < 110 && Math.abs(other.y - s.y) < 60) {
              other.hooked = true;
              c.hookedShips.push(other);
              this.addFloatingText(other.x, other.y - 36, '双联抓钩!', '#ffe066', 22);
              break;
            }
          }
        }
        return;
      }
    }
  }

  _snapChain() {
    const c = this.crane;
    AC.sound.playSnap();
    this.shakeMag = Math.max(this.shakeMag, 12);
    this.spawnSparks(c.clawX, c.clawY, 22, '#ff6b57');
    this.addFloatingText(c.clawX, c.clawY - 30, '铁链崩断!', '#ff6b57', 26);

    for (const s of c.hookedShips) {
      s.hooked = false;
      s.thrown = true;
      s.vy = 80;
      s.vx = (Math.random() - 0.5) * 80;
      s.peakY = s.y;
    }
    this.sweetCharge = 0;
    c.hookedShips = [];
    c.reloadTimer = this.getSnapCooldown();
    this.tension = this.getMaxTension();
  }

  _updateShips(dt) {
    for (let i = this.ships.length - 1; i >= 0; i--) {
      const s = this.ships[i];

      this.physics.updateShipBody(s, dt, {
        onWaterImpact: (ship, impactSpeed, dropHeight) => {
          if (ship.isFireship && impactSpeed > 220) {
            this._detonateFireship(ship, false);
            return;
          }
          const power = Math.min(1.6, impactSpeed / 400);
          AC.sound.playSplash(power);
          this.spawnWaterSplash(ship.x, this.physics.getWaveHeight(ship.x), Math.floor(12 + power * 20));
          if (impactSpeed > 260) {
            this.spawnWaterGeyser(ship.x, this.physics.getWaveHeight(ship.x), Math.min(1.5, power));
            this.shockwaves.push({ x: ship.x, y: this.physics.getWaveHeight(ship.x) + 4, r: 12, maxR: 95 * power, color: 'rgba(235, 250, 255, 0.85)', life: 0.36, maxLife: 0.36 });
          }

          if (dropHeight > 60 || impactSpeed > 310) {
            const overMult = ship.overcharged ? 1.55 : 1.0;
            const dmg = Math.max(20, (dropHeight * 0.45 + impactSpeed * 0.09) * overMult);
            this.damageShip(ship, dmg, '#ff8787');
            this.addEureka(8);
            if (!ship.armorBroken && dropHeight > 105) {
              ship.armorBroken = true;
              this.addFloatingText(ship.x, ship.y - 68, '摔裂护甲!', '#ffd43b', 24);
            }
            this.spawnWoodSplinters(ship.x, ship.y, 14);
            this.shakeMag = Math.max(this.shakeMag, Math.min(11, dropHeight * 0.045));
            AC.sound.playWoodBreak(dmg > 45);
          }

          if (ship.fireReleaseArmed && (this.upgrades.greek_fire || 0) > 0) {
            ship.fireReleaseArmed = false;
            const lv = this.upgrades.greek_fire;
            const blastRadius = 125 + lv * 34;
            const blastDmg = 38 + lv * 18;
            this.spawnFireBurst(ship.x, ship.y, 28);
            this.shockwaves.push({ x: ship.x, y: ship.y, r: 10, maxR: blastRadius, color: '#ff8c2b', life: 0.4, maxLife: 0.4 });
            this.addFloatingText(ship.x, ship.y - 48, '希腊火爆燃!', '#ff7024', 25);
            AC.sound.playFireExplosion();
            this.shakeMag = Math.max(this.shakeMag, 10);
            for (const other of this.ships) {
              if (!other.sinking && Math.abs(other.x - ship.x) < blastRadius) {
                other.burnTimer = Math.max(other.burnTimer, 4.8);
                this.damageShip(other, blastDmg, '#ff922b');
              }
            }
          }
          ship.overcharged = false;
        },
        onEjectOutOfSea: (ship) => {
          this.addFloatingText(AC.CONFIG.WORLD_W - 110, 420, '击退至外海!', '#ffe066', 26);
          this.addEureka(12);
          this._sinkShip(ship);
        },
      });

      // 高速抛掷拖尾记录
      if (s.thrown && Math.hypot(s.vx, s.vy) > 190) {
        s.trail.push({ x: s.x, y: s.y, r: s.overcharged ? 18 : 12 });
        if (s.trail.length > 10) s.trail.shift();
      } else if (s.trail.length > 0) {
        s.trail.shift();
      }

      // 低血量冒黑烟提示战损
      if (!s.sinking && s.hp < s.maxHp * 0.52 && Math.random() < dt * 4.5) {
        this.particles.push({
          x: s.x + (Math.random() - 0.5) * 28,
          y: s.y - 16,
          vx: -18 + (Math.random() - 0.5) * 14,
          vy: -42 - Math.random() * 25,
          size: 7 + Math.random() * 5,
          color: 'rgba(60, 52, 46, 0.55)',
          life: 0.7,
          maxLife: 0.7,
          gravity: -18,
        });
      }

      if (!s.sinking && !s.isFireship && s.burnTimer > 0) {
        s.burnTimer -= dt;
        s.burnTick += dt;
        if (s.burnTick >= 0.45) {
          s.burnTick = 0;
          const fireLv = this.upgrades.greek_fire || 0;
          this.damageShip(s, 7 + fireLv * 4, '#ff9838', true);
          this.spawnFireBurst(s.x + (Math.random() - 0.5) * 28, s.y - 18, 2);
        }
      }

      if (!s.sinking && !s.hooked && s.atWall) {
        if (s.isFireship) {
          this._detonateFireship(s, true);
          continue;
        }
        if (s.wallDps > 0) {
          const effDps = s.hasLadder && s.ladderBroken ? s.wallDps * 0.25 : s.wallDps;
          const masonryMult = Math.max(0.55, 1 - this.getCityLv('masonry') * 0.08);
          this.wallHp = Math.max(0, this.wallHp - effDps * masonryMult * dt);
          const aliveTurrets = this.turrets.filter((t) => t.built && !t.destroyed);
          if (aliveTurrets.length > 0) {
            const targetT = aliveTurrets[0];
            this.damageTurret(targetT, effDps * 0.42 * dt, true);
          }
          if (Math.random() < dt * 2.2) {
            const hitWallX = s.dir === 1 ? AC.CONFIG.DUAL_WALL_LEFT_X - 6 : (this.isDualSea() ? AC.CONFIG.DUAL_WALL_RIGHT_X + 6 : AC.CONFIG.WALL_RIGHT_X + 6);
            this.spawnWoodSplinters(hitWallX, AC.CONFIG.SEA_BASE_Y - 18, 2);
          }
        }
      }

      if (!s.sinking && !s.hooked && !s.thrown && s.isSapper && s.x <= s.preferredRange + 40) {
        s.fireTimer -= dt;
        if (s.fireTimer <= 0) {
          s.fireTimer = s.fireCooldown;
          this._fireSapperArrow(s);
        }
      }

      if (s.sinking && s.sinkTimer > 1.55) {
        this.ships.splice(i, 1);
      }
    }
  }

  _updateSeaItems(dt) {
    for (let i = this.seaItems.length - 1; i >= 0; i--) {
      const it = this.seaItems[i];
      if (it.sinking) {
        this.seaItems.splice(i, 1);
        continue;
      }
      if (it.hooked) continue;

      const waveY = this.physics.getWaveHeight(it.x);
      if (it.thrown) {
        it.vy += AC.CONFIG.GRAVITY * dt;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.angle += it.angVel * dt;

        // 火药桶飞行途中撞船直接引爆！
        if (it.kind === 'fire_barrel') {
          for (const s of this.ships) {
            if (!s.sinking && Math.hypot(it.x - s.x, it.y - s.y) < s.width * 0.55 + 20) {
              this._detonateFireBarrel(it);
              break;
            }
          }
          if (!it.sinking && it.y >= waveY - 2 && it.vy > 40) {
            this._detonateFireBarrel(it);
          }
        }
      } else {
        it.y += (waveY - 6 - it.y) * Math.min(1, dt * 8);
        it.x += it.vx * dt;
        it.angle = Math.sin(this.physics.time * 3 + it.id) * 0.14;
        if (it.x < AC.CONFIG.WALL_RIGHT_X + 26) {
          if (it.kind === 'supply_crate') {
            this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 10);
            this._spawnLootDrop(it.x, it.y, { wood: 10, iron: 8, ingenuity: 6 });
            AC.sound.playLootPickup();
          }
          it.sinking = true;
        }
      }
    }
  }

  _updateLoots(dt) {
    const dual = this.isDualSea();
    for (let i = this.loots.length - 1; i >= 0; i--) {
      const l = this.loots[i];
      l.life -= dt;
      const waveY = this.physics.getWaveHeight(l.x) - 10;
      if (!l.landed) {
        l.vy += 520 * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        if (l.y >= waveY && l.vy >= 0) {
          l.landed = true;
          l.vy = 0;
          l.y = waveY;
        }
      } else {
        // 落水后平滑贴合波浪起伏，不再反复触发重力下坠抖动
        const targetY = waveY + Math.sin(this.physics.time * 3.2 + l.bobPhase) * 3;
        l.y += (targetY - l.y) * Math.min(1, dt * 10);
        l.vx *= 0.92;
        l.x += l.vx * dt;
        const driftDir = dual ? (l.x >= AC.CONFIG.DUAL_CRANE_PIVOT_X ? -1 : 1) : -1;
        l.x += driftDir * 14 * dt;
      }

      // 铁爪经过自动吸取！
      if (Math.hypot(this.crane.clawX - l.x, this.crane.clawY - l.y) < this.getGrabRadius() + 26) {
        this._collectLoot(l);
        this.loots.splice(i, 1);
        continue;
      }

      // 漂到城墙边自动回收
      const nearWall = dual
        ? (l.x >= AC.CONFIG.DUAL_WALL_LEFT_X - 20 && l.x <= AC.CONFIG.DUAL_WALL_RIGHT_X + 20)
        : (l.x <= AC.CONFIG.WALL_RIGHT_X + 22);
      if (nearWall) {
        this._collectLoot(l);
        this.loots.splice(i, 1);
        continue;
      }

      if (l.life <= 0) {
        this.loots.splice(i, 1);
      }
    }
  }

  _fireSapperArrow(ship) {
    const aliveTurrets = this.turrets.filter((t) => t.built && !t.destroyed);
    const roll = Math.random();
    let targetTurret = null;
    let aimChain = false;
    let tx = AC.CONFIG.WALL_RIGHT_X - 10;
    let ty = AC.CONFIG.WALL_TOP_Y + 60 + Math.random() * 80;

    if (aliveTurrets.length > 0 && roll < 0.46) {
      targetTurret = aliveTurrets[Math.floor(Math.random() * aliveTurrets.length)];
      tx = targetTurret.x;
      ty = targetTurret.y - 12;
    } else if (this.crane.hookedShips.length > 0 && roll < 0.8) {
      aimChain = true;
      tx = this.crane.clawX;
      ty = this.crane.clawY - 40;
    }

    const sx = ship.x - ship.width * 0.35;
    const sy = ship.y - ship.height * 0.65;
    const flightT = 1.02;
    const vx = (tx - sx) / flightT;
    const vy = (ty - sy - 0.5 * 360 * flightT * flightT) / flightT;

    this.projectiles.push({
      x: sx,
      y: sy,
      vx,
      vy,
      targetChain: aimChain,
      targetTurretId: targetTurret ? targetTurret.id : null,
      life: 2.2,
    });
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy += 360 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.targetChain && this.crane.hookedShips.length > 0 && this.eurekaTimer <= 0) {
        const d = Math.hypot(p.x - this.crane.clawX, p.y - (this.crane.clawY - 35));
        if (d < 36) {
          this.tension = Math.min(this.getMaxTension(), this.tension + 16);
          this.addFloatingText(p.x, p.y - 18, '火矢扰链! +张力', '#ff6b57', 16);
          this.spawnSparks(p.x, p.y, 8, '#ff7f24');
          AC.sound.playArrowHit();
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // 命中城墙炮塔！
      let hitTurret = false;
      for (const t of this.turrets) {
        if (!t.built || t.destroyed) continue;
        if (Math.hypot(p.x - t.x, p.y - (t.y - 14)) < 30) {
          const dmg = this.difficulty === 'normal' ? 14 : 9;
          this.damageTurret(t, dmg, false);
          this.spawnFireBurst(p.x, p.y, 6);
          AC.sound.playArrowHit();
          hitTurret = true;
          break;
        }
      }
      if (hitTurret) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.x <= AC.CONFIG.WALL_RIGHT_X && p.y >= AC.CONFIG.WALL_TOP_Y - 20) {
        const wallDmg = Math.round(5 * this.getDiff().enemyDpsMult);
        this.wallHp = Math.max(0, this.wallHp - wallDmg);
        this.spawnFireBurst(p.x, p.y, 6);
        this.addFloatingText(p.x + 28, p.y - 12, `-${wallDmg} 城墙`, '#ff6b57', 16);
        AC.sound.playArrowHit();
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0 || p.y > AC.CONFIG.WORLD_H) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  // 炮塔建造 / 修理 / 升级
  manageTurret(slotId) {
    if (this.mode !== 'playing') return;
    const t = this.turrets[slotId];
    if (!t) return;

    if (!t.built || t.destroyed) {
      const buildCost = this.getTurretBuildCost(t);
      if (!this.canAfford(buildCost)) {
        this.ui.showToast(`需要 🪵${buildCost.wood}木 + ⛓️${buildCost.iron}铁 才能建造/重建${t.name}！`, 2.4);
        return;
      }
      this.spendResources(buildCost);
      t.built = true;
      t.destroyed = false;
      t.level = Math.max(1, t.level);
      t.hp = t.maxHp;
      t.timer = 0.5;
      this.addFloatingText(t.x, t.y - 44, `${t.name}就绪!`, '#8ce99a', 21);
      this.spawnSparks(t.x, t.y - 12, 14, '#ffe066');
      AC.sound.playUpgrade();
      return;
    }

    if (t.hp < t.maxHp) {
      const repairCost = { wood: 14, iron: 6 };
      if (!this.canAfford(repairCost)) {
        this.ui.showToast(`修理需要 🪵14木 + ⛓️6铁！`, 2.0);
        return;
      }
      this.spendResources(repairCost);
      t.hp = t.maxHp;
      this.addFloatingText(t.x, t.y - 40, `${t.name}已修复`, '#8ce99a', 18);
      this.spawnSparks(t.x, t.y - 10, 10, '#8ce99a');
      AC.sound.playUpgrade();
      return;
    }

    // 满血时升级炮塔（上限 Lv.3）
    if (t.level < 3) {
      const rawUpCost = { wood: 18 + t.level * 10, iron: 16 + t.level * 10 };
      const upCost = this.hellMode ? this.scaleCost(rawUpCost, AC.CONFIG.HELL_MOD.turretCostMult) : rawUpCost;
      if (!this.canAfford(upCost)) {
        this.ui.showToast(`升级需要 🪵${upCost.wood}木 + ⛓️${upCost.iron}铁！`, 2.2);
        return;
      }
      this.spendResources(upCost);
      t.level++;
      t.maxHp += 20;
      t.hp = t.maxHp;
      this.addFloatingText(t.x, t.y - 44, `${t.name} Lv.${t.level}!`, '#ffe066', 22);
      this.spawnSparks(t.x, t.y - 12, 16, '#ffe066');
      AC.sound.playUpgrade();
    } else {
      this.ui.showToast(`${t.name}已达满级且状态完好！`, 1.8);
    }
  }

  damageTurret(turret, dmg, silent = false) {
    if (!turret.built || turret.destroyed || dmg <= 0) return;
    turret.hp -= dmg;
    if (!silent) {
      this.addFloatingText(turret.x, turret.y - 42, `-${Math.round(dmg)}`, '#ff7664', 16);
    }
    if (turret.hp <= 0) {
      turret.hp = 0;
      turret.destroyed = true;
      this.addFloatingText(turret.x, turret.y - 50, `${turret.name}被毁!`, '#ff5d47', 24);
      this.spawnWoodSplinters(turret.x, turret.y - 12, 18);
      this.spawnFireBurst(turret.x, turret.y - 12, 12);
      this.shakeMag = Math.max(this.shakeMag, 9);
      AC.sound.playWoodBreak(true);
    }
  }

  _updateTurrets(dt) {
    for (const t of this.turrets) {
      t.recoil = Math.max(0, t.recoil - dt * 24);
      if (!t.built || t.destroyed) continue;
      t.timer -= dt;
      if (t.timer > 0) continue;

      const targets = this.ships.filter((s) => !s.sinking && s.x < AC.CONFIG.WALL_RIGHT_X + t.range);
      if (targets.length === 0) continue;

      // 床弩优先打最近的威胁，投石机优先打重装塔舰或血厚的船
      if (t.kind === 'ballista') {
        targets.sort((a, b) => a.x - b.x);
      } else {
        targets.sort((a, b) => (b.hasTower ? 400 : 0) + b.hp - ((a.hasTower ? 400 : 0) + a.hp));
      }
      const target = targets[0];
      const sx = t.x + (target.x >= t.x ? 14 : -14);
      const sy = t.y - 18;
      // 投石机采用高抛物线弹道（高重力 + 更长滞空时间，初速度 vy 明显朝上形成拱形弧线！）
      const isOnager = t.kind === 'onager';
      const flightT = isOnager ? 1.18 : 0.55;
      const g = isOnager ? 840 : 140;
      const leadX = target.x + (target.vx || 0) * flightT * (isOnager ? 0.42 : 0.25);
      const vx = (leadX - sx) / flightT;
      const vy = (target.y - sy - 0.5 * g * flightT * flightT) / flightT;
      const turretScale = (this.hellMode ? AC.CONFIG.HELL_MOD.turretDmgMult : 1.0) * (1 + this.getCityLv('armory') * 0.18);

      this.friendlyProjectiles.push({
        kind: t.kind,
        x: sx,
        y: sy,
        vx,
        vy,
        gravity: g,
        damage: t.damage * (1 + (t.level - 1) * 0.38) * turretScale,
        splashRadius: t.splashRadius || 0,
        trail: [],
        life: 2.6,
      });

      t.recoil = 8;
      t.timer = t.fireCooldown / (1 + (t.level - 1) * 0.16 + this.getCityLv('armory') * 0.12);
      AC.sound.playDrop();
    }
  }

  _updateFriendlyProjectiles(dt) {
    for (let i = this.friendlyProjectiles.length - 1; i >= 0; i--) {
      const p = this.friendlyProjectiles[i];
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'onager' && p.trail) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 14) p.trail.shift();
      }

      let hit = false;
      for (const s of this.ships) {
        if (s.sinking) continue;
        if (Math.abs(p.x - s.x) < s.width * 0.5 + 12 && Math.abs(p.y - s.y) < s.height * 0.7 + 16) {
          hit = true;
          if (p.kind === 'onager') {
            this.spawnWoodSplinters(p.x, p.y, 12);
            this.shockwaves.push({ x: p.x, y: p.y, r: 8, maxR: p.splashRadius, color: '#f5d08a', life: 0.3, maxLife: 0.3 });
            AC.sound.playWoodBreak(false);
            for (const other of this.ships) {
              if (!other.sinking && Math.abs(other.x - p.x) < p.splashRadius) {
                this.damageShip(other, p.damage, '#ffe08a');
                if (other.hasTower && !other.armorBroken && Math.random() < 0.3) {
                  other.armorBroken = true;
                  this.addFloatingText(other.x, other.y - 68, '石弹破甲!', '#ffd43b', 20);
                }
              }
            }
          } else {
            this.damageShip(s, p.damage, '#d0ebff');
            this.spawnSparks(p.x, p.y, 5, '#d0ebff');
          }
          break;
        }
      }

      if (!hit && p.y >= this.physics.getWaveHeight(p.x) + 12) {
        this.spawnWaterSplash(p.x, this.physics.getWaveHeight(p.x), p.kind === 'onager' ? 9 : 4);
        hit = true;
      }

      if (hit || p.life <= 0) {
        this.friendlyProjectiles.splice(i, 1);
      }
    }
  }

  damageShip(ship, rawDmg, color = '#fff1b8', silentText = false) {
    if (ship.sinking || ship.isItem || rawDmg <= 0) return;
    let dmg = rawDmg;
    if (!ship.armorBroken) dmg *= 0.55; // 重甲 / 精锐铁甲减伤，破甲后全额
    ship.hp -= dmg;
    if (!silentText && dmg >= 8) {
      this.addFloatingText(
        ship.x + (Math.random() - 0.5) * 26,
        ship.y - ship.height * 0.9,
        `-${Math.round(dmg)}`,
        color,
        dmg >= 45 ? 24 : 18
      );
    }

    // 母舰半血舱门被砸开，分裂出突击小艇！
    if (ship.isMothership && !ship.splitHalfDone && ship.hp > 0 && ship.hp <= ship.maxHp * 0.52) {
      ship.splitHalfDone = true;
      ship.armorBroken = true;
      this._spawnMothershipSplits(ship, 2, '母舰裂舱 · 放出小艇!');
    }

    if (ship.hp <= 0) {
      if (ship.isFireship) {
        this._detonateFireship(ship, false);
      } else {
        if (ship.isMothership) {
          this._spawnMothershipSplits(ship, this.hellMode ? 3 : 2, '母舰解体 · 涌出突击艇!');
        }
        this._sinkShip(ship);
      }
    }
  }

  _sinkShip(ship) {
    if (ship.sinking) return;
    ship.sinking = true;
    ship.hp = 0;
    ship.hooked = false;
    ship.atWall = false;
    this.crane.hookedShips = this.crane.hookedShips.filter((s) => s !== ship);

    this.sunkCount++;
    const bonusMult = this.comboCount >= 2 ? 2 : 1;
    this.score += ship.score * bonusMult;
    this.addEureka(ship.hasTower ? 18 : 10);

    // 爆出可捞漂浮战利品（港口贸易所可提高掉落）
    const lootScale = (this.hellMode ? AC.CONFIG.HELL_MOD.lootMult : 1.0) * (1 + this.getCityLv('treasury') * 0.18);
    this._spawnLootDrop(ship.x, ship.y, {
      wood: Math.max(4, Math.round(ship.loot.wood * bonusMult * lootScale)),
      iron: Math.max(2, Math.round(ship.loot.iron * bonusMult * lootScale)),
      ingenuity: Math.max(3, Math.round(ship.loot.ingenuity * bonusMult * lootScale)),
    });

    this.spawnWoodSplinters(ship.x, ship.y, ship.hasTower ? 28 : 20);
    this.spawnWaterSplash(ship.x, this.physics.getWaveHeight(ship.x), 20);
    this.spawnWaterGeyser(ship.x, this.physics.getWaveHeight(ship.x), ship.hasTower ? 1.5 : 0.95);
    if (ship.burnTimer > 0) this.spawnFireBurst(ship.x, ship.y - 10, 16);
    this.shakeMag = Math.max(this.shakeMag, ship.hasTower ? 14 : 7);
    this.hitStopTimer = ship.hasTower ? 0.055 : 0.02;
    AC.sound.playWoodBreak(ship.hasTower);
  }

  _finishWorkshopStep() {
    if (this.pendingCatchupUpgrades > 0) {
      this.pendingCatchupUpgrades--;
      if (this.pendingCatchupUpgrades > 0) {
        this.ui.showUpgradeModal(this);
        return;
      }
      // 补选全部完成，直接进入选定的起始波次并自动存档
      this.mode = 'playing';
      this.ui.hideAllOverlays();
      this.startWave(this.wave);
      this.saveGame(true);
      this.ui.showToast(`第 ${this.wave} 波开战！（已自动存档）`, 2.6);
      return;
    }
    this.mode = 'playing';
    this.ui.hideAllOverlays();
    this.startWave(this.wave + 1);
    this.saveGame(true);
  }

  skipCatchupAndStart() {
    if (this.pendingCatchupUpgrades <= 0) return;
    this.pendingCatchupUpgrades = 0;
    this.mode = 'playing';
    this.ui.hideAllOverlays();
    this.startWave(this.wave);
    this.saveGame(true);
    this.ui.showToast(`第 ${this.wave} 波直接开战！（已自动存档）`, 2.6);
  }

  applyUpgrade(upgradeId) {
    const def = AC.UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return;
    const lv = this.upgrades[upgradeId] || 0;
    const cost = this.getUpgradeCost(def, lv);
    if (!this.canAfford(cost)) {
      this.ui.showToast('资源不足，无法锻造该升级！', 2.0);
      return;
    }

    this.spendResources(cost);
    AC.sound.playUpgrade();

    if (upgradeId === 'wall_repair') {
      this.wallMaxHp += 10;
      this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 32);
    } else {
      this.upgrades[upgradeId] = lv + 1;
    }

    this._finishWorkshopStep();
  }

  // 免费保底选项（资源不足时也不卡死）
  applyFreeSalvage() {
    AC.sound.playLootPickup();
    this.resources.wood += 16;
    this.resources.iron += 12;
    this.resources.ingenuity += 10;
    this.wallHp = Math.min(this.wallMaxHp, this.wallHp + 10);
    this._finishWorkshopStep();
  }

  getUpgradeChoices() {
    const pool = AC.UPGRADES.filter((u) => (this.upgrades[u.id] || 0) < u.maxLevel);
    return [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
  }

  // 粒子辅助
  spawnWaterSplash(x, y, count) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.18 + Math.random() * 0.64);
      const spd = 95 + Math.random() * 270;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 34,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#ffffff' : '#a8e1f0',
        life: 0.45 + Math.random() * 0.42,
        maxLife: 0.87,
        gravity: 620,
      });
    }
  }

  spawnWaterGeyser(x, y, scale = 1.0) {
    const count = Math.floor(14 * scale);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 28 * scale,
        y,
        vx: (Math.random() - 0.5) * 90 * scale,
        vy: (-260 - Math.random() * 220) * scale,
        size: (5 + Math.random() * 8) * Math.min(1.4, scale),
        color: i % 2 === 0 ? 'rgba(245, 252, 255, 0.92)' : 'rgba(148, 218, 240, 0.82)',
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        gravity: 680,
      });
    }
  }

  spawnWoodSplinters(x, y, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 270;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 95,
        size: 4 + Math.random() * 7,
        color: i % 2 === 0 ? '#8c582c' : '#c69a5c',
        shape: 'splinter',
        angle: Math.random() * Math.PI,
        angVel: (Math.random() - 0.5) * 14,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
        gravity: 680,
      });
    }
  }

  spawnFireBurst(x, y, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        size: 5 + Math.random() * 9,
        color: i % 2 === 0 ? '#ff6d1f' : '#ffd147',
        life: 0.35 + Math.random() * 0.42,
        maxLife: 0.77,
        gravity: -85,
      });
    }
  }

  spawnSparks(x, y, count, color = '#ffe066') {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 210;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2.5 + Math.random() * 3,
        color,
        life: 0.25 + Math.random() * 0.28,
        maxLife: 0.53,
        gravity: 340,
      });
    }
  }

  addFloatingText(x, y, text, color = '#ffe89e', size = 20) {
    this.floatingTexts.push({ x, y, text, color, size, vy: -52, life: 1.1, maxLife: 1.1 });
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.angVel) p.angle += p.angVel * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const p = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.r = sw.maxR * (0.2 + 0.8 * p);
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }
  }

  _updateFloatingTexts(dt) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }
}

AC.Game = Game;

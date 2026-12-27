// 《阿基米德之爪：叙拉古保卫战》配置与数据表
window.AC = window.AC || {};

AC.CONFIG = {
  WORLD_W: 1280,
  WORLD_H: 720,

  // 场景布局
  WALL_RIGHT_X: 256,
  WALL_TOP_Y: 318,
  TOWER_TOP_Y: 222,
  SEA_BASE_Y: 540,
  SEA_FLOOR_Y: 705,

  // 起重机锚点（城墙高塔顶端）
  CRANE_PIVOT_X: 192,
  CRANE_PIVOT_Y: 232,
  BOOM_MIN_LEN: 215,
  BOOM_MAX_LEN: 455,
  BOOM_BASE_LEN: 335,
  BOOM_MIN_ANGLE: -0.92, // 向上仰
  BOOM_MAX_ANGLE: 0.28,  // 向下俯
  CHAIN_MIN_LEN: 52,
  CHAIN_MAX_LEN: 440,
  CLAW_RADIUS_BASE: 28,

  // 物理参数
  GRAVITY: 760,
  WATER_DRAG_X: 0.94,
  WATER_DRAG_Y: 0.88,
  AIR_DRAG: 0.996,
  BUOYANCY_STIFFNESS: 26,
  WAVE_TIME_SCALE: 1.0,

  // 城墙与波次
  WALL_MAX_HP: 100,
  MAX_WAVES: 12,

  // 难度预设（easy / normal / challenge）
  DIFFICULTY: {
    easy: {
      id: 'easy',
      name: '简单',
      desc: '轻松体验（原版节奏）',
      dualSea: false,
      spawnDelayMult: 1.0,
      enemyHpMult: 1.0,
      enemySpeedMult: 1.0,
      enemyDpsMult: 1.0,
      sapperFireMult: 1.0,
      tensionMult: 1.0,
      extraSkiffEvery: 0,
      fireshipWallDmg: 22,
    },
    normal: {
      id: 'normal',
      name: '正常',
      desc: '舰队更密、攻击更猛、会集火炮塔',
      dualSea: false,
      spawnDelayMult: 0.72,
      enemyHpMult: 1.28,
      enemySpeedMult: 1.24,
      enemyDpsMult: 1.45,
      sapperFireMult: 0.72,
      tensionMult: 1.18,
      extraSkiffEvery: 2,
      fireshipWallDmg: 28,
    },
    challenge: {
      id: 'challenge',
      name: '挑战',
      desc: '奥提伽岛双面海战 · 吊臂 180° 守两侧',
      dualSea: true,
      spawnDelayMult: 0.78,
      enemyHpMult: 1.15,
      enemySpeedMult: 1.12,
      enemyDpsMult: 1.28,
      sapperFireMult: 0.85,
      tensionMult: 1.12,
      extraSkiffEvery: 2,
      fireshipWallDmg: 30,
    },
  },

  // 地狱模式独立叠加倍率（可叠加在简单 / 正常 / 挑战任意模式上）
  HELL_MOD: {
    spawnDelayMult: 0.62,
    enemyHpMult: 1.55,
    enemySpeedMult: 1.28,
    enemyDpsMult: 1.45,
    sapperFireMult: 0.65,
    tensionMult: 1.28,
    upgradeCostMult: 1.65,
    turretCostMult: 1.5,
    lootMult: 0.75,
    flingDmgMult: 0.58,
    fireshipEnemyDmgMult: 0.55,
    fireshipWallDmgMult: 1.35,
    turretDmgMult: 0.65,
    eurekaGainMult: 0.62,
    eurekaDuration: 4.5,
    waveAmpMult: 1.35,
  },

  // 挑战模式（中央城墙，两面都是海）坐标常量
  DUAL_WALL_LEFT_X: 568,
  DUAL_WALL_RIGHT_X: 712,
  DUAL_CRANE_PIVOT_X: 640,
  DUAL_CRANE_PIVOT_Y: 228,
  DUAL_BOOM_LEN: 285,

  // 城墙固定炮塔槽位
  TURRET_SLOTS: [
    {
      id: 0,
      kind: 'ballista',
      name: '床弩',
      x: 214,
      y: 300,
      maxHp: 60,
      fireCooldown: 1.65,
      damage: 19,
      range: 880,
      buildCost: { wood: 22, iron: 12 },
      keyHint: '1',
    },
    {
      id: 1,
      kind: 'onager',
      name: '投石机',
      x: 146,
      y: 300,
      maxHp: 75,
      fireCooldown: 3.1,
      damage: 34,
      splashRadius: 96,
      range: 920,
      buildCost: { wood: 30, iron: 18 },
      keyHint: '2',
    },
  ],

  // 张力系统
  BASE_MAX_TENSION: 100,
  SNAP_COOLDOWN: 2.1,
  SWEET_LOW: 0.44,
  SWEET_HIGH: 0.72,
  DANGER_LEVEL: 0.80,
};

AC.SHIP_TYPES = {
  skiff: {
    id: 'skiff',
    name: '侦察小艇',
    enName: 'Scout Skiff',
    width: 78,
    height: 30,
    hp: 42,
    armor: 0,
    weight: 0.72,
    speed: 62,
    wallDps: 4,
    score: 120,
    loot: { wood: 12, iron: 4, ingenuity: 8 },
    colorHull: '#7b4f2b',
    colorTrim: '#c59b5c',
    colorSail: '#f3e5c7',
    stripeColor: '#a6382b',
  },
  ladder: {
    id: 'ladder',
    name: '攻城云梯舰',
    enName: 'Siege Ladder',
    width: 112,
    height: 38,
    hp: 95,
    armor: 10,
    weight: 1.15,
    speed: 44,
    wallDps: 11,
    score: 260,
    loot: { wood: 24, iron: 10, ingenuity: 16 },
    colorHull: '#674023',
    colorTrim: '#b88c4a',
    colorSail: '#e9d6b3',
    stripeColor: '#8d261d',
    hasLadder: true,
    ladderLength: 138,
  },
  sapper: {
    id: 'sapper',
    name: '罗马工兵船',
    enName: 'Sapper Bireme',
    width: 100,
    height: 34,
    hp: 75,
    armor: 5,
    weight: 0.96,
    speed: 48,
    wallDps: 0,
    score: 240,
    loot: { wood: 16, iron: 14, ingenuity: 18 },
    colorHull: '#5a3a28',
    colorTrim: '#c29248',
    colorSail: '#dfc9a4',
    stripeColor: '#9b4a26',
    isSapper: true,
    stopRangeMin: 560,
    stopRangeMax: 790,
    fireCooldown: 4.4,
  },
  tower: {
    id: 'tower',
    name: '重装塔舰',
    enName: 'Armored Tower',
    width: 152,
    height: 48,
    hp: 210,
    armor: 45,
    weight: 2.15,
    speed: 28,
    wallDps: 16,
    score: 520,
    loot: { wood: 38, iron: 28, ingenuity: 36 },
    colorHull: '#4d3020',
    colorTrim: '#a87d41',
    colorSail: '#e0cfa9',
    stripeColor: '#7a1f1b',
    hasTower: true,
  },
  fireship: {
    id: 'fireship',
    name: '爆破船',
    enName: 'Fire Ship',
    width: 70,
    height: 28,
    hp: 34,
    armor: 0,
    weight: 0.56,
    speed: 68,
    wallDps: 0,
    score: 200,
    loot: { wood: 10, iron: 6, ingenuity: 14 },
    colorHull: '#5c2419',
    colorTrim: '#d97a36',
    colorSail: '#8a3122',
    stripeColor: '#ff922b',
    isFireship: true,
  },
};

AC.UPGRADES = [
  {
    id: 'barbed_claw',
    name: '倒刺铁爪',
    category: '爪与锁链',
    icon: '🪝',
    maxLevel: 3,
    cost: (lv) => ({ iron: 22 + lv * 18 }),
    desc: (lv) => `扩大抓取判定 +28%，减少海浪晃动脱钩，并提升撕裂伤害。`,
    tag: 'CLAW',
  },
  {
    id: 'twin_hooks',
    name: '双联抓钩',
    category: '爪与锁链',
    icon: '⚓',
    maxLevel: 2,
    cost: (lv) => ({ iron: 36 + lv * 28 }),
    desc: (lv) => lv === 0
      ? '可同时勾起 2 艘轻型战舰，或双爪撕扯大船造成双倍伤害。'
      : '双爪撕扯与同步甩击伤害再 +40%，抓取更稳固。',
    tag: 'CLAW',
  },
  {
    id: 'tempered_chain',
    name: '淬火锁链',
    category: '爪与锁链',
    icon: '⛓️',
    maxLevel: 3,
    cost: (lv) => ({ iron: 24 + lv * 18 }),
    desc: () => '张力条上限 +40%，大幅缩短断链重装冷却，轻松起吊塔舰。',
    tag: 'CHAIN',
  },
  {
    id: 'counterweight',
    name: '滑动配重',
    category: '杠杆与配重',
    icon: '🪨',
    maxLevel: 3,
    cost: (lv) => ({ wood: 30 + lv * 22 }),
    desc: () => '起吊速度 +35%，甩击动量与“保龄球”碰撞伤害 +45%。',
    tag: 'LEVER',
  },
  {
    id: 'torsion_spring',
    name: '扭力弹簧',
    category: '杠杆与配重',
    icon: '🏹',
    maxLevel: 3,
    cost: (lv) => ({ wood: 20 + lv * 14, iron: 20 + lv * 16 }),
    desc: (lv) => lv === 0
      ? '解锁主动技能【弹簧弹射 (Q)】：将抓起的战舰如弹弓般轰向外海。'
      : '扭力弹簧弹射速度 +25%，冷却时间缩短。',
    tag: 'ACTIVE',
  },
  {
    id: 'bronze_mirror',
    name: '聚光铜镜阵',
    category: '叙拉古黑科技',
    icon: '🔆',
    maxLevel: 3,
    cost: (lv) => ({ ingenuity: 22 + lv * 18 }),
    desc: (lv) => lv === 0
      ? '解锁主动技能【聚焦烈阳 (E)】：点燃敌船风帆并熔裂重甲。'
      : '铜镜冷却缩短，光束伤害与破甲灼烧大幅增强。',
    tag: 'TECH',
  },
  {
    id: 'greek_fire',
    name: '希腊火涂装',
    category: '叙拉古黑科技',
    icon: '🔥',
    maxLevel: 3,
    cost: (lv) => ({ ingenuity: 26 + lv * 20 }),
    desc: (lv) => lv === 0
      ? '铁爪附带火油：被抓战舰持续灼烧，松手砸海时引爆火浪。'
      : '火油灼烧与落水爆炸范围及伤害 +40%。',
    tag: 'TECH',
  },
  {
    id: 'wall_repair',
    name: '石墙紧急修缮',
    category: '城防工程',
    icon: '🏰',
    maxLevel: 99,
    cost: () => ({ wood: 24 }),
    desc: () => '立刻修复 32 点城墙耐久，并提升城墙最大耐久上限 +10。',
    tag: 'WALL',
  },
];

// 12 波舰队配置
AC.WAVES = [
  { wave: 1, title: '前哨试探', waveAmp: 7, waveSpeed: 1.4, spawns: [
    { type: 'skiff', delay: 0.4 }, { type: 'skiff', delay: 3.4 }, { type: 'skiff', delay: 6.2 }, { type: 'skiff', delay: 9.0 },
  ]},
  { wave: 2, title: '云梯初现', waveAmp: 9, waveSpeed: 1.5, spawns: [
    { type: 'skiff', delay: 0.4 }, { type: 'ladder', delay: 2.8 }, { type: 'skiff', delay: 5.8 }, { type: 'skiff', delay: 8.6 }, { type: 'ladder', delay: 11.4 },
  ]},
  { wave: 3, title: '火矢骚扰', waveAmp: 10, waveSpeed: 1.65, spawns: [
    { type: 'skiff', delay: 0.5 }, { type: 'sapper', delay: 2.4 }, { type: 'ladder', delay: 5.2 }, { type: 'skiff', delay: 7.4 }, { type: 'skiff', delay: 9.8 }, { type: 'ladder', delay: 12.6 },
  ]},
  { wave: 4, title: '铁甲压境', waveAmp: 12, waveSpeed: 1.75, spawns: [
    { type: 'skiff', delay: 0.4 }, { type: 'skiff', delay: 2.2 }, { type: 'tower', delay: 4.5 }, { type: 'skiff', delay: 8.2 }, { type: 'ladder', delay: 10.6 }, { type: 'sapper', delay: 12.8 },
  ]},
  { wave: 5, title: '怒涛夹击', waveAmp: 14, waveSpeed: 1.9, spawns: [
    { type: 'ladder', delay: 0.4 }, { type: 'skiff', delay: 2.2 }, { type: 'sapper', delay: 4.0 }, { type: 'skiff', delay: 6.0 }, { type: 'tower', delay: 8.0 }, { type: 'ladder', delay: 11.5 }, { type: 'skiff', delay: 13.5 },
  ]},
  { wave: 6, title: '双塔逼城', waveAmp: 15, waveSpeed: 2.0, spawns: [
    { type: 'skiff', delay: 0.4 }, { type: 'tower', delay: 2.0 }, { type: 'sapper', delay: 4.8 }, { type: 'skiff', delay: 6.8 }, { type: 'ladder', delay: 9.0 }, { type: 'tower', delay: 11.8 }, { type: 'skiff', delay: 14.2 },
  ]},
  { wave: 7, title: '云梯洪流', waveAmp: 16, waveSpeed: 2.1, spawns: [
    { type: 'ladder', delay: 0.4 }, { type: 'ladder', delay: 2.8 }, { type: 'sapper', delay: 5.0 }, { type: 'skiff', delay: 6.6 }, { type: 'skiff', delay: 8.0 }, { type: 'ladder', delay: 10.2 }, { type: 'tower', delay: 12.6 }, { type: 'skiff', delay: 15.0 },
  ]},
  { wave: 8, title: '工兵齐射', waveAmp: 18, waveSpeed: 2.2, spawns: [
    { type: 'sapper', delay: 0.4 }, { type: 'sapper', delay: 2.4 }, { type: 'skiff', delay: 4.2 }, { type: 'tower', delay: 6.2 }, { type: 'ladder', delay: 9.2 }, { type: 'skiff', delay: 11.0 }, { type: 'ladder', delay: 13.0 }, { type: 'tower', delay: 15.5 },
  ]},
  { wave: 9, title: '狂澜破城', waveAmp: 20, waveSpeed: 2.35, spawns: [
    { type: 'skiff', delay: 0.3 }, { type: 'tower', delay: 1.8 }, { type: 'ladder', delay: 4.0 }, { type: 'sapper', delay: 6.2 }, { type: 'skiff', delay: 7.8 }, { type: 'tower', delay: 10.0 }, { type: 'sapper', delay: 12.4 }, { type: 'ladder', delay: 14.4 }, { type: 'skiff', delay: 16.5 },
  ]},
  { wave: 10, title: '黑海舰阵', waveAmp: 21, waveSpeed: 2.45, spawns: [
    { type: 'tower', delay: 0.4 }, { type: 'skiff', delay: 2.2 }, { type: 'skiff', delay: 3.4 }, { type: 'ladder', delay: 5.0 }, { type: 'sapper', delay: 7.0 }, { type: 'tower', delay: 9.2 }, { type: 'ladder', delay: 11.6 }, { type: 'sapper', delay: 13.8 }, { type: 'tower', delay: 16.0 }, { type: 'skiff', delay: 18.0 },
  ]},
  { wave: 11, title: '执政官亲征', waveAmp: 22, waveSpeed: 2.55, spawns: [
    { type: 'skiff', delay: 0.3 }, { type: 'ladder', delay: 1.8 }, { type: 'tower', delay: 3.6 }, { type: 'sapper', delay: 5.8 }, { type: 'ladder', delay: 7.6 }, { type: 'skiff', delay: 9.2 }, { type: 'tower', delay: 11.2 }, { type: 'sapper', delay: 13.4 }, { type: 'tower', delay: 15.6 }, { type: 'ladder', delay: 17.6 }, { type: 'skiff', delay: 19.2 },
  ]},
  { wave: 12, title: '决战叙拉古', waveAmp: 24, waveSpeed: 2.65, spawns: [
    { type: 'tower', delay: 0.4 }, { type: 'skiff', delay: 1.8 }, { type: 'skiff', delay: 3.0 }, { type: 'sapper', delay: 4.6 }, { type: 'ladder', delay: 6.4 }, { type: 'tower', delay: 8.6 }, { type: 'sapper', delay: 10.8 }, { type: 'ladder', delay: 12.6 }, { type: 'tower', delay: 14.8 }, { type: 'skiff', delay: 16.4 }, { type: 'ladder', delay: 18.0 }, { type: 'tower', delay: 20.0 },
  ]},
];

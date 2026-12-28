// 《阿基米德之爪》帝国时代3风格：可交互叙拉古实景主城渲染器
window.AC = window.AC || {};

class CitadelView {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true }) || canvas.getContext('2d');
    this.game = game;
    this.selectedId = 'masonry';
    this.hoveredId = null;
    this.time = 0;
    this.active = false;
    this.rafId = null;
    this.sparks = [];

    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    // 5 座叙拉古标志性建筑在 1000x560 主城画布中的坐标与点击热区
    this.buildings = [
      { id: 'academy',  x: 500, y: 185, r: 88, labelY: -86 }, // 卫城山顶：阿基米德学院
      { id: 'masonry',  x: 190, y: 315, r: 86, labelY: -86 }, // 西侧崖堡：石砌城防
      { id: 'winch',    x: 410, y: 350, r: 82, labelY: -78 }, // 中央广场：巨型绞盘坊
      { id: 'armory',   x: 730, y: 325, r: 84, labelY: -78 }, // 东侧高台：城防军械库
      { id: 'treasury', x: 640, y: 455, r: 88, labelY: -64 }, // 南部港湾：港口贸易所
    ];

    this._bindEvents();
  }

  _syncSize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect.width || 1000));
    const cssH = Math.max(160, Math.floor(rect.height || 560));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(cssW * dpr);
    const h = Math.floor(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dpr = dpr;
    this.cssW = cssW;
    this.cssH = cssH;
    // 等比例缩放，彻底防止手机超宽横屏把建筑压扁
    this.scale = Math.min(w / 1000, h / 560);
    this.offsetX = (w - 1000 * this.scale) * 0.5;
    this.offsetY = (h - 560 * this.scale) * 0.5;
  }

  _toLocal(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.dpr || 1;
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;
    return {
      x: (cx - this.offsetX) / Math.max(0.01, this.scale),
      y: (cy - this.offsetY) / Math.max(0.01, this.scale),
    };
  }

  _hitBuilding(x, y) {
    // 优先检测离点击中心最近的建筑
    let best = null;
    let bestD = Infinity;
    for (const b of this.buildings) {
      const d = Math.hypot(x - b.x, y - b.y);
      if (d <= b.r && d < bestD) {
        best = b.id;
        bestD = d;
      }
    }
    return best;
  }

  _bindEvents() {
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const pt = this._toLocal(e.clientX, e.clientY);
      this.hoveredId = this._hitBuilding(pt.x, pt.y);
      this.canvas.style.cursor = this.hoveredId ? 'pointer' : 'default';
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      const pt = this._toLocal(e.clientX, e.clientY);
      const hit = this._hitBuilding(pt.x, pt.y);
      if (hit) {
        this.selectedId = hit;
        AC.sound.unlock();
        AC.sound.playSweetSpot();
        if (this.onSelect) this.onSelect(hit);
      }
    });
  }

  spawnUpgradeBurst(modId) {
    const b = this.buildings.find((x) => x.id === modId);
    if (!b) return;
    for (let i = 0; i < 28; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 190;
      this.sparks.push({
        x: b.x + (Math.random() - 0.5) * 40,
        y: b.y - 16 + (Math.random() - 0.5) * 30,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 70,
        life: 0.7 + Math.random() * 0.4,
        maxLife: 1.1,
        size: 3 + Math.random() * 4,
        color: i % 2 === 0 ? '#ffe066' : '#ff9f43',
      });
    }
  }

  open(onSelect) {
    this.onSelect = onSelect;
    this.active = true;
    this._syncSize();
    if (this.onSelect) this.onSelect(this.selectedId);

    let last = performance.now();
    const tick = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      this.time += dt;
      this._updateSparks(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  close() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _updateSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.vy += 280 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
  }

  render() {
    this._syncSize();
    const ctx = this.ctx;
    const t = this.time;
    const skin = (this.game && this.game.getSkin && this.game.getSkin()) || 'classic';
    const pot = skin === 'pottery';
    const med = skin === 'medieval';
    const cod = skin === 'codex';
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 1. 铺满整个画布的天空背景（超宽屏左右无黑边！）
    const sky = ctx.createLinearGradient(0, 0, 0, ch * 0.78);
    if (pot) {
      sky.addColorStop(0, '#b5552b');
      sky.addColorStop(0.55, '#cf6e3c');
      sky.addColorStop(1, '#dc824a');
    } else if (med) {
      sky.addColorStop(0, '#f5ead0');
      sky.addColorStop(1, '#e6d2a7');
    } else if (cod) {
      sky.addColorStop(0, '#efe1c4');
      sky.addColorStop(1, '#dcc49b');
    } else {
      sky.addColorStop(0, '#4f86b5');
      sky.addColorStop(0.45, '#d6b485');
      sky.addColorStop(1, '#f4dec0');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cw, ch);

    // 底部满宽海面延伸（超宽屏左右海面自然无缝衔接）
    const seaTopScreen = this.offsetY + 438 * this.scale;
    const seaBg = ctx.createLinearGradient(0, seaTopScreen, 0, ch);
    if (pot) {
      seaBg.addColorStop(0, '#1e1613');
      seaBg.addColorStop(1, '#100c0a');
    } else if (med) {
      seaBg.addColorStop(0, '#244a92');
      seaBg.addColorStop(1, '#10234d');
    } else if (cod) {
      seaBg.addColorStop(0, '#9db1b5');
      seaBg.addColorStop(1, '#5d747c');
    } else {
      seaBg.addColorStop(0, '#2c7696');
      seaBg.addColorStop(1, '#123d56');
    }
    ctx.fillStyle = seaBg;
    ctx.fillRect(0, seaTopScreen, cw, ch - seaTopScreen);

    // 进入等比例居中主城坐标系 (1000x560)
    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);

    // 太阳与飞鸟
    if (pot) {
      ctx.save();
      ctx.translate(860, 88);
      ctx.strokeStyle = '#181310';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + t * 0.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 32, Math.sin(a) * 32);
        ctx.lineTo(Math.cos(a) * 48, Math.sin(a) * 48);
        ctx.stroke();
      }
      ctx.fillStyle = '#181310';
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e89d64';
      ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else {
      const sg = ctx.createRadialGradient(860, 86, 12, 860, 86, 110);
      sg.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
      sg.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(860, 86, 110, 0, Math.PI * 2); ctx.fill();
    }

    // 2. 卫城高地与多层石阶山坡（营造帝国时代3纵深城邦感！）
    // 后山丘
    ctx.fillStyle = pot ? '#2a1811' : '#8b836b';
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.quadraticCurveTo(220, 210, 480, 195);
    ctx.quadraticCurveTo(760, 190, 1000, 295);
    ctx.lineTo(1000, 560);
    ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();

    // 卫城顶台（阿基米德学院所在高地）
    ctx.fillStyle = pot ? '#1d1511' : '#b79f79';
    ctx.strokeStyle = pot ? '#d9844e' : '#6c573c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(350, 232);
    ctx.lineTo(650, 232);
    ctx.lineTo(695, 290);
    ctx.lineTo(305, 290);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 主城中层石板广场
    ctx.fillStyle = pot ? '#221814' : '#c9b38c';
    ctx.beginPath();
    ctx.moveTo(40, 370);
    ctx.lineTo(940, 370);
    ctx.lineTo(980, 445);
    ctx.lineTo(0, 445);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 蜿蜒石阶路连接卫城与广场
    ctx.fillStyle = pot ? '#3b2418' : '#e0cca6';
    ctx.beginPath();
    ctx.moveTo(475, 232);
    ctx.lineTo(525, 232);
    ctx.lineTo(555, 370);
    ctx.lineTo(445, 370);
    ctx.closePath();
    ctx.fill();

    // 3. 叙拉古大港海面（底部前景）
    const seaGrad = ctx.createLinearGradient(0, 435, 0, 560);
    if (pot) {
      seaGrad.addColorStop(0, '#1e1613');
      seaGrad.addColorStop(1, '#100c0a');
    } else {
      seaGrad.addColorStop(0, '#2c7696');
      seaGrad.addColorStop(1, '#123d56');
    }
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 438, 1000, 122);

    // 动态港湾波纹
    ctx.strokeStyle = pot ? 'rgba(232, 154, 96, 0.55)' : 'rgba(235, 248, 255, 0.55)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 3; row++) {
      ctx.beginPath();
      const baseY = 458 + row * 34;
      for (let x = 0; x <= 1000; x += 25) {
        const y = baseY + Math.sin(x * 0.02 + t * 2.2 + row) * 3.5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 4. 点缀地中海柏树（提升真实古城生机）
    const trees = [
      { x: 318, y: 268, s: 0.9 }, { x: 682, y: 266, s: 0.95 },
      { x: 96, y: 365, s: 1.05 }, { x: 562, y: 366, s: 0.85 },
      { x: 878, y: 368, s: 1.0 },
    ];
    for (const tr of trees) {
      this._drawCypress(ctx, tr.x, tr.y, tr.s, pot);
    }

    // 5. 绘制 5 座可点击交互并随等级进化的真实主城建筑！
    for (const b of this.buildings) {
      const lv = this.game.getCityLv(b.id);
      const isSel = this.selectedId === b.id;
      const isHov = this.hoveredId === b.id;
      this._drawBuilding(ctx, b, lv, isSel, isHov, t, pot);
    }

    // 6. 升级烟花粒子
    for (const s of this.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // 7. 屏幕真实像素空间绘制建筑铭牌（不被小屏缩放压成 6px，高清 Retina 清晰可读！）
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = this.dpr || 1;
    const fontPx = Math.round(12 * dpr);
    ctx.font = `bold ${fontPx}px "Noto Serif SC", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const b of this.buildings) {
      const def = AC.CONFIG.CITY_MODULES.find((m) => m.id === b.id);
      const lv = this.game.getCityLv(b.id);
      const isSel = this.selectedId === b.id;
      const sx = this.offsetX + b.x * this.scale;
      const sy = Math.max(16 * dpr, this.offsetY + (b.y + b.labelY) * this.scale);
      const tagText = `${def ? def.name : b.id} Lv.${lv}`;
      const padX = 9 * dpr;
      const tw = ctx.measureText(tagText).width + padX * 2;
      const th = 22 * dpr;
      ctx.fillStyle = isSel ? (pot ? '#d97c46' : '#e6b84c') : 'rgba(20, 14, 9, 0.90)';
      ctx.strokeStyle = isSel ? '#fff6d6' : (pot ? '#d97c46' : '#c69a4b');
      ctx.lineWidth = 1.6 * dpr;
      ctx.fillRect(sx - tw * 0.5, sy - th * 0.5, tw, th);
      ctx.strokeRect(sx - tw * 0.5, sy - th * 0.5, tw, th);
      ctx.fillStyle = isSel ? '#1b1108' : '#ffe8ad';
      ctx.fillText(tagText, sx, sy + 0.5 * dpr);
    }
    ctx.restore();
  }

  _drawCypress(ctx, x, y, s, pot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = pot ? '#15100d' : '#4a3520';
    ctx.fillRect(-3, -10, 6, 12);
    ctx.fillStyle = pot ? '#191310' : '#2e5c38';
    ctx.strokeStyle = pot ? '#d9844e' : '#1d3c24';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, -32, 9, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawBuilding(ctx, b, lv, isSel, isHov, t, pot) {
    const def = AC.CONFIG.CITY_MODULES.find((m) => m.id === b.id);
    ctx.save();
    ctx.translate(b.x, b.y);

    // 选中/悬停底部金色光环（帝国时代3 选中高亮感！）
    if (isSel || isHov) {
      ctx.save();
      const pulse = 1 + Math.sin(t * 5) * 0.04;
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = isSel ? '#ffe066' : 'rgba(255, 224, 102, 0.72)';
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.fillStyle = isSel ? 'rgba(255, 212, 59, 0.16)' : 'rgba(255, 212, 59, 0.08)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 74, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const wallFill = pot ? '#181310' : '#d9c59e';
    const wallDark = pot ? '#221a15' : '#b29970';
    const strokeCol = pot ? '#e89b60' : '#57422a';
    const roofCol = pot ? '#8c2b1a' : '#b0482e';
    const goldCol = pot ? '#f2a464' : '#e6b84c';

    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;

    if (b.id === 'academy') {
      // 🏛️ 阿基米德学院（卫城帕特农神庙 + 随等级增长的青铜太阳观测穹顶）
      ctx.fillStyle = wallDark;
      ctx.fillRect(-76, 4, 152, 12);
      ctx.strokeRect(-76, 4, 152, 12);
      // 立柱（等级越高柱子越多越宏伟）
      const cols = 4 + Math.min(3, lv);
      ctx.fillStyle = wallFill;
      for (let i = 0; i < cols; i++) {
        const cx = -60 + (i / (cols - 1)) * 120;
        ctx.fillRect(cx - 5, -42, 10, 46);
        ctx.strokeRect(cx - 5, -42, 10, 46);
      }
      // 三角山墙
      ctx.fillStyle = wallFill;
      ctx.beginPath();
      ctx.moveTo(-78, -42);
      ctx.lineTo(0, -72 - lv * 2.5);
      ctx.lineTo(78, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lv.2+ 屋顶金色聚光浑天仪
      if (lv >= 1) {
        ctx.strokeStyle = goldCol;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -78 - lv * 2, 10 + lv * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 224, 102, ${0.4 + Math.sin(t * 4) * 0.25})`;
        ctx.beginPath();
        ctx.arc(0, -78 - lv * 2, 6 + lv, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.id === 'masonry') {
      // 🏰 石砌城防（临海石堡：随等级长高箭塔与双火盆）
      const h = 44 + lv * 8;
      ctx.fillStyle = wallFill;
      ctx.fillRect(-62, -h + 14, 124, h);
      ctx.strokeRect(-62, -h + 14, 124, h);
      // 城墙垛口
      for (let x = -60; x <= 46; x += 22) {
        ctx.fillRect(x, -h + 2, 14, 12);
        ctx.strokeRect(x, -h + 2, 14, 12);
      }
      // 城门拱洞
      ctx.fillStyle = pot ? '#0e0b09' : '#3d2c1e';
      ctx.beginPath();
      ctx.arc(0, 14, 18, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      // Lv.2+ 加建两侧哨塔与蓝金旗帜
      if (lv >= 2) {
        ctx.fillStyle = wallDark;
        ctx.fillRect(-74, -h - 14, 24, h + 28);
        ctx.strokeRect(-74, -h - 14, 24, h + 28);
        ctx.fillRect(50, -h - 14, 24, h + 28);
        ctx.strokeRect(50, -h - 14, 24, h + 28);
        ctx.fillStyle = pot ? '#9c2d1b' : '#1e6091';
        ctx.fillRect(-62, -h - 32, 22, 12);
      }
    } else if (b.id === 'winch') {
      // ⚙️ 巨型绞盘坊（动态旋转大木齿轮 + 工坊屋顶 + 飘烟烟囱）
      ctx.fillStyle = wallDark;
      ctx.fillRect(-58, -32, 116, 48);
      ctx.strokeRect(-58, -32, 116, 48);
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(-66, -32);
      ctx.lineTo(0, -56 - lv * 2);
      ctx.lineTo(66, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 旋转大齿轮
      ctx.save();
      ctx.translate(-32, -8);
      ctx.rotate(t * (1.1 + lv * 0.35));
      ctx.fillStyle = pot ? '#15100d' : '#8b5c34';
      ctx.strokeStyle = goldCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, 0, 20 + lv * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (22 + lv * 1.5), Math.sin(a) * (22 + lv * 1.5));
        ctx.stroke();
      }
      ctx.restore();

      // 锻造炉烟囱飘烟
      ctx.fillStyle = wallFill;
      ctx.fillRect(28, -58, 16, 28);
      ctx.strokeRect(28, -58, 16, 28);
      for (let s = 0; s < 3; s++) {
        const p = (t * 0.7 + s * 0.33) % 1;
        ctx.fillStyle = `rgba(235, 225, 210, ${(1 - p) * 0.45})`;
        ctx.beginPath();
        ctx.arc(36 + Math.sin(t * 2 + s) * 8 + p * 12, -62 - p * 34, 6 + p * 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.id === 'armory') {
      // 🏹 城防军械库（拱顶武器殿 + 门口展示床弩/盾牌）
      ctx.fillStyle = wallFill;
      ctx.fillRect(-56, -34, 112, 50);
      ctx.strokeRect(-56, -34, 112, 50);
      ctx.fillStyle = roofCol;
      ctx.beginPath();
      ctx.moveTo(-64, -34);
      ctx.lineTo(-42, -56 - lv * 2);
      ctx.lineTo(42, -56 - lv * 2);
      ctx.lineTo(64, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 青铜盾牌装饰
      const shields = 2 + Math.min(3, lv);
      for (let i = 0; i < shields; i++) {
        const sx = -36 + (i / Math.max(1, shields - 1)) * 72;
        ctx.fillStyle = pot ? '#9c2d1b' : '#a62b22';
        ctx.strokeStyle = goldCol;
        ctx.beginPath(); ctx.arc(sx, -14, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (b.id === 'treasury') {
      // 🏺 港口贸易所（临海石码头 + 条纹货棚 + 停靠的希腊商船）
      // 码头木桩
      ctx.fillStyle = pot ? '#15100d' : '#7c502b';
      ctx.fillRect(-74, 2, 148, 14);
      ctx.strokeRect(-74, 2, 148, 14);
      // 货棚
      ctx.fillStyle = wallFill;
      ctx.fillRect(-56, -28, 72, 30);
      ctx.strokeRect(-56, -28, 72, 30);
      ctx.fillStyle = roofCol;
      ctx.fillRect(-60, -38, 80, 12);
      ctx.strokeRect(-60, -38, 80, 12);
      // 停靠商船（随浪轻微起伏，等级越高越多）
      const bob = Math.sin(t * 2.5) * 3;
      ctx.save();
      ctx.translate(46, 8 + bob);
      ctx.fillStyle = pot ? '#181310' : '#6e4524';
      ctx.beginPath();
      ctx.moveTo(-26, -4); ctx.lineTo(-18, 10); ctx.lineTo(20, 10); ctx.lineTo(28, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 小帆
      ctx.fillStyle = pot ? '#e89b60' : '#f4e4c1';
      ctx.beginPath();
      ctx.moveTo(0, -32); ctx.lineTo(18, -10); ctx.lineTo(0, -10); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}

AC.CitadelView = CitadelView;

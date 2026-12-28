// 复古手绘地中海木石质感 Canvas 渲染器
window.AC = window.AC || {};

class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    // 使用稳定的 2D 上下文配置，避免部分 Windows GPU / 浏览器分屏下的 Skia 瓦片花屏或图层丢失
    this.ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true }) || canvas.getContext('2d');
    this.clouds = [
      { x: 180, y: 88, s: 1.0, spd: 8 },
      { x: 520, y: 66, s: 1.35, spd: 6 },
      { x: 860, y: 108, s: 0.9, spd: 10 },
      { x: 1120, y: 76, s: 1.15, spd: 7 },
    ];
    this.birds = [
      { x: 420, y: 150, p: 0.2 },
      { x: 446, y: 138, p: 1.1 },
      { x: 960, y: 162, p: 2.3 },
    ];
  }

  resize() {
    const w = Math.max(320, Math.floor(window.innerWidth));
    const h = Math.max(240, Math.floor(window.innerHeight));
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // 保持 1280x720 比例铺满视口（略微居中裁切或留边）
    const scaleX = this.canvas.width / AC.CONFIG.WORLD_W;
    const scaleY = this.canvas.height / AC.CONFIG.WORLD_H;
    this.scale = Math.max(scaleX, scaleY);
    this.offsetX = (this.canvas.width - AC.CONFIG.WORLD_W * this.scale) * 0.5;
    this.offsetY = (this.canvas.height - AC.CONFIG.WORLD_H * this.scale) * 0.5;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, rect.width);
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;
    return {
      x: (cx - this.offsetX) / this.scale,
      y: (cy - this.offsetY) / this.scale,
    };
  }

  render(game) {
    const ctx = this.ctx;
    // 严格限制 DPR 为 1（高分屏 2D 矢量足够清晰，且彻底杜绝分屏高 DPR 下的瓦片渲染异常）
    const dpr = 1;
    const expectW = Math.max(320, Math.floor(window.innerWidth * dpr));
    const expectH = Math.max(240, Math.floor(window.innerHeight * dpr));
    if (Math.abs(this.canvas.width - expectW) > 2 || Math.abs(this.canvas.height - expectH) > 2 || !this.scale || !Number.isFinite(this.scale)) {
      this.canvas.width = expectW;
      this.canvas.height = expectH;
      this.canvas.style.width = `${expectW}px`;
      this.canvas.style.height = `${expectH}px`;
      const scaleX = this.canvas.width / AC.CONFIG.WORLD_W;
      const scaleY = this.canvas.height / AC.CONFIG.WORLD_H;
      this.scale = Math.max(scaleX, scaleY);
      this.offsetX = (this.canvas.width - AC.CONFIG.WORLD_W * this.scale) * 0.5;
      this.offsetY = (this.canvas.height - AC.CONFIG.WORLD_H * this.scale) * 0.5;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const skin = (game.getSkin && game.getSkin()) || 'classic';
    this.skin = skin;
    this.pottery = skin === 'pottery';
    this.medieval = skin === 'medieval';
    this.codex = skin === 'codex';
    ctx.fillStyle = this.pottery ? '#181310' : this.medieval ? '#f2e5c6' : this.codex ? '#eadbc0' : '#14334a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 屏幕震动
    const shakeMag = Number.isFinite(game.shakeMag) ? Math.min(24, Math.max(0, game.shakeMag)) : 0;
    const shakeX = shakeMag > 0 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0 ? (Math.random() * 2 - 1) * shakeMag : 0;

    ctx.save();
    ctx.setTransform(
      this.scale, 0, 0, this.scale,
      this.offsetX + shakeX * this.scale,
      this.offsetY + shakeY * this.scale
    );

    const t = game.physics.time;

    // 每个绘制层独立容错并成对 save/restore，防止单个对象异常导致城墙/吊臂/前景海浪整层消失
    const safeDraw = (fn) => {
      ctx.save();
      try { fn(); } catch (e) { console.error('[Renderer]', e); }
      ctx.restore();
    };

    safeDraw(() => this._drawSky(ctx, t));
    safeDraw(() => this._drawDistantCoast(ctx, t));
    safeDraw(() => this._drawBackSea(ctx, game.physics, t));

    // 瞄准辅助虚线（仅在瞄准空闲状态显示）
    if (game.mode === 'playing' && game.crane.state === 'idle' && game.crane.reloadTimer <= 0) {
      safeDraw(() => this._drawAimGuide(ctx, game));
    }

    // 远景/主体战舰
    for (let i = 0; i < game.ships.length; i++) {
      safeDraw(() => {
        this._drawShipTrail(ctx, game.ships[i]);
        this._drawShip(ctx, game.ships[i], game, t);
      });
    }

    // 漂浮补给箱
    for (let i = 0; i < game.seaItems.length; i++) {
      safeDraw(() => this._drawSeaItem(ctx, game.seaItems[i], t));
    }

    // 漂浮战利品（木/铁/灵感）
    for (let i = 0; i < game.loots.length; i++) {
      safeDraw(() => this._drawLoot(ctx, game.loots[i], t));
    }

    // 前景海浪（遮住船底吃水线）
    safeDraw(() => this._drawFrontSea(ctx, game.physics, t));

    // 海面燃烧火油区
    if (game.oilZones && game.oilZones.length > 0) {
      safeDraw(() => this._drawOilZones(ctx, game, t));
    }

    // 冲击波环
    safeDraw(() => this._drawShockwaves(ctx, game.shockwaves));

    // 城墙与希腊器械
    safeDraw(() => this._drawSeawall(ctx, game, t));
    safeDraw(() => this._drawTurrets(ctx, game, t));
    safeDraw(() => this._drawCrane(ctx, game, t));

    // 聚光铜镜太阳光束
    if (game.mirrorBeam) {
      safeDraw(() => this._drawMirrorBeam(ctx, game.mirrorBeam));
    }

    // 友方炮塔弹丸（重弩箭 / 石弹）
    for (let i = 0; i < game.friendlyProjectiles.length; i++) {
      safeDraw(() => this._drawFriendlyProjectile(ctx, game.friendlyProjectiles[i]));
    }

    // 投射物（火矢）
    for (let i = 0; i < game.projectiles.length; i++) {
      safeDraw(() => this._drawProjectile(ctx, game.projectiles[i]));
    }

    // 粒子特效
    safeDraw(() => this._drawParticles(ctx, game.particles));

    // 浮动文字
    safeDraw(() => this._drawFloatingTexts(ctx, game.floatingTexts));

    // 轻微复古纸纹暗角
    safeDraw(() => this._drawVignette(ctx, game));

    // 古希腊黑绘陶瓶皮肤专属：上下黑陶回纹 / 棋盘 / 莲瓣装饰边带
    if (this.pottery) {
      safeDraw(() => this._drawPotteryFrame(ctx));
    } else if (this.codex) {
      safeDraw(() => this._drawCodexOverlay(ctx));
    }

    // 闪屏反馈（爆炸 / 尤里卡 / 过载）
    if (game.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 240, 170, ${game.screenFlash * 0.42})`;
      ctx.fillRect(0, 0, AC.CONFIG.WORLD_W, AC.CONFIG.WORLD_H);
    }

    ctx.restore();
  }

  _drawSky(ctx, t) {
    if (this.pottery) {
      // 古希腊黑绘陶瓶赤陶红釉底色
      const grad = ctx.createLinearGradient(0, 0, 0, AC.CONFIG.SEA_BASE_Y);
      grad.addColorStop(0, '#b5552b');
      grad.addColorStop(0.45, '#cf6e3c');
      grad.addColorStop(1, '#dc824a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, AC.CONFIG.WORLD_W, AC.CONFIG.SEA_BASE_Y + 40);

      // 陶瓶风几何日轮（黑绘射线 + 赤陶刻线）
      const sunX = 1045;
      const sunY = 128;
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.strokeStyle = '#1a1512';
      ctx.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + t * 0.08;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
        ctx.lineTo(Math.cos(a) * 66, Math.sin(a) * 66);
        ctx.stroke();
      }
      ctx.fillStyle = '#1a1512';
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e89d64';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 黑绘风海鸥剪影
      ctx.strokeStyle = '#1a1512';
      ctx.lineWidth = 2.6;
      for (const b of this.birds) {
        const bx = (b.x + t * 22) % (AC.CONFIG.WORLD_W + 120) - 60;
        const by = b.y + Math.sin(t * 2.5 + b.p) * 6;
        const wing = Math.sin(t * 7 + b.p) * 5;
        ctx.beginPath();
        ctx.moveTo(bx - 10, by + wing);
        ctx.quadraticCurveTo(bx - 4, by - 6, bx, by);
        ctx.quadraticCurveTo(bx + 4, by - 6, bx + 10, by + wing);
        ctx.stroke();
      }
      return;
    }

    if (this.medieval || this.codex) {
      // 中世纪泥金手抄本 / 达芬奇羊皮纸手稿：温润古羊皮纸天空底色
      const grad = ctx.createLinearGradient(0, 0, 0, AC.CONFIG.SEA_BASE_Y);
      if (this.medieval) {
        grad.addColorStop(0, '#f5ead0');
        grad.addColorStop(0.6, '#efe0be');
        grad.addColorStop(1, '#e5d1a6');
      } else {
        grad.addColorStop(0, '#efe1c4');
        grad.addColorStop(0.6, '#e7d5b2');
        grad.addColorStop(1, '#dcc49b');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, AC.CONFIG.WORLD_W, AC.CONFIG.SEA_BASE_Y + 40);

      // 羊皮纸手稿专属：淡褐几何圆规辅助弧线与阿基米德希腊力学公式标注
      if (this.codex) {
        ctx.save();
        ctx.strokeStyle = 'rgba(110, 76, 44, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(192, 232, 340, -0.9, 0.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(192, 232, 430, -0.7, 0.35); ctx.stroke();
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(192, 232); ctx.lineTo(660, 232); ctx.stroke();
        ctx.setLineDash([]);
        // 右上角滑轮/杠杆力学草图标注
        ctx.fillStyle = 'rgba(92, 60, 32, 0.42)';
        ctx.font = 'italic 15px Georgia, serif';
        ctx.fillText('F · l₁ = W · l₂   (ὁ γερανὸς τοῦ Ἀρχιμήδους)', 760, 96);
        ctx.font = 'italic 13px Georgia, serif';
        ctx.fillText('τροχαλία · θ · ὄνυξ', 855, 118);
        ctx.restore();
      }

      // 棕色墨水手绘海鸥
      ctx.strokeStyle = this.codex ? 'rgba(92, 58, 30, 0.65)' : 'rgba(110, 68, 34, 0.72)';
      ctx.lineWidth = 2;
      for (const b of this.birds) {
        const bx = (b.x + t * 22) % (AC.CONFIG.WORLD_W + 120) - 60;
        const by = b.y + Math.sin(t * 2.5 + b.p) * 6;
        const wing = Math.sin(t * 7 + b.p) * 5;
        ctx.beginPath();
        ctx.moveTo(bx - 9, by + wing);
        ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
        ctx.quadraticCurveTo(bx + 4, by - 5, bx + 9, by + wing);
        ctx.stroke();
      }
      return;
    }

    const grad = ctx.createLinearGradient(0, 0, 0, AC.CONFIG.SEA_BASE_Y);
    grad.addColorStop(0, '#c77f45');
    grad.addColorStop(0.28, '#e8b674');
    grad.addColorStop(0.62, '#f5dec0');
    grad.addColorStop(1, '#cde0df');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, AC.CONFIG.WORLD_W, AC.CONFIG.SEA_BASE_Y + 40);

    // 地中海烈阳（用于呼应聚光铜镜）
    const sunX = 1045;
    const sunY = 128;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 175);
    sunGlow.addColorStop(0, 'rgba(255, 249, 214, 0.95)');
    sunGlow.addColorStop(0.25, 'rgba(255, 224, 150, 0.45)');
    sunGlow.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 175, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff8dc';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 38, 0, Math.PI * 2);
    ctx.fill();

    // 飘动的复古云朵（分开 beginPath 避免交叉缺角）
    ctx.fillStyle = 'rgba(255, 248, 232, 0.62)';
    for (const c of this.clouds) {
      const cx = (c.x + t * c.spd) % (AC.CONFIG.WORLD_W + 260) - 130;
      ctx.save();
      ctx.translate(cx, c.y);
      ctx.scale(c.s, c.s);
      ctx.beginPath(); ctx.ellipse(0, 0, 56, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-28, 6, 36, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(30, 5, 42, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 远方海鸥
    ctx.strokeStyle = 'rgba(92, 62, 38, 0.55)';
    ctx.lineWidth = 2;
    for (const b of this.birds) {
      const bx = (b.x + t * 22) % (AC.CONFIG.WORLD_W + 120) - 60;
      const by = b.y + Math.sin(t * 2.5 + b.p) * 6;
      const wing = Math.sin(t * 7 + b.p) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 9, by + wing);
      ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 5, bx + 9, by + wing);
      ctx.stroke();
    }
  }

  _drawDistantCoast(ctx, t) {
    // 远山海岸线
    ctx.fillStyle = this.pottery
      ? 'rgba(26, 18, 14, 0.42)'
      : this.medieval
        ? '#8ea67c'
        : this.codex
          ? 'rgba(148, 116, 78, 0.25)'
          : 'rgba(138, 122, 102, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, 490);
    ctx.lineTo(180, 380);
    ctx.lineTo(350, 415);
    ctx.lineTo(540, 365);
    ctx.lineTo(740, 430);
    ctx.lineTo(940, 395);
    ctx.lineTo(1160, 440);
    ctx.lineTo(1280, 425);
    ctx.lineTo(1280, 560);
    ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();
    if (this.medieval) {
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (this.codex) {
      ctx.strokeStyle = 'rgba(92, 62, 34, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 远景希腊神庙剪影（山岬上）
    ctx.save();
    ctx.translate(520, 366);
    ctx.fillStyle = this.pottery ? '#191411' : 'rgba(122, 100, 78, 0.45)';
    ctx.fillRect(-36, -4, 72, 8);
    for (let i = -28; i <= 28; i += 14) {
      ctx.fillRect(i - 2, -26, 4, 22);
    }
    ctx.beginPath();
    ctx.moveTo(-40, -26);
    ctx.lineTo(0, -40);
    ctx.lineTo(40, -26);
    ctx.closePath();
    ctx.fill();
    if (this.pottery) {
      ctx.strokeStyle = '#e2965e';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // 海面阳光反射带
    const shimmerY = AC.CONFIG.SEA_BASE_Y + 6;
    ctx.fillStyle = 'rgba(255, 232, 168, 0.16)';
    for (let i = 0; i < 6; i++) {
      const w = 130 - i * 15 + Math.sin(t * 2.2 + i) * 18;
      ctx.fillRect(1045 - w * 0.5, shimmerY + i * 16, w, 5);
    }
  }

  _drawBackSea(ctx, physics, t) {
    // 远层海面
    const grad = ctx.createLinearGradient(0, AC.CONFIG.SEA_BASE_Y - 30, 0, AC.CONFIG.WORLD_H);
    if (this.pottery) {
      grad.addColorStop(0, '#2a1d17');
      grad.addColorStop(0.4, '#1b1411');
      grad.addColorStop(1, '#110d0b');
    } else if (this.medieval) {
      grad.addColorStop(0, '#244a92');
      grad.addColorStop(0.45, '#193570');
      grad.addColorStop(1, '#10234d');
    } else if (this.codex) {
      grad.addColorStop(0, '#9db1b5');
      grad.addColorStop(0.45, '#7c949c');
      grad.addColorStop(1, '#5d747c');
    } else {
      grad.addColorStop(0, '#2c6f8c');
      grad.addColorStop(0.35, '#1d5471');
      grad.addColorStop(1, '#103147');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, AC.CONFIG.WORLD_H);
    for (let x = 0; x <= AC.CONFIG.WORLD_W; x += 24) {
      const y = physics.getWaveHeight(x, t) - 10 + Math.sin(x * 0.02 + t * 1.1) * 4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(AC.CONFIG.WORLD_W, AC.CONFIG.WORLD_H);
    ctx.closePath();
    ctx.fill();
  }

  _drawFrontSea(ctx, physics, t) {
    // 前景主波浪（半透明，略微露船底）
    const grad = ctx.createLinearGradient(0, AC.CONFIG.SEA_BASE_Y - 12, 0, AC.CONFIG.WORLD_H);
    if (this.pottery) {
      grad.addColorStop(0, 'rgba(26, 20, 16, 0.86)');
      grad.addColorStop(0.35, 'rgba(18, 14, 12, 0.94)');
      grad.addColorStop(1, 'rgba(12, 9, 8, 0.98)');
    } else if (this.medieval) {
      grad.addColorStop(0, 'rgba(34, 70, 142, 0.86)');
      grad.addColorStop(0.35, 'rgba(22, 48, 102, 0.92)');
      grad.addColorStop(1, 'rgba(14, 30, 68, 0.98)');
    } else if (this.codex) {
      grad.addColorStop(0, 'rgba(148, 168, 174, 0.78)');
      grad.addColorStop(0.4, 'rgba(116, 138, 146, 0.86)');
      grad.addColorStop(1, 'rgba(86, 108, 116, 0.94)');
    } else {
      grad.addColorStop(0, 'rgba(44, 126, 152, 0.78)');
      grad.addColorStop(0.28, 'rgba(22, 82, 110, 0.88)');
      grad.addColorStop(1, 'rgba(11, 41, 61, 0.96)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, AC.CONFIG.WORLD_H);
    for (let x = 0; x <= AC.CONFIG.WORLD_W; x += 16) {
      ctx.lineTo(x, physics.getWaveHeight(x, t) + 6);
    }
    ctx.lineTo(AC.CONFIG.WORLD_W, AC.CONFIG.WORLD_H);
    ctx.closePath();
    ctx.fill();

    // 浪尖手绘浪花线（黑绘为赤陶线，泥金为亮白卷浪，手稿为棕墨线）
    ctx.strokeStyle = this.pottery
      ? 'rgba(232, 154, 96, 0.88)'
      : this.codex
        ? 'rgba(72, 48, 28, 0.65)'
        : 'rgba(241, 248, 250, 0.82)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= AC.CONFIG.WORLD_W; x += 14) {
      const y = physics.getWaveHeight(x, t) + 6;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 浪下第二道波纹
    ctx.strokeStyle = this.pottery ? 'rgba(214, 126, 72, 0.36)' : 'rgba(180, 224, 238, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= AC.CONFIG.WORLD_W; x += 20) {
      const y = physics.getWaveHeight(x + 40, t + 0.6) + 46;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  _drawSeawall(ctx, game, t) {
    if (game.isDualSea && game.isDualSea()) {
      this._drawDualSeawall(ctx, game, t);
      return;
    }
    const wx = AC.CONFIG.WALL_RIGHT_X;
    const topY = AC.CONFIG.WALL_TOP_Y;
    const towerY = AC.CONFIG.TOWER_TOP_Y;

    // 墙体主石块（温暖石灰岩色 / 黑绘陶瓶黑釉+赤陶刻线）
    const wallGrad = ctx.createLinearGradient(0, topY, wx, AC.CONFIG.WORLD_H);
    if (this.pottery) {
      wallGrad.addColorStop(0, '#201a16');
      wallGrad.addColorStop(0.5, '#171210');
      wallGrad.addColorStop(1, '#100d0b');
    } else if (this.medieval) {
      wallGrad.addColorStop(0, '#e5cba0');
      wallGrad.addColorStop(0.5, '#d1b07d');
      wallGrad.addColorStop(1, '#a98552');
    } else if (this.codex) {
      wallGrad.addColorStop(0, '#e3d0ad');
      wallGrad.addColorStop(0.5, '#d3bc93');
      wallGrad.addColorStop(1, '#b89f76');
    } else {
      wallGrad.addColorStop(0, '#c8b08a');
      wallGrad.addColorStop(0.45, '#a88f69');
      wallGrad.addColorStop(1, '#6f5c42');
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, topY, wx, AC.CONFIG.WORLD_H - topY);

    // 后方高塔（支撑阿基米德之爪）
    ctx.fillStyle = this.pottery ? '#1d1714' : '#bca27b';
    ctx.fillRect(108, towerY, 128, topY - towerY + 24);
    ctx.strokeStyle = this.pottery ? '#dc8c56' : '#685239';
    ctx.lineWidth = 2;
    ctx.strokeRect(108, towerY, 128, topY - towerY + 24);

    // 城墙垛口（Crenellations）
    ctx.fillStyle = this.pottery ? '#1a1512' : '#cbb38d';
    for (let x = 6; x < wx - 8; x += 38) {
      ctx.fillRect(x, topY - 22, 24, 22);
      ctx.strokeStyle = this.pottery ? '#dc8c56' : '#735b3f';
      ctx.strokeRect(x, topY - 22, 24, 22);
    }
    for (let x = 112; x < 230; x += 32) {
      ctx.fillRect(x, towerY - 16, 20, 16);
      ctx.strokeRect(x, towerY - 16, 20, 16);
    }

    // 砌石纹理线
    ctx.strokeStyle = this.pottery ? 'rgba(220, 140, 86, 0.42)' : 'rgba(92, 72, 48, 0.36)';
    ctx.lineWidth = 1.6;
    for (let y = topY + 28; y < AC.CONFIG.WORLD_H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(wx, y);
      ctx.stroke();
      const offset = ((y - topY) / 30) % 2 === 0 ? 0 : 24;
      for (let x = offset; x < wx; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 30);
        ctx.stroke();
      }
    }

    // 城墙右侧石质阴影与海浪水渍
    ctx.fillStyle = 'rgba(42, 32, 20, 0.25)';
    ctx.fillRect(wx - 18, topY, 18, AC.CONFIG.WORLD_H - topY);
    ctx.fillStyle = 'rgba(30, 88, 92, 0.32)';
    ctx.fillRect(0, AC.CONFIG.SEA_BASE_Y - 14, wx, AC.CONFIG.WORLD_H - AC.CONFIG.SEA_BASE_Y + 14);

    // 拱门洞（叙拉古水闸）
    ctx.fillStyle = '#3b2e22';
    ctx.beginPath();
    ctx.arc(92, AC.CONFIG.SEA_BASE_Y - 10, 32, Math.PI, 0);
    ctx.lineTo(124, AC.CONFIG.SEA_BASE_Y + 40);
    ctx.lineTo(60, AC.CONFIG.SEA_BASE_Y + 40);
    ctx.closePath();
    ctx.fill();

    // 飘扬的叙拉古旗帜
    const flagX = 48;
    const flagY = topY - 82;
    ctx.strokeStyle = '#5a3d22';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(flagX, topY - 22);
    ctx.lineTo(flagX, flagY);
    ctx.stroke();

    const wave = Math.sin(t * 4.8) * 5;
    ctx.fillStyle = '#1e6091';
    ctx.beginPath();
    ctx.moveTo(flagX, flagY);
    ctx.quadraticCurveTo(flagX + 26, flagY - 6 + wave, flagX + 52, flagY + 6 + wave * 0.6);
    ctx.lineTo(flagX + 46, flagY + 28 + wave * 0.6);
    ctx.quadraticCurveTo(flagX + 22, flagY + 22 + wave, flagX, flagY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e7c16a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 城墙火盆
    ctx.fillStyle = '#403429';
    ctx.fillRect(228, topY - 10, 18, 10);
    const flicker = 7 + Math.sin(t * 14) * 3;
    ctx.fillStyle = '#ff982b';
    ctx.beginPath();
    ctx.arc(237, topY - 14, flicker, 0, Math.PI * 2);
    ctx.fill();

    // 受伤裂缝（城墙耐久低于 72% 时显示；黑绘陶瓶皮肤下用亮赤陶/炽橙刻裂纹，醒目又有陶瓶裂釉感！）
    const hpRatio = game.wallHp / game.wallMaxHp;
    if (hpRatio < 0.72) {
      ctx.save();
      ctx.strokeStyle = this.pottery
        ? (hpRatio < 0.42 ? '#ff7b47' : '#eb9c5e')
        : 'rgba(42, 28, 18, 0.78)';
      ctx.lineWidth = this.pottery ? (hpRatio < 0.42 ? 3.5 : 2.8) : 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(wx - 4, topY + 62);
      ctx.lineTo(wx - 44, topY + 102);
      ctx.lineTo(wx - 28, topY + 142);
      ctx.lineTo(wx - 66, topY + 178);
      if (hpRatio < 0.42) {
        ctx.moveTo(wx - 44, topY + 102);
        ctx.lineTo(wx - 96, topY + 120);
        ctx.lineTo(wx - 122, topY + 152);
        ctx.moveTo(wx - 66, topY + 178);
        ctx.lineTo(wx - 42, topY + 225);
        ctx.lineTo(wx - 88, topY + 258);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 聚光铜镜阵（位于高塔左侧平台）
    this._drawBronzeMirrorStand(ctx, game, t);

    // 主城可点击铭牌提示（上移至城墙靠上位置，彻底避开移动端左下固定摇杆）
    this._drawCitadelBadge(ctx, game, 128, topY + 34);
  }

  _drawDualSeawall(ctx, game, t) {
    const lx = AC.CONFIG.DUAL_WALL_LEFT_X;
    const rx = AC.CONFIG.DUAL_WALL_RIGHT_X;
    const w = rx - lx;
    const topY = AC.CONFIG.WALL_TOP_Y;
    const towerY = AC.CONFIG.TOWER_TOP_Y;

    // 中央奥提伽岛石墙主体
    const wallGrad = ctx.createLinearGradient(lx, topY, rx, AC.CONFIG.WORLD_H);
    if (this.pottery) {
      wallGrad.addColorStop(0, '#201a16');
      wallGrad.addColorStop(0.5, '#171210');
      wallGrad.addColorStop(1, '#100d0b');
    } else {
      wallGrad.addColorStop(0, '#c8b08a');
      wallGrad.addColorStop(0.5, '#b2976f');
      wallGrad.addColorStop(1, '#6f5c42');
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(lx, topY, w, AC.CONFIG.WORLD_H - topY);

    // 高塔底座
    ctx.fillStyle = this.pottery ? '#1d1714' : '#bca27b';
    ctx.fillRect(lx + 16, towerY, w - 32, topY - towerY + 24);
    ctx.strokeStyle = this.pottery ? '#dc8c56' : '#685239';
    ctx.lineWidth = 2;
    ctx.strokeRect(lx + 16, towerY, w - 32, topY - towerY + 24);

    // 两侧垛口
    ctx.fillStyle = this.pottery ? '#1a1512' : '#cbb38d';
    for (let x = lx + 4; x < rx - 14; x += 28) {
      ctx.fillRect(x, topY - 18, 18, 18);
      ctx.strokeRect(x, topY - 18, 18, 18);
    }

    // 砌石纹
    ctx.strokeStyle = this.pottery ? 'rgba(220, 140, 86, 0.42)' : 'rgba(92, 72, 48, 0.34)';
    ctx.lineWidth = 1.5;
    for (let y = topY + 26; y < AC.CONFIG.WORLD_H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(rx, y);
      ctx.stroke();
    }

    // 水渍阴影
    ctx.fillStyle = 'rgba(30, 88, 92, 0.32)';
    ctx.fillRect(lx, AC.CONFIG.SEA_BASE_Y - 12, w, AC.CONFIG.WORLD_H - AC.CONFIG.SEA_BASE_Y + 12);

    // 左右双火盆
    for (const bx of [lx + 10, rx - 24]) {
      ctx.fillStyle = '#403429';
      ctx.fillRect(bx, topY - 10, 14, 10);
      ctx.fillStyle = '#ff982b';
      ctx.beginPath();
      ctx.arc(bx + 7, topY - 14, 6 + Math.sin(t * 14 + bx) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 中央城墙受伤裂缝（同样支持黑绘陶瓶亮赤陶裂纹）
    const dualHpRatio = game.wallHp / game.wallMaxHp;
    if (dualHpRatio < 0.72) {
      ctx.save();
      ctx.strokeStyle = this.pottery
        ? (dualHpRatio < 0.42 ? '#ff7b47' : '#eb9c5e')
        : 'rgba(42, 28, 18, 0.78)';
      ctx.lineWidth = this.pottery ? 3.2 : 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx + 4, topY + 66);
      ctx.lineTo(lx + 38, topY + 104);
      ctx.lineTo(lx + 24, topY + 146);
      ctx.moveTo(rx - 4, topY + 84);
      ctx.lineTo(rx - 36, topY + 122);
      if (dualHpRatio < 0.42) {
        ctx.lineTo(rx - 62, topY + 168);
        ctx.moveTo(lx + 38, topY + 104);
        ctx.lineTo(lx + 72, topY + 132);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 中央铜镜阵
    this._drawBronzeMirrorStand(ctx, game, t);

    // 中央主城可点击铭牌提示
    this._drawCitadelBadge(ctx, game, (lx + rx) * 0.5, topY + 36);
  }

  _drawCitadelBadge(ctx, game, bx, by) {
    if (game.mode !== 'playing') return;
    const hovered = game.pointer && game.isPointOnCitadel && game.isPointOnCitadel(game.pointer.x, game.pointer.y);
    const totalLv = Object.values(game.cityModules || {}).reduce((a, b) => a + b, 0);
    ctx.save();
    const w = 112;
    const h = 28;
    ctx.fillStyle = hovered
      ? (this.pottery ? 'rgba(217, 124, 70, 0.92)' : 'rgba(217, 159, 60, 0.92)')
      : (this.pottery ? 'rgba(22, 16, 13, 0.82)' : 'rgba(42, 28, 16, 0.78)');
    ctx.strokeStyle = hovered ? '#fff0b3' : (this.pottery ? '#d97c46' : '#c69a4b');
    ctx.lineWidth = hovered ? 2.2 : 1.5;
    ctx.fillRect(bx - w * 0.5, by - h * 0.5, w, h);
    ctx.strokeRect(bx - w * 0.5, by - h * 0.5, w, h);
    ctx.fillStyle = hovered ? '#1b1108' : '#ffe8ad';
    ctx.font = 'bold 12px "Noto Serif SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(totalLv > 0 ? `🏛️ 主城 Lv.${totalLv}` : '🏛️ 点此进主城', bx, by + 1);
    ctx.restore();
  }

  _drawBronzeMirrorStand(ctx, game, t) {
    const unlocked = (game.upgrades.bronze_mirror || 0) > 0;
    const mx = (game.isDualSea && game.isDualSea()) ? AC.CONFIG.DUAL_CRANE_PIVOT_X : 112;
    const my = AC.CONFIG.TOWER_TOP_Y - 18;

    ctx.save();
    ctx.translate(mx, my);
    // 木底座
    ctx.fillStyle = '#6c4526';
    ctx.fillRect(-16, -2, 32, 18);

    if (unlocked) {
      const ready = game.mirrorCooldown <= 0;
      // 聚光镜面支架
      ctx.rotate(-0.18 + Math.sin(t * 1.8) * 0.04);
      ctx.fillStyle = '#8b5e34';
      ctx.fillRect(-6, -34, 12, 34);
      // 抛光青铜镜阵（3面弧形铜镜）
      for (let i = -1; i <= 1; i++) {
        ctx.save();
        ctx.translate(i * 12, -32 + Math.abs(i) * 5);
        ctx.rotate(i * 0.25);
        ctx.fillStyle = ready ? '#f6d268' : '#b89448';
        ctx.strokeStyle = '#6d4c1c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (ready) {
        ctx.fillStyle = `rgba(255, 240, 150, ${0.4 + Math.sin(t * 6) * 0.2})`;
        ctx.beginPath();
        ctx.arc(0, -32, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 未解锁时显示淡淡设计轮廓
      ctx.strokeStyle = 'rgba(235, 210, 160, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(-14, -42, 28, 38);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  _drawCrane(ctx, game, t) {
    const c = game.crane;
    const px = c.pivotX !== undefined ? c.pivotX : AC.CONFIG.CRANE_PIVOT_X;
    const py = c.pivotY !== undefined ? c.pivotY : AC.CONFIG.CRANE_PIVOT_Y;
    const tip = game.physics.getBoomTip(c);
    const cw = game.physics.getCounterweightPos(c);

    // 1. 支撑木质 A 字支架与旋转齿轮
    ctx.save();
    ctx.strokeStyle = this.pottery ? '#191411' : '#5c381c';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 38, AC.CONFIG.TOWER_TOP_Y + 6);
    ctx.lineTo(px, py - 12);
    ctx.lineTo(px + 32, AC.CONFIG.TOWER_TOP_Y + 6);
    ctx.stroke();

    // 大木齿轮
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(c.gearAngle);
    ctx.fillStyle = this.pottery ? '#181310' : '#8b5c34';
    ctx.strokeStyle = this.pottery ? '#e09158' : '#472c15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 齿牙
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = this.pottery ? '#181310' : '#704724';
      ctx.fillRect(24, -4, 7, 8);
      ctx.restore();
    }
    // 辐条
    ctx.strokeStyle = this.pottery ? '#e09158' : '#533318';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -22, Math.sin(a) * -22);
      ctx.lineTo(Math.cos(a) * 22, Math.sin(a) * 22);
      ctx.stroke();
    }
    ctx.restore();

    // 扭力弹簧可视化（若已解锁）
    if ((game.upgrades.torsion_spring || 0) > 0) {
      const ready = game.springCooldown <= 0;
      ctx.strokeStyle = ready ? '#f4b942' : '#7f725a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py, 35, 0.3, Math.PI * 1.35);
      ctx.stroke();
    }

    // 2. 吊臂本体（巨型木制杠杆）
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(c.boomAngle);

    // 吊臂阴影
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-124, -5, c.boomLen + 132, 22);

    // 主木梁
    const beamGrad = ctx.createLinearGradient(0, -12, 0, 12);
    if (this.pottery) {
      beamGrad.addColorStop(0, '#221b17');
      beamGrad.addColorStop(0.5, '#171210');
      beamGrad.addColorStop(1, '#100d0b');
    } else {
      beamGrad.addColorStop(0, '#9d6a3e');
      beamGrad.addColorStop(0.5, '#7c502b');
      beamGrad.addColorStop(1, '#543319');
    }
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-118 - c.counterweightOffset * 28, -11);
    ctx.lineTo(c.boomLen, -7);
    ctx.lineTo(c.boomLen, 7);
    ctx.lineTo(-118 - c.counterweightOffset * 28, 13);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = this.pottery ? '#e09158' : '#3d2410';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 铁箍加固环
    ctx.fillStyle = this.pottery ? '#e09158' : '#3e4247';
    for (let x = -70; x < c.boomLen - 20; x += 68) {
      ctx.fillRect(x, -9, 7, 19);
    }

    // 吊臂顶端滑轮
    ctx.fillStyle = '#4f555c';
    ctx.strokeStyle = '#22262a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.boomLen, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 3. 配重石（悬挂在杠杆后端）
    ctx.save();
    ctx.strokeStyle = '#4a3d31';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cw.x, cw.y);
    ctx.lineTo(cw.x, cw.y + 38);
    ctx.stroke();

    const cwSize = 20 + (game.upgrades.counterweight || 0) * 4;
    ctx.fillStyle = '#6f6c66';
    ctx.strokeStyle = '#3c3934';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cw.x - cwSize, cw.y + 38);
    ctx.lineTo(cw.x + cwSize, cw.y + 38);
    ctx.lineTo(cw.x + cwSize * 0.8, cw.y + 38 + cwSize * 1.45);
    ctx.lineTo(cw.x - cwSize * 0.8, cw.y + 38 + cwSize * 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4. 铁链（根据张力变色与抖动！）
    const maxT = game.getMaxTension();
    const tRatio = game.tension / maxT;
    let chainColor = '#2e3338';
    let chainHighlight = '#6c757d';
    let jitter = 0;

    if (tRatio >= AC.CONFIG.DANGER_LEVEL) {
      chainColor = '#d93829';
      chainHighlight = '#ff9a62';
      jitter = 3.2;
    } else if (tRatio >= AC.CONFIG.SWEET_LOW && tRatio <= AC.CONFIG.SWEET_HIGH && c.hookedShips.length > 0) {
      chainColor = '#b07b1c';
      chainHighlight = '#f7d56e';
      jitter = 0.8;
    }

    if (c.reloadTimer <= 0) {
      const dx = c.clawX - tip.x;
      const dy = c.clawY - tip.y;
      const dist = Math.hypot(dx, dy);
      const links = Math.max(4, Math.floor(dist / 12));
      for (let i = 0; i <= links; i++) {
        const u = i / links;
        const lx = tip.x + dx * u + (Math.random() - 0.5) * jitter * Math.sin(u * Math.PI);
        const ly = tip.y + dy * u + (Math.random() - 0.5) * jitter * Math.sin(u * Math.PI);
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.strokeStyle = i % 2 === 0 ? chainColor : chainHighlight;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.2, 3.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. 铁爪本体（含倒刺/双联/希腊火视觉）
      this._drawClawHead(ctx, c.clawX, c.clawY, c.clawAngle, game, t);

      // 6. 抓钩旁弧形张力条（视线不离铁爪，像旷野之息耐力环一样直觉！）
      this._drawClawTensionArc(ctx, c, game, t);
    } else {
      // 断链重装提示
      ctx.fillStyle = '#ff6b57';
      ctx.font = 'bold 16px "Noto Serif SC", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`铁链重装中 ${c.reloadTimer.toFixed(1)}s`, tip.x, tip.y + 38);
    }

    // 中心铜轴盖
    ctx.fillStyle = '#d4a24d';
    ctx.strokeStyle = '#5f4318';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawClawHead(ctx, x, y, angle, game, t) {
    const barbed = game.upgrades.barbed_claw || 0;
    const twin = (game.upgrades.twin_hooks || 0) > 0;
    const fire = (game.upgrades.greek_fire || 0) > 0;
    const overcharged = game.sweetCharge >= 2 || game.eurekaTimer > 0;
    const openSpread = game.crane.hookedShips.length > 0 ? 0.34 : (game.crane.state === 'dropping' ? 0.72 : 0.56);

    const drawSingle = (ox) => {
      ctx.save();
      ctx.translate(x + ox, y);
      ctx.rotate(angle);

      // 过载 / 尤里卡金色光环
      if (overcharged) {
        const og = ctx.createRadialGradient(0, 14, 4, 0, 14, 38);
        og.addColorStop(0, 'rgba(255, 232, 102, 0.85)');
        og.addColorStop(1, 'rgba(255, 200, 40, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(0, 14, 38, 0, Math.PI * 2);
        ctx.fill();
      }

      // 希腊火油光晕
      if (fire) {
        const g = ctx.createRadialGradient(0, 12, 2, 0, 12, 26);
        g.addColorStop(0, 'rgba(255, 145, 35, 0.78)');
        g.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 12, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // 铁环
      ctx.fillStyle = '#3c4146';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      // 左右爪臂
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * openSpread);
        ctx.strokeStyle = fire ? '#753118' : '#2d3238';
        ctx.lineWidth = 5.5 + (barbed > 0 ? 1 : 0);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.quadraticCurveTo(side * 22, 18, side * 12, 34);
        ctx.stroke();

        // 爪尖与倒刺
        ctx.fillStyle = fire ? '#ff9838' : '#adb5bd';
        ctx.beginPath();
        ctx.moveTo(side * 12, 34);
        ctx.lineTo(side * 6, 26);
        ctx.lineTo(side * 17, 26);
        ctx.closePath();
        ctx.fill();

        if (barbed > 0) {
          ctx.beginPath();
          ctx.moveTo(side * 16, 24);
          ctx.lineTo(side * 24, 21);
          ctx.lineTo(side * 14, 17);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    };

    if (twin) {
      drawSingle(-14);
      drawSingle(14);
    } else {
      drawSingle(0);
    }
  }

  _drawClawTensionArc(ctx, c, game, t) {
    const isHooked = c.hookedShips.length > 0;
    const maxT = game.getMaxTension();
    const tRatio = Math.max(0, Math.min(1, game.tension / maxT));
    const isEureka = game.eurekaTimer > 0;
    if (!isHooked && tRatio <= 0.02 && !isEureka) return;

    const inSweet = tRatio >= AC.CONFIG.SWEET_LOW && tRatio <= AC.CONFIG.SWEET_HIGH && isHooked;
    const inDanger = tRatio >= AC.CONFIG.DANGER_LEVEL && !isEureka;

    // 自动选择抓钩右侧（靠屏幕右边时翻到左侧），并做危险震颤
    const onLeft = c.clawX > AC.CONFIG.WORLD_W - 115;
    const jitterX = inDanger ? (Math.random() - 0.5) * 3.5 : 0;
    const jitterY = inDanger ? (Math.random() - 0.5) * 3.5 : 0;
    const cx = c.clawX + jitterX;
    const cy = c.clawY + 10 + jitterY;
    const r = 42;

    // 右侧弧形：从下方 (+0.42π) 逆时针向上扫到上方 (-0.42π)，总跨度 0.84π
    // 左侧弧形：从下方 (+0.58π) 顺时针向上扫到上方 (+1.42π)
    const span = Math.PI * 0.84;
    const startA = onLeft ? Math.PI * 0.58 : Math.PI * 0.42;
    const dir = onLeft ? 1 : -1;
    const angAt = (u) => startA + dir * span * u;
    const ccw = !onLeft;

    ctx.save();
    ctx.lineCap = 'round';

    // 1. 深色底座弧槽
    ctx.strokeStyle = this.pottery ? 'rgba(18, 13, 10, 0.88)' : 'rgba(20, 14, 9, 0.82)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(cx, cy, r, angAt(0), angAt(1), ccw);
    ctx.stroke();

    // 2. 金色甜区高亮区段 (44% ~ 72%)
    ctx.strokeStyle = inSweet ? 'rgba(255, 224, 102, 0.95)' : 'rgba(255, 212, 59, 0.36)';
    ctx.lineWidth = inSweet ? 12 : 9;
    ctx.beginPath();
    ctx.arc(cx, cy, r, angAt(AC.CONFIG.SWEET_LOW), angAt(AC.CONFIG.SWEET_HIGH), ccw);
    ctx.stroke();

    // 3. 实时张力填充弧
    const fillRatio = isEureka ? 1 : tRatio;
    if (fillRatio > 0.005) {
      ctx.strokeStyle = isEureka
        ? '#ffe066'
        : inDanger
          ? '#ff4d3d'
          : inSweet
            ? '#ffd43b'
            : (this.pottery ? '#e89658' : '#69db7c');
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, r, angAt(0), angAt(fillRatio), ccw);
      ctx.stroke();
    }

    // 4. 甜区两端刻度点
    ctx.fillStyle = '#fff3bf';
    for (const mark of [AC.CONFIG.SWEET_LOW, AC.CONFIG.SWEET_HIGH]) {
      const a = angAt(mark);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 过载蓄力点 / 尤里卡无限标志（显示在弧形中段外侧）
    const midA = angAt(0.5);
    const labelX = cx + Math.cos(midA) * (r + 18);
    const labelY = cy + Math.sin(midA) * (r + 18);
    ctx.font = 'bold 12px "Noto Serif SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20, 14, 9, 0.88)';
    const badge = isEureka
      ? '∞'
      : inDanger
        ? '⚠快松!'
        : game.sweetCharge >= 2
          ? '⚡满力!'
          : (inSweet && !c.shipInWater)
            ? '✦可重甩'
            : (c.shipInWater && isHooked && !game.pulling)
              ? '长按起吊'
              : game.sweetCharge === 1
                ? '●○'
                : `${Math.round(tRatio * 100)}%`;
    ctx.strokeText(badge, labelX, labelY);
    ctx.fillStyle = isEureka || game.sweetCharge >= 2 || (inSweet && !c.shipInWater)
      ? '#ffe866'
      : (inDanger ? '#ff6b57' : (c.shipInWater && isHooked && !game.pulling ? '#74c0fc' : '#f7ebd2'));
    ctx.fillText(badge, labelX, labelY);

    ctx.restore();
  }

  _drawAimGuide(ctx, game) {
    const tip = game.physics.getBoomTip(game.crane);
    const radius = game.getGrabRadius();
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 241, 194, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(game.crane.clawX, game.crane.clawY + 26);
    ctx.lineTo(game.crane.clawX, AC.CONFIG.SEA_BASE_Y + 8);
    ctx.stroke();
    ctx.setLineDash([]);

    // 落点提示圈
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(game.crane.clawX, game.physics.getWaveHeight(game.crane.clawX) + 4, radius * 0.9, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawShip(ctx, s, game, t) {
    ctx.save();
    ctx.globalAlpha = s.alpha === undefined ? 1 : s.alpha;
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    if (s.dir === 1) {
      ctx.scale(-1, 1); // 从左侧海面驶来时水平镜像朝右
    }

    const hw = s.width * 0.5;
    const hh = s.height * 0.5;

    // 爆破船危险红橙光晕
    if (s.isFireship) {
      const pulse = 36 + Math.sin(t * 10 + s.id) * 6;
      const fg = ctx.createRadialGradient(0, -6, 6, 0, -6, pulse);
      fg.addColorStop(0, 'rgba(255, 130, 35, 0.55)');
      fg.addColorStop(1, 'rgba(255, 60, 10, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, -6, pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // 船帆与桅杆
    if (!s.sailBurned) {
      const mastTop = -hh - (s.hasTower ? 68 : 54);
      ctx.strokeStyle = '#4e331b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-2, -hh + 2);
      ctx.lineTo(-2, mastTop);
      ctx.stroke();

      // 饱满的罗马方帆（黑绘陶瓶模式：黑釉帆面 + 赤陶刻线 + 暗红条纹！）
      const billow = Math.sin(t * 2.8 + s.id) * 3;
      const sailTop = mastTop + 4;
      const sailBot = -hh - 12;
      const sailLeft = -24 - billow;
      const sailRight = 22;
      ctx.fillStyle = this.pottery
        ? (s.burnTimer > 0 ? '#8c2818' : '#181310')
        : (s.burnTimer > 0 ? '#8c3f26' : s.colorSail);
      ctx.strokeStyle = this.pottery ? '#e89d64' : '#5f4628';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sailLeft + 4, sailTop);
      ctx.lineTo(sailRight - 2, sailTop + 2);
      ctx.quadraticCurveTo(sailRight - 8, (sailTop + sailBot) * 0.5, sailRight - 4, sailBot - 2);
      ctx.lineTo(sailLeft + 6, sailBot);
      ctx.quadraticCurveTo(sailLeft - 4, (sailTop + sailBot) * 0.5, sailLeft + 4, sailTop);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 横向桁木
      ctx.strokeStyle = '#4a2f16';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sailLeft + 1, sailTop + 1);
      ctx.lineTo(sailRight + 1, sailTop + 3);
      ctx.stroke();

      // 罗马红条纹
      ctx.strokeStyle = s.stripeColor;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(sailLeft + 2, (sailTop + sailBot) * 0.5);
      ctx.lineTo(sailRight - 5, (sailTop + sailBot) * 0.5 + 1);
      ctx.stroke();
    }

    // 重装塔舰 / 罗马母舰：木制与青铜攻城塔
    if (s.hasTower) {
      ctx.fillStyle = s.armorBroken ? '#523c2c' : (s.isMothership ? '#583b28' : '#6c4d35');
      ctx.strokeStyle = s.armorBroken ? '#2a1d14' : (s.isMothership ? '#e8c166' : '#c9a66b');
      ctx.lineWidth = 2.5;
      if (s.isMothership) {
        // 母舰双层巨型战楼 + 罗马红旗
        ctx.fillRect(-38, -hh - 54, 84, 54);
        ctx.strokeRect(-38, -hh - 54, 84, 54);
        ctx.fillRect(-20, -hh - 74, 48, 22);
        ctx.strokeRect(-20, -hh - 74, 48, 22);
        // 船腹舱门（暗示内藏突击小艇）
        ctx.fillStyle = '#261710';
        ctx.fillRect(-16, -hh - 20, 34, 20);
        ctx.strokeStyle = '#d9a441';
        ctx.strokeRect(-16, -hh - 20, 34, 20);
        // 罗马鹰旗
        ctx.strokeStyle = '#e8c166';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(4, -hh - 74);
        ctx.lineTo(4, -hh - 102);
        ctx.stroke();
        ctx.fillStyle = '#a61c17';
        ctx.fillRect(4, -hh - 100, 26, 16);
      } else {
        ctx.fillRect(-16, -hh - 42, 48, 42);
        ctx.strokeRect(-16, -hh - 42, 48, 42);
      }
      // 盾牌饰板
      ctx.fillStyle = '#99281f';
      for (let sx = -8; sx <= 22; sx += 15) {
        ctx.beginPath();
        ctx.arc(sx, -hh - 22, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (s.armorBroken) {
        ctx.strokeStyle = '#ff9838';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, -hh - 38);
        ctx.lineTo(12, -hh - 16);
        ctx.lineTo(24, -hh - 6);
        ctx.stroke();
      }
    }

    // 攻城云梯舰：木梯
    if (s.hasLadder && !s.ladderBroken) {
      ctx.save();
      ctx.translate(-hw + 12, -hh + 4);
      const ladderAng = s.atWall ? -0.92 : -0.62;
      ctx.rotate(ladderAng);
      ctx.strokeStyle = '#9c6e3b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(0, -s.ladderLength);
      ctx.moveTo(14, -5);
      ctx.lineTo(14, -s.ladderLength);
      ctx.stroke();
      // 横档
      ctx.lineWidth = 2.5;
      for (let ry = -18; ry > -s.ladderLength; ry -= 18) {
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(14, ry);
        ctx.stroke();
      }
      // 贴墙后显示可拽断提示光环
      if (s.atWall && !s.hooked) {
        ctx.strokeStyle = `rgba(255, 224, 102, ${0.55 + Math.sin(t * 9) * 0.35})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(7, -s.ladderLength * 0.72, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 工兵船：船头小型弩炮
    if (s.isSapper) {
      ctx.fillStyle = '#3f3833';
      ctx.fillRect(-hw + 12, -hh - 14, 18, 12);
      ctx.strokeStyle = '#b98f49';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -hh - 12);
      ctx.lineTo(-hw + 26, -hh - 18);
      ctx.stroke();
    }

    // 爆破船甲板上的火油陶罐与烈焰
    if (s.isFireship) {
      for (const jx of [-14, 0, 14]) {
        ctx.fillStyle = '#7a2c1c';
        ctx.beginPath();
        ctx.ellipse(jx, -hh - 2, 7, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff922b';
        ctx.beginPath();
        ctx.arc(jx, -hh - 12 + Math.sin(t * 18 + jx) * 2, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(jx, -hh - 14 + Math.sin(t * 22 + jx) * 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 划桨动画
    if (!s.hooked && !s.thrown) {
      ctx.strokeStyle = '#5c3c20';
      ctx.lineWidth = 2.5;
      const oarCount = s.type === 'skiff' ? 3 : s.type === 'tower' ? 6 : 4;
      for (let i = 0; i < oarCount; i++) {
        const ox = -hw + 24 + (i / Math.max(1, oarCount - 1)) * (s.width - 48);
        const swing = Math.sin(t * 6.5 + i * 0.8 + s.id) * 10;
        ctx.beginPath();
        ctx.moveTo(ox, 4);
        ctx.lineTo(ox + swing, hh + 14);
        ctx.stroke();
      }
    }

    // 船体主木壳（黑绘陶瓶模式：纯黑剪影 + 赤陶刻线轮廓！）
    ctx.fillStyle = this.pottery ? '#15110e' : s.colorHull;
    ctx.beginPath();
    ctx.moveTo(-hw - 8, -hh + 2);  // 船头撞角
    ctx.lineTo(-hw + 10, hh);
    ctx.lineTo(hw - 12, hh);
    ctx.lineTo(hw + 6, -hh - 6);   // 高翘船尾
    ctx.lineTo(hw - 6, -hh + 2);
    ctx.lineTo(-hw + 6, -hh + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = this.pottery ? '#e69b62' : '#2e1b0d';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 青铜撞角
    ctx.fillStyle = this.pottery ? '#e69b62' : '#c89b43';
    ctx.beginPath();
    ctx.moveTo(-hw - 16, 4);
    ctx.lineTo(-hw + 2, -2);
    ctx.lineTo(-hw + 4, 10);
    ctx.closePath();
    ctx.fill();

    // 船舷饰条与精锐铁甲护板
    ctx.strokeStyle = !s.armorBroken ? '#cfd8dc' : s.colorTrim;
    ctx.lineWidth = !s.armorBroken ? 4.5 : 3;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 6);
    ctx.lineTo(hw - 6, -hh + 6);
    ctx.stroke();

    if (s.isArmoredElite && !s.armorBroken) {
      ctx.fillStyle = 'rgba(176, 190, 197, 0.72)';
      ctx.strokeStyle = '#37474f';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-hw + 8, -hh + 3, s.width - 22, 10);
      ctx.strokeRect(-hw + 8, -hh + 3, s.width - 22, 10);
    }

    // 着火视觉
    if (s.burnTimer > 0) {
      for (let f = 0; f < 3; f++) {
        const fx = -16 + f * 18 + Math.sin(t * 15 + f) * 3;
        const fy = -hh - 6 - Math.abs(Math.sin(t * 12 + f * 2)) * 12;
        ctx.fillStyle = f % 2 === 0 ? '#ff6d1f' : '#ffd147';
        ctx.beginPath();
        ctx.arc(fx, fy, 7 + Math.sin(t * 18 + f) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // 血条（受伤 / 塔舰 / 母舰 / 云梯 / 铁甲显示）
    if (!s.sinking && (s.hp < s.maxHp || s.hasTower || s.hasLadder || !s.armorBroken)) {
      const bw = Math.max(46, s.width * 0.62);
      const bx = s.x - bw * 0.5;
      const by = s.y - s.height - (s.isMothership ? 94 : s.hasTower ? 58 : 44);
      ctx.fillStyle = 'rgba(20, 16, 12, 0.72)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 8);
      const ratio = Math.max(0, s.hp / s.maxHp);
      ctx.fillStyle = s.armorBroken ? '#ff9f43' : (ratio > 0.5 ? '#66c959' : ratio > 0.25 ? '#f5b041' : '#e74c3c');
      ctx.fillRect(bx, by, bw * ratio, 6);

      if (!s.armorBroken) {
        ctx.fillStyle = s.isMothership ? '#ffd43b' : '#e0f2fe';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.isMothership ? '母舰·重甲' : (s.hasTower ? '重甲' : '铁甲'), s.x, by - 4);
      }
    }
  }

  _drawMirrorBeam(ctx, beam) {
    ctx.save();
    const alpha = Math.min(1, beam.timer / beam.maxTimer * 2);
    // 外层光晕
    ctx.strokeStyle = `rgba(255, 210, 80, ${alpha * 0.45})`;
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(beam.x1, beam.y1);
    ctx.lineTo(beam.x2, beam.y2);
    ctx.stroke();

    // 核心白炽太阳光
    ctx.strokeStyle = `rgba(255, 252, 224, ${alpha * 0.92})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(beam.x1, beam.y1);
    ctx.lineTo(beam.x2, beam.y2);
    ctx.stroke();

    // 命中点爆闪
    ctx.fillStyle = `rgba(255, 232, 120, ${alpha})`;
    ctx.beginPath();
    ctx.arc(beam.x2, beam.y2, 28 + (1 - alpha) * 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawTurrets(ctx, game, time) {
    if (!game.turrets) return;
    for (const tr of game.turrets) {
      ctx.save();
      ctx.translate(tr.x, tr.y);

      if (!tr.built) {
        // 未建造：显示简洁虚线槽位
        ctx.strokeStyle = 'rgba(255, 224, 140, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(-22, -26, 44, 24);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 232, 160, 0.72)';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`[${tr.keyHint}] ${tr.name}`, 0, -10);
        ctx.restore();
        continue;
      }

      if (tr.destroyed) {
        // 被毁废墟
        ctx.fillStyle = '#4a3a2e';
        ctx.fillRect(-20, -10, 40, 10);
        ctx.fillStyle = '#2d231c';
        ctx.beginPath();
        ctx.moveTo(-16, -10);
        ctx.lineTo(-6, -20);
        ctx.lineTo(8, -14);
        ctx.lineTo(18, -10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ff7664';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`被毁 [${tr.keyHint}]重建`, 0, -24);
        ctx.restore();
        continue;
      }

      const rx = -tr.recoil * 0.8;
      // 底座
      ctx.fillStyle = '#6d4726';
      ctx.strokeStyle = '#331e0d';
      ctx.lineWidth = 2;
      ctx.fillRect(-20, -10, 40, 10);
      ctx.strokeRect(-20, -10, 40, 10);

      if (tr.kind === 'ballista') {
        // 床弩机身与弓臂
        ctx.save();
        ctx.translate(rx, 0);
        ctx.fillStyle = '#8b5c34';
        ctx.fillRect(-14, -22, 34, 8);
        ctx.strokeStyle = '#c9a050';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(10, -28);
        ctx.quadraticCurveTo(22, -18, 10, -8);
        ctx.stroke();
        // 弩箭
        ctx.strokeStyle = '#e6eef5';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-4, -18);
        ctx.lineTo(26, -18);
        ctx.stroke();
        ctx.restore();
      } else {
        // 投石机木架与抛臂
        ctx.strokeStyle = '#734824';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-14, -10);
        ctx.lineTo(0, -24);
        ctx.lineTo(14, -10);
        ctx.stroke();

        ctx.save();
        ctx.translate(0, -20);
        ctx.rotate(-0.55 - tr.recoil * 0.08);
        ctx.strokeStyle = '#a06c3c';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
        ctx.fillStyle = '#9aa0a6';
        ctx.beginPath();
        ctx.arc(-22, -2, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 炮塔血条 + 等级
      const bw = 42;
      const hpRatio = Math.max(0, tr.hp / tr.maxHp);
      ctx.fillStyle = 'rgba(18, 14, 10, 0.78)';
      ctx.fillRect(-bw * 0.5 - 1, -39, bw + 2, 6);
      ctx.fillStyle = hpRatio > 0.5 ? '#69db7c' : hpRatio > 0.25 ? '#ffd43b' : '#ff6b6b';
      ctx.fillRect(-bw * 0.5, -38, bw * hpRatio, 4);

      ctx.fillStyle = '#ffe8a6';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Lv.${tr.level}`, 0, -43);

      ctx.restore();
    }
  }

  _drawFriendlyProjectile(ctx, p) {
    // 投石机高抛物线尾迹，让拱形弹道一目了然
    if (p.kind === 'onager' && p.trail && p.trail.length > 1) {
      ctx.save();
      for (let i = 0; i < p.trail.length; i++) {
        const u = (i + 1) / p.trail.length;
        ctx.fillStyle = `rgba(235, 224, 198, ${u * 0.42})`;
        ctx.beginPath();
        ctx.arc(p.trail[i].x, p.trail[i].y, 2 + u * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.kind === 'ballista' || p.kind === 'rain_arrow') {
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.strokeStyle = p.kind === 'rain_arrow' ? '#5c3416' : '#4e331b';
      ctx.lineWidth = p.kind === 'rain_arrow' ? 2.4 : 3;
      ctx.beginPath();
      ctx.moveTo(p.kind === 'rain_arrow' ? -12 : -14, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillStyle = p.kind === 'rain_arrow' ? '#ff922b' : '#d0ebff';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(6, -3.5);
      ctx.lineTo(6, 3.5);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#8b9299';
      ctx.strokeStyle = '#3b3e42';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawProjectile(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.vy, p.vx));
    ctx.strokeStyle = '#4a3118';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.fillStyle = '#ff6b1a';
    ctx.beginPath();
    ctx.arc(10, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle || 0);
      if (p.shape === 'splinter') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.3, p.size * 2, p.size * 0.6);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawFloatingTexts(ctx, texts) {
    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / ft.maxLife * 1.4));
      ctx.font = `bold ${ft.size || 20}px "Noto Serif SC", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(28, 18, 10, 0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color || '#ffe89e';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  _drawVignette(ctx, game) {
    const grad = ctx.createRadialGradient(
      AC.CONFIG.WORLD_W * 0.5, AC.CONFIG.WORLD_H * 0.5, AC.CONFIG.WORLD_W * 0.34,
      AC.CONFIG.WORLD_W * 0.5, AC.CONFIG.WORLD_H * 0.5, AC.CONFIG.WORLD_W * 0.68
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    if (game && game.eurekaTimer > 0) {
      grad.addColorStop(1, 'rgba(255, 204, 64, 0.42)');
    } else if (game && game.tension / game.getMaxTension() >= AC.CONFIG.DANGER_LEVEL && game.crane.hookedShips.length > 0) {
      grad.addColorStop(1, 'rgba(215, 45, 30, 0.44)');
    } else {
      grad.addColorStop(1, 'rgba(32, 20, 10, 0.32)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, AC.CONFIG.WORLD_W, AC.CONFIG.WORLD_H);
  }

  _drawShipTrail(ctx, s) {
    if (!s.trail || s.trail.length < 2) return;
    ctx.save();
    for (let i = 0; i < s.trail.length; i++) {
      const pt = s.trail[i];
      const u = (i + 1) / s.trail.length;
      ctx.fillStyle = s.overcharged
        ? `rgba(255, 224, 96, ${u * 0.45})`
        : `rgba(255, 175, 95, ${u * 0.28})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSeaItem(ctx, it, t) {
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.angle || 0);
    if (it.kind === 'fire_barrel') {
      // 发光提示圈
      const pulse = 24 + Math.sin(t * 7) * 4;
      ctx.fillStyle = 'rgba(255, 110, 35, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.fill();

      // 火药桶本体（使用通用 fillRect 兼容老版本浏览器）
      ctx.fillStyle = '#8b2f1c';
      ctx.strokeStyle = '#3b1912';
      ctx.lineWidth = 2;
      ctx.fillRect(-14, -17, 28, 34);
      ctx.strokeRect(-14, -17, 28, 34);

      // 铁箍
      ctx.fillStyle = '#2d3238';
      ctx.fillRect(-15, -9, 30, 4);
      ctx.fillRect(-15, 6, 30, 4);

      // 火焰标记
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('火', 0, 5);
    } else {
      // 补给箱
      ctx.fillStyle = 'rgba(120, 230, 145, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 0, 24 + Math.sin(t * 5) * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#9e6b3b';
      ctx.strokeStyle = '#472c15';
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -14, 32, 28);
      ctx.strokeRect(-16, -14, 32, 28);

      ctx.fillStyle = '#8ce99a';
      ctx.fillRect(-3, -8, 6, 16);
      ctx.fillRect(-8, -3, 16, 6);
    }
    ctx.restore();
  }

  _drawLoot(ctx, l, t) {
    ctx.save();
    ctx.translate(l.x, l.y);
    const tilt = Math.sin(t * 3.5 + l.bobPhase) * 0.16;
    ctx.rotate(tilt);

    const glow = 15 + Math.sin(t * 6 + l.bobPhase) * 2.5;
    ctx.fillStyle = l.kind === 'ingenuity'
      ? 'rgba(255, 224, 102, 0.38)'
      : l.kind === 'iron'
        ? 'rgba(195, 210, 225, 0.30)'
        : 'rgba(218, 165, 112, 0.30)';
    ctx.beginPath();
    ctx.arc(0, 0, glow, 0, Math.PI * 2);
    ctx.fill();

    const outline = this.pottery ? '#e89d64' : '#2d1e12';

    if (l.kind === 'wood') {
      // 原木块：横卧圆柱木段 + 右侧浅色年轮端面
      ctx.fillStyle = this.pottery ? '#3a2214' : '#9c6638';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.8;
      ctx.fillRect(-11, -6, 18, 12);
      ctx.strokeRect(-11, -6, 18, 12);
      // 年轮端面
      ctx.fillStyle = this.pottery ? '#d98a52' : '#e6c292';
      ctx.beginPath();
      ctx.ellipse(7, 0, 4.2, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 木纹横线
      ctx.strokeStyle = this.pottery ? '#c97842' : '#6b4220';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-8, -2);
      ctx.lineTo(2, -2);
      ctx.moveTo(-6, 3);
      ctx.lineTo(1, 3);
      ctx.stroke();
    } else if (l.kind === 'iron') {
      // 生铁锭：经典梯形金属锭 + 顶部反光面
      ctx.fillStyle = this.pottery ? '#2c3035' : '#8d99ae';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-11, 5);
      ctx.lineTo(-7, -6);
      ctx.lineTo(7, -6);
      ctx.lineTo(11, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 金属高光斜面
      ctx.fillStyle = this.pottery ? '#b0bec5' : '#e2eaf0';
      ctx.beginPath();
      ctx.moveTo(-6, -5);
      ctx.lineTo(6, -5);
      ctx.lineTo(4, -1);
      ctx.lineTo(-4, -1);
      ctx.closePath();
      ctx.fill();
    } else {
      // 灵感值：闪耀金色四角智慧星
      const rOut = 12;
      const rIn = 4.6;
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = this.pottery ? '#181310' : '#7a4f0c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const r = i % 2 === 0 ? rOut : rIn;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 中心白金亮点
      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCodexOverlay(ctx) {
    // 达芬奇羊皮纸手稿皮肤专属：复古细双线手稿边框与四角定位星
    const W = AC.CONFIG.WORLD_W;
    const H = AC.CONFIG.WORLD_H;
    ctx.strokeStyle = 'rgba(92, 60, 32, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, W - 28, H - 28);
  }

  _drawPotteryFrame(ctx) {
    // 复刻古希腊欧弗洛尼奥斯黑绘陶瓶的上下棋盘格 + 莲瓣纹装饰边带
    const W = AC.CONFIG.WORLD_W;
    const H = AC.CONFIG.WORLD_H;

    // 顶部黑釉窄边 + 棋盘纹
    ctx.fillStyle = '#15110e';
    ctx.fillRect(0, 0, W, 18);
    ctx.fillStyle = '#d97d46';
    for (let x = 0; x < W; x += 20) {
      ctx.fillRect(x, 4, 10, 5);
      ctx.fillRect(x + 10, 9, 10, 5);
    }
    ctx.strokeStyle = '#e69b62';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(W, 18);
    ctx.stroke();

    // 底部莲瓣黑绘装饰带
    ctx.fillStyle = '#d67842';
    ctx.fillRect(0, H - 22, W, 22);
    ctx.fillStyle = '#15110e';
    ctx.fillRect(0, H - 22, W, 3);
    for (let x = 10; x < W; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, H - 18);
      ctx.quadraticCurveTo(x + 7, H - 8, x, H - 2);
      ctx.quadraticCurveTo(x - 7, H - 8, x, H - 18);
      ctx.fill();
    }
  }

  _drawOilZones(ctx, game, t) {
    for (const z of game.oilZones) {
      const alpha = Math.min(1, z.timer / 1.2);
      const x1 = z.x - z.width * 0.5;
      const x2 = z.x + z.width * 0.5;
      ctx.save();
      ctx.globalAlpha = alpha;

      // 黑色浮油层（贴着实时海浪起伏）
      ctx.strokeStyle = 'rgba(22, 16, 12, 0.85)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = x1; x <= x2; x += 14) {
        const y = game.physics.getWaveHeight(x, t) + 5;
        if (x === x1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // 炽热希腊火波浪带
      ctx.strokeStyle = '#ff6d1f';
      ctx.lineWidth = 6;
      ctx.stroke();

      // 跳跃火舌
      for (let x = x1 + 12; x < x2 - 8; x += 22) {
        const wy = game.physics.getWaveHeight(x, t) + 2;
        const fh = 12 + Math.sin(t * 16 + x * 0.15) * 6;
        ctx.fillStyle = '#ff7b24';
        ctx.beginPath();
        ctx.moveTo(x - 7, wy);
        ctx.quadraticCurveTo(x, wy - fh * 1.4, x + 7, wy);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.moveTo(x - 3.5, wy);
        ctx.quadraticCurveTo(x, wy - fh * 0.85, x + 3.5, wy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawShockwaves(ctx, shockwaves) {
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      const rx = Math.max(1, sw.r || 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 5 * (sw.life / sw.maxLife) + 1;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, rx, rx * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

AC.GameRenderer = GameRenderer;

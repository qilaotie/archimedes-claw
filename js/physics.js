// 自定义物理引擎：海浪浮力 + 杠杆起重机摆动约束 + 刚体冲量碰撞
window.AC = window.AC || {};

class PhysicsWorld {
  constructor() {
    this.time = 0;
    this.waveAmp = 9;
    this.waveSpeed = 1.5;
    this.waveFreq = 0.011;
    this.surgeMult = 1.0;
    this.extraRipple = []; // { x, amp, t, maxT }
  }

  setWaveParams(amp, speed) {
    this.waveAmp = amp;
    this.waveSpeed = speed;
  }

  setSurgeMultiplier(mult) {
    this.surgeMult = mult;
  }

  addRipple(x, amp = 18) {
    this.extraRipple.push({ x, amp: Math.min(34, amp), t: 0, maxT: 1.4 });
  }

  stepRipples(dt) {
    for (let i = this.extraRipple.length - 1; i >= 0; i--) {
      this.extraRipple[i].t += dt;
      if (this.extraRipple[i].t >= this.extraRipple[i].maxT) {
        this.extraRipple.splice(i, 1);
      }
    }
  }

  // 多谐波地中海海面高度（y 向下为正）
  getWaveHeight(x, t = this.time) {
    const base = AC.CONFIG.SEA_BASE_Y;
    const amp = this.waveAmp * (this.surgeMult || 1.0);
    const h1 = Math.sin(x * this.waveFreq + t * this.waveSpeed) * amp;
    const h2 = Math.sin(x * 0.023 - t * this.waveSpeed * 1.35 + 1.4) * (amp * 0.42);
    const h3 = Math.cos(x * 0.006 + t * this.waveSpeed * 0.7) * (amp * 0.35);
    let ripple = 0;
    for (let i = 0; i < this.extraRipple.length; i++) {
      const r = this.extraRipple[i];
      const dist = Math.abs(x - r.x);
      if (dist < 260) {
        const env = (1 - r.t / r.maxT) * Math.max(0, 1 - dist / 260);
        ripple += Math.sin(dist * 0.075 - r.t * 14) * r.amp * env;
      }
    }
    return base + h1 + h2 + h3 + ripple;
  }

  getWaveSlope(x, t = this.time) {
    const dx = 14;
    return (this.getWaveHeight(x + dx, t) - this.getWaveHeight(x - dx, t)) / (dx * 2);
  }

  getWaveEnergy(x) {
    // 返回 [0.85, 1.45] 的波浪冲击系数，用于影响张力上涨速度
    const slope = Math.abs(this.getWaveSlope(x));
    return 0.88 + Math.min(0.65, slope * 3.8);
  }

  // 计算起重机吊臂尖端坐标
  getBoomTip(crane) {
    const px = crane.pivotX !== undefined ? crane.pivotX : AC.CONFIG.CRANE_PIVOT_X;
    const py = crane.pivotY !== undefined ? crane.pivotY : AC.CONFIG.CRANE_PIVOT_Y;
    return {
      x: px + Math.cos(crane.boomAngle) * crane.boomLen,
      y: py + Math.sin(crane.boomAngle) * crane.boomLen,
    };
  }

  // 计算吊臂后端配重石位置
  getCounterweightPos(crane) {
    const px = crane.pivotX !== undefined ? crane.pivotX : AC.CONFIG.CRANE_PIVOT_X;
    const py = crane.pivotY !== undefined ? crane.pivotY : AC.CONFIG.CRANE_PIVOT_Y;
    const backLen = 90 + crane.counterweightOffset * 26;
    return {
      x: px - Math.cos(crane.boomAngle) * backLen,
      y: py - Math.sin(crane.boomAngle) * backLen,
    };
  }

  // 计算船只当前有效重量（受损/着火/破甲后会显著变轻）
  getShipEffectiveWeight(ship) {
    let w = ship.weight;
    const hpRatio = Math.max(0.25, ship.hp / ship.maxHp);
    if (ship.armorBroken) w *= 0.62;
    if (ship.burnTimer > 0) w *= 0.86;
    if (ship.ladderBroken) w *= 0.85;
    w *= 0.68 + 0.32 * hpRatio;
    return Math.max(0.45, w);
  }

  // 更新铁爪摆锤动力学（受吊臂尖端拖动与重力约束）
  updateClawPendulum(crane, dt) {
    const tip = this.getBoomTip(crane);
    const hasCargo = crane.hookedShips.length > 0;
    const totalMass = hasCargo
      ? crane.hookedShips.reduce((acc, s) => acc + this.getShipEffectiveWeight(s), 0)
      : 0.65;

    // 施加重力与轻微空气阻力
    const gx = 0;
    const gy = AC.CONFIG.GRAVITY * (crane.state === 'dropping' ? 1.15 : 1.0);
    crane.clawVx += gx * dt;
    crane.clawVy += gy * dt;

    // 轻微风浪扰动
    if (crane.state === 'idle') {
      crane.clawVx += Math.sin(this.time * 1.4) * 18 * dt;
    }

    // 阻尼（船体仍在水中时横向水阻极大，必须长按左键吊离水面才能顺畅甩击！）
    const waveY = this.getWaveHeight(crane.clawX);
    const shipInWater = hasCargo && crane.hookedShips.some((s) => (crane.clawY + (s.height || 34) * 0.55) >= waveY - 12);
    const inWater = crane.clawY >= waveY - 6 || shipInWater;
    crane.shipInWater = shipInWater;
    const dragX = shipInWater ? 0.78 : (inWater ? 0.90 : 0.986);
    const dragY = inWater ? 0.90 : 0.986;
    crane.clawVx *= Math.pow(dragX, dt * 60);
    crane.clawVy *= Math.pow(dragY, dt * 60);

    crane.clawX += crane.clawVx * dt;
    crane.clawY += crane.clawVy * dt;

    // 铁链长度约束
    const dx = crane.clawX - tip.x;
    const dy = crane.clawY - tip.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const nx = dx / dist;
    const ny = dy / dist;

    if (dist > crane.chainLen) {
      const pull = dist - crane.chainLen;
      crane.clawX -= nx * pull;
      crane.clawY -= ny * pull;

      // 沿链条方向的速度投影消去（产生摆动与甩击感！）
      const radialVel = crane.clawVx * nx + crane.clawVy * ny;
      if (radialVel > 0) {
        crane.clawVx -= radialVel * nx;
        crane.clawVy -= radialVel * ny;
      }

      // 稍微把吊臂尖端的横向动量传给铁爪（水中阻力大，吊离水面后甩击动量完全释放）
      const tipTransfer = hasCargo ? (shipInWater ? 0.22 : 0.72) : 0.25;
      crane.clawVx += (tip.x - crane.prevTipX) * tipTransfer / Math.max(0.016, dt) * dt * 0.45;
    }

    // 计算吊臂尖端速度与加速度（用于向上提船张力、急拉惯性张力与水平甩击）
    const safeDt = Math.max(0.016, dt);
    const tipVx = (tip.x - crane.prevTipX) / safeDt;
    const tipVy = (tip.y - crane.prevTipY) / safeDt;
    const rawAx = (tipVx - (crane.tipVx || 0)) / safeDt;
    const rawAy = (tipVy - (crane.tipVy || 0)) / safeDt;
    const rawAccel = Math.min(4500, Math.hypot(rawAx, rawAy));
    crane.tipAccel = (crane.tipAccel || 0) * 0.55 + rawAccel * 0.45;
    crane.tipVx = tipVx;
    crane.tipVy = tipVy;
    crane.tipUpSpeed = Math.max(0, -tipVy);

    if (hasCargo && Math.abs(tipVx) > 25) {
      const whipFactor = shipInWater ? 0.003 : 0.015;
      crane.clawVx += tipVx * whipFactor / Math.sqrt(totalMass);
    }

    // 防止穿入城墙或海底（双海模式下允许吊臂跨过中央城墙左右甩动！）
    if (crane.dualSea) {
      if (crane.clawX < 24) {
        crane.clawX = 24;
        crane.clawVx = Math.abs(crane.clawVx) * 0.35;
      }
    } else if (crane.clawX < AC.CONFIG.WALL_RIGHT_X + 18) {
      crane.clawX = AC.CONFIG.WALL_RIGHT_X + 18;
      crane.clawVx = Math.abs(crane.clawVx) * 0.35;
    }
    if (crane.clawX > AC.CONFIG.WORLD_W - 24) {
      crane.clawX = AC.CONFIG.WORLD_W - 24;
      crane.clawVx = -Math.abs(crane.clawVx) * 0.35;
    }
    if (crane.clawY > AC.CONFIG.SEA_FLOOR_Y) {
      crane.clawY = AC.CONFIG.SEA_FLOOR_Y;
      crane.clawVy = -Math.abs(crane.clawVy) * 0.2;
    }
    if (crane.clawY < 45) {
      crane.clawY = 45;
      crane.clawVy = Math.abs(crane.clawVy) * 0.2;
    }

    crane.prevTipX = tip.x;
    crane.prevTipY = tip.y;

    // 计算铁爪朝向（顺着铁链方向）
    crane.clawAngle = Math.atan2(crane.clawX - tip.x, crane.clawY - tip.y) * -1;
  }

  // 更新单艘船的浮力、航行、抛掷飞行与水花判定
  updateShipBody(ship, dt, callbacks) {
    if (ship.sinking) {
      ship.sinkTimer += dt;
      ship.y += (52 + ship.sinkTimer * 65) * dt;
      ship.angle += ship.sinkRotDir * 0.75 * dt;
      ship.alpha = Math.max(0, 1 - ship.sinkTimer / 1.5);
      return;
    }

    if (ship.hooked) {
      // 由起重机驱动位置，略微保留船体摆角
      ship.wasAirborne = ship.y < this.getWaveHeight(ship.x) - ship.height * 0.85;
      return;
    }

    const waveY = this.getWaveHeight(ship.x);
    const waveSlope = this.getWaveSlope(ship.x);
    const targetFloatY = waveY - ship.height * 0.14;
    const submerge = (ship.y + ship.height * 0.28) - waveY;

    if (ship.thrown) {
      // 空中抛射 / 保龄球甩击 / 弹簧弹射状态
      ship.vy += AC.CONFIG.GRAVITY * dt;
      ship.vx *= Math.pow(AC.CONFIG.AIR_DRAG, dt * 60);
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
      ship.angle += ship.angVel * dt;

      if (ship.y < ship.peakY) ship.peakY = ship.y;

      // 落地入海撞击判定！
      if (ship.y >= targetFloatY && ship.vy > 40) {
        const impactSpeed = Math.hypot(ship.vx * 0.55, ship.vy);
        const dropHeight = Math.max(0, targetFloatY - ship.peakY);
        this.addRipple(ship.x, Math.min(34, impactSpeed * 0.045));
        if (callbacks && callbacks.onWaterImpact) {
          callbacks.onWaterImpact(ship, impactSpeed, dropHeight);
        }
        ship.thrown = false;
        ship.vy *= -0.18;
        ship.vx *= 0.58;
        ship.angVel *= 0.2;
        ship.peakY = targetFloatY;
        // 双海模式下按实际落水侧更新航向，防止把右边船甩到左边后被瞬移回右边
        if (ship.dualSea) {
          ship.dir = ship.x < AC.CONFIG.DUAL_CRANE_PIVOT_X ? 1 : -1;
          if (ship.isSapper) {
            ship.preferredRange = ship.dir === -1 ? (920 + Math.random() * 210) : (150 + Math.random() * 210);
          }
        }
      }
    } else if (submerge > -6) {
      // 在海面上受到浮力与海浪摇晃
      const depth = targetFloatY - ship.y;
      ship.vy += depth * AC.CONFIG.BUOYANCY_STIFFNESS * dt;
      ship.vy *= Math.pow(AC.CONFIG.WATER_DRAG_Y, dt * 60);
      ship.y += ship.vy * dt;

      // 目标摇晃角
      const targetAngle = Math.atan(waveSlope) * 1.15;
      ship.angle += (targetAngle - ship.angle) * Math.min(1, dt * 7.5);
      ship.angVel = 0;

      // 正常航行逻辑（支持左海 dir=+1 与右海 dir=-1）
      const dir = ship.dir || -1; // -1: 从右向左, +1: 从左向右
      const stopX = ship.dualSea
        ? (dir === -1 ? AC.CONFIG.DUAL_WALL_RIGHT_X + ship.width * 0.5 + 12 : AC.CONFIG.DUAL_WALL_LEFT_X - ship.width * 0.5 - 12)
        : (AC.CONFIG.WALL_RIGHT_X + ship.width * 0.5 + 14);

      if (ship.isSapper) {
        const shouldMove = dir === -1 ? ship.x > ship.preferredRange : ship.x < ship.preferredRange;
        if (shouldMove) {
          ship.vx += (dir * ship.speed - ship.vx) * Math.min(1, dt * 2.8);
        } else {
          ship.vx *= Math.pow(AC.CONFIG.WATER_DRAG_X, dt * 60);
        }
      } else {
        const notAtWall = dir === -1 ? ship.x > stopX : ship.x < stopX;
        if (notAtWall) {
          ship.vx += (dir * ship.speed - ship.vx) * Math.min(1, dt * 2.6);
          ship.atWall = false;
        } else {
          ship.x = stopX;
          ship.vx = 0;
          ship.atWall = true;
        }
      }

      ship.x += ship.vx * dt;
      ship.peakY = ship.y;
    } else {
      // 刚被松开的自由落体
      ship.vy += AC.CONFIG.GRAVITY * dt;
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
      ship.angle += ship.angVel * dt;
      if (ship.y < ship.peakY) ship.peakY = ship.y;
    }

    // 边界控制
    if (ship.dualSea) {
      // 抛出画面左侧或右侧外海都算击退！
      if (ship.x < -140 || ship.x > AC.CONFIG.WORLD_W + 140) {
        if (ship.thrown && callbacks && callbacks.onEjectOutOfSea) {
          callbacks.onEjectOutOfSea(ship);
        }
      }
      // 未被抛高时按船体实际所处海面侧做中央城墙碰撞，并同步航向（绝不跨墙瞬移）
      if (!ship.thrown) {
        const hw = ship.width * 0.48;
        const midX = AC.CONFIG.DUAL_CRANE_PIVOT_X;
        if (ship.x < midX) {
          ship.dir = 1;
          if (ship.x > AC.CONFIG.DUAL_WALL_LEFT_X - hw) {
            ship.x = AC.CONFIG.DUAL_WALL_LEFT_X - hw;
            ship.vx = Math.min(0, ship.vx);
          }
        } else {
          ship.dir = -1;
          if (ship.x < AC.CONFIG.DUAL_WALL_RIGHT_X + hw) {
            ship.x = AC.CONFIG.DUAL_WALL_RIGHT_X + hw;
            ship.vx = Math.max(0, ship.vx);
          }
        }
      }
    } else {
      const minX = AC.CONFIG.WALL_RIGHT_X + ship.width * 0.48;
      if (ship.x < minX) {
        ship.x = minX;
        if (ship.thrown && ship.vx < -90) {
          ship.vx = Math.abs(ship.vx) * 0.45;
        } else {
          ship.vx = Math.max(0, ship.vx);
        }
      }
      if (ship.x > AC.CONFIG.WORLD_W + 140) {
        if (ship.thrown && callbacks && callbacks.onEjectOutOfSea) {
          callbacks.onEjectOutOfSea(ship);
        } else {
          ship.x = AC.CONFIG.WORLD_W + 120;
        }
      }
    }
  }

  // 刚体碰撞冲量（实现保龄球甩击连锁翻船！）
  resolveShipCollisions(ships, onCollision) {
    for (let i = 0; i < ships.length; i++) {
      const a = ships[i];
      if (a.sinking || a.dead) continue;
      for (let j = i + 1; j < ships.length; j++) {
        const b = ships[j];
        if (b.sinking || b.dead) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDistX = (a.width + b.width) * 0.44;
        const minDistY = (a.height + b.height) * 0.72;

        if (Math.abs(dx) < minDistX && Math.abs(dy) < minDistY) {
          const overlapX = minDistX - Math.abs(dx);
          const sign = dx >= 0 ? 1 : -1;

          const wa = a.hooked ? 2.5 : a.weight;
          const wb = b.hooked ? 2.5 : b.weight;
          const totalW = wa + wb;

          // 分离船体
          if (!a.hooked) a.x -= sign * overlapX * (wb / totalW) * 0.75;
          if (!b.hooked) b.x += sign * overlapX * (wa / totalW) * 0.75;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const relSpeed = Math.hypot(rvx, rvy);

          // 防止普通航行贴船反复触发高伤；若勾住的船仍浸在水中（未长按吊起），不可白嫖保龄球高伤，一律按水面顶撞飙张力处理
          const eitherKinetic = a.thrown || b.thrown || a.hooked || b.hooked;
          const isHookedBlock = (a.hooked !== b.hooked) && !a.thrown && !b.thrown;
          const hookedShipRef = a.hooked ? a : (b.hooked ? b : null);
          const hookedInWater = Boolean(hookedShipRef && !hookedShipRef.wasAirborne);
          if (eitherKinetic && (relSpeed > 135 || (isHookedBlock && relSpeed > 18))) {
            const pairKey = a.id < b.id ? `${a.id}_${b.id}` : `${b.id}_${a.id}`;
            if (!a.hitCooldowns) a.hitCooldowns = {};
            const now = this.time;
            const treatAsRam = isHookedBlock && (hookedInWater || relSpeed <= 155);
            const cd = treatAsRam ? 0.50 : 0.28;
            if (!a.hitCooldowns[pairKey] || now - a.hitCooldowns[pairKey] > cd) {
              a.hitCooldowns[pairKey] = now;

              if (treatAsRam) {
                // 水面拖船撞击或迎面撞角顶击被吊着的船：不给白嫖保龄高伤，反而飙张力并损伤被吊船
                if (onCollision) {
                  onCollision(a, b, relSpeed, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, true);
                }
                continue;
              }

              const impulse = Math.min(980, relSpeed * Math.min(wa, wb) * (a.overcharged || b.overcharged ? 1.55 : 1.2));
              // 多米诺保龄球：高速或过载的抛射船穿透感更强，只损失少量速度
              const aPierce = a.thrown && (a.overcharged || Math.abs(a.vx) > 360) && a.weight <= b.weight + 0.5;
              if (!a.hooked) {
                a.vx -= sign * (impulse / wa) * (aPierce ? 0.14 : 0.36);
                a.vy -= aPierce ? 65 : 115 * Math.min(1, impulse / 360);
              }
              if (!b.hooked) {
                b.vx += sign * (impulse / wb) * (a.overcharged ? 0.92 : 0.72);
                b.vy -= 185 * Math.min(1.2, impulse / 320);
                b.angVel += sign * 3.1;
                if (impulse > 190 && !b.thrown) {
                  b.thrown = true;
                  b.peakY = b.y;
                }
              }

              if (onCollision) {
                onCollision(a, b, relSpeed, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, false);
              }
            }
          } else if (!eitherKinetic) {
            // 温和推开，避免重叠
            if (!a.hooked && !b.hooked) {
              a.vx -= sign * 12;
              b.vx += sign * 12;
            }
          }
        }
      }
    }
  }
}

AC.PhysicsWorld = PhysicsWorld;

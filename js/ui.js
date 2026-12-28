// HUD 与工坊升级界面控制（含资源价格校验、免费打捞保底、尤里卡与即时修墙）
window.AC = window.AC || {};

class GameUI {
  constructor() {
    this.el = {
      wood: document.getElementById('res-wood'),
      iron: document.getElementById('res-iron'),
      ingenuity: document.getElementById('res-ingenuity'),
      score: document.getElementById('res-score'),
      wallBar: document.getElementById('wall-hp-fill'),
      wallText: document.getElementById('wall-hp-text'),
      waveLabel: document.getElementById('wave-label'),
      tensionFill: document.getElementById('tension-fill'),
      tensionText: document.getElementById('tension-text'),
      sweetHint: document.getElementById('sweet-hint'),
      tensionWrap: document.getElementById('tension-wrap'),
      btnEureka: document.getElementById('btn-eureka'),
      eurekaSub: document.getElementById('eureka-sub'),
      btnRepair: document.getElementById('btn-repair'),
      btnTurret0: document.getElementById('btn-turret-0'),
      turret0Sub: document.getElementById('turret-0-sub'),
      btnTurret1: document.getElementById('btn-turret-1'),
      turret1Sub: document.getElementById('turret-1-sub'),
      btnMirror: document.getElementById('btn-mirror'),
      mirrorSub: document.getElementById('mirror-sub'),
      btnSpring: document.getElementById('btn-spring'),
      springSub: document.getElementById('spring-sub'),
      btnOil: document.getElementById('btn-oil'),
      oilSub: document.getElementById('oil-sub'),
      btnRain: document.getElementById('btn-rain'),
      rainSub: document.getElementById('rain-sub'),
      btnRelease: document.getElementById('btn-release'),
      btnMute: document.getElementById('btn-mute'),
      btnSalvage: document.getElementById('btn-salvage'),
      btnSkipCatchup: document.getElementById('btn-skip-catchup'),
      workshopTitle: document.getElementById('workshop-title'),
      workshopRes: document.getElementById('workshop-res'),
      btnContinue: document.getElementById('btn-continue'),
      btnManualSave: document.getElementById('btn-manual-save'),
      toast: document.getElementById('toast'),
      titleOverlay: document.getElementById('overlay-title'),
      upgradeOverlay: document.getElementById('overlay-upgrade'),
      upgradeCards: document.getElementById('upgrade-cards'),
      citadelOverlay: document.getElementById('overlay-citadel'),
      citadelCanvas: document.getElementById('citadel-canvas'),
      citadelRes: document.getElementById('citadel-res'),
      inspIcon: document.getElementById('insp-icon'),
      inspName: document.getElementById('insp-name'),
      inspPips: document.getElementById('insp-pips'),
      inspDesc: document.getElementById('insp-desc'),
      inspCost: document.getElementById('insp-cost'),
      btnInspUpgrade: document.getElementById('btn-insp-upgrade'),
      btnCitadelClose: document.getElementById('btn-citadel-close'),
      btnCitadelRepair: document.getElementById('btn-citadel-repair'),
      pauseOverlay: document.getElementById('overlay-pause'),
      guestbookOverlay: document.getElementById('overlay-guestbook'),
      guestbookList: document.getElementById('guestbook-list'),
      guestbookForm: document.getElementById('guestbook-form'),
      guestbookLockTip: document.getElementById('guestbook-lock-tip'),
      gbName: document.getElementById('gb-name'),
      gbMsg: document.getElementById('gb-msg'),
      btnGbSubmit: document.getElementById('btn-gb-submit'),
      btnGbGithub: document.getElementById('btn-gb-github'),
      btnGbClose: document.getElementById('btn-gb-close'),
      btnOpenGbTitle: document.getElementById('btn-open-gb-title'),
      btnOpenGbEnd: document.getElementById('btn-open-gb-end'),
      endOverlay: document.getElementById('overlay-end'),
      endTitle: document.getElementById('end-title'),
      endSubtitle: document.getElementById('end-subtitle'),
      endStats: document.getElementById('end-stats'),
    };
    this.toastTimer = null;
  }

  bindGame(game) {
    this.game = game;

    document.getElementById('btn-start').addEventListener('click', () => game.startNewGame());
    if (this.el.btnContinue) {
      this.el.btnContinue.addEventListener('click', () => game.loadSavedGame());
    }
    if (this.el.btnManualSave) {
      this.el.btnManualSave.addEventListener('click', () => game.saveGame(false));
    }
    if (this.el.btnSkipCatchup) {
      this.el.btnSkipCatchup.addEventListener('click', () => game.skipCatchupAndStart());
    }
    if (this.el.btnCitadelClose) {
      this.el.btnCitadelClose.addEventListener('click', () => game.closeCitadel());
    }
    if (this.el.btnInspUpgrade) {
      this.el.btnInspUpgrade.addEventListener('click', () => {
        if (!this.citadelView) return;
        const id = this.citadelView.selectedId;
        const beforeLv = game.getCityLv(id);
        game.upgradeCityModule(id);
        if (game.getCityLv(id) > beforeLv) {
          this.citadelView.spawnUpgradeBurst(id);
        }
      });
    }
    if (this.el.btnCitadelRepair) {
      this.el.btnCitadelRepair.addEventListener('click', () => {
        AC.sound.unlock();
        const prevMode = game.mode;
        game.mode = 'playing';
        game.repairWallInstant();
        game.mode = prevMode;
        this.showCitadelModal(game);
        this.updateHUD(game);
      });
    }
    document.getElementById('btn-restart').addEventListener('click', () => game.startNewGame());
    document.getElementById('btn-resume').addEventListener('click', () => game.togglePause());
    document.getElementById('btn-pause').addEventListener('click', () => game.togglePause());
    const btnMobCitadel = document.getElementById('btn-mob-citadel');
    if (btnMobCitadel) {
      btnMobCitadel.addEventListener('click', () => {
        AC.sound.unlock();
        if (game.mode === 'playing') game.openCitadel();
      });
    }
    const btnPauseRestart = document.getElementById('btn-pause-restart');
    if (btnPauseRestart) btnPauseRestart.addEventListener('click', () => game.startNewGame());
    document.querySelectorAll('.btn-to-menu').forEach((btn) => {
      btn.addEventListener('click', () => game.returnToTitle());
    });

    this.el.btnEureka.addEventListener('click', () => {
      AC.sound.unlock();
      game.triggerEureka();
    });
    this.el.btnRepair.addEventListener('click', () => {
      AC.sound.unlock();
      game.repairWallInstant();
    });
    this.el.btnTurret0.addEventListener('click', () => {
      AC.sound.unlock();
      game.manageTurret(0);
    });
    this.el.btnTurret1.addEventListener('click', () => {
      AC.sound.unlock();
      game.manageTurret(1);
    });
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        game.setDifficulty(btn.dataset.diff);
      });
    });

    // 换皮肤按钮（支持 4 套画风，标题页 + 暂停菜单联动，并记住本地选择）
    const applySkinUI = (skinId) => {
      game.setSkin(skinId);
      document.querySelectorAll('.skin-btn').forEach((b) => {
        b.classList.toggle('selected', b.dataset.skin === game.skin);
      });
    };
    try {
      const savedSkin = localStorage.getItem('ac_skin');
      if (savedSkin) applySkinUI(savedSkin);
    } catch (_) {}
    document.querySelectorAll('.skin-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        AC.sound.unlock();
        applySkinUI(btn.dataset.skin);
        AC.sound.playSweetSpot();
      });
    });

    // 通关荣誉留言板按钮与提交（仅通关后解锁入口）
    document.querySelectorAll('.btn-open-guestbook').forEach((btn) => {
      btn.addEventListener('click', () => {
        let cleared = false;
        try { cleared = localStorage.getItem('ac_cleared_v1') === '1'; } catch (_) {}
        this.openGuestbook(game, cleared || game.mode === 'victory');
      });
    });
    if (this.el.btnGbClose) {
      this.el.btnGbClose.addEventListener('click', () => {
        if (this.el.guestbookOverlay) this.el.guestbookOverlay.classList.add('hidden');
      });
    }
    if (this.el.btnGbSubmit) {
      this.el.btnGbSubmit.addEventListener('click', () => {
        const name = this.el.gbName ? this.el.gbName.value : '';
        const msg = this.el.gbMsg ? this.el.gbMsg.value : '';
        if (!msg.trim()) {
          this.showToast('请先写一句通关感言！', 1.8);
          return;
        }
        const meta = { mode: game.getDiff().name, score: game.score };
        AC.Guestbook.addLocalEntry(name, msg, meta);
        if (this.el.gbMsg) this.el.gbMsg.value = '';
        AC.sound.playUpgrade();
        this.showToast('🏆 已刻入叙拉古荣誉石碑！', 2.4);
        this._refreshGuestbookList();
      });
    }
    if (this.el.btnGbGithub) {
      this.el.btnGbGithub.addEventListener('click', () => {
        const name = this.el.gbName ? this.el.gbName.value : '叙拉古守卫';
        const msg = (this.el.gbMsg && this.el.gbMsg.value.trim()) || '成功击退罗马舰队，守卫叙拉古！';
        const text = AC.Guestbook.formatShareText(name, msg, { mode: game.getDiff().name, score: game.score });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        this.showToast('已复制战绩格式，正在打开 GitHub 全服留言板…', 2.8);
        window.open(AC.Guestbook.ISSUE_URL, '_blank', 'noopener');
      });
    }
    const hellToggle = document.getElementById('toggle-hell');
    if (hellToggle) {
      hellToggle.addEventListener('change', () => {
        game.setHellMode(hellToggle.checked);
        const box = document.getElementById('hell-box');
        if (box) box.classList.toggle('active', hellToggle.checked);
      });
    }

    // 彩蛋选关器：连续点击主菜单“阿基米德之爪”标题 10 次触发
    const titleEl = document.getElementById('game-title');
    const selectorWrap = document.getElementById('wave-selector');
    const selectorGrid = document.getElementById('wave-selector-grid');
    if (titleEl && selectorWrap && selectorGrid) {
      let titleClicks = 0;
      let unlocked = false;
      titleEl.style.cursor = 'pointer';

      // 生成 1~12 波选关按钮
      for (let w = 1; w <= AC.CONFIG.MAX_WAVES; w++) {
        const wDef = AC.WAVES[w - 1];
        const b = document.createElement('button');
        b.className = `wave-pick-btn${w === 1 ? ' selected' : ''}`;
        b.dataset.wave = String(w);
        b.title = wDef ? `第 ${w} 波 · ${wDef.title}` : `第 ${w} 波`;
        b.textContent = `第${w}波`;
        b.addEventListener('click', () => {
          selectorGrid.querySelectorAll('.wave-pick-btn').forEach((x) => x.classList.remove('selected'));
          b.classList.add('selected');
          game.setStartWave(w);
          AC.sound.unlock();
          AC.sound.playSweetSpot();
        });
        selectorGrid.appendChild(b);
      }

      titleEl.addEventListener('click', () => {
        if (unlocked) return;
        titleClicks++;
        if (titleClicks >= 10) {
          unlocked = true;
          selectorWrap.classList.remove('hidden');
          AC.sound.unlock();
          AC.sound.playEureka();
          this.showToast('🔑 隐藏选关器已解锁！可自由选择起始波次（1~12波）', 3.5);
        } else if (titleClicks >= 7) {
          this.showToast(`再点 ${10 - titleClicks} 次解锁神秘工坊选关器…`, 1.2);
        }
      });
    }
    if (this.el.btnRelease) {
      this.el.btnRelease.addEventListener('click', () => {
        AC.sound.unlock();
        game.releaseOrExecute();
      });
    }
    this.el.btnMirror.addEventListener('click', () => {
      AC.sound.unlock();
      game.triggerMirrorBeam();
    });
    this.el.btnSpring.addEventListener('click', () => {
      AC.sound.unlock();
      game.triggerTorsionSpring();
    });
    if (this.el.btnOil) {
      this.el.btnOil.addEventListener('click', () => {
        AC.sound.unlock();
        game.triggerOilSlick();
      });
    }
    if (this.el.btnRain) {
      this.el.btnRain.addEventListener('click', () => {
        AC.sound.unlock();
        game.triggerArrowRain();
      });
    }
    this.el.btnSalvage.addEventListener('click', () => {
      AC.sound.unlock();
      game.applyFreeSalvage();
    });
    this.el.btnMute.addEventListener('click', () => {
      const muted = AC.sound.toggleMute();
      this.el.btnMute.textContent = muted ? '🔇' : '🔊';
    });
    this.refreshSaveButton(game);
    this.refreshGuestbookUnlock();
  }

  refreshGuestbookUnlock() {
    if (!this.el.btnOpenGbTitle) return;
    let cleared = false;
    try { cleared = localStorage.getItem('ac_cleared_v1') === '1'; } catch (_) {}
    this.el.btnOpenGbTitle.classList.toggle('hidden', !cleared);
  }

  refreshSaveButton(game) {
    if (!this.el.btnContinue) return;
    const info = game.getSaveInfo ? game.getSaveInfo() : null;
    if (!info) {
      this.el.btnContinue.classList.add('hidden');
      return;
    }
    const diffDef = AC.CONFIG.DIFFICULTY[info.difficulty] || AC.CONFIG.DIFFICULTY.normal;
    const label = `${diffDef.name}${info.hellMode ? '·🔥地狱' : ''}`;
    this.el.btnContinue.textContent = `📂 继续存档（第${info.wave}波 · ${label}）`;
    this.el.btnContinue.classList.remove('hidden');
  }

  hideAllOverlays() {
    this.el.titleOverlay.classList.add('hidden');
    this.el.upgradeOverlay.classList.add('hidden');
    if (this.el.citadelOverlay) this.el.citadelOverlay.classList.add('hidden');
    this.el.pauseOverlay.classList.add('hidden');
    this.el.endOverlay.classList.add('hidden');
  }

  hideCitadelModal() {
    if (this.citadelView) this.citadelView.close();
    if (this.el.citadelOverlay) this.el.citadelOverlay.classList.add('hidden');
  }

  _renderCitadelInspector(game, modId) {
    const m = AC.CONFIG.CITY_MODULES.find((x) => x.id === modId) || AC.CONFIG.CITY_MODULES[0];
    if (!m) return;
    const lv = game.getCityLv(m.id);
    const isMax = lv >= m.maxLevel;
    const cost = isMax ? null : game.getCityModuleCost(m, lv);
    const affordable = !isMax && game.canAfford(cost);

    if (this.el.inspIcon) this.el.inspIcon.textContent = m.icon;
    if (this.el.inspName) this.el.inspName.textContent = m.name;
    if (this.el.inspPips) {
      const pips = Array.from({ length: m.maxLevel }, (_, idx) => `<span class="pip ${idx < lv ? 'on' : ''}"></span>`).join('');
      this.el.inspPips.innerHTML = `${pips} <em>Lv.${lv}/${m.maxLevel}</em>`;
    }
    if (this.el.inspDesc) this.el.inspDesc.textContent = m.desc(lv);
    if (this.el.inspCost) {
      this.el.inspCost.className = `card-cost ${isMax || affordable ? 'ok' : 'short'}`;
      this.el.inspCost.textContent = isMax ? '已达最高等级' : `${this._formatCost(cost)}${affordable ? '' : '（资源不足）'}`;
    }
    if (this.el.btnInspUpgrade) {
      this.el.btnInspUpgrade.disabled = isMax || !affordable;
      this.el.btnInspUpgrade.textContent = isMax ? '已满级' : '扩建升级';
    }
  }

  showCitadelModal(game) {
    if (!this.el.citadelOverlay) return;
    this.el.citadelOverlay.classList.remove('hidden');
    if (this.el.citadelRes) {
      this.el.citadelRes.innerHTML = `
        <span>🪵 ${game.resources.wood} 木</span>
        <span>⛓️ ${game.resources.iron} 铁</span>
        <span>💡 ${game.resources.ingenuity} 灵感</span>
        <span>🏰 城墙 ${Math.ceil(game.wallHp)}/${game.wallMaxHp}</span>
      `;
    }
    if (this.el.btnCitadelRepair) {
      this.el.btnCitadelRepair.disabled = game.resources.wood < 20 || game.wallHp >= game.wallMaxHp;
    }

    if (!this.citadelView && this.el.citadelCanvas && AC.CitadelView) {
      this.citadelView = new AC.CitadelView(this.el.citadelCanvas, game);
    }
    if (this.citadelView) {
      if (!this.citadelView.active) {
        this.citadelView.open((id) => this._renderCitadelInspector(game, id));
      } else {
        this._renderCitadelInspector(game, this.citadelView.selectedId);
      }
    }
  }

  showPause(visible) {
    this.el.pauseOverlay.classList.toggle('hidden', !visible);
  }

  showTitle() {
    this.hideAllOverlays();
    this.el.titleOverlay.classList.remove('hidden');
    if (this.game) this.refreshSaveButton(this.game);
    this.refreshGuestbookUnlock();
  }

  updateWaveBanner(text) {
    this.el.waveLabel.textContent = text;
  }

  showToast(msg, seconds = 2.8) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('show');
    }, seconds * 1000);
  }

  _formatCost(costObj) {
    if (!costObj) return '免费';
    const labels = { wood: '🪵', iron: '⛓️', ingenuity: '💡' };
    const names = { wood: '木', iron: '铁', ingenuity: '灵感' };
    return Object.entries(costObj).map(([k, v]) => `${labels[k] || ''} ${v}${names[k] || k}`).join(' + ');
  }

  updateHUD(game) {
    this.el.wood.textContent = game.resources.wood;
    this.el.iron.textContent = game.resources.iron;
    this.el.ingenuity.textContent = game.resources.ingenuity;
    this.el.score.textContent = game.score;

    const wallRatio = Math.max(0, Math.min(1, game.wallHp / game.wallMaxHp));
    this.el.wallBar.style.width = `${(wallRatio * 100).toFixed(1)}%`;
    this.el.wallBar.style.background = wallRatio > 0.5
      ? 'linear-gradient(90deg, #58a64e, #9ad65d)'
      : wallRatio > 0.25
        ? 'linear-gradient(90deg, #d4892a, #f2c44d)'
        : 'linear-gradient(90deg, #a62b22, #e85d4a)';
    this.el.wallText.textContent = `${Math.ceil(game.wallHp)} / ${game.wallMaxHp}`;

    // 张力条（现已移至抓钩旁弧形显示，DOM 条若存在则同步）
    if (this.el.tensionFill && this.el.tensionWrap && this.el.tensionText) {
      const maxT = game.getMaxTension();
      const tRatio = Math.max(0, Math.min(1, game.tension / maxT));
      this.el.tensionFill.style.width = `${(tRatio * 100).toFixed(1)}%`;
      this.el.tensionWrap.classList.toggle('danger', tRatio >= AC.CONFIG.DANGER_LEVEL && game.eurekaTimer <= 0);
      this.el.tensionWrap.classList.toggle('sweet', (tRatio >= AC.CONFIG.SWEET_LOW && tRatio <= AC.CONFIG.SWEET_HIGH && game.crane.hookedShips.length > 0) || game.sweetCharge >= 2);
      this.el.tensionText.textContent = game.eurekaTimer > 0
        ? `无限张力 ${game.eurekaTimer.toFixed(1)}s`
        : game.crane.reloadTimer > 0
          ? `重装中 ${game.crane.reloadTimer.toFixed(1)}s`
          : `张力 ${Math.round(game.tension)} / ${Math.round(maxT)}`;
      if (this.el.sweetHint) {
        this.el.sweetHint.textContent = game.sweetCharge >= 2
          ? '⚡ 过载重甩就绪!'
          : game.sweetCharge === 1
            ? '蓄力 1/2 再点一次!'
            : '金色甜区连按2次过载';
      }
    }

    // 尤里卡按钮
    const eurekaReady = game.eureka >= 100 && game.eurekaTimer <= 0;
    this.el.btnEureka.disabled = !eurekaReady;
    this.el.btnEureka.classList.toggle('ready', eurekaReady);
    this.el.btnEureka.classList.toggle('active-mode', game.eurekaTimer > 0);
    this.el.eurekaSub.textContent = game.eurekaTimer > 0
      ? `狂暴 ${game.eurekaTimer.toFixed(1)}s`
      : eurekaReady ? '按 F 释放!' : `${Math.round(game.eureka)}%`;

    // 修墙按钮
    this.el.btnRepair.disabled = game.resources.wood < 20 || game.wallHp >= game.wallMaxHp;

    // 炮塔按钮状态
    if (game.turrets && game.turrets.length >= 2) {
      [
        { t: game.turrets[0], btn: this.el.btnTurret0, sub: this.el.turret0Sub },
        { t: game.turrets[1], btn: this.el.btnTurret1, sub: this.el.turret1Sub },
      ].forEach(({ t, btn, sub }) => {
        btn.classList.toggle('turret-damaged', t.destroyed || (t.built && t.hp < t.maxHp * 0.4));
        const c = game.getTurretBuildCost ? game.getTurretBuildCost(t) : t.buildCost;
        if (!t.built) {
          sub.textContent = `${c.wood}木${c.iron}铁 造`;
        } else if (t.destroyed) {
          sub.textContent = `被毁 ${c.wood}木${c.iron}铁`;
        } else if (t.hp < t.maxHp) {
          sub.textContent = `${Math.ceil(t.hp)}/${t.maxHp} 修`;
        } else if (t.level < 3) {
          sub.textContent = `Lv.${t.level} 升`;
        } else {
          sub.textContent = `Lv.3 满级`;
        }
      });
    }

    // 铜镜技能按钮
    const mirrorLv = game.upgrades.bronze_mirror || 0;
    this.el.btnMirror.disabled = mirrorLv <= 0 || game.mirrorCooldown > 0;
    this.el.btnMirror.querySelector('.skill-sub').textContent = mirrorLv <= 0
      ? '未安装'
      : game.mirrorCooldown > 0 ? `${game.mirrorCooldown.toFixed(1)}s` : `Lv.${mirrorLv} 就绪`;

    // 扭力弹簧技能按钮
    const springLv = game.upgrades.torsion_spring || 0;
    this.el.btnSpring.disabled = springLv <= 0 || game.springCooldown > 0;
    this.el.btnSpring.querySelector('.skill-sub').textContent = springLv <= 0
      ? '未安装'
      : game.springCooldown > 0 ? `${game.springCooldown.toFixed(1)}s` : `Lv.${springLv} 就绪`;

    // 倾倒火油按钮 (G)
    if (this.el.btnOil && this.el.oilSub) {
      const cost = game.getTacticalSkillCost('oil_slick');
      const can = game.oilCooldown <= 0 && game.canAfford(cost);
      this.el.btnOil.disabled = !can;
      this.el.oilSub.textContent = game.oilCooldown > 0
        ? `${game.oilCooldown.toFixed(1)}s`
        : `${cost.wood}木${cost.ingenuity}灵`;
    }

    // 漫天箭雨按钮 (V)
    if (this.el.btnRain && this.el.rainSub) {
      const cost = game.getTacticalSkillCost('arrow_rain');
      const can = game.rainCooldown <= 0 && game.canAfford(cost);
      this.el.btnRain.disabled = !can;
      this.el.rainSub.textContent = game.rainCooldown > 0
        ? `${game.rainCooldown.toFixed(1)}s`
        : `${cost.wood}木${cost.iron}铁`;
    }

    // 松爪/处决按钮状态
    if (this.el.btnRelease) {
      const hasShip = game.crane.hookedShips.length > 0;
      this.el.btnRelease.classList.toggle('active', hasShip);
      const nameEl = this.el.btnRelease.querySelector('.skill-name');
      if (nameEl) {
        nameEl.textContent = game.sweetCharge >= 2
          ? '过载重甩!'
          : hasShip ? '处决 / 甩出' : '收回铁爪';
      }
    }
  }

  showUpgradeModal(game) {
    this.el.upgradeOverlay.classList.remove('hidden');
    const isCatchup = (game.pendingCatchupUpgrades || 0) > 0;
    if (this.el.workshopTitle) {
      this.el.workshopTitle.textContent = isCatchup
        ? `🔑 选关补选强化 · 剩余 ${game.pendingCatchupUpgrades} 次`
        : '阿基米德工坊 · 消耗资源锻造黑科技';
    }
    if (this.el.btnSkipCatchup) {
      this.el.btnSkipCatchup.classList.toggle('hidden', !isCatchup);
    }
    this.el.workshopRes.innerHTML = `
      <span>当前库存：</span>
      <span>🪵 ${game.resources.wood} 木</span>
      <span>⛓️ ${game.resources.iron} 铁</span>
      <span>💡 ${game.resources.ingenuity} 灵感</span>
    `;
    this.el.upgradeCards.innerHTML = '';

    const choices = game.getUpgradeChoices();
    for (const u of choices) {
      const lv = game.upgrades[u.id] || 0;
      const cost = game.getUpgradeCost ? game.getUpgradeCost(u, lv) : (u.cost ? u.cost(lv) : null);
      const affordable = game.canAfford(cost);
      const card = document.createElement('button');
      card.className = `upgrade-card ${affordable ? '' : 'cannot-afford'}`;
      card.innerHTML = `
        <div class="card-cat">${u.category} · ${u.id === 'wall_repair' ? '即时' : `Lv.${lv} → ${lv + 1}`}</div>
        <div class="card-icon">${u.icon}</div>
        <div class="card-name">${u.name}</div>
        <div class="card-desc">${u.desc(lv)}</div>
        <div class="card-cost ${affordable ? 'ok' : 'short'}">${this._formatCost(cost)}${affordable ? '' : '（不足）'}</div>
      `;
      card.addEventListener('click', () => {
        if (affordable) game.applyUpgrade(u.id);
        else this.showToast('当前资源不足，可选择下方免费打捞残骸继续！', 2.2);
      });
      this.el.upgradeCards.appendChild(card);
    }
  }

  openGuestbook(game, canPost = false) {
    if (!this.el.guestbookOverlay) return;
    this.el.guestbookOverlay.classList.remove('hidden');
    if (this.el.guestbookForm) this.el.guestbookForm.classList.toggle('hidden', !canPost);
    if (this.el.guestbookLockTip) this.el.guestbookLockTip.classList.toggle('hidden', canPost);
    this._refreshGuestbookList();
  }

  async _refreshGuestbookList() {
    if (!this.el.guestbookList || !AC.Guestbook) return;
    this.el.guestbookList.innerHTML = '<div class="gb-empty">正在读取叙拉古荣誉石碑…</div>';
    const entries = await AC.Guestbook.fetchAllEntries();
    if (!entries.length) {
      this.el.guestbookList.innerHTML = '<div class="gb-empty">尚无通关留言，成为第一位通关第 12 波并留名的守卫者吧！</div>';
      return;
    }
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    this.el.guestbookList.innerHTML = entries.map((e) => `
      <div class="gb-item ${e.source === 'github' ? 'gh' : ''}">
        <div class="gb-meta">
          <strong>${e.source === 'github' ? '🌐 ' : '🏛️ '}${esc(e.author)}</strong>
          <span>${e.mode ? `${esc(e.mode)} · ${e.score}分 · ` : ''}${esc(e.date)}</span>
        </div>
        <div class="gb-body">${esc(e.body).replace(/\n/g, '<br/>')}</div>
      </div>
    `).join('');
  }

  showEndModal(victory, game) {
    this.el.endOverlay.classList.remove('hidden');
    if (victory) this.refreshGuestbookUnlock();
    if (this.el.btnOpenGbEnd) {
      this.el.btnOpenGbEnd.classList.toggle('hidden', !victory);
    }
    this.el.endTitle.textContent = victory ? '叙拉古获胜！' : '城墙失守';
    this.el.endTitle.style.color = victory ? '#ffd86b' : '#ff7664';
    this.el.endSubtitle.textContent = victory
      ? '“给我一个支点，我就能撬起罗马舰队！”阿基米德的机械奇迹击退了整支罗马海军。'
      : '罗马军团登上了临海城墙。重整工坊，再试一次保卫叙拉古！';
    this.el.endStats.innerHTML = `
      <div><span>最终波次</span><strong>${game.wave} / ${AC.CONFIG.MAX_WAVES}</strong></div>
      <div><span>击沉战舰</span><strong>${game.sunkCount} 艘</strong></div>
      <div><span>最终得分</span><strong>${game.score}</strong></div>
      <div><span>灵感值</span><strong>${game.resources.ingenuity}</strong></div>
    `;
  }
}

AC.GameUI = GameUI;

// 移动端专属触控控制器：焦点跟随 + 双手拇指按钮
window.AC = window.AC || {};

AC.setupMobileControls = function (game, canvas) {
  const btnPrimary = document.getElementById('btn-mob-primary');
  const labelMain = document.getElementById('mob-primary-label');
  const labelSub = document.getElementById('mob-primary-sub');
  const btnRelease = document.getElementById('btn-release');

  let activeAimTouchId = null;

  // 禁止移动端双击缩放与默认滚动
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

  // 在海面上拖动手指：吊臂与铁爪实时跟随焦点（略微上移避免拇指遮挡）
  canvas.addEventListener('touchstart', (e) => {
    AC.sound.unlock();
    if (game.mode !== 'playing') return;
    e.preventDefault();
    const t = e.changedTouches[0];
    activeAimTouchId = t.identifier;
    const pt = game.renderer.screenToWorld(t.clientX, t.clientY);
    game.pointer.x = pt.x;
    game.pointer.y = Math.max(80, pt.y - 36);
    game.pointer.active = true;
    // 注意：轻点海面只移动焦点，不误触起吊/松手；起吊与抛爪交给右下大拇指按钮（超稳！）
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    if (game.mode !== 'playing') return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === activeAimTouchId || activeAimTouchId === null) {
        const pt = game.renderer.screenToWorld(t.clientX, t.clientY);
        game.pointer.x = pt.x;
        game.pointer.y = Math.max(80, pt.y - 36);
        game.pointer.active = true;
        break;
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeAimTouchId) {
        activeAimTouchId = null;
        break;
      }
    }
  }, { passive: false });

  // 右下角大圆主按钮：抛爪 / 按住起吊 / 甜区蓄力
  const startPrimary = (e) => {
    e.preventDefault();
    e.stopPropagation();
    AC.sound.unlock();
    if (game.mode !== 'playing') return;
    game.pointer.down = true;
    game.handlePrimaryPress();
  };
  const endPrimary = (e) => {
    e.preventDefault();
    e.stopPropagation();
    game.pointer.down = false;
  };

  btnPrimary.addEventListener('touchstart', startPrimary, { passive: false });
  btnPrimary.addEventListener('touchend', endPrimary, { passive: false });
  btnPrimary.addEventListener('touchcancel', endPrimary, { passive: false });
  btnPrimary.addEventListener('mousedown', startPrimary);
  window.addEventListener('mouseup', () => { game.pointer.down = false; });

  // 定期同步移动主按钮提示文字（不干扰原有 ui.updateHUD）
  setInterval(() => {
    if (!game) return;
    if (game.crane.reloadTimer > 0) {
      labelMain.textContent = '重装中';
      labelSub.textContent = `${game.crane.reloadTimer.toFixed(1)}s`;
    } else if (game.crane.state === 'hooked') {
      labelMain.textContent = game.sweetCharge >= 2 ? '过载!' : '按住起吊';
      labelSub.textContent = game.sweetCharge >= 2 ? '快点甩出!' : '甜区点按加速';
    } else if (game.crane.state === 'dropping') {
      labelMain.textContent = '下钩中';
      labelSub.textContent = '等待咬合';
    } else {
      labelMain.textContent = '抛爪';
      labelSub.textContent = '点击下钩';
    }
    btnRelease.classList.toggle('active', game.crane.hookedShips.length > 0);
  }, 100);
};

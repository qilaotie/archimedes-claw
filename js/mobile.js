// 移动端专属触控控制器：焦点跟随 + 一体化主按钮（按住起吊 / 向上滑入释放区甩出）
window.AC = window.AC || {};

AC.setupMobileControls = function (game, canvas) {
  const btnPrimary = document.getElementById('btn-mob-primary');
  const labelMain = document.getElementById('mob-primary-label');
  const labelSub = document.getElementById('mob-primary-sub');
  const releaseZone = document.getElementById('mob-release-zone');
  const joyWrap = document.getElementById('mob-joystick');
  const joyKnob = document.getElementById('mob-joy-knob');
  const joyToggle = document.getElementById('toggle-joystick');
  const joyBox = document.getElementById('joy-box');

  let useJoystick = false;
  let joyTouchId = null;
  let joyVecX = 0;
  let joyVecY = 0;
  const JOY_MAX_R = 40;

  let activeAimTouchId = null;
  let primaryTouchId = null;
  let primaryStartX = 0;
  let primaryStartY = 0;
  let isArmedRelease = false;
  const RELEASE_DRAG_PX = 46; // 向上拖动超过 46px 进入释放/处决区

  // 读取/同步左侧固定摇杆设置
  const applyJoystickMode = (enabled) => {
    useJoystick = Boolean(enabled);
    document.body.classList.toggle('joystick-on', useJoystick);
    if (joyWrap) joyWrap.classList.toggle('hidden', !useJoystick);
    if (joyBox) joyBox.classList.toggle('active', useJoystick);
    if (joyToggle) joyToggle.checked = useJoystick;
    try { localStorage.setItem('ac_mob_joystick', useJoystick ? '1' : '0'); } catch (_) {}
  };

  try {
    if (localStorage.getItem('ac_mob_joystick') === '1') applyJoystickMode(true);
  } catch (_) {}

  if (joyToggle) {
    joyToggle.addEventListener('change', () => applyJoystickMode(joyToggle.checked));
  }

  // 左侧固定摇杆区触控逻辑
  if (joyWrap) {
    const updateJoy = (clientX, clientY) => {
      const rect = joyWrap.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > JOY_MAX_R) {
        dx = (dx / d) * JOY_MAX_R;
        dy = (dy / d) * JOY_MAX_R;
      }
      joyVecX = dx / JOY_MAX_R;
      joyVecY = dy / JOY_MAX_R;
      if (joyKnob) joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    };

    joyWrap.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      AC.sound.unlock();
      const t = e.changedTouches[0];
      joyTouchId = t.identifier;
      updateJoy(t.clientX, t.clientY);
    }, { passive: false });

    joyWrap.addEventListener('touchmove', (e) => {
      if (joyTouchId === null) return;
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyTouchId) {
          updateJoy(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
          break;
        }
      }
    }, { passive: false });

    const endJoy = (e) => {
      if (joyTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyTouchId) {
          joyTouchId = null;
          joyVecX = 0;
          joyVecY = 0;
          if (joyKnob) joyKnob.style.transform = '';
          break;
        }
      }
    };
    joyWrap.addEventListener('touchend', endJoy, { passive: false });
    joyWrap.addEventListener('touchcancel', endJoy, { passive: false });
  }

  // 每帧应用摇杆矢量驱动吊臂伸缩与俯仰
  const joyTick = () => {
    if (useJoystick && game.mode === 'playing' && (Math.abs(joyVecX) > 0.08 || Math.abs(joyVecY) > 0.08)) {
      game.pointer.active = false;
      game.crane.targetBoomLen = Math.min(
        AC.CONFIG.BOOM_MAX_LEN,
        Math.max(AC.CONFIG.BOOM_MIN_LEN, game.crane.targetBoomLen + joyVecX * 7.5)
      );
      game.crane.targetBoomAngle = Math.min(
        AC.CONFIG.BOOM_MAX_ANGLE,
        Math.max(AC.CONFIG.BOOM_MIN_ANGLE, game.crane.targetBoomAngle + joyVecY * 0.032)
      );
    }
    requestAnimationFrame(joyTick);
  };
  requestAnimationFrame(joyTick);

  // 禁止移动端双击缩放与默认滚动
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

  // 在海面上拖动手指：吊臂与铁爪实时跟随焦点；轻点主城石墙可进入主城升级面板！
  canvas.addEventListener('touchstart', (e) => {
    AC.sound.unlock();
    if (game.mode !== 'playing') return;
    const t = e.changedTouches[0];
    const pt = game.renderer.screenToWorld(t.clientX, t.clientY);
    if (game.crane.state === 'idle' && game.isPointOnCitadel && game.isPointOnCitadel(pt.x, pt.y)) {
      e.preventDefault();
      game.openCitadel();
      return;
    }
    if (useJoystick) return;
    e.preventDefault();
    activeAimTouchId = t.identifier;
    game.pointer.x = pt.x;
    game.pointer.y = Math.max(80, pt.y - 36);
    game.pointer.active = true;
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    if (game.mode !== 'playing' || useJoystick) return;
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

  // 重置主按钮位置与高亮
  const resetPrimaryVisual = () => {
    btnPrimary.style.transform = '';
    btnPrimary.classList.remove('armed');
    releaseZone.classList.remove('armed');
    isArmedRelease = false;
  };

  // 一体化主按钮：按下起吊/抛爪，上滑拖入释放区松手即甩出/处决
  btnPrimary.addEventListener('touchstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
    AC.sound.unlock();
    if (game.mode !== 'playing') return;
    const t = e.changedTouches[0];
    primaryTouchId = t.identifier;
    primaryStartX = t.clientX;
    primaryStartY = t.clientY;
    isArmedRelease = false;
    game.pointer.down = true;
    game.handlePrimaryPress();
  }, { passive: false });

  btnPrimary.addEventListener('touchmove', (e) => {
    if (primaryTouchId === null || game.mode !== 'playing') return;
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier !== primaryTouchId) continue;

      const dx = t.clientX - primaryStartX;
      const dy = t.clientY - primaryStartY;

      // 仅在勾住战舰且过防误触期时允许上滑进入释放区
      if (game.crane.state === 'hooked') {
        const clampedX = Math.max(-36, Math.min(36, dx * 0.55));
        const clampedY = Math.max(-68, Math.min(18, dy * 0.72));
        btnPrimary.style.transform = `translate(${clampedX}px, ${clampedY}px)`;

        const armed = dy <= -RELEASE_DRAG_PX;
        if (armed !== isArmedRelease) {
          isArmedRelease = armed;
          btnPrimary.classList.toggle('armed', armed);
          releaseZone.classList.toggle('armed', armed);
          if (armed && navigator.vibrate) {
            try { navigator.vibrate(18); } catch (_) {}
          }
        }
      }
      break;
    }
  }, { passive: false });

  const endPrimary = (e) => {
    if (primaryTouchId === null) return;
    let matched = false;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === primaryTouchId) {
        matched = true;
        break;
      }
    }
    if (!matched) return;
    e.preventDefault();
    e.stopPropagation();

    const shouldRelease = isArmedRelease && game.crane.state === 'hooked';
    primaryTouchId = null;
    game.pointer.down = false;
    resetPrimaryVisual();

    if (shouldRelease && game.grabGraceTimer <= 0) {
      game.releaseOrExecute();
    }
  };

  btnPrimary.addEventListener('touchend', endPrimary, { passive: false });
  btnPrimary.addEventListener('touchcancel', endPrimary, { passive: false });

  // 兼容电脑浏览器调试 mobile.html 的鼠标点击
  btnPrimary.addEventListener('mousedown', (e) => {
    e.preventDefault();
    AC.sound.unlock();
    if (game.mode !== 'playing') return;
    game.pointer.down = true;
    game.handlePrimaryPress();
  });
  window.addEventListener('mouseup', () => { game.pointer.down = false; });

  // 同步提示文字与释放区显隐
  setInterval(() => {
    if (!game) return;
    const isHooked = game.crane.state === 'hooked';
    releaseZone.classList.toggle('visible', isHooked);

    if (game.crane.reloadTimer > 0) {
      labelMain.textContent = '重装中';
      labelSub.textContent = `${game.crane.reloadTimer.toFixed(1)}s`;
    } else if (isArmedRelease) {
      labelMain.textContent = '松手甩出!';
      labelSub.textContent = game.sweetCharge >= 2 ? '过载重甩' : '释放处决';
    } else if (isHooked) {
      labelMain.textContent = game.sweetCharge >= 2 ? '过载!' : '按住起吊';
      labelSub.textContent = '上滑甩出 ↑';
    } else if (game.crane.state === 'dropping') {
      labelMain.textContent = '下钩中';
      labelSub.textContent = '等待咬合';
    } else {
      labelMain.textContent = '抛爪';
      labelSub.textContent = '点击下钩';
    }
  }, 80);
};

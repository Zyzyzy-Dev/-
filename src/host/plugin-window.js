// 只控制酒馆盒子的外窗。iframe 的实际可用宽度决定内部排版，拖动方式由输入设备决定。
export function resizedWindow(start, dx, dy, viewport) {
  // 初始仍居中缩放。主动移过位置后固定左上角，右下角单独跟手。
  if (start.anchored) return {
    width: Math.min(viewport.innerWidth - start.left - 4, Math.max(320, Math.round(start.width + dx))),
    height: Math.min(viewport.innerHeight - start.top - 4, Math.max(360, Math.round(start.height + dy))),
  };
  const fit = (size, delta, limit, min) => Math.round(Math.min(Math.max(1, limit - 8), Math.max(min, size + 2 * delta)));
  return {
    width: fit(start.width, dx, viewport.innerWidth, 320),
    height: fit(start.height, dy, viewport.innerHeight, 360),
  };
}

export function movedWindow(rect, dx, dy, viewport) {
  const fit = (value, max) => Math.max(4, Math.min(Math.round(value), max - 4));
  return {
    left: fit(rect.left + dx, viewport.innerWidth - rect.width),
    top: fit(rect.top + dy, viewport.innerHeight - rect.height),
  };
}

export function installPluginWindow(dialog) {
  const id = '#' + dialog.id;
  const style = document.createElement('style');
  style.textContent = `
    ${id}:not([open]) { display:none!important }
    ${id}[data-preparing]:not([open]) { display:block!important; visibility:hidden!important; pointer-events:none!important }
    ${id}::backdrop { background:transparent!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important; animation:none!important; transition:none!important }
    ${id} > .pcm-window-grip {
      all:unset; position:absolute; right:0; bottom:0; width:26px; height:26px; z-index:1;
      cursor:nwse-resize; touch-action:none; user-select:none; -webkit-touch-callout:none;
      clip-path:polygon(100% 0,100% 100%,0 100%); color:rgba(95,95,95,.78);
    }
    ${id} > .pcm-window-grip::before {
      content:''; position:absolute; bottom:1px; right:1px; width:14px; height:14px;
      background:linear-gradient(135deg,transparent 44%,currentColor 46% 51%,transparent 53% 60%,currentColor 62% 67%,transparent 69%);
      filter:drop-shadow(0 1px 0 #fff9);
    }
    ${id} > .pcm-window-grip:is(:hover,:focus-visible,:active) { color:#447d94 }
    ${id} > .pcm-window-outline {
      all:unset; position:absolute; box-sizing:border-box; pointer-events:none; z-index:2;
      border-radius:10px; border:2px solid #6592ac; box-shadow:0 0 0 1px #fff9,inset 0 0 0 1px #fff9;
      background:#6592ac0a;
    }
    ${id} > .pcm-window-outline[hidden] { display:none!important }
    ${id}[data-sizing] > iframe { border-radius:inherit }
    ${id}[data-sizing] > .pcm-window-grip { opacity:0 }
    ${id}[data-quick] > .pcm-window-grip { display:none!important }
    @media (pointer:coarse) { ${id} > .pcm-window-grip { width:32px; height:32px } }
  `;
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'pcm-window-grip';
  grip.title = '拖动调整窗口大小，方向键微调，双击或按 Home 恢复默认位置和大小';
  grip.setAttribute('aria-label', '调整酒馆盒子窗口大小');
  const outline = document.createElement('div');
  outline.className = 'pcm-window-outline';
  outline.hidden = true;
  outline.setAttribute('aria-hidden', 'true');
  dialog.append(style, grip, outline);

  let drag = null, size = null, position = null, moving = null;
  let frame = 0, timer = 0;
  const set = (name, value) => dialog.style.setProperty(name, value, 'important');
  function place() {
    // 视口缩小或横竖屏切换时仍保留关闭按钮和把手。
    const pinned = position && !dialog.hasAttribute('data-quick');
    set('margin', pinned ? '0' : 'auto');
    set('inset', pinned ? 'auto' : '0');
    if (pinned) moveToPosition();
  }
  function moveToPosition() {
    set('left', `clamp(4px, ${position.left}px, 100vw - ${size.width + 4}px)`);
    set('top', `clamp(4px, ${position.top}px, 100dvh - ${size.height + 4}px)`);
  }
  const apply = () => {
    const quick = dialog.hasAttribute('data-quick');
    const width = quick ? 'min(600px, 96vw)' : size ? size.width + 'px' : 'clamp(94vw, 900px, 100vw - 8px)';
    const height = quick ? 'min(780px, 92dvh)' : size ? size.height + 'px' : 'clamp(94dvh, 740px, 100dvh - 8px)';
    set('width', width);
    set('height', height);
    set('border-radius', quick ? '16px' : '10px');
    place();
  };
  // 拖动过程只绘制边框。短暂停留或松手即更新 iframe，不让长列表逐像素重排。
  const commit = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(timer);
    outline.hidden = true;
    dialog.removeAttribute('data-sizing');
    set('overflow', 'hidden');
    if (!drag?.next) return;
    size = drag.next;
    drag.next = null;
    apply();
    drag.current = size;
  };
  function preview() {
    frame = 0;
    const {current, next, rect} = drag;
    outline.style.left = (rect.anchored ? 0 : (current.width - next.width) / 2) + 'px';
    outline.style.top = (rect.anchored ? 0 : (current.height - next.height) / 2) + 'px';
    outline.style.width = next.width + 'px';
    outline.style.height = next.height + 'px';
    if (outline.hidden) {
      dialog.setAttribute('data-sizing', '');
      set('overflow', 'visible');
      outline.hidden = false;
    }
  }
  const stop = () => {
    moving = null;
    if (!drag) return;
    commit();
    const { id } = drag;
    drag = null;
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    window.removeEventListener('blur', stop);
    window.removeEventListener('resize', stop);
  };
  const reset = () => { stop(); size = position = null; apply(); };
  function rectOfWindow() {
    const {left, top, width, height} = dialog.getBoundingClientRect();
    return {left, top, width, height, anchored: Boolean(position)};
  }
  grip.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    moving = null;
    const rect = rectOfWindow();
    if (position) position = {left:rect.left, top:rect.top};
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect, current:rect };
    window.addEventListener('blur', stop);
    window.addEventListener('resize', stop);
  });
  grip.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    drag.next = resizedWindow(drag.rect, event.clientX - drag.x, event.clientY - drag.y, window);
    if (!frame) frame = requestAnimationFrame(preview);
    clearTimeout(timer);
    timer = setTimeout(commit, 140);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    grip.addEventListener(type, event => { if (drag?.id === event.pointerId) stop(); });
  }
  grip.addEventListener('dblclick', reset);
  grip.addEventListener('keydown', event => {
    if (event.key === 'Home') { event.preventDefault(); reset(); return; }
    const delta = {ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[event.key];
    if (!delta) return;
    event.preventDefault();
    size = resizedWindow(rectOfWindow(), ...delta, window);
    apply();
  });
  dialog.addEventListener('close', stop);
  const configure = quick => {
    stop();
    dialog.toggleAttribute('data-quick', quick);
    apply();
  };
  configure.move = ({phase, dx, dy} = {}) => {
    if (drag || !dialog.open || dialog.hasAttribute('data-quick')) return;
    if (phase === 'start') { moving = rectOfWindow(); return; }
    if (phase === 'end') { moving = null; return; }
    if (phase === 'reset') { reset(); return; }
    if (!moving || phase !== 'move' || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const next = movedWindow(moving, dx, dy, window);
    if (position?.left === next.left && position?.top === next.top) return;
    position = next;
    if (moving.pinned) return moveToPosition();
    moving.pinned = true;
    size = {width: Math.round(moving.width), height: Math.round(moving.height)};
    apply();
  };
  return configure;
}

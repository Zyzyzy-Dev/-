// 只控制酒馆盒子的外窗。iframe 的实际可用宽度决定内部排版，拖动方式由输入设备决定。
export function resizedWindow(start, dx, dy, viewport) {
  // 窗口始终居中，左右（上下）两边各移动一个指针位移。
  const fit = (size, delta, limit, min) => Math.round(Math.min(Math.max(1, limit - 8), Math.max(min, size + 2 * delta)));
  return {
    width: fit(start.width, dx, viewport.innerWidth, 320),
    height: fit(start.height, dy, viewport.innerHeight, 360),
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
      clip-path:polygon(100% 0,100% 100%,0 100%); background:rgba(85,85,85,.46); color:white;
    }
    ${id} > .pcm-window-grip::before {
      content:''; position:absolute; inset:0;
      background:linear-gradient(135deg,transparent 52%,currentColor 53% 56%,transparent 57% 64%,currentColor 65% 68%,transparent 69%);
      opacity:.75; filter:drop-shadow(0 1px 1px #0005);
    }
    ${id} > .pcm-window-grip:is(:hover,:focus-visible,:active) { background:rgba(128,128,128,.5) }
    ${id}[data-quick] > .pcm-window-grip { display:none!important }
    @media (pointer:coarse) { ${id} > .pcm-window-grip { width:32px; height:32px } }
  `;
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'pcm-window-grip';
  grip.title = '拖动调整窗口大小，双击恢复默认大小。也可用方向键调整，Home 恢复。';
  grip.setAttribute('aria-label', '调整酒馆盒子窗口大小');
  dialog.append(style, grip);

  let drag = null, size = null;
  const apply = () => {
    const quick = dialog.hasAttribute('data-quick');
    const width = quick ? 'min(600px, 96vw)' : size ? size.width + 'px' : 'clamp(94vw, 900px, 100vw - 8px)';
    const height = quick ? 'min(780px, 92dvh)' : size ? size.height + 'px' : 'clamp(94dvh, 740px, 100dvh - 8px)';
    dialog.style.setProperty('width', width, 'important');
    dialog.style.setProperty('height', height, 'important');
    dialog.style.setProperty('border-radius', quick ? '16px' : '10px', 'important');
  };
  const stop = () => {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    window.removeEventListener('blur', stop);
    window.removeEventListener('resize', stop);
  };
  const reset = () => { stop(); size = null; apply(); };
  grip.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: dialog.getBoundingClientRect() };
    window.addEventListener('blur', stop);
    window.addEventListener('resize', stop);
  });
  grip.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    size = resizedWindow(drag.rect, event.clientX - drag.x, event.clientY - drag.y, window);
    apply();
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
    size = resizedWindow(dialog.getBoundingClientRect(), ...delta, window);
    apply();
  });
  dialog.addEventListener('close', stop);
  return quick => {
    stop();
    dialog.toggleAttribute('data-quick', quick);
    apply();
  };
}

// Lightweight portal interactions. Touch gestures never intercept vertical scrolling.
export function classifySwipe(dx, dy, duration) {
  if (![dx, dy, duration].every(Number.isFinite) || duration < 0 || duration > 1200) return null;
  if (Math.abs(dx) < 48 || Math.abs(dx) < 1.4 * Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'previous';
}

export function calculateCardTilt(x, y, rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const clamp = n => Math.max(-1, Math.min(1, n));
  return {
    x: -clamp((y - rect.top) / rect.height * 2 - 1) * 2.5,
    y: clamp((x - rect.left) / rect.width * 2 - 1) * 3.5,
  };
}

export function bindSwipeNavigation(surface, previous, next) {
  if (!surface) return;
  let start = null;
  let suppressUntil = 0;
  surface.addEventListener('pointerdown', event => {
    suppressUntil = 0;
    if (event.pointerType !== 'touch' || !event.isPrimary) {
      start = null;
      return;
    }
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
  }, { passive: true });
  surface.addEventListener('pointerup', event => {
    if (!start || start.id !== event.pointerId) return;
    const direction = classifySwipe(event.clientX - start.x, event.clientY - start.y, performance.now() - start.time);
    start = null;
    if (!direction) return;
    // A completed swipe must not activate the link or article underneath it.
    suppressUntil = performance.now() + 500;
    (direction === 'next' ? next : previous)();
  }, { passive: true });
  surface.addEventListener('pointercancel', () => { start = null; }, { passive: true });
  surface.addEventListener('lostpointercapture', () => { start = null; }, { passive: true });
  surface.addEventListener('click', event => {
    if (event.detail !== 0 && performance.now() < suppressUntil) {
      suppressUntil = 0;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

export function bindCardDepth(motionAllowed) {
  const selector = '.msn-hero-card, #latest-news .msn-card, #africa .msn-card, #latest-news .msn-mini-slider-card, #top-stories .msn-card';
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  let active = null, rect = null, frame = 0, x = 0, y = 0;
  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (active) {
      active.classList.remove('nef-depth-active');
      active.style.removeProperty('--nef-tilt-x');
      active.style.removeProperty('--nef-tilt-y');
    }
    active = rect = null;
  };
  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !finePointer.matches || !motionAllowed() || document.hidden) {
      reset();
      return;
    }
    const card = event.target instanceof Element ? event.target.closest(selector) : null;
    if (card !== active) {
      reset();
      if (!card) return;
      active = card;
      rect = card.getBoundingClientRect();
    }
    if (!active) return;
    x = event.clientX;
    y = event.clientY;
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      if (!active?.isConnected || !motionAllowed()) { reset(); return; }
      const tilt = calculateCardTilt(x, y, rect);
      active.style.setProperty('--nef-tilt-x', tilt.x.toFixed(2) + 'deg');
      active.style.setProperty('--nef-tilt-y', tilt.y.toFixed(2) + 'deg');
      active.classList.add('nef-depth-active');
    });
  }, { passive: true });
  document.addEventListener('pointerout', event => {
    if (active && !active.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) reset();
  }, { passive: true });
  // Rectangles become stale after scrolling, resizing or changing devices.
  window.addEventListener('scroll', reset, { passive: true, capture: true });
  window.addEventListener('resize', reset, { passive: true });
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
  finePointer.addEventListener('change', reset);
  return reset;
}

// Draw a curved sash and light the whole fabric together so the folds cross the seams.
function paintFabric(ctx, t) {
  const wave = Math.sin(t);
  ctx.fillStyle = '#d30a22';
  ctx.fillRect(0, 0, 600, 450);
  function band(offset, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, 360 + 20 * wave + offset);
    ctx.bezierCurveTo(180, 240 + 50 * wave + offset, 380, 375 + 44 * Math.cos(t) + offset,
      600, 152 - 30 * wave + offset);
    ctx.lineTo(600, 450);
    ctx.lineTo(0, 450);
    ctx.fill();
  }
  band(0, '#ffc761');
  band(4, '#15151b');
  band(63, '#ffcf6c');
  band(67, '#007c4a');

  const light = ctx.createLinearGradient(-60 + 35 * wave, 0, 580, 350 + 50 * Math.cos(t));
  const folds = [
    [0, '#230007cc'], [.075, '#ffe9d940'], [.105, '#fff6ed66'], [.15, '#fff4da00'],
    [.22, '#17000caa'], [.245, '#13000cb8'], [.32, '#23000900'], [.375, '#fff4ef52'],
    [.42, '#fff4e000'], [.53, '#19000bb8'], [.61, '#10000900'], [.675, '#fff9ef59'],
    [.72, '#fff6eb00'], [.79, '#10000aaa'], [.88, '#15001200'], [.935, '#fff7ed4a'], [1, '#12001399'],
  ];
  for (const [position, colour] of folds) {
    const ripple = .021 * Math.sin(position * 17 - t);
    light.addColorStop(position === 0 || position === 1 ? position : position + ripple, colour);
  }
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 600, 450);
}

export function bindEffFabric(canvas, motionAllowed) {
  const ctx = canvas?.getContext('2d', { alpha: false });
  if (!ctx) return () => {};
  let visible = !('IntersectionObserver' in window);
  let timer, last, phase = 0;
  function draw() {
    const now = performance.now();
    phase += Math.min(100, now - last) * .0007;
    last = now;
    paintFabric(ctx, phase);
    // Slow folds only need 16 frames per second.
    timer = setTimeout(draw, 62);
  }
  function sync() {
    clearTimeout(timer);
    if (!visible || document.hidden) return;
    if (!canvas.dataset.ready) {
      paintFabric(ctx, phase);
      canvas.dataset.ready = 'true';
    }
    if (motionAllowed()) {
      last = performance.now();
      timer = setTimeout(draw, 62);
    }
  }
  if (!visible) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(canvas);
  }
  document.addEventListener('visibilitychange', sync);
  return sync;
}

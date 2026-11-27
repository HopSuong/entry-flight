// Input — one job: turn keyboard and mouse events into game input state.
export const keys = Object.create(null);
export const mouse = { x: 0, y: 0, clicked: false, down: false };

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);

export function initInput(canvas) {
  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (PREVENT.has(e.key)) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
  });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) * canvas.width) / r.width;
    mouse.y = ((e.clientY - r.top) * canvas.height) / r.height;
  });
  canvas.addEventListener('mousedown', () => {
    mouse.down = true;
    mouse.clicked = true;
  });
  addEventListener('mouseup', () => {
    mouse.down = false;
  });
}

export const down = (...codes) => codes.some((c) => keys[c]);

export function consumeClick() {
  const c = mouse.clicked;
  mouse.clicked = false;
  return c;
}

// Throttle: W up, S down. Pitch: ArrowUp climbs, ArrowDown descends.
// Roll: ArrowLeft banks left, ArrowRight banks right.
export function throttleAxis() {
  return (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0);
}
export function pitchAxis() {
  return (down('ArrowUp') ? 1 : 0) - (down('ArrowDown') ? 1 : 0);
}
export function rollAxis() {
  return (down('ArrowLeft') ? 1 : 0) - (down('ArrowRight') ? 1 : 0);
}

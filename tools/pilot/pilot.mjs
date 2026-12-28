/** A simple autopilot on the sticks, installed in the page. */
export function pilot() {
  const a = __academy, V = a.THREE.Vector3; let goal = null, eye = null; window.face = p => { eye = p; }; Object.assign(window, { sleep: ms => new Promise(r => setTimeout(r, ms)), until: async (f, s) => { const t = performance.now(); while (!f() && performance.now() - t < s * 1000) await sleep(8); } });
  a.input.override = () => {
    const s = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, f = a.fm;
    if (goal && f.phase === 'flying') { const d = goal.clone().sub(f.pos), v = f.vel, c = Math.cos(f.yaw), n = Math.sin(f.yaw), k = (x) => Math.max(-0.5, Math.min(0.5, x)), wx = d.x * 1.6 - v.x * 0.5, wz = d.z * 1.6 - v.z * 0.5; s.pitch = k((wx * -n + wz * -c) / 3); s.roll = k((wx * c - wz * n) / 3); s.throttle = Math.max(-1, Math.min(1, d.y * 2.5)); if (eye) { let e = Math.atan2(f.pos.x - eye.x, f.pos.z - eye.z) - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); s.yaw = Math.max(-1, Math.min(1, -e * 2)); } if (window.down) s.throttle = -0.8; }
    return { source: 'keyboard', sticks: s, buttons: { arm: false, rth: false, mode: false, view: false, recenter: false, tiltUp: false, tiltDown: false, menu: false } };
  };
  window.goTo = async (p, r) => { goal = p; await until(() => a.fm.pos.distanceTo(p) < r || a.fm.phase === 'crashed' || a.mission?.done, 9); };
  window.aim = p => { goal = p; };
  window.inPoly = (o, x, z) => { let i = false; for (let k = 0, j = o.length - 1; k < o.length; j = k++) { const [ax, az] = o[k], [bx, bz] = o[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) i = !i; } return i; }; void V;
}

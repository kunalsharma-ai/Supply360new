import * as THREE from 'three';
import { MODELS } from './models.js';

const FOV = 26;
const DIR = new THREE.Vector3(0, 0.2, 1).normalize();

/** A dark studio with neon tubes. The metal has no look of its own: what shows on it are these lights. */
function neon() {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#151a44');
  [
    ['#ffffff', 9, 7, 2.2, 0, 8, 3],
    ['#ff4fa3', 7, 2, 9, -8, 1, 2],
    ['#22d3ee', 7, 2, 9, 8, 1, 2],
    ['#8b5cf6', 6, 9, 2, 0, -7, 4],
    ['#ffffff', 5, 1, 7, -4, 2, 9],
    ['#ffd166', 5, 3, 3, 5, 6, -7],
    ['#60a5fa', 4, 12, 7, 0, 0, -10],
    ['#dfe6ff', 0.75, 18, 8, 0, 6, 13],
  ].forEach(([c, power, w, h, x, y, z]) => {
    const tube = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    tube.position.set(x, y, z);
    tube.lookAt(0, 0, 0);
    room.add(tube);
  });
  return room;
}

/** The light every model stands in. */
export function light(scene, shadow = 1024) {
  const key = new THREE.DirectionalLight('#fff4e6', 2.6);
  key.position.set(-5, 8, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(shadow, shadow);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  key.shadow.radius = shadow > 2048 ? 9 : 4;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#9db8ff', 1.5);
  rim.position.set(6, 3, -4);
  scene.add(key, rim);
}

export function studio(options) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, ...options });
  r.setClearColor(0, 0);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 0.92;
  const gen = new THREE.PMREMGenerator(r);
  const room = neon();
  const env = gen.fromScene(room, 0.02).texture;
  dispose(room);
  gen.dispose();
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 1.15;
  return { r, scene, env };
}

/** Where the camera stands so that the model fills `fill` of the frame: it looks slightly down. */
export function fit(model, aspect, fill = 0.95) {
  const cam = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 200);
  model.updateMatrixWorld(true);
  const pts = [];
  const v = new THREE.Vector3();
  model.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 120)))
      pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).clone());
  });
  const c = new THREE.Vector3();
  let d = 16;
  for (let n = 0; n < 12; n++) {
    cam.position.copy(c).addScaledVector(DIR, d);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    let [x0, x1, y0, y1] = [9, -9, 9, -9];
    for (const p of pts) {
      v.copy(p).project(cam);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const h = Math.tan((FOV * Math.PI) / 360) * d;
    c.x += ((x0 + x1) / 2) * h * aspect;
    c.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), ((y0 + y1) / 2) * h);
    d *= Math.max(x1 - x0, y1 - y0) / (2 * fill);
  }
  return { c, d };
}

const back = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
const clamp = (x) => Math.min(1, Math.max(0, x));

function dispose(o) {
  o.traverse((m) => {
    m.geometry?.dispose();
    m.material?.map?.dispose();
    m.material?.dispose();
    m.dispose?.();
  });
}

/** Builds a model whose parts can come in one after another. */
function build(name) {
  const model = MODELS[name]();
  const at = fit(model, 1, 0.9);
  const box = new THREE.Box3();
  const parts = [...model.children].map((child) => {
    const mid = box.setFromObject(child).getCenter(new THREE.Vector3());
    const holder = new THREE.Group();
    model.add(holder);
    holder.add(child);
    return { holder, mid };
  });
  const turn = new THREE.Group();
  const shift = new THREE.Group();
  shift.position.copy(at.c).negate();
  shift.add(model);
  turn.add(shift);
  return { turn, model, parts, d: at.d };
}

/** Small lights that float around and behind the model. */
function dust(n) {
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    pos.set([(Math.random() - 0.5) * 34, (Math.random() - 0.5) * 30, (Math.random() - 0.7) * 20], i * 3);
    c.set(['#7dd3fc', '#ffffff', '#c4b5fd', '#ffd166', '#5eead4'][i % 5]).toArray(col, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const s = document.createElement('canvas');
  s.width = s.height = 64;
  const x = s.getContext('2d');
  const f = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)');
  f.addColorStop(0.35, 'rgba(255,255,255,.75)');
  f.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = f;
  x.fillRect(0, 0, 64, 64);
  return new THREE.Points(
    g,
    new THREE.PointsMaterial({
      size: 0.34,
      map: new THREE.CanvasTexture(s),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
}

/**
 * Draws one model, moving, into a canvas that fills `host`. `bleed` makes the canvas larger than the space the model
 * is fitted to (0.25: a quarter on every side), so that nothing is cut while it moves. Returns null where the device
 * has no real graphics chip: the still picture stays there.
 */
export function mount(host, { name, bleed = 0.15, particles = 0, onReady, onTired }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    failIfMajorPerformanceCaveat: true,
  });
  if (!context) return null;
  // Some browsers do not say that the processor does the drawing; the name of the "graphics chip" does.
  const info = context.getExtension('WEBGL_debug_renderer_info');
  if (info && /swiftshader|llvmpipe|software|basic render/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const { r, scene, env } = studio({ canvas, context });
  light(scene);
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  const lights = particles ? dust(particles) : null;
  if (lights) scene.add(lights);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.scene = name;
  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${-bleed * 100}%`,
    top: `${-bleed * 100}%`,
    width: `${100 + bleed * 200}%`,
    height: `${100 + bleed * 200}%`,
    maxWidth: 'none',
    pointerEvents: 'none',
  });

  const built = new Map();
  const get = (n) => built.get(n) ?? built.set(n, build(n)).get(n);
  let now = get(name);
  let next = null;
  let since = 0;
  let leaving = 0;
  let clock = 0;
  let last = 0;
  let raf = 0;
  let ratio = Math.min(2, window.devicePixelRatio || 1);
  let slow = 0;
  let seen = true;
  let drawn = false;
  const aim = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  scene.add(now.turn);

  const size = () => {
    const w = host.clientWidth * (1 + 2 * bleed);
    const h = host.clientHeight * (1 + 2 * bleed);
    if (!w || !h) return;
    r.setPixelRatio(ratio);
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const frame = (ms) => {
    raf = requestAnimationFrame(frame);
    const dt = last ? ms - last : 16;
    last = ms;
    clock += Math.min(dt, 60) / 1000;
    // A device that cannot keep up gets fewer pixels first, and then the still picture.
    slow = dt > 34 && dt < 400 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 45) {
      slow = 0;
      if (ratio > 1) {
        ratio = 1;
        size();
      } else {
        stop();
        onTired?.();
        return;
      }
    }
    const t = clock - since;
    lean.x += (aim.x - lean.x) * 0.06;
    lean.y += (aim.y - lean.y) * 0.06;
    let out = 1;
    if (next) {
      out = 1 - clamp((clock - leaving) / 0.28);
      if (!out) {
        scene.remove(now.turn);
        now = next;
        next = null;
        since = clock;
        scene.add(now.turn);
        out = 1;
      }
    }
    const age = next ? 9 : clock - since;
    now.parts.forEach(({ holder, mid }, i) => {
      const k = Math.max(0.001, back(clamp((age - i * 0.09) / 0.75)));
      holder.scale.setScalar(k);
      holder.position.copy(mid).multiplyScalar(1 - k);
    });
    const come = 1 - clamp(age / 1.3);
    now.turn.rotation.set(lean.y * 0.28, lean.x * 0.42 - come ** 3 * 1.6 + (1 - out) * 1.4, 0);
    now.turn.scale.setScalar(Math.max(0.001, out));
    now.model.userData.tick?.(next ? clock - since : t);
    if (lights) {
      lights.rotation.y = clock * 0.03 + lean.x * 0.08;
      lights.position.y = Math.sin(clock * 0.3) * 0.6;
    }
    const wide = Math.min(1, cam.aspect);
    const d = (now.d * (1 + 2 * bleed)) / wide;
    cam.position.copy(DIR).multiplyScalar(d);
    cam.lookAt(0, 0, 0);
    r.render(scene, cam);
    if (!drawn) {
      drawn = true;
      onReady?.();
    }
  };
  const start = () => {
    if (raf || !seen || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const move = (e) => {
    const b = host.getBoundingClientRect();
    const f = (v, a, s) => Math.max(-1, Math.min(1, (v - a - s / 2) / (window.innerWidth / 2)));
    aim.x = f(e.clientX, b.left, b.width);
    aim.y = f(e.clientY, b.top, b.height);
  };
  const shown = () => (document.hidden ? stop() : start());
  const lost = (e) => {
    e.preventDefault();
    stop();
    onTired?.();
  };
  const ro = new ResizeObserver(size);
  const io = new IntersectionObserver(([e]) => {
    seen = !!e?.isIntersecting;
    if (seen) start();
    else stop();
  });
  size();
  host.append(canvas);
  ro.observe(host);
  io.observe(host);
  window.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('visibilitychange', shown);
  canvas.addEventListener('webglcontextlost', lost);
  start();

  return {
    show(n) {
      canvas.dataset.scene = n;
      const b = get(n);
      if (b === now) {
        next = null;
        return;
      }
      if (!next) leaving = clock;
      next = b;
    },
    destroy() {
      stop();
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', shown);
      built.forEach((b) => dispose(b.turn));
      if (lights) dispose(lights);
      env.dispose();
      r.dispose();
      r.forceContextLoss();
      canvas.remove();
    },
  };
}

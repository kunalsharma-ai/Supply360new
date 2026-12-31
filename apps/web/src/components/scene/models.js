import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import land from '../art/land.json';
import { BALL, S_ON_BALL } from '../shell/logo-shapes';

/*
 * The 3D models of Samp360 DIY. The app draws them moving (engine.js), and art/render.mjs makes the still pictures in
 * public/art from the same models. Everything is built from code; nothing in them is bought or copied.
 */

/** Gives a model its movement: `tick` gets the seconds since it appeared. */
const live = (o, tick) => {
  o.userData.tick = tick;
  return o;
};

/** Coloured liquid metal: deep, even colours, so that the studio's neon lights (engine.js) run over them. */
const M = (c, { emissive, emissiveIntensity, ...o } = {}) => {
  const color = new THREE.Color(c);
  const { h, s, l } = color.getHSL({ h: 0, s: 0, l: 0 });
  color.setHSL(h, Math.min(1, s * 1.1), Math.min(0.78, Math.max(0.44, l)));
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.86,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    iridescence: 1,
    iridescenceIOR: 1.6,
    iridescenceThicknessMinimum: 120,
    iridescenceThicknessMaximum: 480,
    envMapIntensity: 1.35,
    // A little light of its own, so that flat sides do not go dark.
    emissive: emissive ?? color,
    emissiveIntensity: emissiveIntensity ?? 0.22,
    ...o,
  });
};
/** Satin instead of a mirror: for what stands behind signs and lines, which have to stay readable on it. */
const satin = (c) => M(c, { metalness: 0.3, roughness: 0.38, iridescence: 0.35, clearcoatRoughness: 0.3 });
const glass = (c, op = 0.3) =>
  M(c, { transparent: true, opacity: op, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
const mesh = (g, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
};
const box = (w, h, d, c, x, y, z, rad = 0.12) =>
  mesh(
    new RoundedBoxGeometry(w, h, d, 4, Math.min(rad, w / 2.01, h / 2.01, d / 2.01)),
    c.isMaterial ? c : M(c),
    x,
    y,
    z,
  );
const ball = (s, c, x, y, z) => mesh(new THREE.SphereGeometry(s, 40, 28), c.isMaterial ? c : M(c), x, y, z);
const cyl = (a, b, h, c, x, y, z) => mesh(new THREE.CylinderGeometry(a, b, h, 48), c.isMaterial ? c : M(c), x, y, z);
const torus = (R, t, c, x, y, z, arc = Math.PI * 2) =>
  mesh(new THREE.TorusGeometry(R, t, 18, 88, arc), c.isMaterial ? c : M(c), x, y, z);
const G = (...k) => {
  const g = new THREE.Group();
  k.forEach((o) => g.add(o));
  return g;
};
const at = (o, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.scale.setScalar(s);
  return o;
};
const extr = (pts, depth, c, bevel = 0.08) => {
  const s = new THREE.Shape();
  pts(s);
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 28,
  });
  g.center();
  return mesh(g, c.isMaterial ? c : M(c));
};
const tube = (pts, rad, c) =>
  mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 72, rad, 14),
    c.isMaterial ? c : M(c),
  );
/** The three signs the models need, made of tubes, so that no font has to be loaded. */
const text = (t, size, c) => {
  const g = new THREE.Group();
  const line = (pts, dot) => {
    g.add(tube(pts, 0.13, c), ball(0.13, c, ...pts[0]), ball(0.13, c, ...pts.at(-1)));
    if (dot) g.add(ball(0.16, c, 0, -0.5, 0));
  };
  if (t === '?')
    line(
      [
        [-0.3, 0.25, 0],
        [-0.2, 0.47, 0],
        [0.05, 0.54, 0],
        [0.3, 0.38, 0],
        [0.26, 0.12, 0],
        [0.03, -0.04, 0],
        [0, -0.18, 0],
      ],
      true,
    );
  else if (t === '!')
    line(
      [
        [0, 0.5, 0],
        [0, 0.2, 0],
        [0, -0.12, 0],
      ],
      true,
    );
  else
    line([
      [-0.2, 0.28, 0],
      [0, 0.48, 0],
      [0, 0, 0],
      [0, -0.5, 0],
    ]);
  g.scale.setScalar(size);
  return g;
};
const poly = (p) => (s) => {
  p.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
};

/** A person: head, neck and shoulders. */
const person = (c, s = 1) => {
  const body = mesh(
    new THREE.LatheGeometry(
      new THREE.SplineCurve(
        [
          [0.001, 1.0],
          [0.17, 0.96],
          [0.24, 0.78],
          [0.55, 0.62],
          [0.86, 0.36],
          [0.96, -0.1],
          [0.98, -0.55],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
      ).getPoints(50),
      56,
    ),
    M(c, { side: THREE.DoubleSide }),
  );
  body.scale.z = 0.62;
  const head = ball(0.46, c, 0, 1.38, 0.04);
  head.scale.set(0.88, 1.12, 0.95);
  const g = G(body, head);
  g.scale.setScalar(s);
  return g;
};
const plane = (c1, c2) => {
  const mk = (v, c) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
    g.computeVertexNormals();
    return mesh(g, M(c, { side: THREE.DoubleSide, flatShading: true }));
  };
  const n = [2, 0, 0],
    l = [-1.5, 0.45, -1.25],
    rr = [-1.5, 0.45, 1.25],
    a = [-1.1, 0.2, -0.22],
    b = [-1.1, 0.2, 0.22],
    k = [-1.25, -0.6, 0];
  return G(mk([n, l, a], c1), mk([n, b, rr], c1), mk([n, a, k], c2), mk([n, k, b], c2));
};
const rocket = () => {
  const body = new THREE.SplineCurve(
    [
      [0.001, 2.1],
      [0.32, 1.7],
      [0.62, 0.9],
      [0.68, 0.1],
      [0.55, -0.8],
      [0.42, -1.05],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  ).getPoints(80);
  const nose = body.filter((p) => p.y > 1.12);
  nose.push(new THREE.Vector2(0.001, nose.at(-1).y));
  const fin = () =>
    extr(
      (s) => {
        s.moveTo(0, 0.55);
        s.bezierCurveTo(0.55, 0.25, 0.75, -0.3, 0.62, -0.95);
        s.lineTo(0, -0.35);
        s.closePath();
      },
      0.1,
      '#ff4d6d',
      0.05,
    );
  const g = G(
    mesh(new THREE.LatheGeometry(body, 96), M('#ffffff', { side: 2 })),
    mesh(
      new THREE.LatheGeometry(
        nose.map((p) => new THREE.Vector2(p.x * 1.02, p.y + 0.02)),
        96,
      ),
      M('#ff4d6d', { side: 2 }),
    ),
    cyl(0.44, 0.34, 0.25, M('#64748b'), 0, -1.12, 0),
  );
  for (let i = 0; i < 3; i++) {
    const h = new THREE.Group();
    const f = fin();
    f.position.set(0.86, -0.62, 0);
    h.add(f);
    h.rotation.y = (i * 2 * Math.PI) / 3 + 0.35;
    g.add(h);
  }
  const win = G(
    torus(0.3, 0.08, M('#cbd5e1'), 0, 0, 0),
    mesh(new THREE.SphereGeometry(0.29, 48, 32), M('#38bdf8', { roughness: 0.05 })),
  );
  win.children[1].scale.z = 0.35;
  win.position.set(0, 0.5, 0.63);
  g.add(win);
  const fl = mesh(
    new THREE.LatheGeometry(
      new THREE.SplineCurve(
        [
          [0.001, 0],
          [0.32, -0.15],
          [0.34, -0.6],
          [0.001, -1.7],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
      ).getPoints(40),
      48,
    ),
    new THREE.MeshBasicMaterial({ color: '#ffb020' }),
  );
  fl.position.y = -1.2;
  fl.castShadow = false;
  const f2 = fl.clone();
  f2.material = new THREE.MeshBasicMaterial({ color: '#fff3b0' });
  f2.scale.set(0.55, 0.6, 0.55);
  f2.position.z = 0.2;
  g.add(fl, f2);
  return g;
};
const envelope = (c = '#ffffff', a = '#38bdf8') => {
  const flap = extr(
    poly([
      [-1.35, 0.8],
      [1.35, 0.8],
      [0, -0.25],
    ]),
    0.06,
    a,
    0.05,
  );
  flap.position.set(0, 0.3, 0.17);
  return G(box(2.9, 1.9, 0.26, satin(c), 0, 0, 0, 0.14), flap, ball(0.2, '#ff4d6d', 0, -0.12, 0.28));
};
const gear = (R, n, c, hole = '#fff') => {
  const g = extr(
    (s) => {
      const t = (i, rad) => [Math.cos(i) * rad, Math.sin(i) * rad];
      const st = (2 * Math.PI) / n;
      for (let i = 0; i < n; i++) {
        const a = i * st;
        [
          [a, R],
          [a + st * 0.12, R * 1.22],
          [a + st * 0.42, R * 1.22],
          [a + st * 0.54, R],
        ].forEach(([q, rad], j) => {
          const [x, y] = t(q, rad);
          i || j ? s.lineTo(x, y) : s.moveTo(x, y);
        });
      }
      s.closePath();
      const h = new THREE.Path();
      h.absarc(0, 0, R * 0.42, 0, Math.PI * 2, true);
      s.holes.push(h);
    },
    0.5,
    c,
    0.07,
  );
  return G(g, torus(R * 0.62, 0.05, M(hole), 0, 0, 0.32));
};
const bolt = (c = '#ffc22e') =>
  extr(
    poly([
      [0.25, 1.5],
      [-0.85, -0.2],
      [-0.1, -0.2],
      [-0.35, -1.5],
      [0.85, 0.35],
      [0.1, 0.35],
      [0.55, 1.5],
    ]),
    0.3,
    c,
    0.1,
  );
const check = (s, c) => {
  const o = extr(
    poly([
      [-0.75, 0.05],
      [-0.45, 0.35],
      [-0.15, 0.03],
      [0.55, 0.75],
      [0.85, 0.45],
      [-0.15, -0.55],
    ]),
    0.22,
    c,
    0.06,
  );
  o.scale.setScalar(s);
  return o;
};
const lens = (c) => {
  const g = G(
    torus(1.05, 0.17, c, 0, 0, 0),
    mesh(new THREE.CircleGeometry(1.0, 64), glass('#bfefff', 0.32)),
    cyl(0.15, 0.15, 0.4, M('#e2e8f0'), 0, -1.35, 0),
    cyl(0.24, 0.2, 1.5, c, 0, -2.2, 0),
    ball(0.2, c, 0, -2.95, 0),
  );
  g.children[1].castShadow = false;
  return g;
};
const bubble = (w, h, c, dir = -1) =>
  extr(
    (s) => {
      const x = w / 2,
        y = h / 2,
        q = 0.42;
      s.moveTo(-x + q, -y);
      if (dir < 0) {
        s.lineTo(-x + q + 0.15, -y);
        s.lineTo(-x + q - 0.1, -y - 0.6);
        s.lineTo(-x + q + 0.85, -y);
      }
      s.lineTo(x - q - 0.85, -y);
      if (dir > 0) {
        s.lineTo(x - q + 0.1, -y - 0.6);
        s.lineTo(x - q - 0.15, -y);
      }
      s.lineTo(x - q, -y);
      s.quadraticCurveTo(x, -y, x, -y + q);
      s.lineTo(x, y - q);
      s.quadraticCurveTo(x, y, x - q, y);
      s.lineTo(-x + q, y);
      s.quadraticCurveTo(-x, y, -x, y - q);
      s.lineTo(-x, -y + q);
      s.quadraticCurveTo(-x, -y, -x + q, -y);
    },
    0.4,
    c,
    0.1,
  );
const bits = (n, R, cs, seed = 3) => {
  const g = new THREE.Group();
  let q = seed;
  const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28,
      d = R * (0.75 + rnd() * 0.45);
    const o =
      i % 3 ? ball(0.07 + rnd() * 0.11, cs[i % cs.length], 0, 0, 0) : torus(0.13, 0.05, cs[i % cs.length], 0, 0, 0);
    at(o, Math.cos(a) * d * 1.15, Math.sin(a) * d * 0.85, (rnd() - 0.5) * 2, rnd() * 3, rnd() * 3);
    o.castShadow = false;
    g.add(o);
  }
  return g;
};
const globe = (R, sea, ld) => {
  const g = G(ball(R, M(sea, { roughness: 0.22 }), 0, 0, 0));
  const im = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.036 * R, 0.036 * R, 0.035 * R, 12),
    M(ld, { roughness: 0.4 }),
    land.length,
  );
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  land.forEach(([la, lo], i) => {
    const p = ll(la, lo, R * 1.01);
    q.setFromUnitVectors(up, p.clone().normalize());
    m.compose(p, q, new THREE.Vector3(1, 1, 1));
    im.setMatrixAt(i, m);
  });
  im.castShadow = true;
  g.add(im);
  return g;
};
const ll = (la, lo, R) => {
  const a = (la * Math.PI) / 180,
    b = (lo * Math.PI) / 180;
  return new THREE.Vector3(R * Math.cos(a) * Math.sin(b), R * Math.sin(a), R * Math.cos(a) * Math.cos(b));
};
const arc = (A, B, R, c) => {
  const a = ll(...A, R),
    b = ll(...B, R),
    mid = a.clone().add(b).multiplyScalar(0.5);
  mid.setLength(R * (1 + (a.distanceTo(b) / R) * 0.32));
  return mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 80, 0.022 * R, 12),
    M(c, { emissive: c, emissiveIntensity: 0.35 }),
  );
};
const pin = (c) =>
  G(
    mesh(new THREE.ConeGeometry(0.2, 0.55, 48), M(c), 0, 0.27, 0),
    ball(0.27, c, 0, 0.68, 0),
    ball(0.12, '#ffffff', 0, 0.7, 0.2),
  ).rotateX(0) &&
  (() => {
    const cone = mesh(new THREE.ConeGeometry(0.2, 0.55, 48), M(c), 0, 0.27, 0);
    cone.rotation.x = Math.PI;
    return G(cone, ball(0.27, c, 0, 0.68, 0), ball(0.13, '#ffffff', 0, 0.7, 0.19));
  })();
const donut = (parts, R, t) => {
  const g = new THREE.Group();
  let a = 0;
  parts.forEach(([v, c]) => {
    const s = new THREE.Shape();
    const e = a + v * Math.PI * 2 - 0.06;
    s.absarc(0, 0, R, a, e, false);
    s.absarc(0, 0, R - t, e, a, true);
    s.closePath();
    const m = mesh(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.38,
        bevelEnabled: true,
        bevelSize: 0.05,
        bevelThickness: 0.05,
        bevelSegments: 6,
        curveSegments: 64,
      }),
      M(c),
    );
    g.add(m);
    a += v * Math.PI * 2;
  });
  return g;
};

/** Colours along a tube or a ring, from its start to its end. */
const along = (o, stops) => {
  const uv = o.geometry.attributes.uv;
  const c = stops.map((x) => new THREE.Color(x));
  const out = new Float32Array(uv.count * 3);
  const v = new THREE.Color();
  for (let i = 0; i < uv.count; i++) {
    const p = Math.min(0.9999, uv.getX(i)) * (c.length - 1);
    v.copy(c[Math.floor(p)])
      .lerp(c[Math.floor(p) + 1], p % 1)
      .toArray(out, i * 3);
  }
  o.geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
  o.material.vertexColors = true;
  return o;
};
/** A drawing on the skin of a ball, unrolled: `draw` gets the pen and turns (radians round, -1 to 1 down) into points. */
const skin = (draw) => {
  const c = document.createElement('canvas');
  [c.width, c.height] = [2048, 1024];
  const pen = c.getContext('2d');
  // The middle of the front of a SphereGeometry is a quarter of the way round.
  draw(pen, (round, down) => [
    c.width * (0.25 + round / (Math.PI * 2)),
    c.height * (0.5 + Math.asin(Math.min(1, Math.max(-1, down))) / Math.PI),
  ]);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
};
/**
 * The logo (src/components/shell/logo.tsx): a globe of many colours with a white S that runs round it, on the front
 * and on the back. The colours stay where they are, the S and the lines turn. `play` gets the seconds.
 */
const logo = () => {
  const R = 3;
  const sphere = (r) => new THREE.SphereGeometry(r, 96, 64);
  const body = mesh(
    sphere(R),
    M('#ffffff', { metalness: 0.3, roughness: 0.2, iridescence: 0.4, emissive: '#ff6a3d', emissiveIntensity: 0.12 }),
  );
  const stops = BALL.map((c) => new THREE.Color(c));
  const where = body.geometry.attributes.position;
  const colours = new Float32Array(where.count * 3);
  for (let i = 0; i < where.count; i++) {
    const k = Math.min(0.9999, Math.max(0, 0.5 + (where.getX(i) - where.getY(i)) / (R * 3.2))) * (stops.length - 1);
    const a = Math.floor(k);
    stops[a]
      .clone()
      .lerp(stops[a + 1], k - a)
      .toArray(colours, i * 3);
  }
  body.geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  body.material.vertexColors = true;
  const lines = skin((pen) => {
    pen.fillStyle = '#ffffff70';
    for (let i = 0; i < 12; i++) pen.fillRect((i + 0.5) * (2048 / 12) - 5, 0, 10, 1024);
    for (const y of [341, 512, 683]) pen.fillRect(0, y - 5, 2048, 10);
  });
  const letter = skin((pen, to) => {
    pen.fillStyle = '#fff';
    for (const half of [0, Math.PI]) {
      pen.beginPath();
      S_ON_BALL.forEach(([round, down]) => pen.lineTo(...to(round + half, down)));
      pen.fill();
    }
  });
  // The S stands out a little: thin skins, one above the other.
  const paint = M('#ffffff', {
    map: letter,
    alphaTest: 0.5,
    metalness: 0.1,
    roughness: 0.3,
    iridescence: 0.2,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  const turning = G(
    mesh(sphere(R * 1.004), new THREE.MeshBasicMaterial({ map: lines, transparent: true, depthWrite: false })),
    ...[1.012, 1.02, 1.028, 1.036, 1.044].map((k) => mesh(sphere(R * k), paint)),
  );
  turning.children.forEach((o) => (o.castShadow = false));
  const all = G(body, turning);
  const play = (t) => {
    // Seven seconds: one full turn, then a rest with a small sway.
    const c = Math.min(1, (t % 7) / 3.2);
    turning.rotation.y = (c < 0.5 ? 4 * c ** 3 : 1 - (2 - 2 * c) ** 3 / 2) * Math.PI * 2 + Math.sin(t * 0.9) * 0.12;
    all.position.y = Math.sin(t * 1.6) * 0.08;
  };
  play(0);
  return { all, play };
};

export const MODELS = {
  logo: () => {
    const l = logo();
    return live(l.all, (t) => {
      l.play(t);
      l.all.rotation.x = Math.sin(t * 0.6) * 0.12;
    });
  },
  /** Samp360 DIY in one picture: everything the work needs travels around the logo. */
  hub: () => {
    const l = logo();
    const R = 5.1;
    const bars = G(
      ...[
        ['#a855f7', 0.9],
        ['#3b82f6', 1.7],
        ['#22d3ee', 2.5],
      ].map(([c, h], i) => box(0.68, h, 0.68, c, (i - 1) * 0.9, h / 2 - 1.2, 0, 0.14)),
    );
    const trio = G(
      at(person('#3b82f6'), -0.95, -0.2, -0.5, 0, 0, 0, 0.8),
      at(person('#ff8a3d'), 0.95, -0.2, -0.5, 0, 0, 0, 0.8),
      at(person('#22c1a4'), 0, -0.4, 0.5),
    );
    const world = globe(1.25, '#2f6bff', '#eaf6ff');
    const riders = [
      at(rocket(), 0, 0, 0, 0, 0, 0, 0.62),
      at(trio, 0, 0, 0, 0, 0, 0, 0.85),
      at(envelope(), 0, 0, 0, 0, 0, 0, 0.72),
      at(bars, 0, 0, 0, 0, 0, 0, 0.8),
      world,
    ];
    const path = along(torus(R, 0.05, M('#ffffff', { transparent: true, opacity: 0.6 }), 0, 0, 0), [
      '#22c7ee',
      '#ffffff',
      '#ff9a3d',
      '#22c7ee',
    ]);
    path.rotation.x = Math.PI / 2;
    const track = at(G(path, ...riders), 0, -0.4, 0, 0.3, 0, -0.1);
    const fire = riders[0].children.slice(-2);
    return live(G(at(l.all, 0, 0, 0, 0, 0, 0, 0.82), track), (t) => {
      l.play(t);
      riders.forEach((o, i) => {
        const a = t * 0.38 + (i / riders.length) * Math.PI * 2;
        o.position.set(R * Math.cos(a), Math.sin(t * 1.4 + i * 2) * 0.16, R * Math.sin(a));
        o.rotation.y = Math.sin(t * 0.9 + i) * 0.45;
      });
      riders[0].rotation.z = -0.35;
      world.rotation.y = t * 0.6;
      fire.forEach((f, i) => (f.scale.y = (i ? 0.6 : 1) * (1 + 0.18 * Math.sin(t * 23 + i))));
    });
  },
  globe: () => {
    const g = G(at(globe(2.15, '#2f6bff', '#eaf6ff'), 0, 0, 0, 0.28, -1.15, 0));
    const s = g.children[0];
    [
      [
        [28, 77],
        [51, 0],
      ],
      [
        [28, 77],
        [1, 104],
      ],
      [
        [51, 0],
        [40, -74],
      ],
      [
        [-26, 28],
        [28, 77],
      ],
      [
        [-23, -46],
        [51, 0],
      ],
      [
        [35, 139],
        [28, 77],
      ],
    ].forEach(([a, b], i) => s.add(arc(a, b, 2.17, ['#ffc22e', '#ff5c8a', '#22e1c3'][i % 3])));
    [
      [28, 77, '#ff4d6d'],
      [51, 0, '#ffc22e'],
      [1, 104, '#22c1a4'],
      [-26, 28, '#ff8a3d'],
    ].forEach(([a, b, c]) => {
      const p = pin(c);
      const v = ll(a, b, 2.2);
      p.position.copy(v);
      p.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
      s.add(p);
    });
    const ring = G(
      torus(3.05, 0.055, M('#ffd166'), 0, 0, 0),
      ball(0.26, '#ff4d6d', 3.05, 0, 0),
      ball(0.18, '#22e1c3', -2.2, 2.1, 0),
    );
    at(ring, 0, 0, 0, 1.25, 0.32, 0);
    g.add(ring);
    const jet = at(plane('#ffffff', '#bcd4ff'), -2.35, 1.75, 1.2, 0.5, 0.5, 0.45, 0.42);
    g.add(jet);
    return live(g, (t) => {
      s.rotation.y = -1.15 + t * 0.22;
      ring.rotation.z = t * 0.5;
      jet.position.set(-2.35 + Math.sin(t * 0.9) * 0.3, 1.75 + Math.sin(t * 1.3) * 0.18, 1.2);
      jet.rotation.z = 0.45 + Math.sin(t * 1.3 + 1) * 0.14;
    });
  },
  projects: () => {
    const cb = G(
      box(2.9, 3.7, 0.3, '#ff8a3d', 0, 0, 0, 0.2),
      box(2.5, 3.2, 0.12, satin('#ffffff'), 0, -0.1, 0.2, 0.1),
      box(1.1, 0.42, 0.35, M('#cbd5e1'), 0, 1.75, 0.18, 0.15),
    );
    [0.85, 0.05, -0.75, -1.5].forEach((y, i) => {
      cb.add(box(0.42, 0.42, 0.1, ['#22c55e', '#22c55e', '#3b82f6', '#cbd5e1'][i], -0.8, y, 0.3, 0.1));
      if (i < 2) cb.add(at(check(1, '#ffffff'), -0.8, y, 0.4, 0, 0, 0, 0.2));
      cb.add(box(1.25 - i * 0.16, 0.18, 0.08, '#d5def0', 0.3 - i * 0.08, y, 0.3, 0.08));
    });
    const ship = at(rocket(), 1.5, 0.45, 1.3, 0.1, -0.2, -0.42, 0.92);
    const g = G(at(cb, -1.05, 0, 0, -0.08, 0.38, 0.05), ship);
    const clouds = [];
    [
      [0.6, -1.9, 1, 0.5],
      [1.15, -2.15, 1.3, 0.42],
      [0.15, -2.2, 1.1, 0.38],
      [0.75, -2.35, 1.6, 0.4],
      [1.6, -2.3, 0.9, 0.3],
    ].forEach(([x, y, z, s]) => clouds.push(ball(s, M('#f1f5ff', { roughness: 0.7, clearcoat: 0.2 }), x, y, z)));
    g.add(...clouds);
    const fire = ship.children.slice(-2);
    const tall = fire.map((f) => f.scale.y);
    return live(g, (t) => {
      const up = Math.sin(t * 1.6);
      ship.position.set(1.5 + up * 0.09, 0.5 + up * 0.2, 1.3);
      ship.rotation.y = -0.2 + Math.sin(t * 0.8) * 0.35;
      fire.forEach((f, i) => (f.scale.y = tall[i] * (1 + 0.16 * Math.sin(t * 23 + i) + 0.1 * Math.sin(t * 37))));
      clouds.forEach((c, i) => c.scale.setScalar(1 + 0.1 * Math.sin(t * 2.2 + i * 1.7)));
      cb.rotation.y = 0.38 + Math.sin(t * 0.7) * 0.08;
    });
  },
  people: () => {
    const spots = [
      ['#38bdf8', 0, 0, 1.2, 1.25],
      ['#a78bfa', -1.75, 0.1, 0.1, 1],
      ['#ff5d8f', 1.75, 0.1, 0.1, 1],
      ['#2dd4bf', -3.1, 0.2, -1, 0.8],
      ['#ffb020', 3.1, 0.2, -1, 0.8],
      ['#60a5fa', -0.95, 1.1, -1.3, 0.8],
      ['#e879f9', 0.95, 1.1, -1.3, 0.8],
    ];
    const crowd = spots.map(([c, x, y, z, s]) => at(person(c), x, y, z, 0, 0, 0, s));
    const ring = torus(1, 0.055, '#ffffff', 0, 0, 0);
    const mark = at(
      G(
        at(cyl(0.42, 0.42, 0.16, '#10d9a0', 0, 0, 0), 0, 0, 0, Math.PI / 2),
        at(check(1, satin('#ffffff')), 0, 0, 0.16, 0, 0, 0, 0.36),
      ),
      0,
      0,
      0,
    );
    // The ring goes from one person to the next; whoever it finds steps forward and gets a tick.
    const tour = [0, 2, 6, 5, 1];
    const put = (i) => {
      const [, x, y, z, s] = spots[i];
      return [x, y + 0.62 * s, z + 0.9, s * 1.4];
    };
    return live(G(...crowd, ring, mark), (t) => {
      const k = t / 2.4 + 0.5;
      const n = Math.floor(k);
      const f = k % 1;
      const go = Math.min(1, f / 0.4);
      const e = go * go * (3 - 2 * go);
      const a = put(tour[(n + tour.length - 1) % tour.length]);
      const b = put(tour[n % tour.length]);
      const p = a.map((v, i) => v + (b[i] - v) * e);
      ring.position.set(p[0], p[1], p[2]);
      ring.scale.setScalar(p[3]);
      const found = Math.sin(Math.min(1, Math.max(0, (f - 0.4) / 0.6)) * Math.PI) ** 0.5;
      mark.position.set(p[0] + p[3] * 0.72, p[1] + p[3] * 0.72, p[2] + 0.15);
      mark.scale.setScalar(Math.max(0.001, found));
      crowd.forEach((o, i) => {
        o.position.z = spots[i][3] + (i === tour[n % tour.length] ? found * 0.45 : 0);
        o.rotation.y = Math.sin(t * 0.8 + i) * 0.3;
      });
    });
  },
  questions: () => {
    const card = G(
      box(2.7, 3.1, 0.28, satin('#ffffff'), 0, 0, 0, 0.25),
      box(1.7, 0.22, 0.08, '#c4b5fd', -0.25, 1.05, 0.18, 0.1),
    );
    [0.4, -0.3, -1.0].forEach((y, i) => {
      card.add(at(torus(0.17, 0.05, i === 1 ? '#8b5cf6' : '#cbd5e1', 0, 0, 0), -0.9, y, 0.18));
      if (i === 1) card.add(ball(0.12, '#8b5cf6', -0.9, y, 0.18));
      card.add(box(1.35 - i * 0.2, 0.18, 0.08, i === 1 ? '#a78bfa' : '#dbe1ee', 0.2 - i * 0.1, y, 0.18, 0.08));
    });
    const b1 = bubble(2.6, 1.9, '#ffb020', -1);
    const q = text('?', 1.25, '#ffffff');
    const b2 = bubble(1.9, 1.3, '#8b5cf6', 1);
    const d = G(...[-0.45, 0, 0.45].map((x) => ball(0.15, '#ffffff', x, 0, 0.32)));
    const ask = at(G(b1, at(q, 0, 0.12, 0.42, 0, 0, 0, 1.15)), -1.35, 0.95, 1.1, 0, 0.3, 0.06);
    const say = at(G(b2, d), -1.3, -1.75, 1.2, 0, 0.3, -0.05);
    return live(G(at(card, 1.0, -0.55, 0, 0, -0.35, -0.05), ask, say), (t) => {
      ask.position.y = 0.95 + Math.sin(t * 1.5) * 0.12;
      ask.rotation.z = 0.06 + Math.sin(t * 1.1) * 0.06;
      say.position.y = -1.75 + Math.sin(t * 1.5 + 2) * 0.1;
      d.children.forEach((o, i) => (o.position.y = Math.max(0, Math.sin(t * 5 - i * 0.9)) * 0.17));
      card.rotation.y = -0.35 + Math.sin(t * 0.7) * 0.12;
    });
  },
  automation: () => {
    const big = at(gear(1.55, 12, '#0ea5e9'), 0, 0, 0);
    const mid = at(gear(0.95, 9, '#6366f1'), 2.4, -1.35, 0.35);
    const small = at(gear(0.62, 8, '#22d3ee'), 2.2, 1.05, -0.2);
    const zap = at(bolt(), 0.55, 0.75, 1.6, 0, -0.3, -0.12, 1.02);
    const post = at(envelope('#ffffff', '#a5b4fc'), -1.25, -1.95, 1.5, -0.15, 0.4, -0.1, 0.52);
    return live(G(at(G(big, mid, small), -0.95, 0.4, 0, 0, 0.35, 0), zap, post), (t) => {
      big.rotation.z = t * 0.5;
      mid.rotation.z = 0.28 - (t * 0.5 * 12) / 9;
      small.rotation.z = -(t * 0.5 * 12) / 8;
      const beat = Math.max(0, Math.sin(t * 2.4)) ** 6;
      zap.scale.setScalar(1.02 + beat * 0.14);
      zap.rotation.y = -0.3 + Math.sin(t * 1.2) * 0.25;
      post.position.set(-1.25 + Math.sin(t * 0.9) * 0.35, -1.95 + Math.sin(t * 1.8) * 0.08, 1.5);
    });
  },
  reports: () => {
    const bars = [];
    const b = G(box(5.2, 0.3, 2.6, '#f5f3ff', 0, -0.15, 0, 0.14));
    [
      ['#a855f7', 0.9],
      ['#d946ef', 1.6],
      ['#6366f1', 1.25],
      ['#3b82f6', 2.35],
      ['#22d3ee', 3.1],
    ].forEach(([c, h], i) => bars.push([box(0.68, h, 0.68, c, -1.95 + i * 0.97, h / 2, -0.35, 0.14), h]));
    b.add(...bars.map((x) => x[0]));
    const line = [
      [-2.1, 1.5, 0.35],
      [-1, 2.15, 0.35],
      [0, 1.95, 0.35],
      [1, 3.0, 0.35],
      [2.0, 3.8, 0.35],
    ];
    b.add(tube(line, 0.07, '#ffb020'));
    const dots = line.map(([x, y, z]) => ball(0.15, '#ffffff', x, y, z));
    b.add(...dots);
    const pie = donut(
      [
        [0.42, '#ff5c8a'],
        [0.33, '#ffc22e'],
        [0.25, '#22c1a4'],
      ],
      1.0,
      0.42,
    );
    return live(G(at(b, 0.1, -1.9, 0, 0.18, -0.38, 0), at(G(pie), -1.6, 1.45, 1.1, 0, 0.35, 0)), (t) => {
      bars.forEach(([o, h], i) => {
        const k = 1 - 0.13 * (1 + Math.sin(t * 1.5 - i * 0.9));
        o.scale.y = k;
        o.position.y = (h * k) / 2;
      });
      dots.forEach((o, i) => o.scale.setScalar(1 + 0.45 * Math.max(0, Math.sin(t * 2.4 - i * 0.8)) ** 4));
      pie.rotation.z = 0.2 + t * 0.55;
      b.rotation.y = -0.38 + Math.sin(t * 0.5) * 0.14;
    });
  },
  settings: () => {
    const sliders = [];
    const p = G(box(3.9, 3.2, 0.35, satin('#ffffff'), 0, 0, 0, 0.3));
    [
      [0.85, '#3b82f6', 0.7],
      [0, '#14b8a6', -0.35],
      [-0.85, '#f59e0b', 0.95],
    ].forEach(([y, c, x]) => {
      p.add(box(3.0, 0.2, 0.12, '#dbe4f3', 0, y, 0.2, 0.1));
      const fill = box(1, 0.22, 0.16, c, 0, y, 0.21, 0.1);
      const knob = at(G(ball(0.32, '#ffffff', 0, 0, 0), torus(0.3, 0.05, c, 0, 0, 0.12)), x, y, 0.3);
      p.add(fill, knob);
      sliders.push((v) => {
        knob.position.x = v;
        fill.scale.x = v + 1.5;
        fill.position.x = (v - 1.5) / 2;
      });
      sliders.at(-1)(x);
    });
    const sw = G(box(1.7, 0.85, 0.4, '#22c55e', 0, 0, 0, 0.4), ball(0.36, '#ffffff', 0.42, 0, 0.18));
    const g1 = at(gear(0.95, 10, '#64748b', '#e2e8f0'), -1.85, -1.15, 1.2, 0, 0.3, 0.2);
    const g2 = at(gear(0.5, 8, '#3b82f6'), -1.95, 1.5, 0.8, 0, 0.3, 0);
    const thumb = sw.children[1];
    return live(G(at(p, 0.35, 0.15, 0, 0, -0.35, 0.03), g1, at(sw, 1.6, -1.95, 1.2, 0, -0.35, 0.05), g2), (t) => {
      sliders.forEach((f, i) => f([0.55, -0.2, 0.6][i] + Math.sin(t * (0.7 + i * 0.2) + i * 2) * 0.6));
      g1.rotation.z = t * 0.6;
      g2.rotation.z = -t * 1.1;
      thumb.position.x = 0.42 * Math.tanh(Math.sin(t * 0.9) * 9);
      p.rotation.y = -0.35 + Math.sin(t * 0.6) * 0.1;
    });
  },
  help: () => {
    const buoy = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const t = torus(1.5, 0.52, i % 2 ? '#ffffff' : '#ff4d6d', 0, 0, 0, Math.PI / 4 + 0.004);
      t.rotation.z = (i * Math.PI) / 4 + 0.39;
      buoy.add(t);
    }
    const rope = torus(2.12, 0.05, '#fde68a', 0, 0, 0);
    buoy.add(rope);
    const ask = at(
      G(bubble(2.5, 1.85, '#0ea5e9', -1), at(text('?', 1.4, '#ffffff'), 0, 0.12, 0.42)),
      1.5,
      1.2,
      1.4,
      0,
      -0.3,
      0.05,
      0.95,
    );
    const done = at(
      G(bubble(1.5, 1.05, '#ffc22e', 1), at(check(1, '#ffffff'), 0, 0, 0.36, 0, 0, 0, 0.5)),
      1.75,
      -1.65,
      1.5,
      0,
      -0.3,
      -0.05,
    );
    return live(G(at(buoy, -0.65, -0.35, 0, -0.12, 0.42, 0.1), ask, done), (t) => {
      buoy.rotation.set(-0.12 + Math.sin(t * 1.1) * 0.1, 0.42 + Math.sin(t * 0.8) * 0.16, 0.1 + t * 0.18);
      buoy.position.y = -0.35 + Math.sin(t * 1.4) * 0.12;
      ask.position.y = 1.2 + Math.sin(t * 1.5) * 0.12;
      done.position.y = -1.65 + Math.sin(t * 1.5 + 2) * 0.1;
    });
  },
  security: () => {
    const sh = (k) => (s) => {
      s.moveTo(0, 1.9 * k);
      s.bezierCurveTo(0.7 * k, 1.5 * k, 1.2 * k, 1.35 * k, 1.65 * k, 1.35 * k);
      s.bezierCurveTo(1.7 * k, -0.3 * k, 1.1 * k, -1.4 * k, 0, -2 * k);
      s.bezierCurveTo(-1.1 * k, -1.4 * k, -1.7 * k, -0.3 * k, -1.65 * k, 1.35 * k);
      s.bezierCurveTo(-1.2 * k, 1.35 * k, -0.7 * k, 1.5 * k, 0, 1.9 * k);
    };
    const s = G(
      extr(sh(1), 0.4, '#1d4ed8', 0.12),
      at(extr(sh(0.78), 0.2, '#38bdf8', 0.08), 0, 0, 0.32),
      at(check(1.15, '#ffffff'), 0, 0, 0.62),
    );
    const lock = G(
      box(1.5, 1.25, 0.65, '#ffc22e', 0, 0, 0, 0.22),
      torus(0.48, 0.12, M('#cbd5e1'), 0, 0.68, 0, Math.PI),
      cyl(0.12, 0.12, 0.25, M('#cbd5e1'), -0.48, 0.6, 0),
      cyl(0.12, 0.12, 0.25, M('#cbd5e1'), 0.48, 0.6, 0),
      ball(0.16, '#7c4a00', 0, 0.08, 0.3),
      box(0.13, 0.4, 0.1, '#7c4a00', 0, -0.15, 0.32, 0.05),
    );
    const key = G(
      torus(0.42, 0.14, M('#e2e8f0'), 0, 0, 0),
      box(1.5, 0.2, 0.2, M('#e2e8f0'), 1.2, 0, 0, 0.08),
      box(0.18, 0.42, 0.18, M('#e2e8f0'), 1.6, -0.25, 0, 0.05),
      box(0.18, 0.34, 0.18, M('#e2e8f0'), 1.25, -0.22, 0, 0.05),
    );
    at(lock, 1.7, -1.35, 1.4, 0, -0.35, 0.05);
    at(key, -2.35, -1.6, 1.5, 0, 0.3, 0.35);
    return live(G(at(s, -0.35, 0.15, 0, 0, 0.32, 0), lock, key), (t) => {
      s.rotation.y = 0.32 + Math.sin(t * 0.9) * 0.4;
      lock.position.y = -1.35 + Math.sin(t * 1.6) * 0.1;
      key.position.x = -2.35 + Math.sin(t * 1.2) * 0.2;
      key.rotation.x = Math.sin(t * 1.2) * 0.8;
    });
  },
  invitations: () => {
    const t = tube(
      [
        [-3, -1.7, 0],
        [-2, -0.7, 0.2],
        [-0.9, -0.95, 0.4],
        [-0.2, 0.05, 0.5],
        [0.4, 0.5, 0.6],
      ],
      0.05,
      '#ffb3c7',
    );
    const e1 = at(envelope('#ffffff', '#ff8fab'), -1.05, -0.95, 0.4, -0.12, 0.38, -0.08);
    const e2 = at(envelope('#ffe9d6', '#ffb020'), 0.75, -1.75, -0.4, -0.12, -0.2, 0.12, 0.72);
    const jet = at(plane('#ffffff', '#8ab6ff'), 1.0, 1.05, 1.0, 0.75, 0.25, 0.42, 1.12);
    return live(G(e1, e2, jet, t), (s) => {
      jet.position.set(1 + Math.sin(s * 1.1) * 0.25, 1.05 + Math.sin(s * 1.7) * 0.2, 1);
      jet.rotation.set(0.75 + Math.sin(s * 1.1) * 0.3, 0.25, 0.42 + Math.cos(s * 1.7) * 0.12);
      e1.position.y = -0.95 + Math.sin(s * 1.4) * 0.08;
      e1.rotation.y = 0.38 + Math.sin(s * 0.8) * 0.16;
      e2.position.y = -1.75 + Math.sin(s * 1.4 + 1.5) * 0.08;
    });
  },
  connect: () => {
    const cube = (c, l) => G(box(1.7, 1.7, 1.7, c, 0, 0, 0, 0.3), at(l, 0, 0, 0.98));
    const ends = [
      ['#ff8a3d', -2.35, 1.35, -0.6, 0.4],
      ['#22c1a4', 2.3, 1.5, -0.5, -0.5],
      ['#a855f7', -2.1, -1.65, 0.3, 0.5],
      ['#ff4d6d', 2.2, -1.5, 0.4, -0.5],
    ];
    const cubes = ends.map(([c, x, y, z, ry]) =>
      at(cube(c, ball(0.3, '#ffffff', 0, 0, -0.1)), x, y, z, 0.2, ry, 0, 0.62),
    );
    const ways = ends.map(([, x, y]) => [
      [0, 0.1, 0.1],
      [x * 0.5, y * 0.35, -0.1],
      [x, y, -0.3],
    ]);
    const badge = logo();
    const middle = at(badge.all, 0, 0.05, 0.6, 0, 0, 0, 0.46);
    const curves = ways.map((w) => new THREE.CatmullRomCurve3(w.map((p) => new THREE.Vector3(...p))));
    // What arrives travels along the wires into the middle.
    const parcels = ends.map(([c]) => ball(0.17, M(c, { emissive: c, emissiveIntensity: 0.6 }), 0, 0, 0));
    return live(G(middle, ...cubes, ...ways.map((w) => tube(w, 0.09, M('#c7d2e8'))), G(...parcels)), (t) => {
      badge.play(t);
      cubes.forEach((o, i) =>
        o.rotation.set(0.2 + Math.sin(t + i) * 0.15, ends[i][4] + Math.sin(t * 0.7 + i * 2) * 0.5, 0),
      );
      parcels.forEach((o, i) => curves[i].getPoint(1 - ((t * 0.45 + i * 0.27) % 1), o.position));
    });
  },
  empty: () => {
    const g = new THREE.Group();
    const c = '#ffb86b',
      d = '#f59e42';
    g.add(
      box(3, 0.16, 2.4, d, 0, -1.1, 0, 0.06),
      box(3, 1.9, 0.16, c, 0, -0.2, 1.12, 0.06),
      box(3, 1.9, 0.16, d, 0, -0.2, -1.12, 0.06),
      box(0.16, 1.9, 2.4, d, -1.42, -0.2, 0, 0.06),
      box(0.16, 1.9, 2.4, d, 1.42, -0.2, 0, 0.06),
    );
    const f = (w, dd, x, z, rx, rz) => at(box(w, 0.12, dd, c, 0, 0, 0, 0.05), x, 0.72, z, rx, 0, rz);
    g.add(f(3, 1.0, 0, 1.5, 0.7, 0), f(1.0, 2.4, -1.85, 0, 0, 0.6), f(1.0, 2.4, 1.85, 0, 0, -0.6));
    const planet = at(
      G(ball(0.62, '#7c9cff', 0, 0, 0), at(torus(0.98, 0.07, M('#ffd166'), 0, 0, 0), 0, 0, 0, 1.2, 0.35, 0)),
      0.05,
      1.25,
      0.3,
    );
    const jet = at(plane('#ffffff', '#b7ccff'), 1.75, 1.75, 0.6, 0.6, 0.3, 0.4, 0.42);
    const o1 = ball(0.2, '#ff5c8a', -1.4, 1.75, 0.3);
    const o2 = ball(0.13, '#22c1a4', -0.85, 2.35, 0);
    return live(G(at(g, 0, -1.05, 0, 0.28, -0.5, 0), planet, jet, o1, o2), (t) => {
      planet.position.y = 1.25 + Math.sin(t * 1.3) * 0.16;
      planet.rotation.z = Math.sin(t * 0.8) * 0.2;
      jet.position.y = 1.75 + Math.sin(t * 1.7) * 0.15;
      o1.position.y = 1.75 + Math.sin(t * 1.1 + 1) * 0.2;
      o2.position.y = 2.35 + Math.sin(t * 1.5 + 2) * 0.15;
    });
  },
  success: () => {
    const star = extr(
      (s) => {
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12,
            R = i % 2 ? 1.72 : 2.0;
          i ? s.lineTo(Math.cos(a) * R, Math.sin(a) * R) : s.moveTo(R, 0);
        }
        s.closePath();
      },
      0.45,
      '#12b981',
      0.14,
    );
    const rib = (x, z) =>
      at(
        extr(
          poly([
            [-0.45, 1.1],
            [0.45, 1.1],
            [0.45, -1.1],
            [0, -0.7],
            [-0.45, -1.1],
          ]),
          0.15,
          '#0b8a68',
          0.05,
        ),
        x,
        -2.0,
        -0.35,
        0,
        0,
        z,
      );
    const seal = at(
      G(
        star,
        at(cyl(1.42, 1.42, 0.2, satin('#ffffff'), 0, 0, 0), 0, 0, 0.42, Math.PI / 2, 0, 0),
        at(check(1.2, '#12b981'), 0, -0.05, 0.66),
        rib(-0.65, -0.28),
        rib(0.65, 0.28),
      ),
      0,
      0.4,
      0,
      0,
      0.3,
      0,
    );
    const confetti = bits(26, 2.75, ['#ffc22e', '#ff4d6d', '#3b82f6', '#a855f7', '#22d3ee'], 11);
    const home = confetti.children.map((o) => o.position.y);
    return live(G(seal, confetti), (t) => {
      seal.rotation.y = 0.3 + Math.sin(t * 1.1) * 0.35;
      star.rotation.z = t * 0.3;
      confetti.children.forEach((o, i) => {
        o.position.y = home[i] + Math.sin(t * 1.4 + i) * 0.14;
        o.rotation.x = t + i;
      });
    });
  },
  bell: () => {
    const p = new THREE.SplineCurve(
      [
        [0.001, 1.55],
        [0.5, 1.45],
        [0.85, 0.95],
        [1.0, 0.1],
        [1.2, -0.75],
        [1.6, -1.15],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    ).getPoints(80);
    const b = G(
      mesh(new THREE.LatheGeometry(p, 96), M('#ffb020', { side: 2 })),
      torus(1.6, 0.13, '#ff9500', 0, 0, 0),
      ball(0.4, '#e67700', 0, -1.35, 0),
      torus(0.26, 0.09, '#ff9500', 0, 1.75, 0),
    );
    b.children[1].position.y = -1.15;
    b.children[1].rotation.x = Math.PI / 2;
    const swing = at(G(at(b, 0, -1.7, 0)), -0.2, 1.9, 0, 0.15, 0, 0.1, 1.12);
    const clapper = b.children[2];
    const model = G(
      swing,
      at(G(ball(0.7, '#ff4d6d', 0, 0, 0), at(text('1', 0.65, '#ffffff'), 0, 0, 0.68)), 1.45, 1.35, 1.0),
      at(torus(2.4, 0.06, '#ffd98a', 0, 0, 0, 0.9), -0.2, 0, -0.3, 0, 0, 2.7),
      at(torus(2.4, 0.06, '#ffd98a', 0, 0, 0, 0.9), -0.2, 0, -0.3, 0, 0, -0.55),
    );
    return live(model, (t) => {
      const ring = Math.sin(t * 5.2) * (0.35 + 0.65 * Math.max(0, Math.sin(t * 0.9)));
      swing.rotation.z = 0.1 + ring * 0.2;
      clapper.position.x = -ring * 0.45;
    });
  },
  trouble: () => {
    const cone = new THREE.Group();
    const R = (y) => 1.25 - (y + 1.6) * 0.335;
    for (let i = 0; i < 5; i++) {
      const y0 = -1.6 + i * 0.68,
        y1 = y0 + 0.68;
      cone.add(cyl(R(y1), R(y0), 0.681, i % 2 ? '#ffffff' : '#ff6b35', 0, (y0 + y1) / 2, 0));
    }
    cone.add(box(3.1, 0.3, 3.1, '#e8501f', 0, -1.75, 0, 0.14));
    const model = G(
      at(cone, -0.7, 0, 0, 0.15, 0.5, 0.04),
      at(
        G(
          extr(
            poly([
              [0, 1],
              [1.1, -0.85],
              [-1.1, -0.85],
            ]),
            0.25,
            '#ffc22e',
            0.18,
          ),
          at(text('!', 0.95, '#5b3a00'), 0, -0.12, 0.38),
        ),
        1.6,
        0.95,
        1.2,
        0,
        -0.35,
        0.08,
      ),
    );
    const sign = model.children[1];
    return live(model, (t) => {
      sign.position.y = 0.95 + Math.sin(t * 1.6) * 0.12;
      sign.rotation.z = 0.08 + Math.sin(t * 2.1) * 0.1;
      cone.rotation.y = 0.5 + Math.sin(t * 0.6) * 0.25;
    });
  },
};

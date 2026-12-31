import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import fontJson from './helvetiker_bold.typeface.json';
import land from './land.json';
const font = new Font(fontJson);
const W = 1000,
  H = 840,
  SS = 2;
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(W * SS, H * SS, false);
r.setClearColor(0, 0);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFShadowMap;
r.toneMapping = THREE.NeutralToneMapping;
r.toneMappingExposure = 0.92;
const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture;

const M = (c, o = {}) =>
  new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.18,
    ...o,
  });
const metal = (c) => M(c, { metalness: 0.75, roughness: 0.22 });
const glass = (c, op = 0.3) =>
  M(c, { transparent: true, opacity: op, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
const mesh = (g, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
};
const box = (w, h, d, c, x, y, z, rad = 0.12) =>
  mesh(
    new RoundedBoxGeometry(w, h, d, 6, Math.min(rad, w / 2.01, h / 2.01, d / 2.01)),
    c.isMaterial ? c : M(c),
    x,
    y,
    z,
  );
const ball = (s, c, x, y, z) => mesh(new THREE.SphereGeometry(s, 64, 48), c.isMaterial ? c : M(c), x, y, z);
const cyl = (a, b, h, c, x, y, z) => mesh(new THREE.CylinderGeometry(a, b, h, 72), c.isMaterial ? c : M(c), x, y, z);
const torus = (R, t, c, x, y, z, arc = Math.PI * 2) =>
  mesh(new THREE.TorusGeometry(R, t, 32, 160, arc), c.isMaterial ? c : M(c), x, y, z);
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
    bevelSegments: 8,
    curveSegments: 48,
  });
  g.center();
  return mesh(g, c.isMaterial ? c : M(c));
};
const text = (t, size, c) => {
  const g = new TextGeometry(t, {
    font,
    size,
    depth: size * 0.28,
    bevelEnabled: true,
    bevelSize: size * 0.04,
    bevelThickness: size * 0.05,
    bevelSegments: 6,
    curveSegments: 24,
  });
  g.center();
  return mesh(g, c.isMaterial ? c : M(c));
};
const tube = (pts, rad, c) =>
  mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 120, rad, 20),
    c.isMaterial ? c : M(c),
  );
const poly = (p) => (s) => {
  p.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
};

const person = (c, s = 1) => {
  const g = G(
    mesh(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.62, 0],
          [0.72, 0.1],
          [0.7, 0.35],
          [0.5, 0.95],
          [0.3, 1.32],
          [0, 1.42],
        ]
          .map(([x, y]) => new THREE.Vector2(x, y))
          .reduce((a, p, i, all) => {
            if (i === 0) return new THREE.SplineCurve(all).getPoints(60);
            return a;
          }, []),
        72,
      ),
      M(c),
    ),
    ball(0.46, M('#ffe1cc', { roughness: 0.45 }), 0, 1.72, 0),
  );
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
    cyl(0.44, 0.34, 0.25, metal('#64748b'), 0, -1.12, 0),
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
    torus(0.3, 0.08, metal('#cbd5e1'), 0, 0, 0),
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
  return G(box(2.9, 1.9, 0.26, c, 0, 0, 0, 0.14), flap, ball(0.2, '#ff4d6d', 0, -0.12, 0.28));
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
    cyl(0.15, 0.15, 0.4, metal('#e2e8f0'), 0, -1.35, 0),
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
const base = (R, c1, c2) => G(cyl(R, R * 1.03, 0.28, c1, 0, -0.14, 0), cyl(R * 1.18, R * 1.22, 0.2, c2, 0, -0.4, 0));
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

export const SCENES = {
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
      torus(3.05, 0.055, metal('#ffd166'), 0, 0, 0),
      ball(0.26, '#ff4d6d', 3.05, 0, 0),
      ball(0.18, '#22e1c3', -2.2, 2.1, 0),
    );
    at(ring, 0, 0, 0, 1.25, 0.32, 0);
    g.add(ring);
    g.add(at(plane('#ffffff', '#bcd4ff'), -2.35, 1.75, 1.2, 0.5, 0.5, 0.45, 0.42));
    return g;
  },
  projects: () => {
    const cb = G(
      box(2.9, 3.7, 0.3, '#ff8a3d', 0, 0, 0, 0.2),
      box(2.5, 3.2, 0.12, '#ffffff', 0, -0.1, 0.2, 0.1),
      box(1.1, 0.42, 0.35, metal('#cbd5e1'), 0, 1.75, 0.18, 0.15),
    );
    [0.85, 0.05, -0.75, -1.5].forEach((y, i) => {
      cb.add(box(0.42, 0.42, 0.1, ['#22c55e', '#22c55e', '#3b82f6', '#cbd5e1'][i], -0.8, y, 0.3, 0.1));
      if (i < 2) cb.add(at(check(1, '#ffffff'), -0.8, y, 0.4, 0, 0, 0, 0.2));
      cb.add(box(1.25 - i * 0.16, 0.18, 0.08, '#d5def0', 0.3 - i * 0.08, y, 0.3, 0.08));
    });
    const g = G(at(cb, -1.05, 0, 0, -0.08, 0.38, 0.05), at(rocket(), 1.5, 0.45, 1.3, 0.1, -0.2, -0.42, 0.92));
    [
      [0.6, -1.9, 1, 0.5],
      [1.15, -2.15, 1.3, 0.42],
      [0.15, -2.2, 1.1, 0.38],
      [0.75, -2.35, 1.6, 0.4],
      [1.6, -2.3, 0.9, 0.3],
    ].forEach(([x, y, z, s]) => g.add(ball(s, M('#f1f5ff', { roughness: 0.7, clearcoat: 0.2 }), x, y, z)));
    return g;
  },
  people: () => {
    const b = base(2.75, '#12b98a', '#0b7f68');
    const cs = [
      ['#3b82f6', -1.5, 0.3],
      ['#ff8a3d', -0.55, -0.9],
      ['#a855f7', 0.75, -0.85],
      ['#ff4d6d', 1.6, 0.35],
      ['#ffc22e', 0.05, 0.75],
    ];
    cs.forEach(([c, x, z]) => b.add(at(person(c, 0.86), x, 0, z)));
    return G(at(b, -0.35, -1.6, 0, 0.12, 0, 0), at(lens('#0f766e'), 1.75, 1.35, 1.9, -0.05, -0.35, -0.55, 0.92));
  },
  questions: () => {
    const card = G(
      box(2.7, 3.1, 0.28, '#ffffff', 0, 0, 0, 0.25),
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
    return G(
      at(card, 1.0, -0.55, 0, 0, -0.35, -0.05),
      at(G(b1, at(q, 0, 0.12, 0.42)), -1.35, 0.95, 1.1, 0, 0.3, 0.06),
      at(G(b2, d), -1.3, -1.75, 1.2, 0, 0.3, -0.05),
    );
  },
  automation: () =>
    G(
      at(gear(1.55, 12, '#0ea5e9'), -0.95, 0.4, 0, 0, 0.35, 0.1),
      at(gear(0.95, 9, '#6366f1'), 1.45, -0.95, 0.35, 0, 0.35, 0.28),
      at(gear(0.62, 8, '#22d3ee'), 1.25, 1.45, -0.2, 0, 0.35, 0),
      at(bolt(), 0.55, 0.75, 1.6, 0, -0.3, -0.12, 1.02),
      at(envelope('#ffffff', '#a5b4fc'), -1.25, -1.95, 1.5, -0.15, 0.4, -0.1, 0.52),
    ),
  reports: () => {
    const b = G(box(5.2, 0.3, 2.6, '#f5f3ff', 0, -0.15, 0, 0.14));
    [
      ['#a855f7', 0.9],
      ['#d946ef', 1.6],
      ['#6366f1', 1.25],
      ['#3b82f6', 2.35],
      ['#22d3ee', 3.1],
    ].forEach(([c, h], i) => b.add(box(0.68, h, 0.68, c, -1.95 + i * 0.97, h / 2, -0.35, 0.14)));
    const line = [
      [-2.1, 1.5, 0.35],
      [-1, 2.15, 0.35],
      [0, 1.95, 0.35],
      [1, 3.0, 0.35],
      [2.0, 3.8, 0.35],
    ];
    b.add(tube(line, 0.07, '#ffb020'));
    line.forEach(([x, y, z]) => b.add(ball(0.15, '#ffffff', x, y, z)));
    return G(
      at(b, 0.1, -1.9, 0, 0.18, -0.38, 0),
      at(
        donut(
          [
            [0.42, '#ff5c8a'],
            [0.33, '#ffc22e'],
            [0.25, '#22c1a4'],
          ],
          1.0,
          0.42,
        ),
        -1.6,
        1.45,
        1.1,
        0,
        0.35,
        0.2,
      ),
    );
  },
  settings: () => {
    const p = G(box(3.9, 3.2, 0.35, '#ffffff', 0, 0, 0, 0.3));
    [
      [0.85, '#3b82f6', 0.7],
      [0, '#14b8a6', -0.35],
      [-0.85, '#f59e0b', 0.95],
    ].forEach(([y, c, x]) => {
      p.add(box(3.0, 0.2, 0.12, '#dbe4f3', 0, y, 0.2, 0.1));
      const w = x + 1.5;
      p.add(box(w, 0.22, 0.16, c, -1.5 + w / 2, y, 0.21, 0.1));
      p.add(ball(0.32, '#ffffff', x, y, 0.3), torus(0.3, 0.05, c, x, y, 0.42));
    });
    const sw = G(box(1.7, 0.85, 0.4, '#22c55e', 0, 0, 0, 0.4), ball(0.36, '#ffffff', 0.42, 0, 0.18));
    return G(
      at(p, 0.35, 0.15, 0, 0, -0.35, 0.03),
      at(gear(0.95, 10, '#64748b', '#e2e8f0'), -1.85, -1.15, 1.2, 0, 0.3, 0.2),
      at(sw, 1.6, -1.95, 1.2, 0, -0.35, 0.05),
      at(gear(0.5, 8, '#3b82f6'), -1.95, 1.5, 0.8, 0, 0.3, 0),
    );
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
    return G(
      at(buoy, -0.65, -0.35, 0, -0.12, 0.42, 0.1),
      at(
        G(bubble(2.5, 1.85, '#0ea5e9', -1), at(text('?', 1.2, '#ffffff'), 0, 0.12, 0.42)),
        1.5,
        1.2,
        1.4,
        0,
        -0.3,
        0.05,
        0.95,
      ),
      at(
        G(bubble(1.5, 1.05, '#ffc22e', 1), at(check(1, '#ffffff'), 0, 0, 0.36, 0, 0, 0, 0.5)),
        1.75,
        -1.65,
        1.5,
        0,
        -0.3,
        -0.05,
      ),
    );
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
      torus(0.48, 0.12, metal('#cbd5e1'), 0, 0.68, 0, Math.PI),
      cyl(0.12, 0.12, 0.25, metal('#cbd5e1'), -0.48, 0.6, 0),
      cyl(0.12, 0.12, 0.25, metal('#cbd5e1'), 0.48, 0.6, 0),
      ball(0.16, '#7c4a00', 0, 0.08, 0.3),
      box(0.13, 0.4, 0.1, '#7c4a00', 0, -0.15, 0.32, 0.05),
    );
    const key = G(
      torus(0.42, 0.14, metal('#e2e8f0'), 0, 0, 0),
      box(1.5, 0.2, 0.2, metal('#e2e8f0'), 1.2, 0, 0, 0.08),
      box(0.18, 0.42, 0.18, metal('#e2e8f0'), 1.6, -0.25, 0, 0.05),
      box(0.18, 0.34, 0.18, metal('#e2e8f0'), 1.25, -0.22, 0, 0.05),
    );
    return G(
      at(s, -0.35, 0.15, 0, 0, 0.32, 0),
      at(lock, 1.7, -1.35, 1.4, 0, -0.35, 0.05),
      at(key, -2.35, -1.6, 1.5, 0, 0.3, 0.35),
    );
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
    return G(
      at(envelope('#ffffff', '#ff8fab'), -1.05, -0.95, 0.4, -0.12, 0.38, -0.08),
      at(envelope('#ffe9d6', '#ffb020'), 0.75, -1.75, -0.4, -0.12, -0.2, 0.12, 0.72),
      at(plane('#ffffff', '#8ab6ff'), 1.0, 1.05, 1.0, 0.75, 0.25, 0.42, 1.12),
      t,
    );
  },
  connect: () => {
    const cube = (c, l) => G(box(1.7, 1.7, 1.7, c, 0, 0, 0, 0.3), at(l, 0, 0, 0.98));
    return G(
      at(cube('#3b82f6', text('S', 0.8, '#ffffff')), 0, 0.15, 0.6, 0.12, -0.35, 0, 1.12),
      at(cube('#ff8a3d', ball(0.3, '#ffffff', 0, 0, -0.1)), -2.35, 1.35, -0.6, 0.2, 0.4, 0, 0.62),
      at(cube('#22c1a4', ball(0.3, '#ffffff', 0, 0, -0.1)), 2.3, 1.5, -0.5, 0.2, -0.5, 0, 0.62),
      at(cube('#a855f7', ball(0.3, '#ffffff', 0, 0, -0.1)), -2.1, -1.65, 0.3, 0.1, 0.5, 0, 0.62),
      at(cube('#ff4d6d', ball(0.3, '#ffffff', 0, 0, -0.1)), 2.2, -1.5, 0.4, 0.1, -0.5, 0, 0.62),
      ...[
        [-2.3, 1.3],
        [2.2, 1.5],
        [-2, -1.6],
        [2.1, -1.4],
      ].map(([x, y]) =>
        tube(
          [
            [0, 0.1, 0.1],
            [x * 0.5, y * 0.35, -0.1],
            [x, y, -0.3],
          ],
          0.09,
          metal('#c7d2e8'),
        ),
      ),
    );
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
    return G(
      at(g, 0, -1.05, 0, 0.28, -0.5, 0),
      at(ball(0.62, '#7c9cff', 0, 0, 0), 0.05, 1.25, 0.3),
      at(torus(0.98, 0.07, metal('#ffd166'), 0, 0, 0), 0.05, 1.25, 0.3, 1.2, 0.35, 0),
      at(plane('#ffffff', '#b7ccff'), 1.75, 1.75, 0.6, 0.6, 0.3, 0.4, 0.42),
      ball(0.2, '#ff5c8a', -1.4, 1.75, 0.3),
      ball(0.13, '#22c1a4', -0.85, 2.35, 0),
    );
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
    return G(
      at(
        G(
          star,
          at(cyl(1.42, 1.42, 0.2, '#ffffff', 0, 0, 0), 0, 0, 0.42, Math.PI / 2, 0, 0),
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
      ),
      bits(26, 2.75, ['#ffc22e', '#ff4d6d', '#3b82f6', '#a855f7', '#22d3ee'], 11),
    );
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
    return G(
      at(b, -0.2, 0, 0, 0.15, 0, 0.28, 1.12),
      at(G(ball(0.7, '#ff4d6d', 0, 0, 0), at(text('1', 0.65, '#ffffff'), 0, 0, 0.68)), 1.45, 1.35, 1.0),
      at(torus(2.4, 0.06, '#ffd98a', 0, 0, 0, 0.9), -0.2, 0, -0.3, 0, 0, 2.7),
      at(torus(2.4, 0.06, '#ffd98a', 0, 0, 0, 0.9), -0.2, 0, -0.3, 0, 0, -0.55),
    );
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
    return G(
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
  },
};
window.names = Object.keys(SCENES);
window.draw = (name) => {
  const sc = new THREE.Scene();
  sc.environment = env;
  sc.environmentIntensity = 0.5;
  const k = new THREE.DirectionalLight('#fff4e6', 2.6);
  k.position.set(-5, 8, 8);
  k.castShadow = true;
  k.shadow.mapSize.set(4096, 4096);
  Object.assign(k.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  k.shadow.radius = 9;
  k.shadow.bias = -0.0004;
  k.shadow.normalBias = 0.03;
  sc.add(k);
  const rim = new THREE.DirectionalLight('#9db8ff', 1.5);
  rim.position.set(6, 3, -4);
  sc.add(rim);
  const o = SCENES[name]();
  sc.add(o);
  // Fit: the camera looks slightly down, and the object fills the frame.
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 100);
  const dir = new THREE.Vector3(0, 0.2, 1).normalize();
  o.updateMatrixWorld(true);
  const pts = [];
  const v = new THREE.Vector3();
  o.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 400)))
      pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).clone());
  });
  let c = new THREE.Vector3(),
    d = 16;
  for (let n = 0; n < 12; n++) {
    cam.position.copy(c).addScaledVector(dir, d);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    pts.forEach((p) => {
      v.copy(p).project(cam);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    });
    const h = Math.tan((13 * Math.PI) / 180) * d;
    const right = new THREE.Vector3(1, 0, 0),
      up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.addScaledVector(right, ((x0 + x1) / 2) * h * (W / H)).addScaledVector(up, ((y0 + y1) / 2) * h);
    d *= Math.max(x1 - x0, y1 - y0) / 1.9;
  }
  cam.position.copy(c).addScaledVector(dir, d);
  cam.lookAt(c);
  r.render(sc, cam);
  return r.domElement.toDataURL('image/png');
};
window.ready = true;

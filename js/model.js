'use strict';
/* キャラクターモデル: 1体 = 1つのスキンメッシュ。関節はなめらかに曲がり、布と髪は揺れる */
const DEG = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const Toon = {
  ramp: null,
  makeRamp() {
    const d = new Uint8Array([118, 118, 150, 205, 250, 255, 255, 255]);
    const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return this.ramp = t;
  },
  mat(opt = {}) {
    const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: this.ramp || this.makeRamp(), side: opt.side ?? THREE.FrontSide });
    const u = m.userData.u = { uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uRim: { value: new THREE.Color(opt.rim ?? 0xffe0b0) }, uRimP: { value: opt.rimP ?? .55 }, uTint: { value: new THREE.Vector4(0, 0, 0, 0) } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uFlash,uTint;uniform vec3 uRim;uniform float uRimP;')
        .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.2);
        rimF *= smoothstep(-0.25, 0.75, normal.y * .7 + normal.x * .45);
        outgoingLight = mix(outgoingLight, uTint.rgb, uTint.a);
        outgoingLight += uRim * smoothstep(.18, .5, rimF) * uRimP;
        outgoingLight = mix(outgoingLight, uFlash.rgb, uFlash.a);
        #include <opaque_fragment>`);
    };
    return m;
  },
  outline(thick = .017, color = 0x1a1230) {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    const u = m.userData.u = { uT: { value: thick } };
    m.onBeforeCompile = s => {
      s.uniforms.uT = u.uT;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;attribute float ol;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * uT * ol;');
    };
    return m;
  }
};

/* ---- 形づくり ---- */
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.si = []; this.sw = []; this.ol = []; this._c = new THREE.Color(); }
  get count() { return this.p.length / 3; }
  /* grid of rings -> smooth surface. rings: fn(u in 0..1 around, r index) -> Vector3 */
  surface(rows, cols, fn, colFn, wFn, { ol = 1, closed = true, flip = false } = {}) {
    const base = this.count, C = cols + 1, pts = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) pts.push(fn(r / rows, c / cols, r, c));
    const at = (r, c) => pts[clamp(r, 0, rows) * C + (closed ? ((c % cols) + cols) % cols : clamp(c, 0, cols))];
    const a = V3(), b = V3(), n = V3(), ctr = V3();
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const p = pts[r * C + c];
      a.subVectors(at(r, c + 1), at(r, c - 1)); b.subVectors(at(r + 1, c), at(r - 1, c)); n.crossVectors(b, a);
      if (n.lengthSq() < 1e-14) { // pole
        const inner = at(r === 0 ? 1 : rows - 1, 0), inner2 = at(r === 0 ? 1 : rows - 1, cols >> 1);
        ctr.addVectors(inner, inner2).multiplyScalar(.5); n.subVectors(p, ctr);
        if (n.lengthSq() < 1e-14) n.set(0, r === 0 ? -1 : 1, 0); n.normalize(); if (flip) n.negate();
      } else n.normalize();
      if (flip) n.negate();
      this.vert(p, n, colFn(r / rows, c / cols, p), wFn(p, r / rows), typeof ol === 'function' ? ol(r / rows) : ol);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const q = base + r * C + c;
      flip ? this.i.push(q, q + 1, q + C, q + 1, q + C + 1, q + C) : this.i.push(q, q + C, q + 1, q + 1, q + C, q + C + 1);
    }
  }
  vert(p, n, col, w, ol) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this._c.set(col); this.c.push(this._c.r, this._c.g, this._c.b); this.ol.push(ol);
    if (typeof w === 'number') { this.si.push(w, 0, 0, 0); this.sw.push(1, 0, 0, 0); } else { this.si.push(w[0], w[1], 0, 0); this.sw.push(1 - w[2], w[2], 0, 0); }
  }
  /* 丸い塊 (superellipsoid: e=1 球, e<1 角ばる) */
  blob(pos, r, col, bone, { e = 1, e2, rot, seg = 14, ol = 1, col2, top } = {}) {
    e2 = e2 ?? e; const m = new THREE.Matrix4(); if (rot) m.makeRotationFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG));
    const P = V3(...pos), sp = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
    this.surface(Math.max(6, seg * .7 | 0), seg, (v, u) => {
      const t = (v - .5) * Math.PI, a = -u * Math.PI * 2, ct = sp(Math.cos(t), e2);
      return V3(r[0] * ct * sp(Math.cos(a), e), r[1] * sp(Math.sin(t), e2), r[2] * ct * sp(Math.sin(a), e)).applyMatrix4(m).add(P);
    }, col2 ? (v => v > (top ?? .5) ? col2 : col) : () => col, () => bone, { ol, flip: true });
  }
  /* y方向の回転体 楕円断面 rows:[y,rx,rz,z,color] */
  lathe(rows, wFn, { seg = 16, x = 0, ol = 1, step = 3, wave } = {}) {
    const n = (rows.length - 1) * step, cat = (k, a) => { const f = clamp(a, 0, 1) * (rows.length - 1), i = Math.min(f | 0, rows.length - 2), t = f - i, g = j => rows[clamp(j, 0, rows.length - 1)][k]; const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2); return .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); };
    this.surface(n, seg, (v, u) => { const a = -u * Math.PI * 2, w = wave ? 1 + wave(v, u) : 1; return V3(x + Math.max(0, cat(1, v)) * Math.cos(a) * w, cat(0, v), cat(3, v) + Math.max(0, cat(2, v)) * Math.sin(a) * w); },
      v => rows[Math.min(rows.length - 1, Math.floor(v * (rows.length - 1) + .001))][4], (p, v) => wFn(p, v), { ol, flip: true });
  }
  /* 任意の曲線にそった管 (角・髪束・武器) */
  tube(pts, rad, col, bone, { seg = 8, flat = 1, steps = 4, ol = 1, up = [0, 0, 1], wFn } = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(...p))), rows = (pts.length - 1) * steps, U = V3(...up), T = V3(), S = V3(), W = V3();
    const rf = typeof rad === 'function' ? rad : typeof rad === 'number' ? () => rad : v => { const f = v * (rad.length - 1), i = Math.min(f | 0, rad.length - 2); return lerp(rad[i], rad[i + 1], f - i); };
    const cf = typeof col === 'function' ? col : () => col;
    this.surface(rows, seg, (v, u) => {
      const P = curve.getPoint(v); curve.getTangent(v, T); S.crossVectors(T, U).normalize(); W.crossVectors(S, T).normalize();
      const a = u * Math.PI * 2, r = rf(v); return P.addScaledVector(S, Math.cos(a) * r).addScaledVector(W, Math.sin(a) * r * flat);
    }, v => cf(v), (p, v) => wFn ? wFn(p, v) : bone, { ol });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('ol', new THREE.Float32BufferAttribute(this.ol, 1));
    if (this.si.length) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); }
    g.setIndex(this.i); return g;
  }
}

/* ---- 骨格 ---- */
const BN = ['hips', 'spine', 'chest', 'neck', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR', 'eyL', 'eyR', 'brL', 'brR', 'mou'];
const BI = Object.fromEntries(BN.map((n, i) => [n, i]));

class Rig {
  constructor(def, pal) {
    this.def = def; const d = this.dim = Object.assign({ hip: .8, sp: .1, ch: .2, nk: .26, hd: .07, shX: .2, shY: .2, ua: .25, fa: .25, hx: .1, th: .37, sh: .35, hr: .3 }, def.dim);
    const B = this.B = {}, list = this.list = [];
    const mk = (n, par, x, y, z) => { const b = new THREE.Bone(); b.name = n; b.position.set(x, y, z); if (par) B[par].add(b); B[n] = b; list.push(b); return b; };
    mk('hips', null, 0, d.hip, 0); mk('spine', 'hips', 0, d.sp, 0); mk('chest', 'spine', 0, d.ch, 0); mk('neck', 'chest', 0, d.nk, 0); mk('head', 'neck', 0, d.hd, 0);
    for (const [s, k] of [['L', 1], ['R', -1]]) { mk('ua' + s, 'chest', k * d.shX, d.shY, 0); mk('fa' + s, 'ua' + s, 0, -d.ua, 0); mk('ha' + s, 'fa' + s, 0, -d.fa, 0); }
    for (const [s, k] of [['L', 1], ['R', -1]]) { mk('th' + s, 'hips', k * d.hx, 0, 0); mk('sh' + s, 'th' + s, 0, -d.th, 0); mk('ft' + s, 'sh' + s, 0, -d.sh, 0); }
    const ey = d.hr * (d.ey ?? .86), ez = d.hr * (d.ez ?? .84);
    mk('eyL', 'head', d.hr * .4, ey, ez); mk('eyR', 'head', -d.hr * .4, ey, ez); mk('brL', 'head', d.hr * .42, ey + d.hr * .42, ez + .01); mk('brR', 'head', -d.hr * .42, ey + d.hr * .42, ez + .01); mk('mou', 'head', 0, d.hr * (d.my ?? .42), d.hr * (d.mz ?? .93));
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.body.add(B.hips);
    this.root.updateMatrixWorld(true);
    this.J = {}; for (const n of BN) this.J[n] = B[n].getWorldPosition(V3());
    this.chains = []; this.g = new Builder(); this.tips = {};
    def.make(this, pal);
    this.root.updateMatrixWorld(true); const geo = this.g.build(), sk = new THREE.Skeleton(list);
    this.mat = Toon.mat({ rim: 0xffe8c8, rimP: .34 }); this.omat = Toon.outline(def.ol ?? .016);
    this.mesh = new THREE.SkinnedMesh(geo, this.mat); this.line = new THREE.SkinnedMesh(geo, this.omat);
    for (const m of [this.mesh, this.line]) { m.frustumCulled = false; this.body.add(m); m.bind(sk, new THREE.Matrix4()); }
    this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    this.skel = sk; this.blinkT = 2; this.face = 'n'; this.first = true;
  }
  addBone(n, par, pos) { const b = new THREE.Bone(), a = this.J[par]; b.name = n; b.position.set(pos[0] - a.x, pos[1] - a.y, pos[2] - a.z); this.B[par].add(b); this.B[n] = b; this.J[n] = V3(...pos); this.list.push(b); return this.list.length - 1; }
  /* 揺れもの: 骨の鎖 */
  chain(parent, pos, dir, n, len, { stiff = .06, grav = .012, drag = .86, wind = 1 } = {}) {
    const base = this.J[parent], bones = [], dv = V3(...dir).normalize(), start = list => list.length; let par = this.B[parent], i0 = start(this.list);
    for (let k = 0; k < n; k++) { const b = new THREE.Bone(); if (k === 0) b.position.set(pos[0] - base.x, pos[1] - base.y, pos[2] - base.z); else b.position.copy(dv).multiplyScalar(len); par.add(b); par = b; bones.push(b); this.list.push(b); }
    const c = { bones, dir: dv, len, stiff, grav, drag, wind, p: [], v: [], i0, pos: V3(...pos), ph: rnd(6) };
    this.chains.push(c); return c;
  }
  /* 鎖に帯をはりつける */
  ribbon(c, width, col, { thick = .22, seg = 8, taper = .6, up = [0, 0, 1], steps = 3, round = .4 } = {}) {
    const n = c.bones.length, pts = []; for (let k = 0; k <= n; k++) pts.push(c.pos.clone().addScaledVector(c.dir, c.len * k).toArray());
    this.g.tube(pts, v => width * lerp(1, taper, v) * (v > .97 ? round : 1) * (v < .02 ? .6 : 1), col, 0, { seg, flat: thick, steps, up, wFn: (p, v) => { const f = v * n - .5, i = clamp(Math.floor(f), 0, n - 1), j = Math.min(i + 1, n - 1); return [c.i0 + i, c.i0 + j, clamp(f - i, 0, 1)]; } });
  }
  limb(a, b, e, rows, { flat = 1, seg = 12, x = 0 } = {}) {
    /* rows: [t(0=付け根 1=関節 2=先), r, color] */
    const A = this.J[a], M = this.J[b], E = this.J[e], ia = BI[a], ib = BI[b], ip = { ua: BI.chest, th: BI.hips }[a.slice(0, 2)];
    const Y = t => t < 1 ? lerp(A.y, M.y, t) : lerp(M.y, E.y, t - 1), hL = A.y - M.y;
    const R = rows.slice().reverse();
    this.g.lathe(R.map(r => [Y(r[0]), r[1], r[1] * flat * (r[3] ?? 1), A.z, r[2]]), p => {
      const d = (M.y - p.y) / hL; // <0 上腕, >0 前腕
      if (d < -.8) return [ia, ip, clamp((-.8 - d) * 1.6, 0, .55)]; return [ia, ib, smooth((d + .22) / .44)];
    }, { x: A.x + x, seg });
  }
  setFace(f) { this.face = f; }
  eyes(iris, { size = 1, lash = 0x2a1830, white = 0xffffff, slant = 0, brow = 0x3a2030, browW = .085, mouth = 0x8c2f3a, skinBrow } = {}) {
    const g = this.g, r = this.dim.hr;
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const e = this.J['ey' + s], b = BI['ey' + s], o = (x, y, z) => [e.x + x * size * r, e.y + y * size * r, e.z + z * r], ry = k * 23;
      const rt = [-4, ry, 0];
      g.blob(o(0, 0, -.03), [.215 * size * r, .30 * size * r, .10 * r], lash, b, { ol: 0, rot: [-4, ry, k * slant], e2: .85 });
      g.blob(o(0, -.03, .012), [.19 * size * r, .262 * size * r, .10 * r], white, b, { ol: 0, rot: [-4, ry, k * slant], e2: .85 });
      g.blob(o(k * -.012, -.035, .036), [.165 * size * r, .25 * size * r, .10 * r], shade(iris[0], .55), b, { ol: 0, rot: rt });
      g.blob(o(k * -.012, -.045, .048), [.145 * size * r, .225 * size * r, .10 * r], iris[1], b, { ol: 0, rot: rt, col2: iris[0], top: .5, seg: 16 });
      g.blob(o(k * -.012, .0, .066), [.075 * size * r, .125 * size * r, .10 * r], iris[2] ?? 0x20122a, b, { ol: 0, rot: rt, seg: 10 });
      g.blob(o(.05, .11, .092), [.058 * size * r, .075 * size * r, .10 * r], 0xffffff, b, { ol: 0, rot: [0, ry, 0], seg: 8 });
      g.blob(o(-.05, -.15, .078), [.034 * size * r, .036 * size * r, .10 * r], 0xffffff, b, { ol: 0, rot: [0, ry, 0], seg: 8 });
      { const q = (x, y, z) => { const c = Math.cos(ry * DEG), n = Math.sin(ry * DEG), p = o(0, 0, 0), sl = Math.tan(k * slant * DEG); x *= k * size * r; y = y * size * r + x * sl; z *= r; return [p[0] + x * c + z * n, p[1] + y, p[2] - x * n + z * c]; };
        g.tube([q(-.2, .16, .05), q(-.08, .29, .085), q(.1, .28, .085), q(.23, .13, .045), q(.31, .12, -.03)], v => (.008 + .017 * Math.sin(v * Math.PI)) * size * r / .3 * (v > .9 ? .5 : 1), lash, b, { ol: 0, seg: 6, flat: .8 }); }
      const w = this.J['br' + s]; g.tube([[w.x - k * browW * .9, w.y - .008, w.z + .012], [w.x, w.y + .012, w.z + .008], [w.x + k * browW, w.y - .002, w.z - .045]], [.012, .019, .006], brow, BI['br' + s], { ol: 0, seg: 6 });
    }
    const m = this.J.mou; g.blob([m.x, m.y, m.z], [.042, .016, .02], mouth, BI.mou, { ol: 0, seg: 10 });
  }
  hand(s, col, { r = .072, thumb = true } = {}) {
    const h = this.J['ha' + s], b = BI['ha' + s], k = s === 'L' ? 1 : -1;
    this.g.blob([h.x, h.y - r * .75, h.z], [r * .82, r * 1.02, r * .95], col, b, { e: .8 });
    for (let i = 0; i < 3; i++) this.g.blob([h.x - k * r * .22, h.y - r * 1.28, h.z + (i - 1) * r * .56], [r * .55, r * .42, r * .31], col, b, { seg: 8, ol: .7 });
    if (thumb) this.g.blob([h.x - k * r * .45, h.y - r * .72, h.z + r * .85], [r * .34, r * .55, r * .33], col, b, { seg: 8, rot: [30, 0, 0], ol: .8 });
  }
  foot(s, col, sole, { l = .15, w = .085, h = .07, z = .05 } = {}) {
    const f = this.J['ft' + s], b = BI['ft' + s], fy = f.y;
    this.g.blob([f.x, fy - .015, f.z + z], [w, h, l], col, b, { e: .75 }); this.g.blob([f.x, fy - .06, f.z + z], [w * 1.08, .026, l * 1.06], sole, b, { e: .7, ol: .8 });
  }
  /* ---- 姿勢をあてる ---- */
  apply(P) {
    const B = this.B, d = this.dim, R = (n, x, y, z, o) => B[n].rotation.set(x * DEG, y * DEG, z * DEG, o || 'XYZ');
    const hy = d.hip + P[0];
    this.body.position.set(0, hy, P[1]); this.body.rotation.set(P[2] * DEG, P[3] * DEG, P[4] * DEG, 'YXZ'); if (this.def.piv) { const v = this._v || (this._v = V3()); v.set(0, this.def.piv, 0).applyEuler(this.body.rotation); this.body.position.y += this.def.piv - v.y; this.body.position.z -= v.z; this.body.position.x -= v.x; }
    B.hips.position.set(0, 0, 0); B.hips.rotation.set(P[5] * .15 * DEG, P[6] * .25 * DEG, P[7] * .2 * DEG);
    R('spine', P[5] * .4, P[6] * .35, P[7] * .4); R('chest', P[5] * .45, P[6] * .4, P[7] * .4);
    R('neck', P[8] * .3 - P[5] * .3, P[9] * .4 - P[6] * .4, P[10] * .4); R('head', P[8] * .7 - P[5] * .3, P[9] * .6 - P[6] * .3, P[10] * .6);
    R('uaL', -P[11], P[13], P[12], 'XZY'); R('faL', -P[14], 0, 0); R('haL', P[19], P[20], P[21]);
    R('uaR', -P[15], -P[17], -P[16], 'XZY'); R('faR', -P[18], 0, 0); R('haR', P[22], P[23], P[24]);
    this.leg('L', 1, P[25], P[26], P[27], P[31], hy); this.leg('R', -1, P[28], P[29], P[30], P[32], hy);
  }
  leg(s, k, fz, fy, fp, fx, hy) {
    const d = this.dim, B = this.B, ank = .085; // 足首の高さ
    let x = fx * k, y = fy + ank - hy, z = fz; const L1 = d.th, L2 = d.sh; let D = Math.hypot(x, y, z); const mx = (L1 + L2) * .998; if (D > mx) { const q = mx / D; x *= q; y *= q; z *= q; D = mx; } if (D < .16) { y -= .16 - D; D = Math.hypot(x, y, z); }
    const a1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), kn = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
    const yz = Math.hypot(y, z), side = Math.atan2(x, yz), sw = Math.atan2(z, -y);
    const hipR = B.hips.rotation; B['th' + s].rotation.set(-sw - a1 - hipR.x, k * .1, side, 'XZY'); B['sh' + s].rotation.set(kn, 0, 0); B['ft' + s].rotation.set(sw + a1 - kn + fp * DEG, k * .22, -side);
  }
  /* 表情・まばたき */
  updFace(dt) {
    this.blinkT -= dt; if (this.blinkT < -.13) this.blinkT = rnd(1.5, 5);
    const B = this.B, f = this.face; let ey = 1, by = 0, br = 0, mx = 1, my = 1;
    if (f === 'atk') { ey = .82; by = -.035; br = -16; mx = 1.15; my = 3; } else if (f === 'hurt') { ey = .28; by = .015; br = 18; mx = .8; my = 3.6; } else if (f === 'joy') { ey = .3; by = .02; br = 5; mx = 1.3; my = 2.6; } else if (f === 'sad') { ey = .55; br = 20; by = .01; mx = .7; }
    if (this.blinkT < 0 && f !== 'hurt' && f !== 'joy') ey *= .1;
    const q = 1 - Math.pow(.0001, dt * 3), S = (o, k, v) => o[k] += (v - o[k]) * q;
    for (const [s, k] of [['L', 1], ['R', -1]]) { S(B['ey' + s].scale, 'y', ey); S(B['br' + s].position, 'y', this.dim.hr * ((this.dim.ey ?? .86) + .42) + by); B['br' + s].rotation.z += (k * br * -DEG - B['br' + s].rotation.z) * q; }
    S(B.mou.scale, 'x', mx); S(B.mou.scale, 'y', my);
  }
  /* 揺れものシミュレーション */
  updChains(dt, wind = 0) {
    const steps = this.first ? 1 : clamp(Math.round(dt * 60), 1, 3), wp = V3(), pq = new THREE.Quaternion(), rest = V3(), dv = V3(), q = new THREE.Quaternion(), iq = new THREE.Quaternion(); this.wt = (this.wt || 0) + dt;
    for (const c of this.chains) {
      c.bones[0].parent.updateWorldMatrix(true, false); c.bones[0].getWorldPosition(wp); const sc = c.bones[0].parent.getWorldScale(V3()).x, L = c.len * sc;
      if (this.first || (c.p[0] && c.p[0].distanceTo(wp) > 3)) { c.p = []; c.v = []; dv.copy(c.dir); for (let k = 0; k <= c.bones.length; k++) { c.p.push(wp.clone().addScaledVector(dv, L * k)); c.v.push(V3()); } }
      c.bones[0].parent.getWorldQuaternion(pq); rest.copy(c.dir).applyQuaternion(pq);
      for (let s = 0; s < steps; s++) {
        c.p[0].lerp(wp, 1 / (steps - s));
        for (let k = 1; k < c.p.length; k++) {
          const v = c.v[k], p = c.p[k], ox = p.x, oy = p.y, oz = p.z, w = Math.sin(this.wt * 5 + k * .9 + c.ph) * .004 * c.wind;
          v.multiplyScalar(c.drag); v.y -= c.grav * sc; v.x += (w + wind * .004 * c.wind); v.z += w * .6;
          p.add(v); const st = c.stiff * (1 - (k - 1) / c.p.length * .6); dv.copy(c.p[k - 1]).addScaledVector(rest, L); p.lerp(dv, st);
          dv.subVectors(p, c.p[k - 1]); const l = dv.length() || 1; p.copy(c.p[k - 1]).addScaledVector(dv, L / l); v.set(p.x - ox, p.y - oy, p.z - oz); if (v.lengthSq() > .25) v.setLength(.5);
        }
      }
      q.copy(pq);
      for (let k = 0; k < c.bones.length; k++) { dv.subVectors(c.p[k + 1], c.p[k]).normalize().applyQuaternion(iq.copy(q).invert()); c.bones[k].quaternion.setFromUnitVectors(c.dir, dv); q.multiply(c.bones[k].quaternion); }
    }
    this.first = false;
  }
  tip(name, out) { const t = this.tips[name]; return out.copy(t.p).applyMatrix4(this.B[t.b].matrixWorld); }
  setTip(name, bone, x, y, z) { this.tips[name] = { b: bone, p: V3(x, y, z) }; }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.omat.dispose(); this.skel.dispose(); }
}

/* ---- 共通パーツ ---- */
const skirtW = J => p => { const d = (J.hips.y - p.y); const s = p.x > 0 ? BI.thL : BI.thR; return [BI.hips, s, clamp(d * 4.2, 0, .92) * clamp(Math.abs(p.x) * 11, 0, 1)]; };
const torsoW = J => p => p.y < J.spine.y ? [BI.hips, BI.spine, smooth((p.y - J.hips.y + .05) / .15) * .6] : [BI.spine, BI.chest, smooth((p.y - J.spine.y) / .2)];
const shade = (c, k) => { const q = new THREE.Color(c); const h = {}; q.getHSL(h); q.setHSL(h.h, h.s, clamp(h.l * k, 0, 1)); return q.getHex(); };
function headBase(r, skin, ear = true) {
  const h = r.J.head, R = r.dim.hr, g = r.g, b = BI.head;
  g.blob([h.x, h.y + R * .92, h.z], [R * .98, R * .95, R * .95], skin, b, { seg: 22, e: .95 });
  g.blob([h.x, h.y + R * .48, h.z + R * .16], [R * .72, R * .52, R * .74], skin, b, { seg: 16, ol: .9 });
  if (ear) for (const k of [1, -1]) g.blob([h.x + k * R * .98, h.y + R * .8, h.z - R * .02], [R * .14, R * .23, R * .17], skin, b, { seg: 8 });
  for (const k of [1, -1]) g.blob([h.x + k * R * .56, h.y + R * .5, h.z + R * .75], [R * .16, R * .08, R * .07], 0xff9d8a, b, { seg: 8, ol: 0, rot: [0, k * 35, 0] });
  g.lathe([[h.y - .1, .06, .06, 0, skin], [h.y + .06, .065, .065, 0, skin]], () => [BI.neck, BI.head, .4], { seg: 8 });
}

/* ==== キャラクター ==== */
const CHARS = {
  hayate: {
    run: 'ninja', trait: '遠くまで届く復帰技', name: 'ハヤテ', kana: '凧の忍び', en: 'HAYATE', type: 'バランス型', desc: '大凧で空を翔ける剣士。素直な技と長い復帰力で扱いやすい。', color: '#1fa6a0', stats: [3, 4, 3, 4], ol: .016,
    phys: { w: 104, walk: .075, run: .165, air: .115, aAcc: .0085, jump: .325, dj: .315, sh: .21, grav: .0145, fall: .225, scale: 1 },
    pals: [[0x17807f, 0x0d4650, 0xe8482f, 0xf6efe0, 0x26283f, 0xf0c04a], [0x8a2f8f, 0x43184f, 0xf2b52f, 0xf6efe0, 0xe9e4f2, 0x7fe0d0], [0xd9572b, 0x6e2016, 0x2a8fd0, 0xfff3dc, 0x5a2e1c, 0xf5d56a], [0x3c4a63, 0x1b2233, 0x7ed957, 0xe6ebf2, 0xb9c4d4, 0xe05a4a]],
    make(r, [main, dark, accent, cloth, hair, gold]) {
      const g = r.g, J = r.J, R = r.dim.hr, h = J.head, skin = 0xf7c9a4;
      headBase(r, skin); r.eyes([0x0c6f73, 0x3fe0cf], { slant: 5, brow: hair });
      /* 髪: 逆立つ束 */
      g.blob([0, h.y + R * 1.16, -R * .13], [R * 1.06, R * .92, R * 1.0], hair, BI.head, { seg: 18, e: .95 });
      const sp = (x, y, z, dx, dy, dz, l, w) => g.tube([[x * R, h.y + y * R, z * R], [(x + dx * .55) * R, h.y + (y + dy * .5) * R, (z + dz * .5) * R], [(x + dx) * R, h.y + (y + dy + .12 * l) * R, (z + dz) * R]], [w * R, w * .72 * R, .01], hair, BI.head, { seg: 8, flat: .75 });
      sp(-.1, 1.75, -.1, .2, .75, -.5, 1, .42); sp(.5, 1.6, -.2, .7, .55, -.5, 1, .38); sp(-.55, 1.6, -.2, -.65, .6, -.5, 1, .38); sp(.15, 1.4, -.65, .15, .35, -.95, 1, .42); sp(-.4, 1.1, -.7, -.35, .1, -.85, 1, .38); sp(.55, 1.0, -.65, .4, .0, -.8, 1, .36); sp(.85, 1.1, -.1, .42, -.45, -.12, 1, .27); sp(-.85, 1.1, -.1, -.42, -.45, -.12, 1, .27);
      sp(-.35, 1.72, .52, -.28, -.42, .5, 0, .25); sp(.05, 1.78, .6, .12, -.44, .44, 0, .26); sp(.45, 1.7, .5, .36, -.4, .42, 0, .25);
      /* 鉢金 */
      g.tube(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI * 2 + Math.PI; return [Math.sin(a) * R * 1.05, h.y + R * 1.36 + Math.cos(a) * -.0, Math.cos(a) * R * 1.0 - .005] }), .034, accent, BI.head, { seg: 8, flat: 1, up: [0, 1, 0], steps: 2 });
      g.blob([0, h.y + R * 1.37, R * 1.02], [.1, .043, .024], gold, BI.head, { e: .5 }); g.blob([0, h.y + R * 1.37, R * 1.08], [.028, .028, .02], dark, BI.head, { ol: 0 });
      /* 胴 */
      g.lathe([[J.hips.y - .1, .13, .11, 0, dark], [J.hips.y, .165, .13, 0, dark], [J.spine.y, .14, .11, 0, main], [J.chest.y - .02, .165, .125, 0, main], [J.chest.y + .13, .2, .135, 0, main], [J.chest.y + .22, .14, .1, 0, dark], [J.neck.y + .02, .062, .06, 0, dark]], torsoW(J));
      g.tube([[.13, J.chest.y + .2, .06], [.05, J.chest.y + .06, .133], [-.09, J.spine.y + .02, .118]], .021, cloth, BI.chest, { seg: 6, up: [0, 0, 1], flat: .6 }); g.tube([[-.13, J.chest.y + .2, .06], [-.05, J.chest.y + .08, .13], [0, J.chest.y + .0, .13]], .021, cloth, BI.chest, { seg: 6, flat: .6 });
      g.lathe([[J.spine.y - .055, .16, .135, 0, accent], [J.spine.y, .163, .138, 0, accent], [J.spine.y + .05, .152, .128, 0, accent]], () => BI.spine); g.blob([.0, J.spine.y, .145], [.055, .045, .03], gold, BI.spine, { e: .5 });
      g.lathe([[J.hips.y - .26, .28, .24, 0, gold], [J.hips.y - .235, .275, .235, 0, main], [J.hips.y - .12, .235, .19, 0, main], [J.hips.y + .05, .15, .125, 0, main]], skirtW(J), { ol: 1 });
      for (const s of ['L', 'R']) {
        const k = s === 'L' ? 1 : -1, el = J['fa' + s], sh = J['ua' + s];
        r.limb('ua' + s, 'fa' + s, 'ha' + s, [[-.15, .03, main], [0, .075, main], [.5, .08, main], [.72, .082, main], [.76, .055, skin], [1, .05, skin], [1.18, .053, dark], [1.5, .064, dark], [1.8, .054, dark], [2.05, .05, accent]]);
        g.blob([sh.x + k * .035, sh.y + .02, 0], [.095, .075, .1], main, BI['ua' + s], { seg: 12 }); g.blob([el.x + k * .035, el.y - .12, 0], [.04, .085, .055], gold, BI['fa' + s], { e: .6 }); r.hand(s, skin);
        r.limb('th' + s, 'sh' + s, 'ft' + s, [[-.1, .05, dark], [.05, .098, dark], [.5, .108, dark], [1, .092, dark], [1.35, .088, dark], [1.45, .062, cloth], [1.75, .056, cloth], [2, .05, cloth]]); r.foot(s, cloth, dark);
      }
      /* マフラー */
      g.lathe([[J.neck.y - .06, .135, .125, 0, accent], [J.neck.y + .0, .155, .145, .01, accent], [J.neck.y + .07, .12, .115, 0, accent]], () => [BI.chest, BI.neck, .5]);
      for (const [x, l, a] of [[.05, .125, .2], [-.05, .105, -.2]]) r.ribbon(r.chain('chest', [x, J.neck.y + .02, -.12], [a, -.35, -1], 6, l, { stiff: .035, grav: .0035, drag: .93, wind: 1.6 }), .068, v => v > .84 ? gold : accent, { up: [0, 1, .3], taper: 1.25, round: .7 });
      r.ribbon(r.chain('head', [0, h.y + R * 1.36, -R * 1.02], [.25, -.5, -1], 4, .085, { stiff: .05, grav: .005, drag: .9, wind: 1.3 }), .03, accent, { taper: 1.1 }); r.ribbon(r.chain('head', [0, h.y + R * 1.34, -R * 1.02], [-.3, -.6, -1], 4, .07, { stiff: .05, grav: .005, drag: .9, wind: 1.3 }), .03, accent, { taper: 1.1 });
      /* 刀 */
      const H = J.haR, hb = BI.haR, hy = H.y - .06;
      g.tube([[H.x, hy, -.13], [H.x, hy, .02], [H.x, hy, .11]], .022, v => (v * 9 | 0) % 2 ? dark : cloth, hb, { seg: 8, up: [0, 1, 0] }); g.blob([H.x, hy, .125], [.055, .055, .014], gold, hb, { e: .7, seg: 10 });
      g.tube([[H.x, hy, .13], [H.x, hy + .015, .45], [H.x, hy + .06, .8], [H.x, hy + .12, 1.0]], v => v > .93 ? .006 : .034, v => v < .05 ? gold : 0xeaf6ff, hb, { seg: 8, flat: .28, up: [1, 0, 0] });
      r.setTip('b0', 'haR', 0, -.05, .25); r.setTip('b1', 'haR', 0, .06, 1.02);
      /* 背の鞘 */
      g.tube([[.2, J.chest.y + .26, -.15], [0, J.chest.y + .02, -.17], [-.24, J.hips.y + .02, -.2]], .031, dark, BI.chest, { seg: 8, flat: .6 }); g.blob([.21, J.chest.y + .27, -.15], [.04, .04, .03], gold, BI.chest, { seg: 8 });
    }
  },
  kagura: {
    run: 'back', trait: '素早い連続攻撃と、飛び道具の反射', name: 'カグラ', kana: '狐面の舞姫', en: 'KAGURA', type: 'スピード型', desc: '二枚の扇で舞い、狐火をあやつる。軽くて飛ばされやすいが、連続攻撃は随一。', color: '#e8486a', stats: [2, 5, 4, 2], ol: .015,
    phys: { w: 80, walk: .085, run: .19, air: .13, aAcc: .0105, jump: .335, dj: .33, sh: .215, grav: .0135, fall: .205, scale: .96 },
    pals: [[0xf4ede6, 0xd8324c, 0xf6b93b, 0x3a2a55, 0xf3f0fa, 0xff8fa8], [0x2b2f52, 0x3f7fe0, 0xe8edf7, 0x1a1d38, 0x8fd0ff, 0xbfe6ff], [0xfff3d6, 0x3f9a63, 0xe9713a, 0x24402f, 0xffd9a0, 0xb8f0a8], [0x3b2030, 0xb0202c, 0xf0c050, 0x160c18, 0x2a2030, 0xff6a50]],
    dim: { hip: .8, hr: .295, shX: .165, shY: .19, ua: .235, fa: .235, hx: .085, th: .37, sh: .35, ch: .19 },
    make(r, [white, red, gold, dark, hair, pink]) {
      const g = r.g, J = r.J, R = r.dim.hr, h = J.head, skin = 0xfbd8bd;
      headBase(r, skin, false); r.eyes([shade(red, .75), shade(red, 1.5)], { slant: 9, size: 1.06, brow: shade(hair, .6), browW: .07, mouth: red });
      for (const k of [1, -1]) g.tube([[k * R * .66, h.y + R * .92, R * .78], [k * R * .82, h.y + R * 1.0, R * .62]], [.012, .004], red, BI.head, { seg: 6, ol: 0 });
      g.blob([0, h.y + R * 1.12, -R * .1], [R * 1.07, R * .97, R * 1.03], hair, BI.head, { seg: 20 });
      const lock = (p, w, f = .8) => g.tube(p.map(q => [q[0] * R, h.y + q[1] * R, q[2] * R]), w.map(x => x * R), hair, BI.head, { seg: 8, flat: f });
      for (const x of [-.62, -.32, 0, .32, .62]) lock([[x * .7, 1.85, .5], [x * .95, 1.6, .86 - Math.abs(x) * .25], [x * 1.08, 1.22 + Math.abs(x) * .05, .95 - Math.abs(x) * .32]], [.2, .22, .06]);
      for (const k of [1, -1]) { lock([[k * .85, 1.4, .3], [k * 1.06, .9, .36], [k * 1.0, .3, .36], [k * .9, -.12, .4]], [.2, .2, .17, .02]); /* 狐耳 */
        g.tube([[k * R * .5, h.y + R * 1.75, -.02], [k * R * .7, h.y + R * 2.2, 0], [k * R * .82, h.y + R * 2.6, .0]], [.1, .068, .006], hair, BI.head, { seg: 10, flat: .55 }); g.tube([[k * R * .52, h.y + R * 1.8, .035], [k * R * .7, h.y + R * 2.15, .035], [k * R * .79, h.y + R * 2.42, .02]], [.06, .042, .004], pink, BI.head, { seg: 8, flat: .5, ol: 0 }); }
      /* 狐面 (横がけ) */
      const mx = -R * .62, my = h.y + R * 1.62, mz = R * .55, mr = [-28, -38, 8]; g.blob([mx, my, mz], [.125, .125, .055], 0xffffff, BI.head, { rot: mr }); g.blob([mx - .02, my - .065, mz + .05], [.045, .05, .055], 0xffffff, BI.head, { rot: mr, seg: 8, ol: .7 });
      g.blob([mx - .075, my + .015, mz + .025], [.032, .012, .03], red, BI.head, { rot: mr, seg: 8, ol: 0 }); g.blob([mx + .028, my + .015, mz + .06], [.032, .012, .02], red, BI.head, { rot: mr, seg: 8, ol: 0 }); g.blob([mx - .02, my + .085, mz + .02], [.022, .035, .04], gold, BI.head, { rot: mr, seg: 8, ol: 0 });
      g.tube([[mx - .1, my + .09, mz - .02], [mx - .13, my + .17, mz - .05]], [.045, .005], 0xffffff, BI.head, { seg: 8, flat: .5 }); g.tube([[mx + .05, my + .11, mz], [mx + .06, my + .2, mz - .04]], [.045, .005], 0xffffff, BI.head, { seg: 8, flat: .5 });
      /* 胴・巫女装束 */
      g.lathe([[J.hips.y - .08, .13, .11, 0, red], [J.hips.y + .02, .15, .12, 0, red], [J.spine.y + .02, .115, .095, 0, white], [J.chest.y, .145, .118, .008, white], [J.chest.y + .1, .16, .12, .008, white], [J.chest.y + .2, .1, .085, 0, white], [J.neck.y + .02, .052, .052, 0, skin]], torsoW(J));
      g.tube([[.09, J.chest.y + .2, .055], [.02, J.chest.y + .06, .124], [-.05, J.spine.y + .04, .1]], .017, red, BI.chest, { seg: 6, flat: .6 }); g.tube([[-.09, J.chest.y + .2, .055], [-.01, J.chest.y + .05, .122]], .017, red, BI.chest, { seg: 6, flat: .6 });
      g.lathe([[J.spine.y - .05, .142, .12, 0, gold], [J.spine.y, .135, .114, 0, gold], [J.spine.y + .04, .125, .105, 0, gold]], () => BI.spine);
      g.lathe([[J.hips.y - .36, .3, .27, 0, shade(red, .85)], [J.hips.y - .34, .305, .275, 0, red], [J.hips.y - .2, .24, .21, 0, red], [J.hips.y + .05, .135, .115, 0, red]], skirtW(J), { seg: 28, wave: (v, u) => (1 - v) * .075 * Math.sin(u * Math.PI * 28) });
      for (const k of [1, -1]) { g.blob([k * .08, J.spine.y + .01, -.15], [.09, .06, .035], gold, BI.spine, { rot: [0, 0, k * 20] }); r.ribbon(r.chain('spine', [k * .05, J.spine.y - .02, -.15], [k * .25, -1, -.4], 5, .1, { stiff: .03, grav: .006, drag: .91, wind: 1.2 }), .04, v => v > .85 ? red : gold, { taper: 1.3, round: .8 }); }
      for (const s of ['L', 'R']) {
        const k = s === 'L' ? 1 : -1, H = J['ha' + s], hb = BI['ha' + s];
        r.limb('ua' + s, 'fa' + s, 'ha' + s, [[-.15, .02, white], [0, .056, white], [.4, .058, white], [.5, .042, skin], [.95, .039, skin], [1.05, .06, white], [1.35, .1, white], [1.68, .142, white], [1.76, .145, red], [1.8, .1, red], [1.82, .036, skin], [2, .034, skin]]);
        r.hand(s, skin, { r: .06 });
        r.limb('th' + s, 'sh' + s, 'ft' + s, [[-.05, .05, skin], [.1, .08, skin], [.6, .077, skin], [1, .062, skin], [1.1, .064, white], [1.45, .068, white], [1.8, .05, white], [2, .046, white]]); r.foot(s, white, red, { l: .125, w: .07 }); g.blob([J['ft' + s].x, J['ft' + s].y - .075, .04], [.075, .03, .14], dark, BI['ft' + s], { e: .6 }); g.tube([[J['ft' + s].x - .06, J['ft' + s].y, .06], [J['ft' + s].x, J['ft' + s].y + .045, .1], [J['ft' + s].x + .06, J['ft' + s].y, .06]], .013, red, BI['ft' + s], { seg: 6, up: [0, 0, 1] });
        /* 扇 (開いた扇) */
        const cy = H.y - .06, N = 16, a0 = -62, a1 = 62;
        g.surface(10, 34, (v, u) => { const side = u < .5 ? 0 : 1, q = side ? (1 - u) * 2 : u * 2, a = lerp(a0, a1, q) * DEG, rr = lerp(.05, .5, v), fold = (Math.round(q * N) % 2 ? .012 : -.012) * v; return V3(H.x + fold + (side ? .009 : -.009), cy + Math.sin(a) * rr * 1, .02 + Math.cos(a) * rr); }, v => v > .9 ? gold : v > .42 ? red : v > .34 ? gold : dark, () => hb, { ol: .7, closed: true });
        g.blob([H.x, cy, .06], [.022, .022, .022], gold, hb, { seg: 8 });
      }
      r.setTip('b0', 'haR', 0, -.05, .15); r.setTip('b1', 'haR', 0, -.05, .55); r.setTip('c0', 'haL', 0, -.05, .15); r.setTip('c1', 'haL', 0, -.05, .55);
      /* 後ろ髪と尻尾 */
      r.ribbon(r.chain('head', [0, h.y + R * 1.5, -R * .8], [0, -.8, -.6], 7, .115, { stiff: .03, grav: .009, drag: .9, wind: .9 }), .105, hair, { thick: .62, taper: .3, seg: 10, round: .1 });
      g.blob([0, h.y + R * 1.52, -R * .98], [.07, .05, .05], red, BI.head); for (const k of [1, -1]) g.tube([[0, h.y + R * 1.52, -R * 1.03], [k * .11, h.y + R * 1.78, -R * 1.1], [k * .16, h.y + R * 1.5, -R * 1.1]], [.02, .045, .01], red, BI.head, { seg: 8, flat: .5 });
      for (const [a, b] of [[0, 0], [.55, -.12], [-.55, -.12]]) { const c = r.chain('hips', [a * .08, J.hips.y + .02, -.11], [a, .45 + b, -1], 6, .105, { stiff: .11, grav: -.001, drag: .86, wind: 1 }); r.g.tube(Array.from({ length: 7 }, (_, k) => c.pos.clone().addScaledVector(c.dir, c.len * k).toArray()), v => .03 + .095 * Math.sin(Math.pow(v, .75) * Math.PI) * (1 - .15 * v), v => v > .74 ? pink : hair, 0, { seg: 10, up: [0, 1, 0], steps: 3, wFn: (p, v) => { const f = v * 6 - .5, i = clamp(Math.floor(f), 0, 5); return [c.i0 + i, c.i0 + Math.min(i + 1, 5), clamp(f - i, 0, 1)]; } }); }
    }
  },
  gourai: {
    wide: 1, trait: '大技の出かかりは、ひるみにくい', name: 'ゴウライ', kana: '雷太鼓の鬼', en: 'GOURAI', type: 'パワー型', desc: '太鼓のバチを大槌に持ちかえた雷鬼。重い一撃と吹っ飛びにくさが武器。', color: '#e0a020', stats: [5, 2, 2, 5], ol: .019,
    phys: { w: 120, walk: .06, run: .14, air: .095, aAcc: .0065, jump: .33, dj: .31, sh: .22, grav: .0165, fall: .26, scale: 1.12 },
    dim: { hip: .78, sp: .12, ch: .25, nk: .31, hd: .03, shX: .33, shY: .23, ua: .3, fa: .3, hx: .15, th: .35, sh: .34, hr: .285 },
    pals: [[0xc8402f, 0xf0b428, 0x2b2148, 0xf7efdc, 0x3a2238, 0x7a4a2a], [0x3d7fc4, 0xf0f4fa, 0x18294a, 0xd8ecff, 0xe8f0fa, 0x36506e], [0x5a9a4a, 0xe8c25a, 0x2c2a20, 0xf5eacb, 0x2a3018, 0x6b4a24], [0x6b5a8c, 0xff6a4a, 0x17121f, 0xe9dcf5, 0x100c18, 0x3c2c50]],
    make(r, [skin, gold, dark, cloth, hair, wood]) {
      const g = r.g, J = r.J, R = r.dim.hr, h = J.head;
      headBase(r, skin); r.eyes([shade(gold, .9), shade(gold, 1.35)], { size: .82, slant: 12, brow: hair, browW: .1, mouth: 0x5a1a24, lash: 0x1a0c18 });
      for (const k of [1, -1]) { g.tube([[k * .055, h.y + R * .37, R * .9], [k * .062, h.y + R * .56, R * .99], [k * .058, h.y + R * .7, R * .97]], [.022, .016, .002], cloth, BI.head, { seg: 8, ol: .6 }); /* 角 */
        g.tube([[k * R * .55, h.y + R * 1.6, R * .3], [k * R * .9, h.y + R * 2.0, R * .42], [k * R * .95, h.y + R * 2.55, R * .3]], [.075, .055, .004], v => v > .75 ? gold : v > .1 ? cloth : gold, BI.head, { seg: 10 }); }
      g.blob([0, h.y + R * .28, R * .5], [R * .72, R * .42, R * .5], skin, BI.head);
      /* たてがみ */
      const sp = (x, y, z, dx, dy, dz, w) => g.tube([[x * R, h.y + y * R, z * R], [(x + dx * .5) * R, h.y + (y + dy * .6) * R, (z + dz * .5) * R], [(x + dx) * R, h.y + (y + dy) * R, (z + dz) * R]], [w * R, w * .8 * R, .008], hair, BI.head, { seg: 8, flat: .8 });
      g.blob([0, h.y + R * 1.15, -R * .2], [R * 1.08, R * .95, R * .95], hair, BI.head, { seg: 16 });
      for (let i = 0; i < 9; i++) { const a = (i - 4) / 4; sp(a * .8, 1.25 - Math.abs(a) * .35, -.5, a * .95, .25 - Math.abs(a) * .5, -.9 + Math.abs(a) * .25, .4); sp(a * .7, .6 - Math.abs(a) * .1, -.55, a * .8, -.6, -.75, .38); } for (let i = 0; i < 5; i++) { const a = (i - 2) / 2; sp(a * .5, 1.75, -.1, a * .6, .75, -.45, .36); } for (const k of [1, -1]) sp(k * .92, 1.05, .2, k * .28, -.75, .15, .2);
      /* 胴 */
      g.lathe([[J.hips.y - .14, .16, .15, 0, dark], [J.hips.y - .02, .25, .21, 0, dark], [J.spine.y, .245, .205, .01, skin], [J.chest.y - .04, .29, .22, .01, skin], [J.chest.y + .12, .345, .235, .0, skin], [J.chest.y + .25, .25, .18, 0, skin], [J.neck.y + .03, .1, .1, 0, skin]], torsoW(J), { seg: 20 });
      for (const k of [1, -1]) { g.blob([k * .13, J.chest.y + .1, .175], [.14, .105, .075], skin, BI.chest, { seg: 14, ol: .5 }); for (let i = 0; i < 2; i++) g.blob([k * .06, J.chest.y - .06 - i * .09, .2 - i * .008], [.058, .042, .03], skin, BI.spine, { seg: 10, ol: .4 }); g.tube([[k * .2, J.chest.y + .3, .03], [k * .235, J.chest.y + .1, .2], [k * .17, J.spine.y, .215]], .04, cloth, BI.chest, { seg: 8, flat: .5 }); }
      g.tube([[.08, J.chest.y + .19, .25], [.12, J.chest.y + .1, .262], [.07, J.chest.y + .06, .262], [.11, J.chest.y - .02, .24]], .012, gold, BI.chest, { seg: 6, ol: 0 });
      /* しめ縄と腰布 */
      g.tube(Array.from({ length: 21 }, (_, i) => { const a = i / 20 * Math.PI * 2 + Math.PI; return [Math.sin(a) * .275, J.hips.y + .06, Math.cos(a) * .235] }), v => .05 + .012 * Math.sin(v * 120), cloth, BI.hips, { seg: 8, up: [0, 1, 0], steps: 3 });
      for (const [x, z] of [[.15, .2], [-.15, .2], [0, .24]]) { const c = r.chain('hips', [x, J.hips.y + .03, z], [0, -1, .15], 3, .075, { stiff: .08, grav: .008, wind: .8 }); r.ribbon(c, .045, 0xffffff, { thick: .2, taper: 1.1, round: .8 }); }
      g.lathe([[J.hips.y - .34, .36, .31, 0, gold], [J.hips.y - .29, .35, .3, 0, dark], [J.hips.y - .16, .31, .265, 0, dark], [J.hips.y + .02, .25, .21, 0, dark]], skirtW(J), { seg: 24, wave: (v, u) => (1 - v) * .04 * Math.sin(u * 44) });
      for (const s of ['L', 'R']) {
        const k = s === 'L' ? 1 : -1, el = J['fa' + s], sh = J['ua' + s];
        r.limb('ua' + s, 'fa' + s, 'ha' + s, [[-.2, .06, skin], [0, .125, skin], [.45, .125, skin], [.85, .09, skin], [1.05, .095, skin], [1.2, .1, cloth], [1.5, .122, cloth], [1.8, .105, cloth], [1.85, .118, gold], [1.98, .11, gold], [2.02, .07, skin]], { seg: 14 });
        g.blob([sh.x + k * .02, sh.y + .02, 0], [.155, .14, .15], skin, BI['ua' + s], { seg: 14 }); g.blob([sh.x + k * .075, sh.y + .07, 0], [.13, .085, .155], dark, BI['ua' + s], { e: .7, rot: [0, 0, k * -28] }); g.blob([sh.x + k * .125, sh.y + .1, 0], [.05, .05, .06], gold, BI['ua' + s], { seg: 10 });
        r.hand(s, skin, { r: .115 }); r.limb('th' + s, 'sh' + s, 'ft' + s, [[-.1, .1, dark], [.05, .16, dark], [.5, .17, dark], [.95, .15, dark], [1.05, .11, skin], [1.4, .118, skin], [1.65, .09, cloth], [2, .085, cloth]]); r.foot(s, dark, gold, { l: .2, w: .125, h: .09, z: .06 });
      }
      /* 背の雷太鼓 */
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 38 * DEG, x = Math.sin(a) * .56, y = J.chest.y + .16 + Math.cos(a) * .52; g.blob([x, y, -.3], [.125, .125, .06], shade(skin, .8), BI.chest, { e2: .5, rot: [0, 0, 0] }); g.blob([x, y, -.262], [.105, .105, .035], cloth, BI.chest, { e2: .5, ol: 0 }); g.tube(Array.from({ length: 7 }, (_, q) => { const t = q / 6 * 4.5; return [x + Math.cos(t) * .06 * (1 - q / 9), y + Math.sin(t) * .06 * (1 - q / 9), -.226] }), .013, gold, BI.chest, { seg: 5, ol: 0, steps: 2 }); }
      g.tube(Array.from({ length: 13 }, (_, i) => { const a = (i - 6) / 6 * 98 * DEG; return [Math.sin(a) * .56, J.chest.y + .16 + Math.cos(a) * .52, -.31] }), .03, gold, BI.chest, { seg: 8, steps: 2 }); g.tube([[-.2, J.chest.y + .1, -.2], [0, J.chest.y + .1, -.32], [.2, J.chest.y + .1, -.2]], .04, gold, BI.chest, { seg: 8, up: [0, 1, 0] });
      /* 大槌 */
      const H = J.haR, hb = BI.haR, y = H.y - .1; g.tube([[H.x, y, -.35], [H.x, y, .3], [H.x, y, .78]], .035, v => v < .06 ? gold : v < .32 ? cloth : wood, hb, { seg: 8, up: [0, 1, 0] });
      const X = -.32, seg = [[0, .15, gold], [.06, .19, gold], [.12, .185, dark], [.35, .21, dark], [.53, .185, dark], [.58, .19, gold], [.64, .15, gold]]; g.tube([[H.x, y + X, .8], [H.x, y, .8], [H.x, y - X, .8]], v => { const t = v * .64; for (let i = 0; i < seg.length - 1; i++) if (t <= seg[i + 1][0]) return lerp(seg[i][1], seg[i + 1][1], (t - seg[i][0]) / (seg[i + 1][0] - seg[i][0])); return .15; }, v => v < .15 || v > .85 ? gold : dark, hb, { seg: 16, steps: 8, up: [0, 0, 1] });
      for (const k of [1, -1]) { g.blob([H.x, y + k * .325, .8], [.15, .02, .15], cloth, hb, { e2: .5 }); g.blob([H.x, y + k * .34, .8], [.06, .015, .06], gold, hb, { ol: 0 }); }
      r.setTip('b0', 'haR', 0, -.1, .55); r.setTip('b1', 'haR', 0, -.1, 1.05);
    }
  },
  hibana: {
    trait: '置き花火と弾幕で近づけさせない', name: 'ヒバナ', kana: '花火職人', en: 'HIBANA', type: 'シューター型', desc: '背負い筒から花火をばらまく見習い職人。離れて弾幕、近づかれたら爆風で逃げる。', color: '#5b5be0', stats: [3, 3, 5, 3], ol: .015,
    phys: { w: 88, walk: .072, run: .155, air: .11, aAcc: .009, jump: .32, dj: .32, sh: .205, grav: .0138, fall: .21, scale: .95 },
    dim: { hip: .72, hr: .32, shX: .18, shY: .18, ua: .23, fa: .23, hx: .1, th: .33, sh: .31, ch: .19, nk: .24 },
    pals: [[0x3f46c8, 0xf7c32e, 0xef4f3a, 0xfff6e6, 0xf0803a, 0x23224a], [0xe0466a, 0xffffff, 0x2fb5a8, 0xfff0f2, 0x7a3a28, 0x4a1a34], [0x2f8f57, 0xffd94a, 0xf07a2a, 0xf5ffe8, 0x33281e, 0x143a2c], [0x24242e, 0xff7a2a, 0x9a4ae0, 0xe8e6f0, 0xd9d9e6, 0x101018]],
    make(r, [main, yel, red, white, hair, dark]) {
      const g = r.g, J = r.J, R = r.dim.hr, h = J.head, skin = 0xf3bf96;
      headBase(r, skin); r.eyes([0x7a3a10, 0xf0a030], { size: 1.12, brow: shade(hair, .6), mouth: 0x9a3030 });
      g.blob([0, h.y + R * 1.1, -R * .14], [R * 1.07, R * .95, R * 1.0], hair, BI.head, { seg: 18 });
      const lk = (p, w) => g.tube(p.map(q => [q[0] * R, h.y + q[1] * R, q[2] * R]), w.map(x => x * R), hair, BI.head, { seg: 8, flat: .8 });
      lk([[-.3, 1.7, .5], [-.65, 1.5, .8], [-.95, 1.05, .6]], [.25, .25, .03]); lk([[.1, 1.75, .6], [.1, 1.45, .98], [-.2, 1.2, 1.02]], [.26, .22, .02]); lk([[.35, 1.7, .5], [.68, 1.5, .78], [.92, 1.02, .62]], [.25, .25, .03]);
      /* ねじり鉢巻 */
      g.tube(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI * 2 + .4; return [Math.sin(a) * R * 1.07, h.y + R * 1.42, Math.cos(a) * R * 1.03 - .015] }), v => .036 + .01 * Math.sin(v * 95), v => Math.sin(v * 95) > 0 ? white : red, BI.head, { seg: 8, up: [0, 1, 0], steps: 5 }); for (const k of [1, -1]) g.tube([[R * .42, h.y + R * 1.42, R * 1.0], [R * .42 + k * .06, h.y + R * 1.62, R * 1.04], [R * .42 + k * .1, h.y + R * 1.6 + k * .03, R * .95]], [.022, .034, .012], white, BI.head, { seg: 8, flat: .6 });
      /* お団子頭 */
      for (const k of [1, -1]) { g.blob([k * R * .78, h.y + R * 1.86, -R * .2], [.105, .105, .105], hair, BI.head); g.blob([k * R * .72, h.y + R * 1.73, -R * .18], [.075, .035, .075], red, BI.head, { seg: 10, rot: [0, 0, k * -35] }); }
      /* ゴーグル */
      /* はっぴ */
      g.lathe([[J.hips.y - .1, .12, .11, 0, dark], [J.hips.y, .15, .125, 0, dark], [J.spine.y, .135, .11, 0, white], [J.chest.y, .15, .118, 0, white], [J.chest.y + .12, .165, .12, 0, white], [J.chest.y + .2, .11, .09, 0, white], [J.neck.y + .02, .058, .056, 0, skin]], torsoW(J));
      const slit = u => Math.abs(((u + .25) % 1) - 0) ; g.surface(12, 24, (v, u) => { const a = lerp(28, 332, u) * DEG, y = lerp(J.hips.y - .2, J.chest.y + .21, v), q = v < .5 ? lerp(.225, .17, v * 2) : v < .85 ? lerp(.17, .195, (v - .5) / .35) : lerp(.195, .12, (v - .85) / .15); return V3(Math.sin(a) * q, y, Math.cos(a) * q * .82); }, (v, u) => u < .06 || u > .94 ? red : v < .07 ? yel : v < .13 ? white : main, p => p.y < J.hips.y + .02 ? [BI.hips, p.x > 0 ? BI.thL : BI.thR, .25] : torsoW(J)(p), { closed: false, flip: true }); 
      g.surface(12, 24, (v, u) => { const a = lerp(28, 332, u) * DEG, y = lerp(J.hips.y - .2, J.chest.y + .21, v), q = (v < .5 ? lerp(.225, .17, v * 2) : v < .85 ? lerp(.17, .195, (v - .5) / .35) : lerp(.195, .12, (v - .85) / .15)) - .012; return V3(Math.sin(a) * q, y, Math.cos(a) * q * .82); }, () => dark, p => p.y < J.hips.y + .02 ? [BI.hips, p.x > 0 ? BI.thL : BI.thR, .25] : torsoW(J)(p), { closed: false, ol: 0 });
      g.blob([0, J.chest.y + .06, -.165], [.085, .085, .02], white, BI.chest, { ol: 0 }); 
      g.lathe([[J.spine.y - .04, .185, .155, 0, red], [J.spine.y + .01, .18, .15, 0, red], [J.spine.y + .04, .176, .146, 0, red]], () => BI.spine); g.blob([.08, J.spine.y, .15], [.05, .04, .03], red, BI.spine); r.ribbon(r.chain('spine', [.09, J.spine.y - .02, .16], [.2, -1, .1], 3, .08, { stiff: .06, grav: .008 }), .03, red, { taper: 1.2, round: .8 });
      for (const s of ['L', 'R']) {
        const k = s === 'L' ? 1 : -1;
        r.limb('ua' + s, 'fa' + s, 'ha' + s, [[-.15, .02, main], [0, .072, main], [.5, .092, main], [.78, .106, main], [.8, .11, yel], [.92, .108, yel], [.94, .048, skin], [1.1, .046, skin], [1.5, .05, skin], [1.62, .044, white], [2, .046, white]]);
        r.hand(s, s === 'R' ? yel : yel, { r: .07 }); r.limb('th' + s, 'sh' + s, 'ft' + s, [[-.1, .05, dark], [.05, .095, dark], [.5, .1, dark], [.95, .085, dark], [1, .09, white], [1.12, .088, white], [1.2, .06, skin], [1.6, .056, skin], [1.7, .065, red], [2, .062, red]]); r.foot(s, red, white, { l: .15, w: .088 });
      }
      /* 背負い筒 3本 */
      for (const [x, c, y] of [[0, red, .06], [.14, yel, 0], [-.14, white, 0]]) { const z = -.24, Y = J.chest.y + .02 + y; g.tube([[x * 1.0, Y - .24, z + .02], [x * 1.15, Y + .05, z], [x * 1.4, Y + .34, z - .04]], [.07, .068, .074], v => v < .08 || v > .9 ? yel : (v > .4 && v < .5) ? dark : c, BI.chest, { seg: 12, steps: 6 }); g.blob([x * 1.41, Y + .345, z - .042], [.056, .012, .056], dark, BI.chest, { ol: 0, seg: 10 }); }
      g.tube([[-.2, J.chest.y - .02, -.18], [0, J.chest.y - .02, -.33], [.2, J.chest.y - .02, -.18]], .024, wood2(), BI.chest, { seg: 6, up: [0, 1, 0] });
      /* 手筒花火 */
      const H = J.haR, hb = BI.haR, y = H.y - .07; g.tube([[H.x, y, -.16], [H.x, y, .15], [H.x, y, .4]], [.062, .06, .066], v => v < .1 || v > .88 ? yel : (v * 14 | 0) % 2 ? red : shade(red, .8), hb, { seg: 12, up: [0, 1, 0], steps: 7 }); g.blob([H.x, y, .4], [.05, .05, .012], dark, hb, { ol: 0, seg: 10 });
      r.setTip('b0', 'haR', 0, -.07, .1); r.setTip('b1', 'haR', 0, -.07, .45); r.setTip('mz', 'haR', 0, -.07, .5);
    }
  }
};
function wood2() { return 0x8a5a34; }

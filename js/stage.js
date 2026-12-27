'use strict';
/* ステージ: 浮島とその背景。当たり判定は ground / plats */
const hash = (x, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
class SB extends Builder {
  constructor() { super(); this.o = V3(); this.z = 0; }
  box(x, y, z, w, h, d, col, o = {}) { this.blob([x, y, z], [w / 2, h / 2, d / 2], col, 0, { e: .22, e2: .22, seg: 16, ol: o.ol ?? 1, rot: o.rot, col2: o.col2, top: o.top }); }
  rock(x, y, z, w, d, h, topC, sideC, o = {}) { /* 浮島 */
    const s = o.seed || 1, sg = o.seg || 34, rw = 16; const f = o.flat ?? .45;
    this.surface(rw, sg, (v, u) => { const a = -u * Math.PI * 2, t = 1 - v, prof = t < .08 ? 1 : Math.pow(1 - (t - .08) / .92, .62) * (1 - t * .12), nz = noise(Math.cos(a) * 2 + s * 7 + 9, Math.sin(a) * 2 + t * 5 + 9) * .34 + noise(Math.cos(a) * 5 + s, t * 9) * .16; const k = prof * (1 + (nz - .25) * (t < .08 ? 0 : 1)), sq = (q, e) => Math.sign(q) * Math.pow(Math.abs(q), e); return V3(x + sq(Math.cos(a), f) * w * k, y - t * h - (t < .02 ? 0 : 0), z + sq(Math.sin(a), f) * d * k); }, (v, u) => { const t = 1 - v; if (t < .1) return topC; const n = noise(u * 26 + s, t * 11); return shade(sideC, (.72 + .5 * n) * (1.12 - t * .5)); }, () => 0, { flip: true, ol: o.ol ?? 1 });
    this.surface(3, sg, (v, u) => { const a = -u * Math.PI * 2, sq = (q, e) => Math.sign(q) * Math.pow(Math.abs(q), e); return V3(x + sq(Math.cos(a), f) * w * (1 - v), y + (v > .3 ? .02 : 0), z + sq(Math.sin(a), f) * d * (1 - v)); }, () => topC, () => 0, { flip: true, ol: 0 });
  }
  lantern(x, y, z, s = 1, c = 0xff8a4a) { this.blob([x, y, z], [.2 * s, .26 * s, .2 * s], c, 0, { col2: 0xffc06a, top: .4, seg: 12 }); this.blob([x, y + .26 * s, z], [.13 * s, .035 * s, .13 * s], 0x2a1c30, 0, { seg: 8 }); this.blob([x, y - .26 * s, z], [.13 * s, .035 * s, .13 * s], 0x2a1c30, 0, { seg: 8 }); }
  rope(a, b, sag, c = 0x4a2c3a, r = .025) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2]; this.tube([a, m, b], r, c, 0, { seg: 5, steps: 6, up: [0, 0, 1] }); return u => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - sag * 4 * u * (1 - u), lerp(a[2], b[2], u)]; }
  roof(x, y, z, w, h, d, c, edge = 0xf0c25a) { /* 反り屋根 */
    this.surface(10, 28, (v, u) => { const a = -u * Math.PI * 2, sq = q => Math.sign(q) * Math.pow(Math.abs(q), .28), k = Math.pow(1 - v, 1.5) * .82 + (1 - v) * .1 + .08, cx = sq(Math.cos(a)), cz = sq(Math.sin(a)); return V3(x + cx * w * k, y + v * h + (v < .35 ? (1 - v / .35) * Math.abs(cx * cz) ** 3 * h * .26 : 0), z + cz * d * k); }, v => v < .06 ? edge : v > .97 ? edge : shade(c, .85 + .25 * ((v * 10 | 0) % 2)), () => 0, { flip: true });
    this.surface(1, 28, (v, u) => { const a = u * Math.PI * 2, sq = q => Math.sign(q) * Math.pow(Math.abs(q), .28), cx = sq(Math.cos(a)), cz = sq(Math.sin(a)); return V3(x + cx * w * (v || .01), y + (v ? Math.abs(cx * cz) ** 3 * h * .26 : 0), z + cz * d * (v || .01)); }, () => shade(c, .5), () => 0, { ol: 0, flip: true });
  }
  tree(x, y, z, s, c, trunk = 0x5a3a34) { this.tube([[x, y, z], [x + .1 * s, y + .7 * s, z], [x - .05 * s, y + 1.5 * s, z]], [.15 * s, .1 * s, .06 * s], trunk, 0, { seg: 7 }); for (let i = 0; i < 6; i++) { const a = i * 2.4 + x, q = i / 6; this.blob([x + Math.cos(a) * .6 * s * (1 - q * .4), y + (1.45 + q * .85) * s, z + Math.sin(a) * .42 * s], [.58 * s, .44 * s, .5 * s], c, 0, { seg: 12, col2: shade(c, 1.16), top: .55 }); } }
  meshes(scene, { ol = .03, shadow = true, rim = 0xffd9a0, rimP = .25 } = {}) {
    const g = this.build(), grp = new THREE.Group(), m = new THREE.Mesh(g, Toon.mat({ rim, rimP })); m.receiveShadow = shadow; m.castShadow = false; grp.add(m); if (ol) grp.add(new THREE.Mesh(g, Toon.outline(ol, 0x241634))); scene.add(grp); return grp;
  }
}
const SKY = `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}`;
const NF = `float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){return ns(p)*.5+ns(p*2.1+3.)*.28+ns(p*4.3+7.)*.14+ns(p*9.)*.08;}`;

const STAGES = {
  yashiro: {
    name: '天灯の社', sub: '夕焼けの浮島。左右の足場と、ゆっくり上下する神楽台。', col: '#e8703a', w: 9.4, sky: [0x2b2a63, 0xc9547a, 0xffb45e], cloud: [0xffd9a8, 0xd9688a, 0x7a4a86], fog: 0xe88a78, sun: [.38, .16, -1], light: [0xffd9ae, 2.7, [-5, 9, 7]], hemi: [0xffd9d0, 0x7a4f8e, 1.45], stars: .5, music: 0,
    plats: [{ x: -4.9, y: 2.5, w: 1.75 }, { x: 4.9, y: 2.5, w: 1.75 }, { x: 0, y: 4.9, w: 1.7, my: .75, sp: .006 }]
  },
  hanabi: {
    name: '花火船', sub: '夜空をゆく大きな祭り船。船首と船尾の台が左右に動く。', col: '#3a49b8', w: 8.4, sky: [0x080a26, 0x1d2566, 0x5a3f8e], cloud: [0x6a72c8, 0x3a3f8e, 0x1a1f55], fog: 0x2a2f72, sun: [-.42, .5, -1], moon: 1, light: [0xdfe4ff, 2.0, [5, 10, 7]], hemi: [0xb0b8ff, 0x5a3a6a, 1.55], stars: 1, music: 1,
    plats: [{ x: -4.2, y: 2.9, w: 1.8, mx: 1.6, sp: .008 }, { x: 4.2, y: 2.9, w: 1.8, mx: 1.6, sp: .008, ph: Math.PI }]
  },
  takase: {
    name: '竹雲の滝', sub: '朝の竹林と空へ落ちる滝。段ちがいの足場が三つ。', col: '#3f9a7a', w: 10.2, sky: [0x3c9ad0, 0x9fdcec, 0xfdf3d0], cloud: [0xffffff, 0xd6eef6, 0x9cc9de], fog: 0xcdeef2, sun: [.5, .55, -1], light: [0xfff6df, 2.8, [6, 10, 7]], hemi: [0xeaf8ff, 0x7aa08a, 1.6], stars: 0, music: 2,
    plats: [{ x: -5.6, y: 2.3, w: 1.6 }, { x: -1.5, y: 4.3, w: 1.6 }, { x: 4.4, y: 3.2, w: 2.2 }]
  }
};

class Stage {
  constructor(scene, key, sun, hemi) {
    const d = this.def = STAGES[key]; this.key = key; this.scene = scene; this.g = new THREE.Group(); scene.add(this.g); this.t = 0; this.w = d.w; this.depth = 3.2; this.blast = { l: -d.w - 14.5, r: d.w + 14.5, t: 20, b: -13.5 };
    this.plats = d.plats.map(p => ({ ...p, bx: p.x, by: p.y, vx: 0, vy: 0 })); this.fogC = new THREE.Color(d.fog); scene.fog = new THREE.Fog(d.fog, 34, 150);
    sun.color.set(d.light[0]); sun.intensity = d.light[1]; this.sun = sun; this.sunDir = V3(...d.light[2]); hemi.color.set(d.hemi[0]); hemi.groundColor.set(d.hemi[1]); hemi.intensity = d.hemi[2];
    FX.mat.uniforms.gain.value = key === 'takase' ? .55 : key === 'yashiro' ? .8 : 1; this.sky(); this.clouds(); this[key](); this.platMeshes();
  }
  add(m) { this.g.add(m); return m; }
  sky() {
    const d = this.def, c = x => ({ value: new THREE.Color(x) }); this.skyM = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: c(d.sky[0]), b: c(d.sky[1]), c: c(d.sky[2]), s: { value: V3(...d.sun).normalize() }, st: { value: d.stars }, mo: { value: d.moon ? 1 : 0 }, t: { value: 0 } }, vertexShader: SKY, fragmentShader: `varying vec3 vP;uniform vec3 a,b,c,s;uniform float st,mo,t;${NF}
      void main(){vec3 d=normalize(vP);float y=d.y;vec3 k=mix(c,b,smoothstep(-.04,.2,y));k=mix(k,a,smoothstep(.12,.62,y));float q=dot(d,s);
      if(mo>.5){float r=smoothstep(.9925,.9932,q);float cr=ns(d.xy*42.)*.12;k=mix(k,vec3(1.,.95,.8)-cr,r);k+=vec3(.5,.5,.8)*pow(max(q,0.),60.)*.45;}else{k+=vec3(1.,.75,.45)*(pow(max(q,0.),500.)*.7+pow(max(q,0.),14.)*.24)+vec3(1.,.92,.7)*smoothstep(.9972,.998,q)*.8;}
      vec2 g=vec2(atan(d.x,-d.z)*3.,y*4.);float cl=fb(g*vec2(1.2,4.)+vec2(t*.01,0.));k=mix(k,mix(c,vec3(1.),.35),smoothstep(.52,.8,cl)*.42*smoothstep(-.05,.1,y)*(1.-mo*.7));
      vec2 sg=vec2(atan(d.x,-d.z),asin(y))*55.;vec2 id=floor(sg);float h=h2(id);if(h>.9){vec2 f=fract(sg)-.5;float tw=.6+.4*sin(t*2.+h*90.);k+=st*smoothstep(.16*fract(h*77.),0.,length(f))*tw*smoothstep(.12,.45,y);}
      gl_FragColor=vec4(k,1.);
      #include <colorspace_fragment>
      }` })); this.skyM.renderOrder = -10; this.skyM.frustumCulled = false; this.add(this.skyM);
  }
  clouds() {
    const d = this.def, n = 46, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const P = [], S = []; for (let i = 0; i < n; i++) { const far = i / n, z = lerp(-85, 9, far * far * .5 + far * .5), sp = z > 2 ? 30 : 60 - z * .5; P.push(lerp(-1, 1, hash(i, 3)) * sp, (z > 2 ? -11.5 : lerp(-11, -7.5, hash(i, 5))) - (z < -30 ? 3 : 0), z); S.push(lerp(8, 15, hash(i, 7)) * (1 - z * .012), lerp(2.6, 4.6, hash(i, 9)) * (1 - z * .008), hash(i, 11) * 50, lerp(.2, .8, hash(i, 13))); }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = n; const c = x => ({ value: new THREE.Color(x) });
    this.cl = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, a: c(d.cloud[0]), b: c(d.cloud[1]), c: c(d.cloud[2]), f: c(d.fog) }, vertexShader: `attribute vec3 iP;attribute vec4 iS;uniform float t;varying vec2 v;varying float vs,vd;void main(){v=position.xy;vs=iS.z;vec3 p=iP;p.x=mod(p.x+t*iS.w*.25+95.,190.)-95.;p.y+=sin(t*.3+iS.z)*.3;vd=smoothstep(10.,-85.,p.z);vec4 m=viewMatrix*vec4(p,1.);m.xy+=position.xy*iS.xy;gl_Position=projectionMatrix*m;}`, fragmentShader: `varying vec2 v;varying float vs,vd;uniform vec3 a,b,c,f;${NF}
      void main(){vec2 p=v;float n=fb(p*vec2(2.6,1.7)+vs);float top=.62-abs(p.x)*abs(p.x)*.9+(n-.5)*.85;float al=smoothstep(top,top-.1,p.y)*smoothstep(1.,.72,abs(p.x))*smoothstep(-1.,-.45,p.y);if(al<.01)discard;float l=(p.y-top)*1.2+n*.45;vec3 k=mix(c,b,smoothstep(-.9,-.25,l));k=mix(k,a,smoothstep(-.22,.12,l));k=mix(k,f,vd*.55);gl_FragColor=vec4(k,al*.96);
      #include <colorspace_fragment>
      }` })); this.cl.frustumCulled = false; this.cl.renderOrder = -5; this.add(this.cl);
  }
  /* 遠景の浮島 */
  farIsles(list, top, side, deco) { const b = new SB(); for (const [x, y, z, s, k] of list) { b.rock(x, y, z, 3.4 * s, 2.4 * s, 4.4 * s, top, side, { seed: x * .3 + 5, seg: 20, flat: .8 }); deco(b, x, y, z, s, k); } this.far = b.meshes(this.g, { ol: .05, shadow: false, rimP: .12 }); }
  deck(b, w, o) { /* 木の舞台 */ const n = Math.round(w * 2 / .82), pw = w * 2 / n; for (let i = 0; i < n; i++) b.box(-w + pw * (i + .5), -.1, .1, pw * .965, .2, 4.3, shade(o.wood, .92 + .16 * hash(i, 2)), { ol: .4 }); b.box(0, -.22, 2.25, w * 2 + .16, .3, .2, o.trim); b.box(0, -.22, -2.05, w * 2 + .16, .3, .2, o.trim); for (const k of [1, -1]) { b.box(k * (w - .02), -.17, .1, .26, .36, 4.62, o.gold); } }
  glow(pts, c, s) { for (const p of pts) (this.gl = this.gl || []).push([p[0], p[1], p[2], c, s]); }
  finishGlow() { if (!this.gl) return; const n = this.gl.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const P = [], C = [], c = new THREE.Color(); for (const q of this.gl) { P.push(q[0], q[1], q[2], q[4]); c.set(q[3]); C.push(c.r, c.g, c.b); } g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); g.instanceCount = n; this.gm = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'attribute vec4 iP;attribute vec3 iC;uniform float t;varying vec2 v;varying vec3 c;void main(){v=position.xy;c=iC*(.8+.2*sin(t*3.+iP.x*5.+iP.z));vec4 m=viewMatrix*vec4(iP.xyz,1.);m.xy+=position.xy*iP.w;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec2 v;varying vec3 c;void main(){float r=length(v);float a=pow(max(0.,1.-r),2.4);gl_FragColor=vec4(c*a*.75,1.);}' })); this.gm.frustumCulled = false; this.gm.renderOrder = 5; this.add(this.gm); }
  /* 空に昇る灯り */
  skyLanterns(n, c) { const b = new SB(); b.blob([0, 0, 0], [.34, .42, .34], c, 0, { e: .6, col2: 0xffd08a, top: .3, seg: 10 }); const g = b.build(); this.sl = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }), n); this.slD = Array.from({ length: n }, (_, i) => [rnd(-40, 40), rnd(-9, 22), rnd(-46, -7), rnd(.004, .012), rnd(6)]); this.sl.frustumCulled = false; this.add(this.sl); }
  yashiro() {
    const w = this.w, b = new SB(); b.rock(0, -.12, 0, w * 1.0, 2.7, 6.4, 0x6f8f52, 0x9a6a62, { seed: 3, seg: 54, flat: .4 }); this.deck(b, w, { wood: 0xc98a5a, trim: 0xb8382f, gold: 0xf0be4e });
    /* 正面の雲紋と縄 */
    for (let i = -4; i <= 4; i++) { b.tube([[i * 2.05 - .8, -.28, 2.42], [i * 2.05, -.62, 2.46], [i * 2.05 + .8, -.28, 2.42]], .055, 0xf4e6c8, 0, { seg: 6, steps: 5 }); b.tube([[i * 2.05, -.6, 2.46], [i * 2.05, -.95, 2.46]], [.07, .1], i % 2 ? 0xf0be4e : 0xd8483a, 0, { seg: 7 }); }
    /* 奥の社 */
    const z = -9.5; b.rock(0, -.9, z, 8.6, 4, 7, 0x6f8f52, 0x8a5f6a, { seed: 8, seg: 30 }); for (let i = 0; i < 4; i++) b.box(0, -.75 + i * .22, z + 3.1 - i * .4, 3.6, .24, .5, 0xb9a9a4); b.box(0, .35, z, 7.4, .5, 3.6, 0x8a4a3a); for (const x of [-3.2, -1.6, 1.6, 3.2]) for (const q of [-1.4, 1.4]) b.tube([[x, .4, z + q], [x, 3.3, z + q]], .16, 0xc9402f, 0, { seg: 8 }); b.box(0, 1.9, z - .9, 5.8, 2.9, .3, 0xf2dcb8); b.box(0, 1.7, z - .7, 1.9, 2.3, .16, 0x5a2c30); for (const x of [-.45, .45]) b.box(x, 1.7, z - .6, .8, 2.1, .08, 0xf7e8c4); b.roof(0, 3.2, z, 5.3, 2.3, 3.2, 0x3f6f78); b.roof(0, 5.1, z, 3.1, 1.9, 2.0, 0x3f6f78); b.box(0, 5.0, z, 3.2, .7, 1.6, 0xf2dcb8);
    for (const k of [1, -1]) { b.tree(k * 6.6, -.7, z + .6, 1.5, 0xe8627a); b.tree(k * 7.5, -.8, z + 2.3, 1.0, 0xf08a6a); }
    /* 提灯の列 */
    const L = []; for (const k of [1, -1]) { b.tube([[k * (w - .5), -.1, -2], [k * (w - .5), 3.4, -2.1], [k * (w - .5), 4.4, -2.1]], [.1, .085, .06], 0x8a3a34, 0, { seg: 8 }); } const f = b.rope([-(w - .5), 4.3, -2.1], [w - .5, 4.3, -2.1], 1.3); for (let i = 1; i < 12; i++) { const p = f(i / 12); b.lantern(p[0], p[1] - .36, p[2], 1.05, i % 2 ? 0xff7a3a : 0xffb04a); L.push([p[0], p[1] - .36, p[2] + .2]); }
    this.glow(L, 0xff9a4a, 1.25); for (const x of [-2.3, 2.3]) { b.lantern(x, 2.7, z + 1.9, 1.7, 0xff6a3a); this.glow([[x, 2.7, z + 2.3]], 0xff8a3a, 2.4); } this.glow([[0, 1.7, z + .2]], 0xffc87a, 2.6);
    this.main = b.meshes(this.g); this.farIsles([[-24, 2, -34, 1.5, 0], [26, 5, -42, 1.9, 1], [-38, 9, -62, 2.4, 2], [12, 12, -70, 1.6, 0], [44, 0, -56, 2.2, 1]], 0x8a9a5a, 0x9a6a7a, (q, x, y, zz, s, k) => { if (k === 1) { q.box(x, y + s * .8, zz, 1.6 * s, 1.5 * s, 1.4 * s, 0xf2dcb8); q.roof(x, y + s * 1.5, zz, 1.7 * s, 1.1 * s, 1.5 * s, 0xb8483a); } else q.tree(x, y, zz, s * 1.2, k ? 0xf08a6a : 0xe8627a); }); this.skyLanterns(60, 0xff8a3a); this.finishGlow();
  }
  hanabi() {
    const w = this.w, b = new SB(); /* 船体 */
    b.surface(14, 40, (v, u) => { const a = -u * Math.PI * 2, t = 1 - v, sq = (q, e) => Math.sign(q) * Math.pow(Math.abs(q), e), k = Math.pow(1 - t, .5), cx = sq(Math.cos(a), .5); return V3(cx * (w * (.55 + .45 * k) - (t < .05 ? 0 : .1)), -.2 - t * 4.2 + Math.pow(Math.abs(cx), 6) * 0, sq(Math.sin(a), .6) * (2.5 * (.25 + .75 * k))); }, (v, u) => { const t = 1 - v; return t < .1 ? 0xf0be4e : t < .2 ? 0xd8483a : t < .28 ? 0xf0be4e : (t * 14 | 0) % 2 ? 0x7a4032 : 0x8c4c3a; }, () => 0, { flip: true });
    this.deck(b, w, { wood: 0xb87a52, trim: 0xd8483a, gold: 0xf0be4e }); for (let i = -4; i <= 4; i++) { b.blob([i * 1.75, -1.75, 2.18 - Math.abs(i) * .035], [.36, .36, .1], 0xf0be4e, 0, { e2: .5 }); b.blob([i * 1.75, -1.75, 2.27 - Math.abs(i) * .035], [.23, .23, .08], 0x2a2560, 0, { e2: .5, ol: 0 }); }
    /* 船首・船尾の飾り */ for (const k of [1, -1]) { b.tube([[k * (w - .3), -1.6, 0], [k * (w + .55), -1.3, -.2], [k * (w + 1.35), -.7, -.5], [k * (w + 1.5), .1, -.9]], [.5, .4, .26, .1], v => v > .85 ? 0xf0be4e : 0xd8483a, 0, { seg: 10 }); b.lantern(k * (w + 1.5), -.35, -.6, .9, 0xffb04a); this.glow([[k * (w + 1.5), -.35, -.4]], 0xffa04a, 1.2); }
    /* 屋形 */ const z = -4.6; b.box(0, -.4, z, 12.4, .5, 3.4, 0x7a4032); for (const x of [-5.4, -2.7, 0, 2.7, 5.4]) b.tube([[x, -.2, z + 1.4], [x, 2.7, z + 1.4]], .13, 0xd8483a, 0, { seg: 8 }); b.box(0, 1.2, z - .9, 11.4, 2.8, .2, 0x3a2a5a); for (let i = 0; i < 8; i++) { b.box(-4.9 + i * 1.4, 1.25, z - .74, 1.15, 1.9, .08, i % 2 ? 0xffd98a : 0xffca70); } b.roof(0, 2.6, z, 7.6, 1.8, 2.9, 0x34489a); b.box(0, 4.6, z, 5.0, 1.0, 1.6, 0xffd08a); b.roof(0, 5.0, z, 4.0, 1.7, 2.1, 0x34489a); this.glow([[-3.5, 1.2, z + .6], [0, 1.2, z + .6], [3.5, 1.2, z + .6]], 0xffb85a, 3);
    const L = []; for (const k of [1, -1]) { const f = b.rope([0, 7.2, z], [k * (w + .4), 1.9, -2.2], .5); b.tube([[k * (w + .4), -.8, -2.2], [k * (w + .4), 2, -2.2]], .08, 0x8a3a34, 0, { seg: 7 }); for (let i = 1; i < 8; i++) { const p = f(i / 8); b.lantern(p[0], p[1] - .33, p[2], .95, i % 2 ? 0xff6a4a : 0xffc85a); L.push([p[0], p[1] - .33, p[2] + .2]); } } this.glow(L, 0xffa04a, 1.2);
    this.main = b.meshes(this.g, { rim: 0xa0b0ff, rimP: .3 }); this.farIsles([[-28, 0, -40, 1.6, 0], [30, 4, -50, 2, 1], [-46, 10, -72, 2.6, 1], [14, -3, -62, 1.8, 0]], 0x3a4a7a, 0x3a3568, (q, x, y, zz, s, k) => { for (let i = 0; i < (k ? 3 : 2); i++) { const X = x + (i - 1) * 1.7 * s; q.box(X, y + .6 * s, zz + i * .5, 1.2 * s, 1.2 * s, 1 * s, 0xffc070); q.roof(X, y + 1.15 * s, zz + i * .5, 1.2 * s, .9 * s, 1.1 * s, 0x4a4a9a); this.glow([[X, y + .6 * s, zz + i * .5 + s]], 0xff9a4a, 2.2 * s); } }); this.skyLanterns(26, 0xffa04a); this.finishGlow(); this.fire = 40;
  }
  takase() {
    const w = this.w, b = new SB(); b.rock(0, -.02, 0, w, 2.75, 6.8, 0x79b84a, 0x8d8a7c, { seed: 6, seg: 54, flat: .4 });
    for (let i = 0; i < 90; i++) { const x = lerp(-w + .4, w - .4, hash(i, 21)), zz = hash(i, 23) < .5 ? lerp(1.7, 2.6, hash(i, 25)) : lerp(-2.6, -1.6, hash(i, 25)), h = lerp(.16, .34, hash(i, 27)); b.tube([[x, -.03, zz], [x + .04, h * .6, zz], [x + (hash(i, 29) - .5) * .3, h, zz]], [.045, .032, .003], i % 3 ? 0x8fcf52 : 0x5f9f42, 0, { seg: 4, steps: 2, ol: .4 }); } for (let i = 0; i < 9; i++) b.blob([lerp(-w + 1, w - 1, i / 8), -.06, 1.3 + hash(i, 31) * .7 - .7], [.62, .09, .42], shade(0xc9c4b4, .92 + hash(i) * .16), 0, { e: .7, seg: 12, ol: .5 });
    /* 滝と池 */ const z = -8.5; b.rock(-2, 3.4, z - 3, 9, 3.4, 11, 0x6fae48, 0x8d9a8c, { seed: 12, seg: 30 }); b.rock(7.5, 1.4, z, 4.4, 2.6, 7, 0x79b84a, 0x8d8a7c, { seed: 15, seg: 24 });
    const wf = this.wf = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 18, 1, 1), new THREE.ShaderMaterial({ transparent: true, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 v;uniform float t;${NF}void main(){float n=fb(vec2(v.x*9.,v.y*3.+t*1.5)),m=ns(vec2(v.x*22.,v.y*2.+t*2.4));float e=smoothstep(0.,.1+.05*n,v.x)*smoothstep(1.,.9-.05*n,v.x);vec3 k=mix(vec3(.18,.52,.72),vec3(.55,.85,.95),smoothstep(.3,.6,n));k=mix(k,vec3(1.),smoothstep(.62,.8,m*.6+n*.5));gl_FragColor=vec4(k,e*smoothstep(0.,.25,v.y)*.95);
    #include <colorspace_fragment>
    }` })); wf.position.set(-2, -5.45, z + .55); this.add(wf);
    /* 竹林 */ for (let i = 0; i < 26; i++) { const x = i < 13 ? lerp(-10.6, -5.2, hash(i, 41)) : lerp(1.2, 11, hash(i, 41)), zz = z - lerp(-.6, 3.6, hash(i, 43)), y = i < 13 ? 3.3 : x > 5 ? 1.3 : 3.3, h = lerp(5, 8.4, hash(i, 45)), t = (hash(i, 47) - .5) * 1.2; b.tube([[x, y, zz], [x + t * .3, y + h * .5, zz], [x + t, y + h, zz]], v => .13 * (1 - v * .5) * ((v * 9 % 1) < .08 ? 1.22 : 1), v => (v * 9 % 1) < .1 ? 0xcfe08a : i % 2 ? 0x5fa84a : 0x7abf52, 0, { seg: 7, steps: 9 }); for (let j = 0; j < 7; j++) { const u = .45 + j * .08, a = j * 2.3 + i, px = x + t * u, py = y + h * u; b.tube([[px, py, zz], [px + Math.cos(a) * .55, py + .12, zz + Math.sin(a) * .4], [px + Math.cos(a) * 1.05, py - .22, zz + Math.sin(a) * .7]], [.02, .12, .004], j % 2 ? 0x8fd05a : 0x6ab548, 0, { seg: 5, flat: .25, steps: 2 }); } }
    /* 東屋 */ for (const x of [6, 9]) for (const q of [-1, 1]) b.tube([[x, 1.3, z + q], [x, 3.7, z + q]], .1, 0x8a5a3a, 0, { seg: 7 }); b.roof(7.5, 3.6, z, 2.5, 1.5, 2, 0x5a7f9a); b.lantern(7.5, 3.1, z + 1.2, 1.1, 0xffe0a0);
    this.main = b.meshes(this.g, { rim: 0xffffff, rimP: .16 }); this.farIsles([[-26, 6, -36, 1.7, 0], [28, 9, -46, 2, 1], [-44, 14, -70, 2.6, 0], [16, 17, -66, 1.4, 0], [50, 2, -60, 2.4, 1]], 0x8fc45a, 0x9aa89a, (q, x, y, zz, s, k) => { q.tree(x + s, y, zz, s * 1.1, 0x6fb548); if (k) { q.box(x - s, y + .7 * s, zz, 1.5 * s, 1.3 * s, 1.2 * s, 0xf7edd6); q.roof(x - s, y + 1.3 * s, zz, 1.6 * s, 1 * s, 1.4 * s, 0x5a7f9a); } }); this.finishGlow();
  }
  platMeshes() {
    const th = { yashiro: [0xc98a5a, 0xb8382f, 0xf0be4e], hanabi: [0xb87a52, 0x34489a, 0xf0be4e], takase: [0x9fc85a, 0x6a8f42, 0xe8dfa0] }[this.key]; for (const p of this.plats) {
      const b = new SB(), w = p.w; if (this.key === 'takase') { for (let i = 0; i < 6; i++) b.tube([[-w, -.09, -.9 + i * .36], [0, -.09, -.9 + i * .36], [w, -.09, -.9 + i * .36]], v => .1 * ((v * 6 % 1) < .06 ? 1.15 : 1), v => (v * 6 % 1) < .08 ? th[2] : i % 2 ? th[0] : th[1], 0, { seg: 8, steps: 12, up: [0, 1, 0] }); for (const k of [-.7, .7]) b.box(k * w, -.1, 0, .12, .26, 2.2, 0xd8b878); }
      else { const n = Math.round(w * 2 / .6), q = w * 2 / n; for (let i = 0; i < n; i++) b.box(-w + q * (i + .5), -.07, 0, q * .95, .14, 2, shade(th[0], .92 + hash(i, 5) * .16), { ol: .4 }); b.box(0, -.15, 1.03, w * 2 + .1, .2, .12, th[1]); b.box(0, -.15, -1.03, w * 2 + .1, .2, .12, th[1]); for (const k of [1, -1]) { b.box(k * w, -.12, 0, .14, .26, 2.2, th[2]); b.tube([[k * (w - .15), -.2, 1.05], [k * (w - .15), -.55, 1.05]], .02, 0xf4e6c8, 0, { seg: 5 }); b.lantern(k * (w - .15), -.78, 1.05, .7, 0xffa04a); } }
      p.m = b.meshes(this.g, { ol: .022 }); p.m.children[0].castShadow = true; p.m.position.set(p.x, p.y, 0);
    }
  }
  tick() { this.t++; for (const p of this.plats) { const ox = p.x, oy = p.y, s = Math.sin(this.t * (p.sp || 0) + (p.ph || 0)); p.x = p.bx + (p.mx || 0) * s; p.y = p.by + (p.my || 0) * s; p.vx = p.x - ox; p.vy = p.y - oy; } }
  render(dt, time) {
    for (const p of this.plats) p.m.position.set(p.x, p.y, 0); this.cl.material.uniforms.t.value = this.skyM.material.uniforms.t.value = time; if (this.gm) this.gm.material.uniforms.t.value = time; if (this.wf) this.wf.material.uniforms.t.value = time;
    if (this.far) this.far.position.y = Math.sin(time * .25) * .5;
    if (this.sl) { const m = new THREE.Matrix4(); this.slD.forEach((q, i) => { q[1] += q[3] * dt; if (q[1] > 26) q[1] = -10; m.makeTranslation(q[0] + Math.sin(time * .3 + q[4]) * .8, q[1], q[2]); this.sl.setMatrixAt(i, m); }); this.sl.instanceMatrix.needsUpdate = true; }
    if (this.fire !== undefined && (this.fire -= dt) < 0) { this.fire = rnd(45, 130); const x = rnd(-24, 24), y = rnd(7, 17), s = rnd(2, 3.8), cs = [[0xffd34a, 0xff6a3a], [0x6ad8ff, 0xffffff], [0xff7ad0, 0xffd34a], [0x9dff8a, 0xffffff]][rnd(4) | 0]; for (let i = 0; i < 44 * FX.q; i++) { const a = i / 44 * Math.PI * 2, v = (i % 2 ? .13 : .075) * s; FX.add({ x, y, z: -26, t: 3, al: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: .0014, c: cs[i % 2], s0: .1 * s, s1: .02, l: rnd(50, 80), d: .955, st: .5 }); } FX.add({ x, y, z: -27, t: 0, c: cs[0], s0: 5 * s, s1: 2, l: 24, a: .5 }); }
    if (this.key === 'takase' && Math.random() < .08 * dt) FX.add({ x: rnd(-14, 14), y: 11, z: rnd(-4, 3), t: 5, c: 0x8fd05a, s0: .09, s1: .08, vy: -.02, vx: -.015, l: 500, add: 0, d: 1, w: .02, r: rnd(6), vr: .02 }); if (this.key === 'yashiro' && Math.random() < .1 * dt) FX.add({ x: rnd(-15, 15), y: 11, z: rnd(-5, 3), t: 5, c: rnd() < .5 ? 0xffb0b8 : 0xff8a9a, s0: .08, s1: .07, vy: -.022, vx: -.02, l: 480, add: 0, d: 1, w: .02, r: rnd(6), vr: .03 });
  }
  dispose() { this.scene.remove(this.g); this.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
}

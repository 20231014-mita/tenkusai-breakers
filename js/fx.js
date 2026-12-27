'use strict';
/* 粒子・軌跡・衝撃 : 1回の描画でまとめて出す */
const FX = {
  MAX: 900, n: 0, list: [], scene: null, trails: [], q: 1,
  init(scene) {
    this.scene = scene; const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aP = mk('aP', 4); this.aC = mk('aC', 4); this.aS = mk('aS', 4);
    const m = this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, uniforms: { gain: { value: 1 } },
      vertexShader: `attribute vec4 aP,aC,aS;varying vec2 vU;varying vec4 vC;varying vec3 vS;
      void main(){vU=position.xy;vC=aC;vS=vec3(aS.z,aS.w,aP.w);vec4 mv=viewMatrix*vec4(aP.xyz,1.);float c=cos(aP.w),s=sin(aP.w);vec2 p=position.xy*aS.xy;mv.xy+=vec2(p.x*c-p.y*s,p.x*s+p.y*c);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `uniform float gain;varying vec2 vU;varying vec4 vC;varying vec3 vS;
      void main(){float r=length(vU),a=0.;int t=int(vS.x+.5);
      if(t==0){a=smoothstep(1.,0.,r);a*=a;}
      else if(t==1){a=smoothstep(1.,.72,r);a*=.92;}
      else if(t==2){float w=.16*vC.a+.02;a=smoothstep(w,0.,abs(r-.82+w*.5));}
      else if(t==3){a=smoothstep(1.,0.,abs(vU.y)/(1.-abs(vU.x)*.96))*smoothstep(1.,.7,abs(vU.x));a=min(1.,a*1.6);}
      else if(t==4){float an=atan(vU.y,vU.x);float k=.36+.64*pow(abs(cos(an*4.+.4)),7.)*(.72+.28*cos(an*3.+1.));a=smoothstep(k,k-.09,r);}
      else if(t==5){float k=max(abs(vU.x),abs(vU.y));a=smoothstep(1.,.9,k);}
      else if(t==6){float an=atan(vU.y,vU.x);float k=.62+.2*sin(an*3.+vS.z*3.)+.12*sin(an*7.-vS.z*5.);a=smoothstep(k,k-.16,r);}
      else if(t==7){a=exp(-abs(vU.y)*9.)*smoothstep(1.,.1,abs(vU.x))+exp(-abs(vU.x)*9.)*smoothstep(1.,.1,abs(vU.y));a=min(a,1.);}
      a*=t==2?min(1.,vC.a*2.):vC.a;if(t==0||t==2)a*=gain;if(a<.004)discard;gl_FragColor=vec4(vC.rgb*a,a*(1.-vS.y*mix(.25,1.,gain)));
      #include <colorspace_fragment>
      }` });
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20; scene.add(mesh); this.col = new THREE.Color();
    this.pool = Array.from({ length: this.MAX }, () => ({ on: false })); this.k = 0;
  },
  /* t:形 0光 1丸 2輪 3線 4星爆ぜ 5紙片 6煙 7きらめき */
  add(o) { const p = this.pool[this.k = (this.k + 1) % this.MAX]; p.on = true; p.x = o.x; p.y = o.y; p.z = o.z ?? .5; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.g = o.g || 0; p.d = o.d ?? .94; p.t = 0; p.l = o.l || 20; p.s0 = o.s0 ?? .3; p.s1 = o.s1 ?? 0; p.st = o.st || 1; p.r = o.r || 0; p.vr = o.vr || 0; p.ty = o.t || 0; p.add = o.add ?? 1; p.a = o.a ?? 1; this.col.set(o.c ?? 0xffffff); p.cr = this.col.r; p.cg = this.col.g; p.cb = this.col.b; p.e = o.e || 0; p.al = o.al || 0; p.w = o.w || 0; return p; },
  clear() { for (const p of this.pool) p.on = false; for (const t of this.trails) this.scene.remove(t.m); this.trails = []; this.jobs = []; },
  jobs: [],
  update(dt) {
    this.jobs = this.jobs.filter(j => { j.n -= dt; j.f(); return j.n > 0; });
    let n = 0; const P = this.aP.array, C = this.aC.array, S = this.aS.array;
    for (const p of this.pool) {
      if (!p.on) continue; p.t += dt; if (p.t >= p.l) { p.on = false; continue; }
      if (p.t < 0) continue;
      const dr = Math.pow(p.d, dt); p.vx *= dr; p.vy = p.vy * dr - p.g * dt; p.vz *= dr; p.x += p.vx * dt + (p.w ? Math.sin(p.t * .1 + p.r) * p.w * dt : 0); p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.vr * dt;
      const u = p.t / p.l, s = lerp(p.s0, p.s1, p.e ? 1 - (1 - u) ** 3 : u), i = n * 4; P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; P[i + 3] = p.al ? Math.atan2(p.vy, p.vx) : p.r; C[i] = p.cr; C[i + 1] = p.cg; C[i + 2] = p.cb; C[i + 3] = p.a * (p.ty === 1 || p.ty === 6 || p.ty === 5 ? Math.min(1, (1 - u) * 2.4) : 1 - u);
      const str = p.al ? 1 + Math.hypot(p.vx, p.vy) * p.st * 12 : p.st; S[i] = s * str; S[i + 1] = p.ty === 5 ? s * Math.cos(p.t * .3 + p.x) : s; S[i + 2] = p.ty; S[i + 3] = p.add; n++;
    }
    this.geo.instanceCount = n; for (const a of [this.aP, this.aC, this.aS]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    for (let i = this.trails.length - 1; i >= 0; i--) { const t = this.trails[i]; t.tick(dt); if (t.dead) { this.scene.remove(t.m); t.m.geometry.dispose(); this.trails.splice(i, 1); } }
  },
  C: { slash: [0xe8fffb, 0x35e0c8, 0x0a8fa0], fox: [0xffffff, 0xff7ab0, 0xb04aff], elec: [0xffffff, 0xffe35a, 0xff9a1a], burst: [0xfffbe0, 0xffb02e, 0xf0402a], blunt: [0xffffff, 0xffd98a, 0xff7a3a], fire: [0xfffbe0, 0xffb02e, 0xf0402a], water: [0xffffff, 0x58c8ff, 0x1f78e0], ice: [0xffffff, 0xa6e6ff, 0x5a94f0], crow: [0xf6eaff, 0xa56aff, 0x5a2fb0], lion: [0xffffff, 0xff8a5a, 0xe03a2a], gear: [0xffffff, 0xffd68a, 0xc98a2a] },
  hit(x, y, el, pow, ang) {
    const c = this.C[el] || this.C.blunt, k = .34 + pow * .05, q = this.q;
    this.add({ x, y, z: .9, t: 4, c: c[0], s0: k * .5, s1: k * 1.35, l: 9 + pow * .25, r: rnd(6), e: 1, add: .3 }); this.add({ x, y, z: .85, t: 4, c: c[1], s0: k * .7, s1: k * 2, l: 11 + pow * .3, r: rnd(6), e: 1, add: .6 });
    this.add({ x, y, z: .8, t: 0, c: c[1], s0: k * 2.2, s1: k * .8, l: 12, a: .55 }); this.add({ x, y, z: .8, t: 2, c: c[1], s0: k * .3, s1: k * 2.4, l: 15, e: 1 });
    for (let i = 0, n = (6 + pow * .9) * q; i < n; i++) { const a = ang + rnd(-1, 1) * (i % 3 ? .9 : 3.1), v = rnd(.08, .22 + pow * .018); this.add({ x, y, z: rnd(.3, 1.1), t: 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: i % 3 ? c[1] : c[0], s0: .055 + pow * .002, s1: .01, l: rnd(12, 26), al: 1, st: 1, d: .9 }); }
    if (el === 'fox' || el === 'slash') for (let i = 0; i < 5 * q; i++) this.add({ x, y, t: 5, vx: rnd(-.09, .09), vy: rnd(-.02, .12), g: .003, c: c[i % 2 + 1], s0: .07, s1: .04, l: 40, vr: rnd(-.2, .2), add: 0, r: rnd(6) });
    if (el === 'water') for (let i = 0; i < 9 * q; i++) this.add({ x, y, t: 1, vx: rnd(-.14, .14), vy: rnd(.02, .2), g: .011, c: i % 2 ? c[1] : 0xd8f4ff, s0: rnd(.05, .11), s1: .03, l: rnd(22, 40), add: .2 }); if (el === 'ice') for (let i = 0; i < 8 * q; i++) this.add({ x, y, t: i % 2 ? 5 : 7, vx: rnd(-.12, .12), vy: rnd(-.05, .14), g: .005, c: i % 2 ? 0xe8faff : c[1], s0: i % 2 ? .09 : .26, s1: .02, l: rnd(22, 40), vr: .2, add: .4 }); if (el === 'crow') for (let i = 0; i < 5 * q; i++) this.add({ x, y, t: 3, vx: rnd(-.08, .08), vy: rnd(0, .1), g: .002, c: 0x3a2a6a, s0: .07, s1: .05, st: 2.6, l: 50, vr: .08, add: 0, d: .93, r: rnd(6) });
    if (el === 'burst') this.burst(x, y, .35 + pow * .018); if (el === 'elec') for (let i = 0; i < 3; i++) this.zap(x, y, x + rnd(-1.4, 1.4), y + rnd(-1.2, 1.2), 0xffe35a, .06);
  },
  dust(x, y, dir = 0, n = 5, s = 1) { for (let i = 0; i < n * this.q; i++) this.add({ x: x + rnd(-.2, .2), y: y + .08, z: rnd(-.3, .7), t: 6, c: i % 2 ? 0xfff4e2 : 0xe9d9c9, vx: (dir ? dir * rnd(.02, .08) : rnd(-.07, .07)) * s, vy: rnd(.004, .03) * s, s0: .1 * s, s1: rnd(.2, .34) * s, l: rnd(16, 28), add: 0, a: .75, e: 1, r: rnd(6), d: .9 }); },
  ring(x, y, c, s = 1, l = 18) { this.add({ x, y, t: 2, c, s0: .2 * s, s1: 1.5 * s, l, e: 1 }); },
  shock(x, y, c, s = 1) { this.add({ x, y: y + .1, t: 0, c, s0: 2.4 * s, s1: 1, l: 16 }); for (const k of [1, -1]) for (let i = 0; i < 8; i++) this.add({ x, y: y + .1, t: 6, vx: k * rnd(.05, .26) * s, vy: rnd(.01, .12) * s, g: .004, c: i % 2 ? 0xfff0d6 : 0xd9c2a8, s0: .16, s1: .42 * s, l: rnd(18, 34), add: 0, a: .85, e: 1, r: rnd(6), d: .9 }); for (let i = 0; i < 10; i++) this.add({ x, y: y + .1, t: 3, vx: rnd(-.25, .25) * s, vy: rnd(.1, .34) * s, g: .012, c, s0: .06, s1: .02, l: rnd(16, 30), al: 1 }); this.ring(x, y + .1, c, 1.6 * s); },
  zap(x0, y0, x1, y1, c, w = .08) { const n = 6; let px = x0, py = y0; const L = Math.hypot(x1 - x0, y1 - y0); for (let i = 1; i <= n; i++) { const u = i / n, x = lerp(x0, x1, u) + (i < n ? rnd(-1, 1) * L * .09 : 0), y = lerp(y0, y1, u) + (i < n ? rnd(-1, 1) * L * .05 : 0), l = Math.hypot(x - px, y - py); for (const [cc, ww, a] of [[c, w * 2.6, .7], [0xffffff, w, 1]]) this.add({ x: (x + px) / 2, y: (y + py) / 2, z: .9, t: 3, c: cc, s0: ww, s1: ww * .3, st: l * .82 / ww, r: Math.atan2(y - py, x - px), l: 9, a }); px = x; py = y; } },
  bolt(x, y, h = 9) { this.zap(x + rnd(-.6, .6), y + h, x, y, 0xffe35a, .13); this.zap(x + rnd(-1, 1), y + h, x, y, 0xffc02a, .07); this.add({ x, y: y + .4, t: 0, c: 0xffe88a, s0: 2.6, s1: 1.2, l: 14 }); this.ring(x, y + .15, 0xffe35a, 1.3); },
  fireDir(x, y, dx, dy, s, el) { const c = this.C[el]; for (let i = 0; i < 20 * this.q; i++) { const v = rnd(.03, .2) * s, a = Math.atan2(dy, dx) + rnd(-.45, .45); this.add({ x, y, t: i % 3 ? 6 : 3, al: i % 3 ? 0 : 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: c[i % 3], s0: rnd(.12, .26) * s, s1: .03, l: rnd(12, 26), add: i % 2 ? .9 : .5, r: rnd(6), d: .9 }); } this.add({ x: x + dx * .3 * s, y: y + dy * .3 * s, t: 4, c: c[0], s0: .5 * s, s1: 1.2 * s, l: 8, r: rnd(6), add: .4 }); this.add({ x, y, t: 0, c: c[1], s0: 1.7 * s, s1: .6, l: 13 }); },
  fire(x, y, f, s, el) { this.fireDir(x, y, f, 0, s, el); },
  /* 花火 */
  burst(x, y, s = 1, col) { const cs = col || [0xffd34a, 0xff5a3a, 0x5ad8ff, 0xff7ad0, 0x9dff6a], a = cs[rnd(cs.length) | 0], b = cs[rnd(cs.length) | 0], n = (18 + s * 16) * this.q; for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2 + rnd(.1), v = (i % 2 ? .19 : .11) * s * rnd(.9, 1.1); this.add({ x, y, z: rnd(-.2, .9), t: 3, al: 1, vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: .0016, c: i % 2 ? a : b, s0: .07 * Math.sqrt(s), s1: .02, l: rnd(26, 44), d: .92, st: 1.1 }); if (i % 3 === 0) this.add({ x: x + Math.cos(an) * s * .8, y: y + Math.sin(an) * s * .8, t: 7, c: 0xfff2c0, s0: .16 * s, s1: 0, l: rnd(20, 40), vy: -.008 }); } this.add({ x, y, t: 0, c: a, s0: 2.2 * s, s1: 1, l: 14, a: .6 }); this.add({ x, y, t: 4, c: 0xfffbe6, s0: .5 * s, s1: 1.5 * s, l: 8, r: rnd(6), add: .4 }); this.ring(x, y, a, 1.3 * s); },
  swirl(o, n, el) { const c = this.C[el]; let a = 0; this.jobs.push({ n, f: () => { a += .7; for (const k of [0, Math.PI]) this.add({ x: o.x + Math.cos(a + k) * .9, y: o.y + 1 + Math.sin(a * .5) * .5, z: Math.sin(a + k) * .9, t: el === 'burst' ? 3 : 0, c: c[1], s0: .22, s1: 0, l: 18, vx: -Math.sin(a + k) * .03, al: el === 'burst' ? 1 : 0 }); } }); },
  trailFire(o, n, el) { const c = this.C[el]; this.jobs.push({ n, f: () => { for (let i = 0; i < 2; i++) this.add({ x: o.x + rnd(-.15, .15), y: o.y + rnd(-.1, .2), t: i ? 6 : 3, vy: -rnd(.02, .1), vx: rnd(-.03, .03), c: c[i + 1], s0: .22, s1: .04, l: rnd(12, 24), add: .8, r: rnd(6), al: i ? 0 : 1 }); } }); },
  confetti(x, y, w = 9) { for (let i = 0; i < 4; i++) this.add({ x: x + rnd(-w, w), y: y + rnd(0, 2), z: rnd(-1, 3), t: 5, c: [0xf04a3a, 0xffc93a, 0xffffff, 0x3ac0b0, 0xff8ab0][rnd(5) | 0], s0: .1, s1: .09, vy: -rnd(.02, .05), g: 0, d: 1, l: 170, add: 0, vr: rnd(-.1, .1), w: .03, r: rnd(6) }); }
};
/* 武器の軌跡 */
class Trail {
  constructor(c0, c1, n = 14) {
    this.n = n; this.sub = 3; const V = (n * this.sub) * 2; this.pos = new Float32Array(V * 3); this.al = new Float32Array(V * 2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uvA', new THREE.BufferAttribute(this.al, 2));
    const idx = []; for (let i = 0; i < n * this.sub - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { a: { value: new THREE.Color(c0) }, b: { value: new THREE.Color(c1) } }, vertexShader: 'attribute vec2 uvA;varying vec2 v;void main(){v=uvA;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 v;uniform vec3 a,b;void main(){float e=smoothstep(0.,.75,v.y);float t=v.x*v.x*e;vec3 c=mix(b,a,smoothstep(.55,1.,v.y)*v.x+pow(v.x,5.)*.6);float al=clamp(t*.95,0.,1.);gl_FragColor=vec4(c*al,al*.45);
    #include <colorspace_fragment>
    }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 15; this.s = []; this.live = true; this.dead = false; FX.scene.add(this.m); FX.trails.push(this);
  }
  push(a, b) { this.s.unshift([a.clone(), b.clone(), 1]); if (this.s.length > this.n) this.s.pop(); }
  tick(dt) {
    for (const q of this.s) q[2] -= dt * (this.live ? .075 : .13); this.s = this.s.filter(q => q[2] > 0); if (!this.s.length && !this.live) { this.dead = true; return; }
    const N = this.n * this.sub, L = this.s.length, cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < N; i++) { const f = Math.min(i / this.sub, Math.max(0, L - 1)), k = Math.min(f | 0, Math.max(0, L - 2)), t = f - k, g = j => this.s[clamp(j, 0, L - 1)]; for (let e = 0; e < 2; e++) { const o = (i * 2 + e) * 3; if (L < 2) { const p = L ? g(0)[e] : { x: 0, y: -99, z: 0 }; this.pos[o] = p.x; this.pos[o + 1] = p.y; this.pos[o + 2] = p.z; } else for (const [q, ax] of [[0, 'x'], [1, 'y'], [2, 'z']]) this.pos[o + q] = cr(g(k - 1)[e][ax], g(k)[e][ax], g(k + 1)[e][ax], g(k + 2)[e][ax], t); this.al[(i * 2 + e) * 2] = L < 2 ? 0 : lerp(g(k)[2], g(k + 1)[2], t) * (1 - f / this.n); this.al[(i * 2 + e) * 2 + 1] = e; } }
    this.m.geometry.attributes.position.needsUpdate = this.m.geometry.attributes.uvA.needsUpdate = true;
  }
}

'use strict';
/* 収録音源の再生: 楽器の音で編曲した曲、重ね作りの効果音、掛け声。
   読みこめないときは audio.js のその場合成で必ず鳴らし、止まったら自分で直す */
{
  const live = { init: SND.init, setVol: SND.setVol, play: SND.play, stop: SND.stop, fx: SND.fx, mv: SND.mv, voice: SND.voice };
  const M = SNDMAP, ALIAS = { crow: 'slash', lion: 'blunt', gear: 'wood', shade: 'fox', thread: 'slash', fest: 'wood', candy: 'ice', dragon: 'burst' };
  const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  Object.assign(SND, {
    raw: {}, pcm: {}, busy: {}, want: null, src: null, node: 0, bad2: 0, rr: {}, fixes: 0, lvl: 1,
    /* --- 読みこみ --- */
    async get(n) { /* n: se, vo, bgm_x */
      if (this.pcm[n]) return this.pcm[n]; if (this.busy[n]) return this.busy[n];
      return this.busy[n] = (async () => {
        try {
          if (!this.raw[n]) for (let i = 0; i < 4 && !this.raw[n]; i++) { try { const r = await fetch('audio/' + n + '.mp3'); if (r.ok) this.raw[n] = await r.arrayBuffer(); } catch (e) { } if (!this.raw[n]) await new Promise(r => setTimeout(r, 700 * (i + 1))); }
          if (!this.raw[n]) return null; const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new O(1, 1, 44100), b = await new Promise((ok, no) => { const p = c.decodeAudioData(this.raw[n].slice(0), ok, no); if (p && p.catch) p.catch(no); });
          if (n.startsWith('bgm_')) for (const k in this.pcm) if (k.startsWith('bgm_') && k !== n && k !== 'bgm_menu' && k !== 'bgm_' + this.cur) delete this.pcm[k];
          return this.pcm[n] = b;
        } catch (e) { console.warn('sound', n, e); return null; } finally { delete this.busy[n]; }
      })();
    },
    async preload() { await this.get('se'); await this.get('bgm_menu'); await this.get('vo'); for (const k in M.songs) { const n = 'bgm_' + k; if (!this.raw[n]) try { const r = await fetch('audio/' + n + '.mp3'); if (r.ok) this.raw[n] = await r.arrayBuffer(); } catch (e) { } } },
    /* --- 音の出口 --- */
    build() {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const old = this.ac; this.ac = null; if (old) { try { old.onstatechange = null; clearInterval(this.tm); old.close().catch(() => { }); } catch (e) { } }
      const w = this.cur; this.cur = null; this.src = null; this.live = 0; this.want = null; live.init.call(this); const a = this.ac; if (!a) return; this.duck = a.createGain(); this.bg.disconnect(); this.bg.connect(this.duck); this.duck.connect(this.out);
      this.out.threshold.value = -10; this.out.knee.value = 8; this.out.ratio.value = 6; this.out.attack.value = .002; this.out.release.value = .16; this.last = {}; this.ct = -1; this.node = 0; a.onstatechange = () => { if (a === this.ac && a.state !== 'running' && !document.hidden) this.wake(); };
      try { const s = a.createBufferSource(); s.buffer = a.createBuffer(1, 1, 22050); s.connect(a.destination); s.start(0); } catch (e) { } this.setVol(); if (w) this.play(w);
    },
    init() { /* 指やキーの操作のたびに呼ばれる */
      this.gest = 1; this.session(); if (!this.ac || this.ac.state === 'closed' || this.stuck > 2) { this.stuck = 0; this.build(); } this.wake(); if (this.cur && !this.src && !this.live) this.song();
    },
    wake() { const a = this.ac; if (!a || a.state === 'running' || a.state === 'closed') return; try { const p = a.resume(); if (p) p.catch(() => { }); } catch (e) { } },
    /* 消音スイッチの影響を受けにくくする(対応している端末だけ) */
    session() { try { if (navigator.audioSession) navigator.audioSession.type = this.vol.bgm > 0 || this.vol.se > 0 ? 'playback' : 'ambient'; } catch (e) { } },
    setVol() { if (!this.ac) return; const t = this.ac.currentTime, g = (n, v) => { n.gain.cancelScheduledValues(t); n.gain.setValueAtTime(v, t); }; g(this.bg, this.vol.bgm * (this.live ? .5 : .95)); g(this.se, this.vol.se * .95); this.session(); },
    /* --- 曲 --- */
    play(n) { if (this.cur === n) { this.level(1); return; } this.halt(.35); this.cur = n; this.t0w = performance.now(); this.level(1); if (this.ac) this.song(); },
    async song() {
      const n = this.cur; if (!n || !this.ac || this.src) return; const b = await this.get('bgm_' + n); if (!b || this.cur !== n || !this.ac || this.src) return; if (this.live) { live.stop.call(this); this.cur = n; this.live = 0; this.setVol(); }
      const a = this.ac, I = M.songs[n], s = a.createBufferSource(), g = a.createGain(), lag = b.duration - I.L - 2 * M.pad > .02 ? .026 : 0, st = M.pad + lag; s.buffer = b; s.loop = true; s.loopStart = Math.min(st, b.duration - I.L); s.loopEnd = s.loopStart + I.L; g.gain.setValueAtTime(.0001, a.currentTime); g.gain.linearRampToValueAtTime(1, a.currentTime + .06); s.connect(g).connect(this.bg); s.start(a.currentTime, s.loopStart); s.g = g; s.t0 = a.currentTime; s.bpm = I.bpm; s.onended = () => { if (this.src === s) this.src = null; }; this.src = s;
    },
    halt(f = .8) { const s = this.src; this.src = null; if (s) { try { const t = this.ac.currentTime; s.onended = null; s.g.gain.cancelScheduledValues(t); s.g.gain.setValueAtTime(1, t); s.g.gain.linearRampToValueAtTime(.0001, t + f); s.stop(t + f + .05); } catch (e) { } } if (this.live) { live.stop.call(this); this.live = 0; } this.cur = null; },
    stop() { this.halt(); this.offT = performance.now(); },
    /* 決着の瞬間などは止めずに小さくする */
    level(v) { this.lvl = v; if (!this.duck) return; const g = this.duck.gain, t = this.ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + .25); },
    dip(v, d) { if (!this.duck) return; const g = this.duck.gain, t = this.ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v * this.lvl, t + .05); g.setValueAtTime(v * this.lvl, t + d); g.linearRampToValueAtTime(this.lvl, t + d + .5); },
    beat() { const s = this.src, a = this.ac; if (!a || a.state !== 'running') return null; if (s) return (((a.currentTime - s.t0) * s.bpm / 60) % 1 + 1) % 1; const q = this.so; if (this.live && q) return (((q.i - (q.t - a.currentTime) / q.st) / 4) % 1 + 1) % 1; return null; },
    /* --- 見張り: 1秒ごとに、鳴るべき音が鳴っているか確かめる --- */
    watch() {
      if (document.hidden || !this.ac) return; const a = this.ac;
      if (a.state === 'closed') { this.fixes++; this.build(); return; }
      if (a.state !== 'running') { this.stuck = (this.stuck || 0) + 1; this.ct = -1; this.wake(); return; }
      if (a.currentTime === this.ct) { if (++this.stuck > 2) { this.fixes++; this.stuck = 0; this.build(); return; } } else this.stuck = 0; this.ct = a.currentTime;
      if (!this.cur && performance.now() - (this.offT || 0) > 2500 && window.G2) { const e = G2(); if (e) this.play(e); }
      if (this.cur && !this.src) { this.song(); if (!this.live && performance.now() - this.t0w > 3000 && !this.pcm['bgm_' + this.cur]) { const n = this.cur; this.cur = null; live.play.call(this, this.SONGS[n] ? n : 's0'); this.cur = n; this.live = 1; this.setVol(); } }
    },
    /* --- 効果音 --- */
    shot(sheet, e, gain, rate = 1, dst) { const a = this.ac, b = this.pcm[sheet]; if (!b || this.node > 30) return null; const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain * e[2]; s.connect(g).connect(dst || this.se); const lag = this.lagOf(sheet, b); s.start(0, Math.max(0, e[0] + lag - .002), e[1] + .02); this.node++; s.onended = () => { this.node = Math.max(0, this.node - 1); try { g.disconnect(); } catch (x) { } }; return { s, g }; },
    lagOf(n, b) { const L = this.lags || (this.lags = {}); if (L[n] !== undefined) return L[n]; const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .012) i++; /* 頭の無音は.05秒のはず */ const v = i / b.sampleRate - .05; return L[n] = v > .012 && v < .08 ? v - .002 : 0; },
    pick(n) { const L = M.se[n]; if (!L) return null; this.rr[n] = ((this.rr[n] ?? (Math.random() * L.length | 0)) + 1) % L.length; return L[this.rr[n]]; },
    ok() { return this.ac && this.ac.state === 'running'; },
    fx(n, p = 1) {
      if (!this.ok()) return; if (!this.pcm.se) { live.fx.call(this, n, p); return; } const now = this.ac.currentTime; if (now - (this.last[n] ?? -1) < .03) return; this.last[n] = now;
      const k = ALIAS[n] || n, e = this.pick(k); if (!e) return; const hit = M.se['m_' + n] && n !== 'wind', v = clamp(p, .3, 1.25); this.shot('se', e, hit ? .55 + .45 * v : v, rnd(.95, 1.05) * (hit ? 1.12 - .16 * v : 1));
      if (hit && ALIAS[n]) this.shot('se', this.pick('m_' + n), .5, rnd(.95, 1.08)); if (hit && p >= 1.05) this.shot('se', this.pick('blunt'), .55, .78);
      if (n === 'ko') this.dip(.35, .9); else if (n === 'final') this.dip(.45, 1.1); else if (n === 'big') this.dip(.7, .15);
    },
    /* 技ごとの音: 振り + 属性の音。高さと重なりは技の名前から決まるので、どの技も少しずつ違う */
    mv(m) {
      if (!this.ok()) return; if (!this.pcm.se) { live.mv.call(this, m); return; } const now = this.ac.currentTime; if (now - (this.lm ?? -1) < .03) return; this.lm = now; const h = hash(m.n), a = (h % 97) / 97, big = m.big || m.heavy, sp = m.id.endsWith('sp'), L = M.se[big ? 'swingB' : 'swing'];
      this.shot('se', L[(h >>> 5) % L.length], big ? 1 : .9, (big ? .84 : .88) + a * .34 + rnd(-.02, .02)); if (!big && !sp) return; const K = M.se['m_' + m.el] || M.se.m_slash; this.shot('se', K[(h >>> 9) % K.length], sp ? 1 : .6, .86 + ((h >>> 3) % 89) / 89 * .32);
    },
    /* 掛け声: 必殺技は半分ほど技名、残りは短い声。同じ人の声は重ねない */
    voice(k, t, id) {
      if (!this.ok() || !G.opt.vo) return; if (!this.pcm.vo) { live.voice.call(this, k, t); return; } const now = this.ac.currentTime, V = this.vs || (this.vs = {}), P = V[k], pr = { atk: 1, sp: 2, hurt: 2, win: 3, ko: 4, fin: 5 }[t]; if (P && now < P.end && P.ac === this.ac) { if (pr <= P.pr) return; try { P.g.gain.setTargetAtTime(0, now, .02); } catch (e) { } }
      if (pr < 3 && now - (this.lv ?? -1) < .1) return; let n = k + '_' + t; if (t === 'sp') { const i = ['nsp', 'ssp', 'usp', 'dsp'].indexOf(id); n = i >= 0 && Math.random() < .55 ? k + '_s' + i : k + '_atk' + (Math.random() * 3 | 0); } else if (t === 'atk') n += Math.random() * 3 | 0; else if (t === 'hurt') n += Math.random() * 2 | 0; const e = M.vo[n]; if (!e) return; this.lv = now; const s = this.shot('vo', e[0], t === 'fin' || t === 'win' ? 1 : .8, rnd(.98, 1.03)); if (s) V[k] = { g: s.g, end: now + e[0][1], pr, ac: this.ac }; if (t === 'fin') this.dip(.45, 1.3);
    }
  });
  for (const n of ['init', 'fx', 'mv', 'voice', 'play', 'stop', 'watch', 'wake', 'setVol']) { const f = SND[n]; SND[n] = function (...a) { try { return f.apply(this, a); } catch (e) { this.err = n + ' ' + a[0] + ' ' + e.message; if (!this.bad) { this.bad = 1; console.error(e); } } }; }
  SND.preload(); setInterval(() => SND.watch(), 1000);
  /* 指を離した瞬間も「操作」に数える端末があるので、まとめて受ける */
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown']) addEventListener(t, () => SND.init(), { capture: true, passive: true });
  const back = () => { if (!document.hidden) { SND.wake(); setTimeout(() => SND.watch(), 250); } }; addEventListener('focus', back); addEventListener('pageshow', back); document.addEventListener('visibilitychange', back);
}

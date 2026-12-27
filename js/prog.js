'use strict';
/* やりこみ: 熟練度・称号・お題・解放・記録 */
const BASE10 = Object.keys(CHARS).slice(0, 10), HIDDEN = Object.keys(CHARS).slice(10), INTRUDE = ['tsumugi', 'hayashi', 'yoiyami'];
/* 熟練度で増える色 (5色目: 色相がえ、6色目: 金) */
const hue = (c, f) => { const q = new THREE.Color(c), h = {}; q.getHSL(h); f(h); q.setHSL(((h.h % 1) + 1) % 1, clamp(h.s, 0, 1), clamp(h.l, 0, 1)); return q.getHex(); };
for (const k in CHARS) { const p = CHARS[k].pals; p.push(p[1].map(c => hue(c, h => { h.h += .42; h.s *= .95; })), p[0].map((c, i) => hue(c, h => { h.h = i % 2 ? .125 : .11; h.s = .35 + h.s * .5; h.l = .12 + h.l * .82; }))); }
const PROG = {
  d: null, KEY: 'tenkusai_prog1', news: [],
  blank: () => ({ xp: {}, win: {}, arc: {}, un: [], q: {}, title: '', rec: {}, n: { play: 0, ko: 0, fin: 0, just: 0, combo: 0, item: 0, dragon: 0 } }),
  load() { let d = null; try { d = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { } const b = this.blank(); this.d = d && d.n ? { ...b, ...d, n: { ...b.n, ...d.n } } : b; }, save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.d)); } catch (e) { } },
  has(k) { return BASE10.includes(k) || this.d.un.includes(k); }, avail() { return Object.keys(CHARS).filter(k => this.has(k)); },
  lv(k) { const x = this.d.xp[k] || 0; let l = 1; while (l < 10 && x >= this.need(l + 1)) l++; return l; }, need: l => (l - 1) * (l + 2) * 25, pals(k) { const l = this.lv(k); return 4 + (l >= 3 ? 1 : 0) + (l >= 6 ? 1 : 0); },
  unlock(k) { if (this.has(k)) return; this.d.un.push(k); this.news.push({ t: 'char', k }); },
  Q: [
    ['w1', '初陣', '対戦で1勝する', d => sumV(d.win), 1], ['w20', '祭り好き', '対戦で合計20勝する', d => sumV(d.win), 20], ['all', '十人十色', '最初の10体すべてで1勝する', d => BASE10.filter(k => d.win[k]).length, 10],
    ['c10', '連撃の達人', '10連続ヒットを決める', d => d.n.combo, 10], ['c20', '止まらぬ囃子', '20連続ヒットを決める', d => d.n.combo, 20], ['ko50', 'ふっとばし屋', '合計50回撃破する', d => d.n.ko, 50], ['ko300', '場外の主', '合計300回撃破する', d => d.n.ko, 300],
    ['just', '見切り名人', '見切りを合計20回決める', d => d.n.just, 20], ['fin', '奥義皆伝', '奥義を合計15回使う', d => d.n.fin, 15], ['perf', '無傷の舞', '一度も落ちずに対戦で勝つ', d => d.n.perf || 0, 1],
    ['drag', '龍を鎮めし者', '龍神を倒す', d => d.n.dragon, 1], ['dragH', '天空祭の大将', '「むずかしい」で龍神を倒す', d => d.n.dragonH || 0, 1], ['arc5', '巡業一座', '5体のキャラで勝ち抜き祭を制覇する', d => Object.keys(d.arc).length, 5],
    ['tg', '百発百中', '的当てを60秒以内で終える', d => d.rec.target ? Math.max(0, Math.floor(120 - d.rec.target)) : 0, 60], ['hd', '百人力', '100人組手をやりとげる', d => d.rec.hundred ? 1 : 0, 1], ['fl', '飛ばし上手', 'ふっとばしで100mを超える', d => Math.floor(d.rec.fly || 0), 100],
    ['m5', '看板役者', 'だれかの熟練度を5にする', d => Math.max(0, ...Object.keys(d.xp).map(k => PROG.lv(k))), 5], ['full', '千客万来', '隠しキャラを6体すべて解放する', d => d.un.length, 6]
  ],
  check() { const d = this.d; if (BASE10.every(k => d.win[k])) this.unlock('omote'); if (d.n.dragon) this.unlock('kagerou'); if (d.rec.hundred) this.unlock('mikoshi'); for (const q of this.Q) if (!d.q[q[0]] && q[3](d) >= q[4]) { d.q[q[0]] = 1; if (!d.title) d.title = q[0]; this.news.push({ t: 'title', q }); } this.save(); },
  addXp(k, n) { const a = this.lv(k); this.d.xp[k] = Math.round((this.d.xp[k] || 0) + n); const b = this.lv(k); if (b > a) this.news.push({ t: 'lv', k, b, col: a < 3 && b >= 3 || a < 6 && b >= 6 }); return n; },
  /* 試合の結果をためる */
  match(f, won, mode) { if (!f) return; const n = this.d.n, s = f.stat; n.play++; n.ko += s.ko; n.combo = Math.max(n.combo, f.maxCombo || 0); n.just += f.nJust || 0; n.fin += f.nFin || 0; if (won && mode === 'vs') { this.d.win[f.key] = (this.d.win[f.key] || 0) + 1; if (!s.fall) n.perf = 1; } else if (won && mode === 'arcade') this.d.win[f.key] = (this.d.win[f.key] || 0) + 1; f.gotXp = this.addXp(f.key, 20 + s.ko * 8 + Math.min(60, s.dmg * .12) + (won ? 30 : 0)); this.check(); },
  title() { const q = this.Q.find(q => q[0] === this.d.title); return q ? q[1] : ''; }
};
const sumV = o => Object.values(o).reduce((a, b) => a + b, 0);

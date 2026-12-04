import * as fs from 'node:fs';
const BUDGET = parseInt(process.env.TINY_NODE_BUDGET || '2000', 10);
const DFS_SMALL = 15000;
const GUIDE_BUDGET = 20000;
const GUIDE_POOL = 20000;
const GST = { n: 0 };
const PP = 30000;
const PST = { n: 0 };
const MAX_EXACT = 32;
const PLACE_CAP = 2000;
function U(t: string) {
const L = t.split(/\r?\n/);
let i = 0;
while (i < L.length && !L[i].trim()) i++;
const [w, h] = L[i++].trim().split(/\s+/).map(Number);
const cl = (s: string) => {
s = (s || '').trim();
return s === '' || s === '0' || s === '-' ? [] : s.split(/[\s,]+/).map(Number);
};
const R: number[][] = [];
const C: number[][] = [];
for (let r = 0; r < h; r++) R.push(cl(L[i++]));
for (let c = 0; c < w; c++) C.push(cl(L[i++]));
return { w, h, R, C };
}
type Y = { w: number; h: number; R: number[][]; C: number[][] };
function M(line: number[]): number[] {
const out: number[] = [];
let run = 0;
for (const v of line) {
if (v) run++;
else if (run > 0) { out.push(run); run = 0; }
}
if (run > 0) out.push(run);
return out;
}
const N = (a: number[], b: number[]) =>
a.length === b.length && a.every((v, i) => v === b[i]);
function A(
kn: number[],
cl: number[],
n: number
): { ok: boolean; forced?: number[] } {
const m = cl.length;
const p1 = [0];
const p0 = [0];
for (let i = 0; i < n; i++) {
p1.push(p1[i] + (kn[i] === 1 ? 1 : 0));
p0.push(p0[i] + (kn[i] === 0 ? 1 : 0));
}
const has1 = (a: number, b: number) => p1[b] - p1[a] > 0;
const has0 = (a: number, b: number) => p0[b] - p0[a] > 0;
const valid = (b: number, s: number) => s + cl[b] <= n && !has0(s, s + cl[b]);
if (m === 0) {
if (has1(0, n)) return { ok: false };
return { ok: true, forced: new Array<number>(n).fill(0) };
}
const next1 = new Array<number>(n + 1);
{
let nx = n;
for (let i = n; i >= 0; i--) {
next1[i] = nx;
if (i > 0 && kn[i - 1] === 1) nx = i - 1;
}
}
const prev1 = new Array<number>(n + 1);
{
let pv = -1;
for (let i = 0; i <= n; i++) {
prev1[i] = pv;
if (i < n && kn[i] === 1) pv = i;
}
}
const fwd: boolean[][] = [];
for (let b = 0; b < m; b++) {
const row = new Array<boolean>(n).fill(false);
if (b === 0) {
for (let s = 0; s + cl[0] <= n; s++)
if (valid(0, s) && !has1(0, s)) row[s] = true;
} else {
const diff = new Array<number>(n + 2).fill(0);
for (let s2 = 0; s2 + cl[b - 1] <= n; s2++) {
if (!fwd[b - 1][s2]) continue;
const e = s2 + cl[b - 1];
const lo = e + 1;
const hi = next1[e];
if (lo <= hi) {
diff[lo]++;
if (hi + 1 <= n) diff[hi + 1]--;
}
}
let run = 0;
for (let s = 0; s + cl[b] <= n; s++) {
run += diff[s];
if (run > 0 && valid(b, s)) row[s] = true;
}
}
fwd.push(row);
}
const bwd: boolean[][] = new Array(m);
for (let b = m - 1; b >= 0; b--) {
const row = new Array<boolean>(n).fill(false);
if (b === m - 1) {
for (let s = 0; s + cl[b] <= n; s++)
if (valid(b, s) && !has1(s + cl[b], n)) row[s] = true;
} else {
const diff = new Array<number>(n + 2).fill(0);
for (let s2 = 0; s2 + cl[b + 1] <= n; s2++) {
if (!bwd[b + 1][s2]) continue;
const lo = prev1[s2] - cl[b] + 1;
const hi = s2 - cl[b] - 1;
const clo = Math.max(lo, 0);
if (clo <= hi) {
diff[clo]++;
if (hi + 1 <= n) diff[hi + 1]--;
}
}
let run = 0;
for (let s = 0; s + cl[b] <= n; s++) {
run += diff[s];
if (run > 0 && valid(b, s)) row[s] = true;
}
}
bwd[b] = row;
}
let feasible = false;
for (let s = 0; s + cl[m - 1] <= n; s++) {
if (fwd[m - 1][s] && !has1(s + cl[m - 1], n)) { feasible = true; break; }
}
if (!feasible) return { ok: false };
const oneArr = new Array<boolean>(n).fill(false);
{
const cover = new Array<number>(n + 1).fill(0);
for (let b = 0; b < m; b++)
for (let s = 0; s + cl[b] <= n; s++)
if (fwd[b][s] && bwd[b][s]) { cover[s]++; cover[s + cl[b]]--; }
let run = 0;
for (let k = 0; k < n; k++) { run += cover[k]; oneArr[k] = run > 0; }
}
const leftOK: boolean[][] = [];
for (let j = 0; j <= m; j++) {
const arr = new Array<boolean>(n + 1).fill(false);
if (j === 0) {
for (let k = 0; k <= n; k++) arr[k] = !has1(0, k);
} else {
const diff = new Array<number>(n + 2).fill(0);
for (let s = 0; s + cl[j - 1] <= n; s++) {
if (!fwd[j - 1][s]) continue;
const e = s + cl[j - 1];
const hi = next1[e];
if (e <= hi) {
diff[e]++;
if (hi + 1 <= n) diff[hi + 1]--;
}
}
let run = 0;
for (let k = 0; k <= n; k++) { run += diff[k]; arr[k] = run > 0; }
}
leftOK.push(arr);
}
const rightOK: boolean[][] = [];
for (let j = 0; j <= m; j++) {
const arr = new Array<boolean>(n + 1).fill(false);
if (j === m) {
for (let k = 0; k <= n; k++) arr[k] = !has1(k + 1, n);
} else {
const diff = new Array<number>(n + 2).fill(0);
for (let s = 0; s + cl[j] <= n; s++) {
if (!bwd[j][s]) continue;
const lo = prev1[s];
const hi = s - 1;
const clo = Math.max(lo, 0);
if (clo <= hi) {
diff[clo]++;
if (hi + 1 <= n) diff[hi + 1]--;
}
}
let run = 0;
for (let k = 0; k <= n; k++) { run += diff[k]; arr[k] = run > 0; }
}
rightOK.push(arr);
}
const forced = new Array<number>(n).fill(-1);
for (let k = 0; k < n; k++) {
const one = oneArr[k];
let zero = false;
for (let j = 0; j <= m; j++) {
if (leftOK[j][k] && rightOK[j][k]) { zero = true; break; }
}
if (!one && !zero) return { ok: false };
if (!one) forced[k] = 0;
else if (!zero) forced[k] = 1;
}
return { ok: true, forced };
}
function B(g: Int8Array, p: Y, idx: number, isRow: boolean): number[] {
const n = isRow ? p.w : p.h;
const out: number[] = [];
for (let k = 0; k < n; k++) out.push(g[isRow ? idx * p.w + k : k * p.w + idx]);
return out;
}
function D2(g: Int8Array, p: Y, seeds: number[] | null): boolean {
const h = p.h, w = p.w;
const inQ = new Uint8Array(h + w);
const q: number[] = [];
let qh = 0;
const enq = (i: number) => { if (!inQ[i]) { inQ[i] = 1; q.push(i); } };
if (seeds) { for (const s of seeds) enq(s); }
else { for (let i = 0; i < h + w; i++) enq(i); }
while (qh < q.length) {
const li = q[qh++];
inQ[li] = 0;
if (li < h) {
const r = li;
const s = A(B(g, p, r, true), p.R[r], w);
if (!s.ok) return false;
for (let c = 0; c < w; c++) {
const idx = r * w + c;
if (g[idx] < 0 && s.forced![c] >= 0) {
g[idx] = s.forced![c];
enq(h + c);
}
}
} else {
const c = li - h;
const s = A(B(g, p, c, false), p.C[c], h);
if (!s.ok) return false;
for (let r = 0; r < h; r++) {
const idx = r * w + c;
if (g[idx] < 0 && s.forced![r] >= 0) {
g[idx] = s.forced![r];
enq(r);
}
}
}
}
return true;
}
function E(g: Int8Array, p: Y): boolean {
for (let r = 0; r < p.h; r++) {
const line: number[] = [];
for (let c = 0; c < p.w; c++) line.push(g[r * p.w + c]);
if (!N(M(line), p.R[r])) return false;
}
for (let c = 0; c < p.w; c++) {
const line: number[] = [];
for (let r = 0; r < p.h; r++) line.push(g[r * p.w + c]);
if (!N(M(line), p.C[c])) return false;
}
return true;
}
function FC(cl: number[], n: number, kn: number[], cap: number): number {
const m = cl.length;
const memo: number[][] = [];
for (let b = 0; b <= m; b++) memo.push(new Array<number>(n + 1).fill(-1));
const has1 = (a: number, b2: number) => {
for (let k = a; k < b2; k++) if (kn[k] === 1) return true;
return false;
};
const solve = (b: number, i: number): number => {
if (memo[b][i] >= 0) return memo[b][i];
let tot = 0;
if (b === m) {
tot = has1(i, n) ? 0 : 1;
} else {
if (i < n && kn[i] !== 1) tot += solve(b, i + 1);
const len = cl[b];
if (i + len <= n) {
let ok = true;
for (let k = i; k < i + len; k++) if (kn[k] === 0) { ok = false; break; }
if (ok) {
if (b === m - 1) tot += solve(b + 1, i + len);
else if (i + len < n && kn[i + len] !== 1) tot += solve(b + 1, i + len + 1);
}
}
}
if (tot > cap) tot = cap + 1;
memo[b][i] = tot;
return tot;
};
return solve(0, 0);
}
function F(
cl: number[],
n: number,
kn: number[],
cap: number
): string[] | null {
const out: string[] = [];
const rec = (b: number, s: string): boolean => {
if (out.length >= cap) return false;
if (b === cl.length) {
for (let k = s.length; k < n; k++) if (kn[k] === 1) return true;
out.push(s + '0'.repeat(n - s.length));
return true;
}
const len = cl[b];
const rest = cl.slice(b + 1);
const need = rest.reduce((a, x) => a + x + 1, 0);
for (let st = s.length; st + len + need <= n; st++) {
let ok = true;
for (let k = s.length; k < st; k++)
if (kn[k] === 1) { ok = false; break; }
if (!ok) break;
for (let k = st; k < st + len; k++)
if (kn[k] === 0) { ok = false; break; }
if (!ok) continue;
if (b + 1 < cl.length && kn[st + len] === 1) continue;
if (
!rec(
b + 1,
s + '0'.repeat(st - s.length) + '1'.repeat(len) + (b + 1 < cl.length ? '0' : '')
)
)
return false;
if (out.length >= cap) return false;
}
return true;
};
if (!rec(0, '')) return null;
return out;
}
function W(g: Int8Array, p: Y, st: { n: number }, b: number = BUDGET, gd: Int8Array | null = null, seeds: number[] | null = null): Int8Array | null {
if (!D2(g, p, seeds)) return null;
if (g.indexOf(-1) < 0) return E(g, p) ? g : null;
let bestRow = true;
let bestIdx = -1;
let bestCount = PLACE_CAP + 1;
const tryLine = (isRow: boolean, idx: number) => {
if (bestCount <= 1) return;
const kn2 = B(g, p, idx, isRow);
if (!kn2.includes(-1)) return;
const cl2 = isRow ? p.R[idx] : p.C[idx];
const n2 = isRow ? p.w : p.h;
const cnt = FC(cl2, n2, kn2, Math.min(bestCount - 1, PLACE_CAP));
if (cnt < bestCount) {
bestCount = cnt;
bestRow = isRow;
bestIdx = idx;
}
};
for (let r = 0; r < p.h; r++) tryLine(true, r);
for (let c = 0; c < p.w; c++) tryLine(false, c);
if (bestIdx < 0 || bestCount > PLACE_CAP) {
const j = g.indexOf(-1);
for (const v of [1, 0]) {
if (st.n++ > b) return null;
const g2 = g.slice();
g2[j] = v;
const r = W(g2, p, st, b, gd, [Math.floor(j / p.w), p.h + (j % p.w)]);
if (r) return r;
}
return null;
}
const bi = bestIdx;
const bRow = bestRow;
const n = bRow ? p.w : p.h;
const pls = F(bRow ? p.R[bi] : p.C[bi], n, B(g, p, bi, bRow), PLACE_CAP);
if (!pls || pls.length === 0) return null;
const setLine = (g2: Int8Array, pl: string): number[] => {
const seeds: number[] = [];
for (let k = 0; k < n; k++) {
const idx = bRow ? bi * p.w + k : k * p.w + bi;
if (g2[idx] < 0) {
g2[idx] = pl[k] === '1' ? 1 : 0;
seeds.push(bRow ? p.h + k : k);
}
}
return seeds;
};
if (pls.length === 1) {
const g2 = g.slice();
const seeds = setLine(g2, pls[0]);
return W(g2, p, st, b, gd, seeds);
}
let order = pls;
if (gd) {
const gl = B(gd, p, bi, bRow);
const buckets: string[][] = [];
for (let d = 0; d <= n; d++) buckets.push([]);
for (const pl of pls) {
let dist = 0;
for (let k = 0; k < n; k++) if (pl[k] !== (gl[k] ? '1' : '0')) dist++;
buckets[dist].push(pl);
}
order = [];
for (let d = 0; d <= n; d++) for (const pl of buckets[d]) order.push(pl);
}
for (const pl of order) {
if (st.n++ > b) return null;
const g2 = g.slice();
const seeds = setLine(g2, pl);
const r = W(g2, p, st, b, gd, seeds);
if (r) return r;
}
return null;
}
function T(kn: number[], cl: number[], n: number): number[] | null {
const out = new Array<number>(n).fill(0);
let pos = 0;
for (let b = 0; b < cl.length; b++) {
const len = cl[b];
let f1 = Infinity;
for (let k = pos; k < n; k++) if (kn[k] === 1) { f1 = k; break; }
const lo = f1 === Infinity ? pos : Math.max(pos, f1 - len + 1);
const hi = f1 === Infinity ? n - len : Math.min(f1, n - len);
let st = -1;
for (let s = lo; s <= hi; s++) {
let ok = true;
for (let k = s; k < s + len; k++) if (kn[k] === 0) { ok = false; break; }
if (ok) { st = s; break; }
}
if (st < 0) return null;
for (let k = st; k < st + len; k++) out[k] = 1;
pos = st + len + 1;
}
let last = -1;
for (let k = n - 1; k >= 0; k--) if (out[k] === 1) { last = k; break; }
for (let k = last + 1; k < n; k++) if (kn[k] === 1) return null;
return out;
}
function GF(v: number[], cl: number[], f: number, fv: number): number[] {
const n = v.length, m = cl.length;
const c0 = new Array<number>(n);
const c1 = new Array<number>(n);
for (let i = 0; i < n; i++) {
c0[i] = i === f && fv === 1 ? 1e9 : v[i] === 1 ? 1 : 0;
c1[i] = i === f && fv === 0 ? 1e9 : v[i] === 1 ? 0 : 1;
}
const p0 = [0], p1 = [0];
for (let i = 0; i < n; i++) {
p0.push(p0[i] + c0[i]);
p1.push(p1[i] + c1[i]);
}
const cost0 = (a: number, b: number) => p0[b] - p0[a];
const cost1 = (a: number, b: number) => p1[b] - p1[a];
const memo: number[][] = [];
for (let b = 0; b <= m; b++) memo.push(new Array<number>(n + 1).fill(-1));
const solve = (b: number, i: number): number => {
if (memo[b][i] >= 0) return memo[b][i];
let best: number;
if (b === m) best = cost0(i, n);
else {
best = Infinity;
if (i < n) best = Math.min(best, c0[i] + solve(b, i + 1));
const len = cl[b];
if (i + len <= n) {
const c = cost1(i, i + len);
if (b === m - 1) best = Math.min(best, c + solve(b + 1, i + len));
else if (i + len < n) best = Math.min(best, c + c0[i + len] + solve(b + 1, i + len + 1));
}
}
memo[b][i] = best;
return best;
};
solve(0, 0);
const pl = new Array<number>(n).fill(0);
let b = 0, i = 0;
while (b < m) {
if (i < n && c0[i] + solve(b, i + 1) === solve(b, i)) { i++; continue; }
const len = cl[b];
for (let k = i; k < i + len; k++) pl[k] = 1;
if (b === m - 1) { i = i + len; b++; }
else { i = i + len + 1; b++; }
}
return pl;
}
function G(v: number[], cl: number[]): number[] {
return GF(v, cl, -1, 0);
}
function H(g: Int8Array, p: Y): [number, number] {
let sat = 0, dist = 0;
for (let r = 0; r < p.h; r++) {
const b = M(B(g, p, r, true), p.w);
if (N(b, p.R[r])) sat++;
dist += J(b, p.R[r]);
}
for (let c = 0; c < p.w; c++) {
const b = M(B(g, p, c, false), p.h);
if (N(b, p.C[c])) sat++;
dist += J(b, p.C[c]);
}
return [sat, dist];
}
function J(blocks: number[], clue: number[]): number {
let d = 0;
const m = Math.min(blocks.length, clue.length);
for (let i = 0; i < m; i++) d += Math.abs(blocks[i] - clue[i]);
for (let i = m; i < blocks.length; i++) d += blocks[i];
for (let i = m; i < clue.length; i++) d += clue[i];
return d;
}
function Q(g: Int8Array, p: Y): Int8Array {
for (let r = 0; r < p.h; r++) {
const pl = T(B(g, p, r, true), p.R[r], p.w) ||
T(new Array<number>(p.w).fill(-1), p.R[r], p.w);
if (pl) for (let c = 0; c < p.w; c++) g[r * p.w + c] = pl[c];
}
let best = g.slice();
let [bs, bd] = H(g, p);
for (let round = 0; round < 3; round++) {
let changed = 0;
for (let c = 0; c < p.w; c++) {
const col = B(g, p, c, false);
const pl = G(col, p.C[c]);
for (let r = 0; r < p.h; r++)
if (g[r * p.w + c] !== pl[r]) { g[r * p.w + c] = pl[r]; changed++; }
}
for (let r = 0; r < p.h; r++) {
const row = B(g, p, r, true);
const pl = G(row, p.R[r]);
for (let c = 0; c < p.w; c++)
if (g[r * p.w + c] !== pl[c]) { g[r * p.w + c] = pl[c]; changed++; }
}
const [s, d] = H(g, p);
if (s > bs || (s === bs && d < bd)) { bs = s; bd = d; best = g.slice(); }
if (changed === 0) break;
}
return best;
}
function RR(seed: number): () => number {
let a = seed >>> 0;
return () => {
a |= 0; a = (a + 0x6d2b79f5) | 0;
let t = Math.imul(a ^ (a >>> 15), 1 | a);
t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
}
function SP(cl: number[], n: number, rand: () => number): number[] | null {
const m = cl.length;
const sum = cl.reduce((a, x) => a + x, 0);
const S = n - sum - (m - 1);
if (S < 0) return null;
const slots = S + m;
const cuts = new Set<number>();
while (cuts.size < m) cuts.add(Math.floor(rand() * slots));
const sorted = [...cuts].sort((a, b) => a - b);
const gaps: number[] = [];
let prev = -1;
for (const cut of sorted) { gaps.push(cut - prev - 1); prev = cut; }
gaps.push(slots - 1 - prev);
const out = new Array<number>(n).fill(0);
let pos = gaps[0];
for (let b = 0; b < m; b++) {
for (let k = 0; k < cl[b]; k++) out[pos + k] = 1;
pos += cl[b];
if (b < m - 1) pos += 1 + gaps[b + 1];
}
return out;
}
function AN(p: Y, iters: number, seed: number): Int8Array {
const rand = RR(seed);
const g = new Int8Array(p.w * p.h);
for (let r = 0; r < p.h; r++) {
const pl = T(new Array<number>(p.w).fill(-1), p.R[r], p.w);
if (pl) for (let c = 0; c < p.w; c++) g[r * p.w + c] = pl[c];
}
const colDist = new Array<number>(p.w);
const colSat = new Array<boolean>(p.w);
const colStats = (c: number) => {
const b = M(B(g, p, c, false), p.h);
colDist[c] = J(b, p.C[c]);
colSat[c] = N(b, p.C[c]);
};
for (let c = 0; c < p.w; c++) colStats(c);
let totalDist = colDist.reduce((a, x) => a + x, 0);
let violated = colSat.filter((x) => !x).length;
const energy = () => totalDist + 100 * violated;
const targetCache = new Array<number[] | null>(p.w).fill(null);
const colTarget = (c: number): number[] => {
if (!targetCache[c]) targetCache[c] = G(B(g, p, c, false), p.C[c]);
return targetCache[c]!;
};
let best = g.slice();
let bSat = p.h + (p.w - violated);
let bDist = totalDist;
if (violated === 0) return best;
for (let it = 0; it < iters; it++) {
if (violated === 0) break;
const T = 5 * Math.pow(0.5 / 5, it / iters);
const changes: { row: number; newRow: number[] }[] = [];
const u = rand();
if (u < 0.8) {
const vc: number[] = [];
for (let c = 0; c < p.w; c++) if (!colSat[c]) vc.push(c);
const c = vc[Math.floor(rand() * vc.length)];
const tgt = colTarget(c);
const disagree: number[] = [];
for (let r = 0; r < p.h; r++) if (g[r * p.w + c] !== tgt[r]) disagree.push(r);
if (disagree.length === 0) continue;
const row = disagree[Math.floor(rand() * disagree.length)];
changes.push({ row, newRow: GF(B(g, p, row, true), p.R[row], c, tgt[row]) });
} else if (u < 0.9) {
const row = Math.floor(rand() * p.h);
const nr = SP(p.R[row], p.w, rand);
if (!nr) continue;
changes.push({ row, newRow: nr });
} else {
const row = Math.floor(rand() * p.h);
const cur = B(g, p, row, true);
const blocks = M(cur, p.w);
if (blocks.length === 0) continue;
const starts: number[] = [];
let k = 0;
for (const b of blocks) {
while (cur[k] === 0) k++;
starts.push(k);
k += b;
}
const bi = Math.floor(rand() * blocks.length);
const dir = rand() < 0.5 ? -1 : 1;
const s0 = starts[bi], len = blocks[bi];
if (s0 + dir < 0 || s0 + dir + len > p.w) continue;
if (dir === 1 && (cur[s0 + len] !== 0 || (s0 + len + 1 < p.w && cur[s0 + len + 1] !== 0))) continue;
if (dir === -1 && (cur[s0 - 1] !== 0 || (s0 - 2 >= 0 && cur[s0 - 2] !== 0))) continue;
const newRow = cur.slice();
if (dir === 1) { newRow[s0] = 0; newRow[s0 + len] = 1; }
else { newRow[s0 + len - 1] = 0; newRow[s0 - 1] = 1; }
changes.push({ row, newRow });
}
if (changes.length === 0) continue;
const oldRows = new Map<number, number[]>();
const changedCols = new Set<number>();
for (const ch of changes) {
if (!oldRows.has(ch.row)) oldRows.set(ch.row, B(g, p, ch.row, true));
const oldRow = oldRows.get(ch.row)!;
for (let k = 0; k < p.w; k++) if (ch.newRow[k] !== oldRow[k]) changedCols.add(k);
}
if (changedCols.size === 0) continue;
const oldD = new Map<number, number>();
const oldS = new Map<number, boolean>();
for (const c of changedCols) { oldD.set(c, colDist[c]); oldS.set(c, colSat[c]); }
for (const ch of changes)
for (let k = 0; k < p.w; k++) g[ch.row * p.w + k] = ch.newRow[k];
for (const c of changedCols) { colStats(c); targetCache[c] = null; }
let newTotalDist = totalDist;
for (const c of changedCols) newTotalDist += colDist[c] - oldD.get(c)!;
let newViolated = violated;
for (const c of changedCols) newViolated += (colSat[c] ? 0 : 1) - (oldS.get(c)! ? 0 : 1);
const newE = newTotalDist + 100 * newViolated;
const dE = newE - energy();
if (dE <= 0 || rand() < Math.exp(-dE / T)) {
totalDist = newTotalDist;
violated = newViolated;
const satLines = p.h + (p.w - violated);
if (satLines > bSat || (satLines === bSat && totalDist < bDist)) {
bSat = satLines; bDist = totalDist; best = g.slice();
}
} else {
for (const [row, oldRow] of oldRows)
for (let k = 0; k < p.w; k++) g[row * p.w + k] = oldRow[k];
for (const c of changedCols) { colDist[c] = oldD.get(c)!; colSat[c] = oldS.get(c)!; targetCache[c] = null; }
}
}
return best;
}
function SEED(p: Y): number {
let s = (p.w * 131 + p.h * 17 + 12345) >>> 0;
for (const cl of p.R) for (const x of cl) s = (s * 31 + x) >>> 0;
for (const cl of p.C) for (const x of cl) s = (s * 31 + x) >>> 0;
return s;
}
function K(g: Int8Array, p: Y): string {
const out: string[] = [];
for (let r = 0; r < p.h; r++) {
let s = '';
for (let c = 0; c < p.w; c++) s += g[r * p.w + c] === 1 ? '1' : '0';
out.push(s);
}
return out.join('\n') + '\n';
}
function solve(P: Y): string {
const g = new Int8Array(P.w * P.h).fill(-1);
if (P.w <= MAX_EXACT && P.h <= MAX_EXACT) {
const bA = Math.min(PP, PST.n + DFS_SMALL);
const exact = W(g, P, PST, bA);
if (exact) return K(exact, P);
const an = AN(P, 8000, SEED(P));
const pol = Q(new Int8Array(P.w * P.h).fill(-1), P);
const [sA, dA] = H(an, P);
const [sQ, dQ] = H(pol, P);
const best = sA > sQ || (sA === sQ && dA <= dQ) ? an : pol;
if (GST.n < GUIDE_POOL) {
const b = Math.min(GUIDE_POOL, GST.n + GUIDE_BUDGET);
const g2 = W(g, P, GST, b, best);
if (g2) return K(g2, P);
}
return K(best, P);
}
const iters = P.w <= 50 && P.h <= 50 ? 15000 : 20000;
const an = AN(P, iters, SEED(P));
return K(an, P);
}
function main(): void {
const I = process.env.MAKEFUN_INPUT_DIR || '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR || '/output';
for (let k = 1; k <= 10; k++) {
const id = 'i' + String(k).padStart(3, '0');
try {
const t = fs.readFileSync(I + '/' + id + '/puzzle.txt', 'utf8');
const P = U(t);
const d = O + '/' + id;
fs.mkdirSync(d, { recursive: true });
const f = d + '/solution.txt';
fs.writeFileSync(f, solve(P), 'utf8');
try { fs.chmodSync(d, 0o755); } catch {}
try { fs.chmodSync(f, 0o644); } catch {}
} catch (e) {
try { console.error(id + ': ' + (e instanceof Error ? e.message : String(e))); } catch {}
}
}
}
main();

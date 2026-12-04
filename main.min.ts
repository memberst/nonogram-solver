import * as fs from 'node:fs';
import * as path from 'node:path';
const BUDGET = parseInt(process.env.TINY_NODE_BUDGET || '2000', 10);
const MAX_EXACT = 32;
const PLACE_CAP = 2000;
function parse(t: string) {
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
type Puz = { w: number; h: number; R: number[][]; C: number[][] };
function blocksOf(line: number[]): number[] {
const out: number[] = [];
let run = 0;
for (const v of line) {
if (v) run++;
else if (run > 0) { out.push(run); run = 0; }
}
if (run > 0) out.push(run);
return out;
}
const sameArr = (a: number[], b: number[]) =>
a.length === b.length && a.every((v, i) => v === b[i]);
function lineSolve(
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
const fwd: boolean[][] = [];
for (let b = 0; b < m; b++) {
const row = new Array<boolean>(n).fill(false);
for (let s = 0; s + cl[b] <= n; s++) {
if (!valid(b, s)) continue;
if (b === 0) {
if (!has1(0, s)) row[s] = true;
continue;
}
for (let s2 = 0; s2 + cl[b - 1] < s; s2++) {
if (fwd[b - 1][s2] && !has1(s2 + cl[b - 1], s)) { row[s] = true; break; }
}
}
fwd.push(row);
}
const bwd: boolean[][] = new Array(m);
for (let b = m - 1; b >= 0; b--) {
const row = new Array<boolean>(n).fill(false);
for (let s = 0; s + cl[b] <= n; s++) {
if (!valid(b, s)) continue;
if (b === m - 1) {
if (!has1(s + cl[b], n)) row[s] = true;
continue;
}
for (let s2 = s + cl[b] + 1; s2 + cl[b + 1] <= n; s2++) {
if (bwd[b + 1][s2] && !has1(s + cl[b], s2)) { row[s] = true; break; }
}
}
bwd[b] = row;
}
let feasible = false;
for (let s = 0; s + cl[m - 1] <= n; s++) {
if (fwd[m - 1][s] && !has1(s + cl[m - 1], n)) { feasible = true; break; }
}
if (!feasible) return { ok: false };
const forced = new Array<number>(n).fill(-1);
for (let k = 0; k < n; k++) {
let one = false;
for (let b = 0; b < m && !one; b++)
for (let s = 0; s + cl[b] <= n; s++)
if (fwd[b][s] && bwd[b][s] && s <= k && k < s + cl[b]) { one = true; break; }
let zero = false;
for (let j = 0; j <= m && !zero; j++) {
let left = false;
if (j === 0) left = !has1(0, k);
else
for (let s = 0; s + cl[j - 1] <= k; s++)
if (fwd[j - 1][s] && !has1(s + cl[j - 1], k)) { left = true; break; }
if (!left) continue;
let right = false;
if (j === m) right = !has1(k + 1, n);
else
for (let s = k + 1; s + cl[j] <= n; s++)
if (bwd[j][s] && !has1(k + 1, s)) { right = true; break; }
if (right) zero = true;
}
if (!one && !zero) return { ok: false };
if (!one) forced[k] = 0;
else if (!zero) forced[k] = 1;
}
return { ok: true, forced };
}
function lineCells(g: Int8Array, p: Puz, idx: number, isRow: boolean): number[] {
const n = isRow ? p.w : p.h;
const out: number[] = [];
for (let k = 0; k < n; k++) out.push(g[isRow ? idx * p.w + k : k * p.w + idx]);
return out;
}
function propagate(g: Int8Array, p: Puz): boolean {
let changed = true;
let it = 0;
while (changed && it++ < 100) {
changed = false;
for (let r = 0; r < p.h; r++) {
const s = lineSolve(lineCells(g, p, r, true), p.R[r], p.w);
if (!s.ok) return false;
for (let c = 0; c < p.w; c++) {
if (g[r * p.w + c] < 0 && s.forced![c] >= 0) {
g[r * p.w + c] = s.forced![c];
changed = true;
}
}
}
for (let c = 0; c < p.w; c++) {
const s = lineSolve(lineCells(g, p, c, false), p.C[c], p.h);
if (!s.ok) return false;
for (let r = 0; r < p.h; r++) {
if (g[r * p.w + c] < 0 && s.forced![r] >= 0) {
g[r * p.w + c] = s.forced![r];
changed = true;
}
}
}
}
return true;
}
function verifyAll(g: Int8Array, p: Puz): boolean {
for (let r = 0; r < p.h; r++) {
const line: number[] = [];
for (let c = 0; c < p.w; c++) line.push(g[r * p.w + c]);
if (!sameArr(blocksOf(line), p.R[r])) return false;
}
for (let c = 0; c < p.w; c++) {
const line: number[] = [];
for (let r = 0; r < p.h; r++) line.push(g[r * p.w + c]);
if (!sameArr(blocksOf(line), p.C[c])) return false;
}
return true;
}
function placements(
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
function dfs(g: Int8Array, p: Puz, st: { n: number }): Int8Array | null {
if (!propagate(g, p)) return null;
if (g.indexOf(-1) < 0) return verifyAll(g, p) ? g : null;
let bestPls: string[] | null = null;
let bestRow = true;
let bestIdx = -1;
let bestCount = PLACE_CAP;
const tryLine = (isRow: boolean, idx: number) => {
if (bestCount <= 1) return;
const kn2 = lineCells(g, p, idx, isRow);
if (!kn2.includes(-1)) return;
const cl2 = isRow ? p.R[idx] : p.C[idx];
const n2 = isRow ? p.w : p.h;
const pls2 = placements(cl2, n2, kn2, bestCount);
if (pls2 && pls2.length < bestCount) {
bestCount = pls2.length;
bestPls = pls2;
bestRow = isRow;
bestIdx = idx;
}
};
for (let r = 0; r < p.h; r++) tryLine(true, r);
for (let c = 0; c < p.w; c++) tryLine(false, c);
if (!bestPls) {
const j = g.indexOf(-1);
for (const v of [1, 0]) {
if (st.n++ > BUDGET) return null;
const g2 = g.slice();
g2[j] = v;
const r = dfs(g2, p, st);
if (r) return r;
}
return null;
}
const bi = bestIdx;
const bRow = bestRow;
const n = bRow ? p.w : p.h;
const pls = bestPls;
const setLine = (g2: Int8Array, pl: string) => {
for (let k = 0; k < n; k++)
g2[bRow ? bi * p.w + k : k * p.w + bi] = pl[k] === '1' ? 1 : 0;
};
if (pls.length === 1) {
const g2 = g.slice();
setLine(g2, pls[0]);
return dfs(g2, p, st);
}
for (const pl of pls) {
if (st.n++ > BUDGET) return null;
const g2 = g.slice();
setLine(g2, pl);
const r = dfs(g2, p, st);
if (r) return r;
}
return null;
}
function edge(kn: number[], cl: number[], n: number): number[] | null {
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
function fallback(g: Int8Array, p: Puz): string {
const out: string[] = [];
for (let r = 0; r < p.h; r++) {
const kn = lineCells(g, p, r, true);
const pl = edge(kn, p.R[r], p.w) || edge(kn.map(() => -1), p.R[r], p.w);
out.push(pl ? pl.join('') : '0'.repeat(p.w));
}
return out.join('\n') + '\n';
}
function gridText(g: Int8Array, p: Puz): string {
const out: string[] = [];
for (let r = 0; r < p.h; r++) {
let s = '';
for (let c = 0; c < p.w; c++) s += g[r * p.w + c] === 1 ? '1' : '0';
out.push(s);
}
return out.join('\n') + '\n';
}
function solve(P: Puz): string {
const g = new Int8Array(P.w * P.h).fill(-1);
if (P.w <= MAX_EXACT && P.h <= MAX_EXACT) {
const st = { n: 0 };
const exact = dfs(g, P, st);
if (exact) return gridText(exact, P);
}
return fallback(g, P);
}
function main(): void {
const I = process.env.MAKEFUN_INPUT_DIR || '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR || '/output';
for (let k = 1; k <= 10; k++) {
const id = 'i' + String(k).padStart(3, '0');
try {
const t = fs.readFileSync(path.join(I, id, 'puzzle.txt'), 'utf8');
const P = parse(t);
const d = path.join(O, id);
fs.mkdirSync(d, { recursive: true });
const f = path.join(d, 'solution.txt');
fs.writeFileSync(f, solve(P), 'utf8');
try { fs.chmodSync(d, 0o755); } catch {}
try { fs.chmodSync(f, 0o644); } catch {}
} catch (e) {
try { console.error(id + ': ' + (e instanceof Error ? e.message : String(e))); } catch {}
}
}
}
main();

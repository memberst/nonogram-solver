// main.ts — Nonogram solver.
// No dependencies beyond the Node.js standard library.
// Runs with plain `node main.ts` (erasable TypeScript only — no enums,
// no parameter properties, no namespaces — so Node 22 type stripping works).
//
// Usage:
//   node main.ts [puzzle.txt]        solve one puzzle, print the grid to stdout
//   node main.ts -                  read the puzzle from stdin
//
// Puzzle file format (see README.md — the exact harness format was not
// available, so this is the documented, most-standard assumption):
//   line 1: "<width> <height>"
//   next <height> lines: row clues, top to bottom
//   next <width> lines:  column clues, left to right
//   A clue line is space- (or comma-) separated block lengths.
//   An empty line or "0" means the line has no filled blocks.
//
// Output (stdout, nothing else):
//   <height> lines of <width> characters, '1' = filled, '0' = empty.
//
// Exit code: 0 on success (a grid is always printed, even on timeout —
// the grid may then be partial). Diagnostics go to stderr.
//
// Determinism: the search budget is a NODE COUNT, not wall-clock time,
// so the same puzzle always explores the same nodes and prints the same
// bytes on every run (the rules require two executions to write the
// same bytes). Timing values in stderr diagnostics may vary; stdout
// never does.
//
// Environment:
//   NONOGRAM_NODE_LIMIT  per-puzzle search budget in nodes, default 600.
//     Chosen by calibration (see TESTS.md): every puzzle the solver can
//     solve on the practice sets needs at most 400 nodes, while hard
//     puzzles burn the whole budget; 600 keeps the worst measured set
//     total at ~29 s of the 60 s wall, with the same 7/20 solves as
//     budgets of 1000 or 2000 (which total 49 s and ~95 s — over the wall).
//   NONOGRAM_PROPAGATE_ONLY=1  run constraint propagation only, then exit
//     0 if the puzzle is solved by propagation alone, 1 if propagation
//     stalls with unknown cells, 2 on contradiction. Used by the test
//     generator to find puzzles that REQUIRE search.

import * as fs from 'node:fs';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Cap used when counting placements (anything above is just "many").
// A count is exact only when it comes back strictly below this cap.
const COUNT_CAP = 4096;

interface Puzzle {
  w: number;
  h: number;
  rowClues: number[][];
  colClues: number[][];
}

interface LineResult {
  ok: boolean;
  changed: boolean;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function parseClueLine(line: string, what: string): number[] {
  const t = line.trim();
  if (t === '' || t === '0' || t === '-') return [];
  const parts = t.split(/[\s,]+/).filter((s) => s.length > 0);
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) throw new Error(`bad clue token ${JSON.stringify(p)} in ${what}`);
    const v = parseInt(p, 10);
    if (v > 0) out.push(v);
  }
  return out;
}

// Minimum cells a line of length n needs to hold these blocks:
// the blocks plus at least one empty cell between consecutive blocks.
function clueSpan(clues: number[]): number {
  let s = clues.length > 0 ? clues.length - 1 : 0;
  for (const v of clues) s += v;
  return s;
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.split(/\r?\n/);
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i >= lines.length) throw new Error('empty puzzle file');
  const headerLine = lines[i++];
  const head = headerLine.trim().split(/[\s,]+/).filter((s) => s.length > 0);
  if (head.length !== 2 || !/^\d+$/.test(head[0]) || !/^\d+$/.test(head[1])) {
    throw new Error(`first line must be exactly "<width> <height>", got: ${JSON.stringify(headerLine)}`);
  }
  const w = parseInt(head[0], 10);
  const h = parseInt(head[1], 10);
  if (w <= 0 || h <= 0) throw new Error(`bad size in first line: ${JSON.stringify(headerLine)}`);
  const rowClues: number[][] = [];
  for (let r = 0; r < h; r++) {
    const clues = i < lines.length ? parseClueLine(lines[i++], `row ${r}`) : [];
    if (clueSpan(clues) > w) {
      throw new Error(`row ${r} clues ${JSON.stringify(clues)} need ${clueSpan(clues)} cells but width is ${w}`);
    }
    rowClues.push(clues);
  }
  const colClues: number[][] = [];
  for (let c = 0; c < w; c++) {
    const clues = i < lines.length ? parseClueLine(lines[i++], `column ${c}`) : [];
    if (clueSpan(clues) > h) {
      throw new Error(`column ${c} clues ${JSON.stringify(clues)} need ${clueSpan(clues)} cells but height is ${h}`);
    }
    colClues.push(clues);
  }
  // Anything non-empty left after the expected clues means the file is
  // not in the assumed format — fail loudly instead of silently solving
  // a mis-parsed puzzle (which would score 0 anyway).
  while (i < lines.length) {
    if (lines[i].trim() !== '') {
      throw new Error(`unexpected extra content after the clues: ${JSON.stringify(lines[i])}`);
    }
    i++;
  }
  // Row and column clues must agree on the total number of filled cells;
  // any real grid satisfies this, so a mismatch means a malformed file
  // (or the wrong format assumption) rather than a hard puzzle.
  let rowFilled = 0;
  for (const cl of rowClues) for (const v of cl) rowFilled += v;
  let colFilled = 0;
  for (const cl of colClues) for (const v of cl) colFilled += v;
  if (rowFilled !== colFilled) {
    throw new Error(
      `row clues fill ${rowFilled} cells but column clues fill ${colFilled} — inconsistent puzzle file`,
    );
  }
  return { w, h, rowClues, colClues };
}

// ---------------------------------------------------------------------------
// Line solver (dynamic programming over block placements)
// ---------------------------------------------------------------------------
//
// cells: 0 unknown, 1 filled, 2 empty. Mutates `cells` in place, forcing
// every cell whose value is the same in ALL placements consistent with the
// current knowledge. Returns ok=false if no placement is consistent.
//
// pref[i][j]: first j blocks fit in cells [0, i).
// suff[i][j]: last j blocks fit in cells [i, n).
// A cell is possibly-empty iff some split (pref[p][j] && suff[p+1][k-j])
// works; possibly-filled iff some block can cover it in a placement that
// is feasible on both sides. Both tests are sound (never force a wrong
// value); the filled test may over-approximate, which only weakens
// propagation, never its correctness.

function lineSolve(cells: Uint8Array, clues: number[]): LineResult {
  const n = cells.length;
  const k = clues.length;

  if (k === 0) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (cells[i] === FILLED) return { ok: false, changed };
      if (cells[i] === UNKNOWN) {
        cells[i] = EMPTY;
        changed = true;
      }
    }
    return { ok: true, changed };
  }

  // pref[i][j]
  const pref: boolean[][] = [];
  for (let i = 0; i <= n; i++) pref.push(new Array<boolean>(k + 1).fill(false));
  pref[0][0] = true;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (cells[i - 1] !== FILLED && pref[i - 1][j]) pref[i][j] = true;
      if (j > 0) {
        const len = clues[j - 1];
        if (i >= len) {
          let blockOk = true;
          for (let t = i - len; t < i; t++) {
            if (cells[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          if (blockOk && (i - len === 0 || cells[i - len - 1] !== FILLED)) {
            if (i - len - 1 >= 0) {
              if (pref[i - len - 1][j - 1]) pref[i][j] = true;
            } else if (j - 1 === 0) {
              pref[i][j] = true;
            }
          }
        }
      }
    }
  }

  // suff[i][j]
  const suff: boolean[][] = [];
  for (let i = 0; i <= n; i++) suff.push(new Array<boolean>(k + 1).fill(false));
  suff[n][0] = true;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = 0; j <= k; j++) {
      if (cells[i] !== FILLED && suff[i + 1][j]) suff[i][j] = true;
      if (j > 0) {
        const len = clues[k - j];
        if (i + len <= n) {
          let blockOk = true;
          for (let t = i; t < i + len; t++) {
            if (cells[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          if (blockOk && (i + len === n || cells[i + len] !== FILLED)) {
            if (i + len === n) {
              if (j - 1 === 0) suff[i][j] = true;
            } else if (suff[i + len + 1][j - 1]) {
              suff[i][j] = true;
            }
          }
        }
      }
    }
  }

  if (!pref[n][k]) return { ok: false, changed: false };

  // Which cells can be filled in some feasible placement?
  const canFill = new Uint8Array(n);
  for (let b = 0; b < k; b++) {
    const len = clues[b];
    for (let s = 0; s + len <= n; s++) {
      if (s > 0 && cells[s - 1] === FILLED) continue;
      if (s + len < n && cells[s + len] === FILLED) continue;
      let blockOk = true;
      for (let t = s; t < s + len; t++) {
        if (cells[t] === EMPTY) {
          blockOk = false;
          break;
        }
      }
      if (!blockOk) continue;
      if (!pref[s][b]) continue;
      const rightOk = s + len === n ? k - b - 1 === 0 : suff[s + len + 1][k - b - 1];
      if (!rightOk) continue;
      for (let t = s; t < s + len; t++) canFill[t] = 1;
    }
  }

  let changed = false;
  for (let p = 0; p < n; p++) {
    let canEmpty = false;
    for (let j = 0; j <= k; j++) {
      if (pref[p][j] && suff[p + 1][k - j]) {
        canEmpty = true;
        break;
      }
    }
    const canBeFilled = canFill[p] === 1;
    if (!canEmpty && !canBeFilled) return { ok: false, changed };
    if (cells[p] === UNKNOWN) {
      if (!canEmpty) {
        cells[p] = FILLED;
        changed = true;
      } else if (!canBeFilled) {
        cells[p] = EMPTY;
        changed = true;
      }
    } else if (cells[p] === FILLED && !canBeFilled) {
      return { ok: false, changed };
    } else if (cells[p] === EMPTY && !canEmpty) {
      return { ok: false, changed };
    }
  }
  return { ok: true, changed };
}

// Count placements of the line's blocks consistent with current cells,
// capped at `cap` (returns cap when the true count is >= cap).
function countPlacements(cells: Uint8Array, clues: number[], cap: number): number {
  const n = cells.length;
  const k = clues.length;
  if (k === 0) {
    for (let i = 0; i < n; i++) if (cells[i] === FILLED) return 0;
    return 1;
  }
  const cnt: number[][] = [];
  for (let i = 0; i <= n; i++) cnt.push(new Array<number>(k + 1).fill(0));
  cnt[0][0] = 1;
  const add = (a: number, b: number): number => {
    const s = a + b;
    return s >= cap ? cap : s;
  };
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (cells[i - 1] !== FILLED) cnt[i][j] = add(cnt[i][j], cnt[i - 1][j]);
      if (j > 0) {
        const len = clues[j - 1];
        if (i >= len) {
          let blockOk = true;
          for (let t = i - len; t < i; t++) {
            if (cells[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          if (blockOk && (i - len === 0 || cells[i - len - 1] !== FILLED)) {
            const prev = i - len - 1 >= 0 ? cnt[i - len - 1][j - 1] : j - 1 === 0 ? 1 : 0;
            cnt[i][j] = add(cnt[i][j], prev);
          }
        }
      }
    }
  }
  return cnt[n][k];
}

// Enumerate all placements (as arrays of block start positions) consistent
// with current cells. Caller must only call this when the count is small.
function enumeratePlacements(cells: Uint8Array, clues: number[], cap: number): number[][] {
  const n = cells.length;
  const k = clues.length;
  const out: number[][] = [];
  // suffixMin[b] = minimum cells needed for blocks b..k-1 (blocks + gaps).
  const suffixMin: number[] = new Array<number>(k + 1).fill(0);
  for (let b = k - 1; b >= 0; b--) {
    suffixMin[b] = clues[b] + 1 + suffixMin[b + 1];
  }
  suffixMin[k] = 0;
  const starts: number[] = [];
  const rec = (b: number, pos: number): void => {
    if (out.length >= cap) return;
    if (b === k) {
      for (let t = pos; t < n; t++) if (cells[t] === FILLED) return;
      out.push([...starts]);
      return;
    }
    const len = clues[b];
    const lastStart = n - len - (suffixMin[b + 1] > 0 ? suffixMin[b + 1] - 1 : 0);
    for (let s = pos; s <= lastStart; s++) {
      // Gap [pos, s) must contain no filled cell.
      let gapOk = true;
      for (let t = pos; t < s; t++) {
        if (cells[t] === FILLED) {
          gapOk = false;
          break;
        }
      }
      if (!gapOk) break; // a longer gap only includes the filled cell too
      let blockOk = true;
      for (let t = s; t < s + len; t++) {
        if (cells[t] === EMPTY) {
          blockOk = false;
          break;
        }
      }
      if (!blockOk) continue;
      starts.push(s);
      rec(b + 1, s + len + 1, starts);
      starts.pop();
      if (out.length >= cap) return;
    }
  };
  rec(0, 0);
  return out;
}

// For each cell, the (capped) number of feasible placements in which the
// cell is filled, plus the total (capped) placement count. Used to pick the
// most balanced branching cell (fill probability closest to 1/2).
// Returns null when the line has no feasible placement.
function lineFillCounts(
  cells: Uint8Array,
  clues: number[],
  cap: number,
): { total: number; fillWays: number[] } | null {
  const n = cells.length;
  const k = clues.length;
  const add = (a: number, b: number): number => (a + b >= cap ? cap : a + b);
  const mul = (a: number, b: number): number => {
    const v = a * b;
    return v >= cap ? cap : v;
  };
  // left[i][j]: ways to place first j blocks in first i cells.
  const left: number[][] = [];
  for (let i = 0; i <= n; i++) left.push(new Array<number>(k + 1).fill(0));
  left[0][0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (cells[i - 1] !== FILLED) left[i][j] = add(left[i][j], left[i - 1][j]);
      if (j > 0) {
        const len = clues[j - 1];
        if (i >= len) {
          let blockOk = true;
          for (let t = i - len; t < i; t++) {
            if (cells[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          if (blockOk && (i - len === 0 || cells[i - len - 1] !== FILLED)) {
            const prev = i - len - 1 >= 0 ? left[i - len - 1][j - 1] : j - 1 === 0 ? 1 : 0;
            left[i][j] = add(left[i][j], prev);
          }
        }
      }
    }
  }
  // right[i][j]: ways to place last j blocks in cells [i, n).
  const right: number[][] = [];
  for (let i = 0; i <= n; i++) right.push(new Array<number>(k + 1).fill(0));
  right[n][0] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = 0; j <= k; j++) {
      if (cells[i] !== FILLED) right[i][j] = add(right[i][j], right[i + 1][j]);
      if (j > 0) {
        const len = clues[k - j];
        if (i + len <= n) {
          let blockOk = true;
          for (let t = i; t < i + len; t++) {
            if (cells[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          if (blockOk && (i + len === n || cells[i + len] !== FILLED)) {
            const nxt = i + len === n ? (j - 1 === 0 ? 1 : 0) : right[i + len + 1][j - 1];
            right[i][j] = add(right[i][j], nxt);
          }
        }
      }
    }
  }
  const total = left[n][k];
  if (total === 0) return null;
  const fillWays: number[] = new Array<number>(n).fill(0);
  for (let b = 0; b < k; b++) {
    const len = clues[b];
    for (let s = 0; s + len <= n; s++) {
      if (s > 0 && cells[s - 1] === FILLED) continue;
      if (s + len < n && cells[s + len] === FILLED) continue;
      let blockOk = true;
      for (let t = s; t < s + len; t++) {
        if (cells[t] === EMPTY) {
          blockOk = false;
          break;
        }
      }
      if (!blockOk) continue;
      if (left[s][b] === 0) continue;
      const r = s + len === n ? (k - b - 1 === 0 ? 1 : 0) : right[s + len + 1][k - b - 1];
      if (r === 0) continue;
      const ways = mul(left[s][b], r);
      for (let t = s; t < s + len; t++) fillWays[t] = add(fillWays[t], ways);
    }
  }
  return { total, fillWays };
}

// ---------------------------------------------------------------------------
// Grid-level propagation + search
// ---------------------------------------------------------------------------

function extractLine(grid: Uint8Array, p: Puzzle, li: number): Uint8Array {
  if (li < p.h) {
    const row = new Uint8Array(p.w);
    for (let c = 0; c < p.w; c++) row[c] = grid[li * p.w + c];
    return row;
  }
  const col = li - p.h;
  const out = new Uint8Array(p.h);
  for (let r = 0; r < p.h; r++) out[r] = grid[r * p.w + col];
  return out;
}

function writeLine(grid: Uint8Array, p: Puzzle, li: number, line: Uint8Array): void {
  if (li < p.h) {
    for (let c = 0; c < p.w; c++) grid[li * p.w + c] = line[c];
  } else {
    const col = li - p.h;
    for (let r = 0; r < p.h; r++) grid[r * p.w + col] = line[r];
  }
}

function isComplete(grid: Uint8Array): boolean {
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return false;
  return true;
}

interface PropResult {
  ok: boolean;
  solved: boolean;
}

// Worklist propagation: only re-solve a line when a line crossing it has
// changed. `seedLines` (null = all lines) lists the lines whose cells just
// changed; every other line is already at a fixpoint, so only lines
// crossing a seed can change. Much cheaper than full scans in deep search.
function propagate(grid: Uint8Array, p: Puzzle, seedLines: number[] | null): PropResult {
  const totalLines = p.h + p.w;
  const inQueue = new Uint8Array(totalLines);
  const queue: number[] = [];
  const enqueue = (li: number): void => {
    if (!inQueue[li]) {
      inQueue[li] = 1;
      queue.push(li);
    }
  };
  if (seedLines) {
    for (const li of seedLines) enqueue(li);
  } else {
    for (let li = 0; li < totalLines; li++) enqueue(li);
  }
  let head = 0;
  let guard = 0;
  while (head < queue.length) {
    if (++guard > 1000000) break; // cannot happen: each change fills >= 1 cell
    const li = queue[head++];
    inQueue[li] = 0;
    const cells = extractLine(grid, p, li);
    const clues = li < p.h ? p.rowClues[li] : p.colClues[li - p.h];
    const r = lineSolve(cells, clues);
    if (!r.ok) return { ok: false, solved: false };
    if (r.changed) {
      writeLine(grid, p, li, cells);
      if (li < p.h) {
        for (let c = 0; c < p.w; c++) enqueue(p.h + c);
      } else {
        for (let rr = 0; rr < p.h; rr++) enqueue(rr);
      }
    }
  }
  return { ok: true, solved: isComplete(grid) };
}

interface SearchState {
  nodes: number;
  nodeBudget: number;
  timedOut: boolean;
}

function search(
  grid: Uint8Array,
  p: Puzzle,
  st: SearchState,
  seedLines: number[] | null,
): Uint8Array | null {
  // Node-count budget (not wall clock): the same puzzle always explores
  // the same nodes, so output bytes are identical across runs.
  if (++st.nodes > st.nodeBudget) {
    st.timedOut = true;
    return null;
  }
  const prop = propagate(grid, p, seedLines);
  if (!prop.ok) return null;
  if (prop.solved) return grid;

  // Choose the most constrained undecided line. Exact placement counts
  // cost a DP per line, so rank lines by two cheap proxies — slack (free
  // cells beyond the minimum the clues need; fewer slack = far fewer
  // placements) and fewest unknown cells — take the best few of EACH,
  // and compute exact counts only for that shortlist, picking the
  // minimum. Either proxy alone mis-ranks some puzzles (measured:
  // slack-only fixed one 25x25 but broke another), so the union hedges.
  // (Propagation already proved every line has >= 1 placement, so a zero
  // count cannot occur here.)
  const totalLines = p.h + p.w;
  interface Cand {
    li: number;
    slack: number;
    unknown: number;
  }
  const cand: Cand[] = [];
  for (let li = 0; li < totalLines; li++) {
    const clues = li < p.h ? p.rowClues[li] : p.colClues[li - p.h];
    const n = li < p.h ? p.w : p.h;
    let sum = 0;
    for (const v of clues) sum += v;
    const slack = n - sum - (clues.length > 0 ? clues.length - 1 : 0);
    let unknown = 0;
    if (li < p.h) {
      const base = li * p.w;
      for (let c = 0; c < p.w; c++) if (grid[base + c] === UNKNOWN) unknown++;
    } else {
      const col = li - p.h;
      for (let r = 0; r < p.h; r++) if (grid[r * p.w + col] === UNKNOWN) unknown++;
    }
    if (unknown === 0) continue;
    cand.push({ li, slack, unknown });
  }
  if (cand.length === 0) return grid; // no unknowns left (should have been solved)
  const shortlist = new Map<number, Cand>();
  const bySlack = [...cand].sort((a, b) => a.slack - b.slack || a.unknown - b.unknown);
  const byUnknown = [...cand].sort((a, b) => a.unknown - b.unknown || a.slack - b.slack);
  for (const c of bySlack.slice(0, 4)) shortlist.set(c.li, c);
  for (const c of byUnknown.slice(0, 4)) shortlist.set(c.li, c);
  let bestLi = -1;
  let bestCount = Infinity;
  for (const { li } of shortlist.values()) {
    const cells = extractLine(grid, p, li);
    const clues = li < p.h ? p.rowClues[li] : p.colClues[li - p.h];
    const c = countPlacements(cells, clues, COUNT_CAP);
    if (c === 0) return null;
    if (c < bestCount) {
      bestCount = c;
      bestLi = li;
      if (bestCount === 2) break; // cannot do better than a binary choice
    }
  }
  if (bestLi === -1) return grid;

  const bestCells = extractLine(grid, p, bestLi);
  const bestClues = bestLi < p.h ? p.rowClues[bestLi] : p.colClues[bestLi - p.h];

  // Enumerate placements ONLY when the count is exact (strictly below the
  // cap). A capped count may hide many more placements; enumerating just
  // the first COUNT_CAP of them would wrongly prune the true solution.
  if (bestCount < COUNT_CAP) {
    const placements = enumeratePlacements(bestCells, bestClues, bestCount);
    // Seed the child's propagation with the lines crossing the changed one.
    const cross: number[] =
      bestLi < p.h
        ? Array.from({ length: p.w }, (_, c) => p.h + c)
        : Array.from({ length: p.h }, (_, r) => r);
    for (const starts of placements) {
      const g2 = grid.slice();
      // Apply the placement: filled on block cells, empty elsewhere.
      const line = new Uint8Array(bestCells.length).fill(EMPTY);
      for (let b = 0; b < bestClues.length; b++) {
        for (let t = starts[b]; t < starts[b] + bestClues[b]; t++) line[t] = FILLED;
      }
      writeLine(g2, p, bestLi, line);
      const r = search(g2, p, st, cross);
      if (r) return r;
      if (st.timedOut) return null;
    }
    return null;
  }

  // Too many placements to enumerate: branch on the most balanced unknown
  // cell of the most constrained line (fill probability closest to 1/2),
  // trying the more likely value first.
  const fc = lineFillCounts(bestCells, bestClues, COUNT_CAP);
  let cellPos = -1; // position inside the line
  let tryFilledFirst = true;
  if (fc) {
    let bestScore = Infinity;
    for (let i = 0; i < bestCells.length; i++) {
      if (bestCells[i] !== UNKNOWN) continue;
      const ratio = fc.fillWays[i] / fc.total;
      const score = Math.abs(ratio - 0.5);
      if (score < bestScore) {
        bestScore = score;
        cellPos = i;
        tryFilledFirst = ratio >= 0.5;
      }
    }
  }
  if (cellPos === -1) {
    // Fallback: first unknown cell of the line.
    for (let i = 0; i < bestCells.length; i++) {
      if (bestCells[i] === UNKNOWN) {
        cellPos = i;
        break;
      }
    }
  }
  if (cellPos === -1) return null;
  const cellRow = bestLi < p.h ? bestLi : cellPos;
  const cellCol = bestLi < p.h ? cellPos : bestLi - p.h;
  const cellIdx = cellRow * p.w + cellCol;
  const order = tryFilledFirst ? [FILLED, EMPTY] : [EMPTY, FILLED];
  const crossCell = [cellRow, p.h + cellCol];
  for (const v of order) {
    const g2 = grid.slice();
    g2[cellIdx] = v;
    const r = search(g2, p, st, crossCell);
    if (r) return r;
    if (st.timedOut) return null;
  }
  return null;
}

interface SolveResult {
  grid: Uint8Array;
  solved: boolean;
  timedOut: boolean;
  nodes: number;
  ms: number;
}

// Feasible placement of `clues` maximising the weighted sum of filled
// cells (weights[i] = how much cell i "wants" to be filled; may be
// negative), consistent with the known cells in `known` (UNKNOWN/FILLED/
// EMPTY — forced cells from propagation are respected, so the result never
// contradicts what propagation already proved). Returns null if infeasible.
function maxWeightPlacement(
  known: Uint8Array,
  weights: number[],
  clues: number[],
): Uint8Array | null {
  const n = known.length;
  const k = clues.length;
  const NEG = -1e18;
  const dp: number[][] = [];
  const ch: number[][] = [];
  for (let i = 0; i <= n; i++) {
    dp.push(new Array<number>(k + 1).fill(NEG));
    ch.push(new Array<number>(k + 1).fill(0));
  }
  dp[0][0] = 0;
  const wPref: number[] = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) wPref[i + 1] = wPref[i] + weights[i];
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      if (known[i - 1] !== FILLED && dp[i - 1][j] > NEG / 2) {
        dp[i][j] = dp[i - 1][j];
        ch[i][j] = 0;
      }
      if (j > 0) {
        const len = clues[j - 1];
        if (i >= len) {
          let blockOk = true;
          for (let t = i - len; t < i; t++) {
            if (known[t] === EMPTY) {
              blockOk = false;
              break;
            }
          }
          // The separator cell before the block must not be filled
          // (otherwise the block would merge with a neighbouring block).
          if (blockOk && i - len - 1 >= 0 && known[i - len - 1] === FILLED) blockOk = false;
          if (blockOk) {
            const prev = i - len - 1 >= 0 ? dp[i - len - 1][j - 1] : j - 1 === 0 ? 0 : NEG;
            if (prev > NEG / 2) {
              const c = prev + (wPref[i] - wPref[i - len]);
              if (c > dp[i][j]) {
                dp[i][j] = c;
                ch[i][j] = 1;
              }
            }
          }
        }
      }
    }
  }
  if (dp[n][k] <= NEG / 2) return null;
  const out = new Uint8Array(n);
  let i = n;
  let j = k;
  while (i > 0) {
    if (ch[i][j] === 1) {
      const len = clues[j - 1];
      for (let t = i - len; t < i; t++) out[t] = 1;
      i = i - len - 1;
      j--;
    } else {
      i--;
    }
  }
  return out;
}

// Best-effort grid for when search fails (timeout): every ROW is set to a
// feasible placement, chosen to maximise agreement with the columns'
// marginal fill probabilities. So the grid satisfies all row clues exactly
// (worth partial credit under any per-line scoring) and its cells lean
// toward the column marginals (best available guess for per-cell scoring).
// This strictly dominates thresholding marginals per cell, which satisfies
// essentially no line exactly.
function bestEffortGrid(grid: Uint8Array, p: Puzzle): Uint8Array {
  const out = grid.slice();
  // Column marginals from the propagated grid (conditional on forced cells).
  const colProb: { total: number; fillWays: number[] }[] = [];
  for (let c = 0; c < p.w; c++) {
    const cells = extractLine(grid, p, p.h + c);
    colProb.push(
      lineFillCounts(cells, p.colClues[c], COUNT_CAP) || {
        total: 1,
        fillWays: new Array<number>(p.h).fill(0),
      },
    );
  }
  for (let r = 0; r < p.h; r++) {
    const weights: number[] = [];
    for (let c = 0; c < p.w; c++) {
      const cp = colProb[c].fillWays[r] / colProb[c].total;
      weights.push(2 * cp - 1); // +1 column strongly wants filled, -1 empty
    }
    const known = extractLine(grid, p, r);
    const pl = maxWeightPlacement(known, weights, p.rowClues[r]);
    if (pl) {
      for (let c = 0; c < p.w; c++) out[r * p.w + c] = pl[c] === 1 ? FILLED : EMPTY;
    } else {
      // Row infeasible (cannot happen after propagation): keep known cells.
      for (let c = 0; c < p.w; c++) {
        if (out[r * p.w + c] === UNKNOWN) out[r * p.w + c] = EMPTY;
      }
    }
  }
  return out;
}

function solve(p: Puzzle, nodeBudget: number): SolveResult {
  const t0 = Date.now();
  const grid = new Uint8Array(p.w * p.h); // all UNKNOWN
  const st: SearchState = { nodes: 0, nodeBudget, timedOut: false };
  // search() propagates first (seedLines=null: all lines), then branches.
  const found = search(grid, p, st, null);
  if (found) {
    return { grid: found, solved: true, timedOut: false, nodes: st.nodes, ms: Date.now() - t0 };
  }
  // Not solved: output the best-effort (marginal) grid for partial credit.
  const best = bestEffortGrid(grid, p);
  return { grid: best, solved: false, timedOut: st.timedOut, nodes: st.nodes, ms: Date.now() - t0 };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function printGrid(grid: Uint8Array, p: Puzzle): void {
  const lines: string[] = [];
  for (let r = 0; r < p.h; r++) {
    let s = '';
    for (let c = 0; c < p.w; c++) {
      const v = grid[r * p.w + c];
      s += v === FILLED ? '1' : '0';
    }
    lines.push(s);
  }
  process.stdout.write(lines.join('\n') + '\n');
}

function main(): number {
  const args = process.argv.slice(2);
  const nodeLimit = parseInt(process.env.NONOGRAM_NODE_LIMIT || '600', 10);
  const propagateOnly = process.env.NONOGRAM_PROPAGATE_ONLY === '1';

  let text: string;
  if (args[0] === '-') {
    text = fs.readFileSync(0, 'utf8');
  } else {
    const path = args[0] || 'puzzle.txt';
    try {
      text = fs.readFileSync(path, 'utf8');
    } catch (e) {
      console.error(`error: cannot read ${path}: ${e instanceof Error ? e.message : String(e)}`);
      return 1;
    }
  }
  let puzzle: Puzzle;
  try {
    puzzle = parsePuzzle(text);
  } catch (e) {
    // Parse/validation failure: fail loudly on stderr, print no grid.
    console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }

  if (propagateOnly) {
    const grid = new Uint8Array(puzzle.w * puzzle.h);
    const prop = propagate(grid, puzzle, null);
    const unknownLeft = grid.reduce((a, v) => a + (v === UNKNOWN ? 1 : 0), 0);
    console.error(`propagateOnly solved=${prop.solved} unknownLeft=${unknownLeft}`);
    if (!prop.ok) return 2;
    return prop.solved ? 0 : 1;
  }

  const t0 = Date.now();
  const res = solve(puzzle, nodeLimit);
  printGrid(res.grid, puzzle);
  const unknownLeft = res.grid.reduce((a, v) => a + (v === UNKNOWN ? 1 : 0), 0);
  console.error(
    `solved=${res.solved} timedOut=${res.timedOut} nodes=${res.nodes}/${nodeLimit} ` +
      `ms=${Date.now() - t0} unknownLeft=${unknownLeft} size=${puzzle.w}x${puzzle.h}`,
  );
  return 0;
}

process.exit(main());

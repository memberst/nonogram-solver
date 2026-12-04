[![make.fun bounty](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/memberst/nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/memberst/nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

# Nonogram solver — make.fun entry

Solver for the make.fun competition **"Build the best nonogram solver,
2 December 2026"** (slug `nonogram-solver-01-run-20261202`, $150 prize).
Original code, no dependencies beyond the Node.js standard library.

## Run

```sh
node main.ts [puzzle.txt]     # solve one puzzle, print the grid to stdout
node main.ts -                # read the puzzle from stdin
```

Runs with plain `node main.ts` on Node 22 (erasable TypeScript only — no
enums, parameter properties, or namespaces — so type stripping works) and
on the Node 24 on this VM. Exit code is 0 on a solved or best-effort
grid (a grid is always printed, even when the node budget runs out —
see "Timeout behaviour"); exit 1 with an `error:` line on stderr when
the puzzle file does not parse. Diagnostics (`solved=… nodes=… ms=…`)
go to stderr, never stdout.

Environment:

| variable | default | meaning |
| --- | --- | --- |
| `NONOGRAM_NODE_LIMIT` | `600` | per-puzzle search budget in nodes. The competition budgets 60 s of wall clock across 10 puzzles; 600 nodes keeps the worst measured set total at ~29 s (see TESTS.md calibration — 1000 nodes already totals 49 s, 2000 breaks the wall). |
| `NONOGRAM_PROPAGATE_ONLY` | unset | `=1`: run constraint propagation only, then exit 0 if propagation alone solves the puzzle, 1 if it stalls with unknown cells, 2 on contradiction. Used by `gen.mjs` to find puzzles that *require* search. |

## Determinism

The search budget is a **node count, not wall-clock time**, so the same
puzzle always explores the same nodes and prints the same bytes on
every run — the rules require two executions to write the same bytes.
Verify with `node determinism.mjs sets/set1 sets/set4` (20/20
byte-identical). Timing values in stderr diagnostics may vary; stdout
never does.

## Input format (assumption — read this before submitting)

The competition's kit (exact `puzzle.txt` format) was **not** available
when this was written, so the format below is the most standard
assumption, documented here so it can be adapted once the real format is
confirmed against the kit / practice set. **This is the single biggest
submission risk: if the real format differs, adapt `parsePuzzle` and
`printGrid` in `main.ts` and re-run the tests.**

```
<width> <height>
<row 0 clues>
...
<row H-1 clues>
<col 0 clues>
...
<col W-1 clues>
```

- First line: `<width> <height>` (width first).
- Then H lines of row clues (top to bottom), then W lines of column clues
  (left to right).
- A clue line is space- (or comma-) separated block lengths, e.g. `3 1`.
  An empty line or `0` means the line has no filled blocks.
- Extra blank lines and trailing whitespace are tolerated; missing clue
  lines are treated as empty.
- **Validation (fail loudly).** The parser checks that the header is
  exactly two integers, that every clue line fits its line (blocks +
  mandatory gaps), that row and column clues agree on total filled
  cells, and that nothing non-empty follows the expected clues. A file
  that fails any check exits 1 with one `error: …` line on stderr and
  prints no grid. See TESTS.md for the verified cases.

## Output format

H lines of W characters on stdout, `1` = filled, `0` = empty, one row
per line, no other stdout output. (If the harness expects `#`/`.`
instead, change the two characters in `printGrid`.)

## Algorithm (`main.ts`, self-contained)

1. **Line solver (DP).** For each row/column, dynamic programming over
   block placements (`pref`/`suff` tables) computes, for every cell,
   whether it can be filled / can be empty in some placement consistent
   with the current knowledge, and forces cells that are the same in all
   placements. Sound: it never forces a wrong value.
2. **Propagation (worklist).** Only re-solve a line when a line crossing
   it has changed. Each search node re-solves only the lines crossing the
   changed cells (seeded propagation).
3. **Search (DFS + branch and bound).**
   - Pick the most constrained undecided line: rank by two cheap proxies
     (slack = free cells beyond the clues' minimum; fewest unknown
     cells), take the best few of *each*, compute exact placement counts
     (DP, capped) for that shortlist, and branch on the minimum.
     Either proxy alone mis-ranks some puzzles (measured), so the union
     hedges.
   - If the minimum placement count is exact (below the cap), enumerate
     that line's placements and try each. **Never enumerate from a capped
     count** — a capped count hides further placements, and enumerating
     only the first N wrongly prunes the true solution (this bug cost the
     first version every large puzzle; see TESTS.md).
   - Otherwise branch on a single cell of that line: the cell whose
     fill probability (counted placements, row marginals) is closest to
     1/2, trying the more likely value first.
4. **Timeout behaviour.** On timeout (or, in principle, search
   exhaustion) the solver prints a *best-effort* grid instead of the raw
   propagated grid: every row is set to a feasible placement chosen to
   maximise agreement with the columns' marginal fill probabilities
   (`maxWeightPlacement`, respecting cells propagation already forced).
   Measured on a 47×47: all 47/47 rows satisfied (vs 0/47 for the raw
   grid) and 52.6% of cells matching the planted solution (vs 48.7%
   marginal thresholding, 51.3% all-zero). So under any per-line or
   per-cell partial credit, this dominates the alternatives.

## Files

| file | what it is |
| --- | --- |
| `main.ts` | the solver (the entry; self-contained, no imports beyond `node:fs`) |
| `gen.mjs` | practice-set generator: plants a random grid, computes clues, keeps only puzzles propagation alone cannot finish (same rule as the real generator). `node gen.mjs <outDir> <seed> [maxAttempts]`; `DENSITY=0.4 node gen.mjs …` fixes the plant density. Size mix matches the competition: 2× 15–25, 2× 20–30, 2× 40–50, 4× 60–70. |
| `test.mjs` | runs `main.ts` on every puzzle in one or more set dirs and independently verifies each answer against the clues. `node test.mjs <setDir> […]`; respects `NONOGRAM_NODE_LIMIT` (unset = production default). |
| `determinism.mjs` | runs `main.ts` twice on every puzzle in the given set dirs and diffs stdout byte-for-byte. `node determinism.mjs <setDir> […]`. |
| `unit.mjs` | edge-case unit tests (1×1, 2×2 multi-solution, non-square, all-empty, all-full, stripes). `node unit.mjs`. |
| `proto.mjs`, `proto2.mjs`, `proto3.mjs` | experiments that did **not** beat the DFS solver (alternating nearest-placement; iterated local search; WalkSAT-style min-conflicts). Kept for the record — see TESTS.md. |
| `sets/` | generated practice sets (`set1`, `set4` density 0.5; `d035`, `d040` densities 0.35/0.40) with `manifest.json`, `results.json`, and planted solutions (`*.sol.txt`, for verification only — never shipped). |
| `TESTS.md` | full test results, measurements, and the known risks. |

## What it does well / badly (summary — see TESTS.md)

- 15–30 puzzles at plant density 0.5: usually solved in 0.1–0.7 s
  (≤400 nodes). Combined production result on two density-0.5 sets:
  **7/20 solved**, worst set total 28.7 s of the 60 s wall.
- Some 25×25 puzzles need ~11k nodes — far above the 600-node budget —
  so they fail at production settings even though they are solvable.
- 40–70 uniform-noise puzzles: not solved even in 120 s / 29k nodes
  under the old wall-clock cap. Propagation forces almost nothing on
  random grids, so the search is effectively blind. Two local-search
  prototypes also failed on them. If the real generator's puzzles are
  picture-like or lower-entropy than uniform noise, the solver will do
  better than these numbers; if they are uniform noise, expect the 6
  large puzzles to score only partial credit via the best-effort output.
- The solver never outputs a grid it claims is solved unless the grid
  satisfies every clue (verified independently by `test.mjs` on every
  run).

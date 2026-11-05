import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FairRoomDashboard from '../../components/FairRoomDashboard';

test('FairRoomDashboard renders all 5 Viva tabs and One-Click Demo Preset buttons', () => {
  const html = renderToStaticMarkup(<FairRoomDashboard initialTab="tab1-validation" />);

  // Verify One-Click Viva Demo Preset Buttons
  assert.ok(
    html.includes('Load Solvable + Unsolvable Demo Cohort (120 Students, 3 Blocks)'),
    'Should render 120-student demo cohort preset button'
  );
  assert.ok(
    html.includes('Load 4-Student Classic Unsolvable Counterexample'),
    'Should render 4-student counterexample preset button'
  );

  // Verify all 5 main tabs exist in the tablist
  assert.ok(html.includes('Tab 1: Data Input &amp; Validation Report'));
  assert.ok(html.includes('Tab 2: Phase 1 Pairing &amp; Solver Comparison'));
  assert.ok(html.includes('Tab 3: Phase 2 Rooms &amp; Decision Trace Drawer'));
  assert.ok(html.includes('Tab 4: Fairness Benchmarks &amp; Claims Policy'));
  assert.ok(html.includes('Tab 5: Interactive Manipulation Sandbox'));

  // Verify Tab 1 Validation Report Card & One-Sided Preferences Informational Notice
  assert.ok(html.includes('One-Sided Preferences (Normal — Not Errors)'));
  assert.ok(html.includes('Validation Report Card'));
});

test('Tab 2 renders Phase 1 Irving status, Blocking-Pair Verifier, and CP-SAT vs SA Fallback Comparison', () => {
  const html = renderToStaticMarkup(<FairRoomDashboard initialTab="tab2-phase1" />);
  assert.ok(html.includes('Phase 1 Per-Block Solver Summary'));
  assert.ok(html.includes('Blocking-Pair Verifier'));
  assert.ok(html.includes('OR-Tools CP-SAT (Exact Min Blocking Pairs)'));
  assert.ok(html.includes('Simulated Annealing (2-Opt Swap Heuristic)'));
});

test('Tab 3 renders searchable student roster and Explainable Decision Trace Drawer', () => {
  const html = renderToStaticMarkup(<FairRoomDashboard initialTab="tab3-traces" />);
  assert.ok(html.includes('Explainable Decision Trace Drawer'));
  assert.ok(html.includes('Phase 1: Roommate Pairing Explanation'));
  assert.ok(html.includes('Phase 2: Room Allocation Explanation'));
  assert.ok(html.includes('EN001'));
});

test('Tab 4 renders Fairness Benchmarks table and mandatory Scope & Claims Policy Banner', () => {
  const html = renderToStaticMarkup(<FairRoomDashboard initialTab="tab4-benchmarks" />);
  assert.ok(
    html.includes(
      'Phase 2 mechanisms (Serial Dictatorship &amp; Top Trading Cycles) are strategy-proof under strict preferences, treating each pair as a single composite agent.'
    ),
    'Should display the mandatory Claims Policy banner'
  );
  assert.ok(
    html.includes(
      'Computed strictly on preferences students actually listed; padded completions excluded'
    )
  );
  assert.ok(html.includes('RANDOM_BASELINE'));
  assert.ok(html.includes('FCFS_GREEDY_BASELINE'));
  assert.ok(html.includes('FairRoom Engine'));
});

test('Tab 5 renders Interactive Manipulation Sandbox with Truthful vs. Manipulated Outcome Card', () => {
  const html = renderToStaticMarkup(<FairRoomDashboard initialTab="tab5-sandbox" />);
  assert.ok(html.includes('Interactive Manipulation Sandbox (Viva Live Test)'));
  assert.ok(html.includes('Run Manipulation Test'));
  assert.ok(html.includes('Truthful vs. Manipulated Outcome Card'));
  assert.ok(html.includes('1. Original Truthful Outcome'));
  assert.ok(html.includes('2. Manipulated Outcome (Graded by True Ruler)'));
});

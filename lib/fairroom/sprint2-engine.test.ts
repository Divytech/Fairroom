import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyMatching,
  runBruteForceOracle,
  solveIrvingRoommates,
  EXEMPLAR_A_UNSOLVABLE_4,
  EXEMPLAR_B_IRVING_1985_6,
  EXEMPLAR_C_TAIL_BEFORE_CYCLE_8,
  PreferenceMatrix,
} from './sprint2-engine';

function createSeededRng(seed32: number): () => number {
  let a = seed32 >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateRandomInstance(n: number, rng: () => number): PreferenceMatrix {
  const ids = Array.from({ length: n }, (_, i) => `S${i + 1}`);
  const matrix: PreferenceMatrix = {};
  for (const u of ids) {
    const others = ids.filter((v) => v !== u);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = others[i];
      others[i] = others[j];
      others[j] = tmp;
    }
    matrix[u] = others;
  }
  return matrix;
}

test('1. shouldRejectClassic4StudentUnsolvableInstance: Irving returns unsolvable and BruteForceOracle reports minBP == 1 across all 3 matchings', () => {
  const irvingResult = solveIrvingRoommates(EXEMPLAR_A_UNSOLVABLE_4);
  const oracleResult = runBruteForceOracle(EXEMPLAR_A_UNSOLVABLE_4);

  assert.equal(irvingResult.isStable, false);
  assert.equal(irvingResult.matching, null);

  assert.equal(oracleResult.totalMatchingsEvaluated, 3);
  assert.equal(oracleResult.hasStableMatching, false);
  assert.equal(oracleResult.allStableMatchings.length, 0);
  assert.equal(oracleResult.minimumPossibleBlockingPairs, 1);
});

test('2. shouldSolveIrving1985Paper6StudentExample: Irving finds a matching with 0 blocking pairs verified by BlockingPairVerifier', () => {
  const irvingResult = solveIrvingRoommates(EXEMPLAR_B_IRVING_1985_6);
  const oracleResult = runBruteForceOracle(EXEMPLAR_B_IRVING_1985_6);

  assert.equal(irvingResult.isStable, true);
  assert.equal(irvingResult.status, 'SOLVED');
  assert.ok(irvingResult.matching);

  const verification = verifyMatching(EXEMPLAR_B_IRVING_1985_6, irvingResult.matching);
  assert.equal(verification.isStable, true);
  assert.equal(verification.blockingPairCount, 0);

  assert.equal(oracleResult.hasStableMatching, true);
  assert.equal(oracleResult.totalMatchingsEvaluated, 15);
  assert.equal(irvingResult.rotationsEliminated.length, 1);
});

test('3. shouldMatchBruteForceOracleAcross1000RandomInstances: Differential fuzz test across 1,000 seeded random instances for N = 4, 6, 8', () => {
  const rng = createSeededRng(20261105);
  const sizes = [4, 6, 8];

  for (let trial = 0; trial < 1000; trial++) {
    const n = sizes[trial % sizes.length];
    const instance = generateRandomInstance(n, rng);

    const irvingResult = solveIrvingRoommates(instance);
    const oracleResult = runBruteForceOracle(instance);

    assert.equal(
      irvingResult.isStable,
      oracleResult.hasStableMatching,
      `Mismatch at trial ${trial} (N=${n}): Irving=${irvingResult.isStable}, Oracle=${oracleResult.hasStableMatching}`
    );

    if (irvingResult.isStable) {
      assert.ok(irvingResult.matching);
      const verification = verifyMatching(instance, irvingResult.matching);
      assert.equal(verification.blockingPairCount, 0);
      assert.equal(verification.isStable, true);
    }
  }
});

test('4. shouldHandleTailBeforeCycleInPhase2Rotation: Crafts an N=8 instance where the rotation walk has a prefix tail before the cycle, proving the Manlove cycle-extraction fix works', () => {
  const irvingResult = solveIrvingRoommates(EXEMPLAR_C_TAIL_BEFORE_CYCLE_8);
  const oracleResult = runBruteForceOracle(EXEMPLAR_C_TAIL_BEFORE_CYCLE_8);

  assert.equal(irvingResult.isStable, true);
  assert.equal(oracleResult.hasStableMatching, true);
  assert.ok(irvingResult.matching);
  assert.ok(irvingResult.rotationsEliminated.length >= 1);

  // Confirm that the rotation walk recorded a non-empty prefix tail before entering the cycle
  const hasNonEmptyTail = irvingResult.rotationsEliminated.some(
    (rot) => rot.walkPrefixTail.length > 0
  );
  assert.equal(hasNonEmptyTail, true);

  const verification = verifyMatching(EXEMPLAR_C_TAIL_BEFORE_CYCLE_8, irvingResult.matching);
  assert.equal(verification.isStable, true);
  assert.equal(verification.blockingPairCount, 0);
});

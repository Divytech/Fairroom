import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PreferenceMatrix,
  solveIrvingRoommates,
  runBruteForceOracle,
  verifyMatching,
} from './sprint2-engine';
import {
  solveCpSatFallback,
  solveSimulatedAnnealingFallback,
  orchestratePhase1Block,
} from './sprint3-engine';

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
  const ids = Array.from({ length: n }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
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

/**
 * Generates an N-student instance guaranteed to be unsolvable by embedding the 4-student unsolvable cycle
 * on the top 4 students (S01..S04), who all rank {S01..S04} above S05..SN.
 */
function generateGuaranteedUnsolvableInstance(n: number, seed: number): PreferenceMatrix {
  const rng = createSeededRng(seed);
  const ids = Array.from({ length: n }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
  const matrix: PreferenceMatrix = {};

  const top4 = ['S01', 'S02', 'S03', 'S04'];
  const rest = ids.slice(4);

  matrix['S01'] = ['S02', 'S03', 'S04', ...rest];
  matrix['S02'] = ['S03', 'S01', 'S04', ...rest];
  matrix['S03'] = ['S01', 'S02', 'S04', ...rest];
  matrix['S04'] = ['S01', 'S02', 'S03', ...rest];

  for (let i = 4; i < n; i++) {
    const u = ids[i];
    const others = ids.filter((v) => v !== u);
    for (let k = others.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      const tmp = others[k];
      others[k] = others[j];
      others[j] = tmp;
    }
    matrix[u] = others;
  }
  return matrix;
}

test('1. cpSatShouldMatchBruteForceMinimumBlockingPairs: Across 50 unsolvable instances of size N = 4, 6, 8, CpSatRoommatesFallbackSolver finds blockingPairCount strictly equal to BruteForceRoommatesOracle.minimumPossibleBlockingPairs()', () => {
  const rng = createSeededRng(987654321);
  const sizes = [4, 6, 8];
  let unsolvableFound = 0;
  let attempts = 0;

  while (unsolvableFound < 50 && attempts < 5000) {
    attempts++;
    const n = sizes[unsolvableFound % sizes.length];
    const instance =
      attempts % 3 === 0
        ? generateGuaranteedUnsolvableInstance(n, attempts)
        : generateRandomInstance(n, rng);

    const irving = solveIrvingRoommates(instance);
    if (irving.isStable) continue; // Only test unsolvable instances

    unsolvableFound++;
    const oracle = runBruteForceOracle(instance);
    assert.equal(oracle.hasStableMatching, false);

    const cpSat = solveCpSatFallback(instance, 5.0);
    const verified = verifyMatching(instance, cpSat.matching);

    assert.equal(cpSat.blockingPairs, verified.blockingPairCount);
    assert.equal(
      cpSat.blockingPairs,
      oracle.minimumPossibleBlockingPairs,
      `Unsolvable instance #${unsolvableFound} (N=${n}): CP-SAT got ${cpSat.blockingPairs} BP, Oracle minBP=${oracle.minimumPossibleBlockingPairs}`
    );
  }

  assert.equal(unsolvableFound, 50);
});

test('2. simulatedAnnealingShouldBeDeterministicAndMonotonic: Running twice with same seed produces exact same matching, and final energy <= initial greedy energy on 100% of runs', () => {
  for (let trial = 1; trial <= 10; trial++) {
    const n = trial % 2 === 0 ? 12 : 8;
    const instance = generateGuaranteedUnsolvableInstance(n, 1000 + trial);
    const seed = 424242 + trial;

    const run1 = solveSimulatedAnnealingFallback(instance, seed, 10000);
    const run2 = solveSimulatedAnnealingFallback(instance, seed, 10000);

    // Byte-identical deterministic output
    assert.deepEqual(run1.matching, run2.matching);
    assert.equal(run1.blockingPairs, run2.blockingPairs);
    assert.equal(run1.finalEnergy, run2.finalEnergy);

    // Monotonic improvement over initial greedy state
    assert.ok(run1.initialEnergy !== undefined);
    assert.equal(
      run1.finalEnergy <= run1.initialEnergy!,
      true,
      `Trial ${trial}: finalEnergy (${run1.finalEnergy}) must be <= initialEnergy (${run1.initialEnergy})`
    );
  }
});

test('3. compareCpSatAndSimulatedAnnealingOnMediumBlock: Generates an unsolvable block of N = 24 students, runs both CP-SAT and Simulated Annealing via Phase1PairingOrchestrator, and verifies both matchings', () => {
  const unsolvable24 = generateGuaranteedUnsolvableInstance(24, 20261105);

  const { irvingResult, comparisonReport } = orchestratePhase1Block(
    'Block-A',
    unsolvable24,
    20261105
  );

  assert.equal(irvingResult.isStable, false);
  assert.ok(comparisonReport);
  assert.ok(comparisonReport.cpSatResult);
  assert.ok(comparisonReport.simulatedAnnealingResult);

  // Verify both return valid perfect matchings of all 24 students
  const cpSatMatching = comparisonReport.cpSatResult!.matching;
  const saMatching = comparisonReport.simulatedAnnealingResult.matching;

  assert.equal(Object.keys(cpSatMatching.partnerMap).length, 24);
  assert.equal(Object.keys(saMatching.partnerMap).length, 24);

  const cpSatVerification = verifyMatching(unsolvable24, cpSatMatching);
  const saVerification = verifyMatching(unsolvable24, saMatching);

  assert.equal(cpSatVerification.blockingPairCount, comparisonReport.cpSatResult!.blockingPairs);
  assert.equal(
    saVerification.blockingPairCount,
    comparisonReport.simulatedAnnealingResult.blockingPairs
  );
  assert.equal(
    comparisonReport.selectedBlockingPairs,
    Math.min(cpSatVerification.blockingPairCount, saVerification.blockingPairCount)
  );
});

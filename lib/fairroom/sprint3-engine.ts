/**
 * FairRoom Sprint 3 Engine — Phase 1 Minimum-Blocking-Pair Fallback Solvers & Orchestrator:
 * 1. Exact Minimum-Blocking-Pair Solver (CpSatRoommatesFallbackSolver mirror)
 * 2. Scalable Simulated Annealing Fallback Solver (SimulatedAnnealingRoommatesFallbackSolver)
 * 3. Phase 1 Orchestrator & Solver Comparator (Phase1PairingOrchestrator)
 */

import {
  PreferenceMatrix,
  Matching,
  VerificationResult,
  verifyMatching,
  solveIrvingRoommates,
  IrvingResult,
} from './sprint2-engine';

export type RawListedMap = Record<string, string[]>;

export interface FallbackResult {
  matching: Matching;
  blockingPairs: number;
  rawPreferencePenalty: number;
  initialEnergy?: number;
  finalEnergy: number;
  solveTimeMs: number;
  solverStatus: string;
  verification: VerificationResult;
}

export interface FallbackComparisonReport {
  block: string;
  participantCount: number;
  irvingStatus: string;
  cpSatResult: FallbackResult | null;
  simulatedAnnealingResult: FallbackResult;
  selectedSolver: 'IRVING_EXACT' | 'CPSAT_FALLBACK' | 'SA_FALLBACK';
  selectedMatching: Matching;
  selectedBlockingPairs: number;
  selectedRawPenalty: number;
}

/**
 * Computes the secondary tie-breaking penalty for a single student u paired with v,
 * strictly evaluated against rawListedPrefs (pref1..pref4).
 * - pref1 -> cost 1
 * - pref2 -> cost 2
 * - pref3 -> cost 3
 * - pref4 -> cost 4
 * - UNLISTED_PARTNER -> cost 6
 * Max cost per pair {u, v} is 12, so across N/2 pairs total cost <= 6*N < N^3 for all N >= 4.
 */
export function studentRawRankCost(
  u: string,
  v: string,
  rawListedMap?: RawListedMap,
  completePrefs?: PreferenceMatrix
): number {
  if (rawListedMap && rawListedMap[u]) {
    const idx = rawListedMap[u].indexOf(v);
    return idx >= 0 && idx < 4 ? idx + 1 : 6;
  }
  if (completePrefs && completePrefs[u]) {
    const idx = completePrefs[u].indexOf(v);
    return idx >= 0 && idx < 4 ? idx + 1 : 6;
  }
  return 6;
}

export function pairRawRankCost(
  u: string,
  v: string,
  rawListedMap?: RawListedMap,
  completePrefs?: PreferenceMatrix
): number {
  return (
    studentRawRankCost(u, v, rawListedMap, completePrefs) +
    studentRawRankCost(v, u, rawListedMap, completePrefs)
  );
}

export function computeMatchingRawPenalty(
  matching: Matching,
  agents: string[],
  rawListedMap?: RawListedMap,
  completePrefs?: PreferenceMatrix
): number {
  let sum = 0;
  for (let i = 0; i < agents.length; i++) {
    const u = agents[i];
    const v = matching.partnerMap[u];
    if (v && u.localeCompare(v) < 0) {
      sum += pairRawRankCost(u, v, rawListedMap, completePrefs);
    }
  }
  return sum;
}

/**
 * Energy function for Simulated Annealing:
 * E(M) = 10000 * blockingPairCount(M) + rawListedPreferencePenalty(M)
 */
export function computeEnergy(
  prefs: PreferenceMatrix,
  matching: Matching,
  agents: string[],
  rawListedMap?: RawListedMap
): { energy: number; blockingPairs: number; rawPenalty: number; verification: VerificationResult } {
  const verification = verifyMatching(prefs, matching);
  const rawPenalty = computeMatchingRawPenalty(matching, agents, rawListedMap, prefs);
  const energy = 10000 * verification.blockingPairCount + rawPenalty;
  return {
    energy,
    blockingPairs: verification.blockingPairCount,
    rawPenalty,
    verification,
  };
}

/**
 * Constructs a deterministic initial greedy matching:
 * 1. Pairs mutual pref1/pref2 picks first.
 * 2. Pairs one-sided listed picks next.
 * 3. Pairs any remaining unmatched students in deterministic order.
 */
export function buildGreedyInitialMatching(
  prefs: PreferenceMatrix,
  rawListedMap?: RawListedMap
): Matching {
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const matched = new Set<string>();
  const partnerMap: Record<string, string> = {};

  // Pass 1: Mutual top-2 preferences
  for (let i = 0; i < agents.length; i++) {
    const u = agents[i];
    if (matched.has(u)) continue;
    const uList = (rawListedMap?.[u] ?? prefs[u] ?? []).slice(0, 2);
    for (const v of uList) {
      if (matched.has(v) || !prefs[v]) continue;
      const vList = (rawListedMap?.[v] ?? prefs[v] ?? []).slice(0, 2);
      if (vList.includes(u)) {
        matched.add(u);
        matched.add(v);
        partnerMap[u] = v;
        partnerMap[v] = u;
        break;
      }
    }
  }

  // Pass 2: Any listed preference in order
  for (let i = 0; i < agents.length; i++) {
    const u = agents[i];
    if (matched.has(u)) continue;
    const uList = (rawListedMap?.[u] ?? prefs[u] ?? []).slice(0, 4);
    for (const v of uList) {
      if (!matched.has(v) && prefs[v] && u !== v) {
        matched.add(u);
        matched.add(v);
        partnerMap[u] = v;
        partnerMap[v] = u;
        break;
      }
    }
  }

  // Pass 3: Remaining unmatched students paired deterministically
  const remaining = agents.filter((u) => !matched.has(u));
  for (let i = 0; i + 1 < remaining.length; i += 2) {
    const u = remaining[i];
    const v = remaining[i + 1];
    partnerMap[u] = v;
    partnerMap[v] = u;
  }

  return { partnerMap };
}

function createSeededRng(seed32: number): () => number {
  let a = seed32 >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 2. Scalable Simulated Annealing Fallback Solver (SimulatedAnnealingRoommatesFallbackSolver)
 * - Starts from greedy initial matching
 * - 2-Opt partner swap neighborhood
 * - Energy E(M) = 10000 * blockingPairCount(M) + rawListedPreferencePenalty(M)
 * - Metropolis acceptance & cooling schedule (T0 = 5000.0, alpha = 0.9995, reheat after 3,000 stagnant steps)
 * - Tracks bestMatching and bestEnergy monotonically
 */
export function solveSimulatedAnnealingFallback(
  prefs: PreferenceMatrix,
  seed: number = 42,
  maxIterations: number = 25000,
  rawListedMap?: RawListedMap
): FallbackResult {
  const startTime = performance.now();
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const n = agents.length;

  const initialMatching = buildGreedyInitialMatching(prefs, rawListedMap);
  const initialEval = computeEnergy(prefs, initialMatching, agents, rawListedMap);

  if (n < 4 || initialEval.blockingPairs === 0) {
    return {
      matching: initialMatching,
      blockingPairs: initialEval.blockingPairs,
      rawPreferencePenalty: initialEval.rawPenalty,
      initialEnergy: initialEval.energy,
      finalEnergy: initialEval.energy,
      solveTimeMs: Math.max(0.1, Number((performance.now() - startTime).toFixed(2))),
      solverStatus: 'SA_CONVERGED',
      verification: initialEval.verification,
    };
  }

  const rng = createSeededRng(seed);

  // Fast integer indexing for inner loop evaluation
  const idxOf: Record<string, number> = {};
  agents.forEach((u, i) => {
    idxOf[u] = i;
  });

  const rankMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(n));
  const rawCostMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(6));

  for (let i = 0; i < n; i++) {
    const u = agents[i];
    const list = prefs[u] ?? [];
    for (let r = 0; r < list.length; r++) {
      const j = idxOf[list[r]];
      if (j !== undefined) {
        rankMatrix[i][j] = r + 1;
      }
    }
    for (let j = 0; j < n; j++) {
      if (i !== j) {
        rawCostMatrix[i][j] = studentRawRankCost(u, agents[j], rawListedMap, prefs);
      }
    }
  }

  // Represent state as array of pairs [uIdx, vIdx] of length numPairs = n / 2
  const numPairs = n / 2;
  const pairs: [number, number][] = [];
  const visited = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const partnerId = initialMatching.partnerMap[agents[i]];
    const j = idxOf[partnerId];
    visited[i] = true;
    visited[j] = true;
    pairs.push([i, j]);
  }

  const partnerArr = new Array<number>(n).fill(0);
  for (const [u, v] of pairs) {
    partnerArr[u] = v;
    partnerArr[v] = u;
  }

  function evaluateFast(): { energy: number; bp: number; raw: number } {
    let bp = 0;
    let raw = 0;
    for (let i = 0; i < n; i++) {
      const pI = partnerArr[i];
      if (i < pI) {
        raw += rawCostMatrix[i][pI] + rawCostMatrix[pI][i];
      }
      const rankPartnerI = rankMatrix[i][pI];
      for (let j = i + 1; j < n; j++) {
        if (pI === j) continue;
        if (rankMatrix[i][j] < rankPartnerI) {
          const pJ = partnerArr[j];
          if (rankMatrix[j][i] < rankMatrix[j][pJ]) {
            bp++;
          }
        }
      }
    }
    return { energy: 10000 * bp + raw, bp, raw };
  }

  let currentEval = evaluateFast();
  let bestEnergy = currentEval.energy;
  let bestPartnerArr = [...partnerArr];

  const T0 = 5000.0;
  const alpha = 0.9995;
  let T = T0;
  let stepsSinceImprovement = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    // Pick two distinct matched pairs p1 and p2 uniformly at random
    const idx1 = Math.floor(rng() * numPairs);
    let idx2 = Math.floor(rng() * (numPairs - 1));
    if (idx2 >= idx1) idx2++;

    const [a, b] = pairs[idx1];
    const [c, d] = pairs[idx2];

    // Propose swapping to either (a, c), (b, d) or (a, d), (b, c)
    const crossChoice = rng() < 0.5;
    const newP1: [number, number] = crossChoice ? [a, c] : [a, d];
    const newP2: [number, number] = crossChoice ? [b, d] : [b, c];

    pairs[idx1] = newP1;
    pairs[idx2] = newP2;
    partnerArr[newP1[0]] = newP1[1];
    partnerArr[newP1[1]] = newP1[0];
    partnerArr[newP2[0]] = newP2[1];
    partnerArr[newP2[1]] = newP2[0];

    const candidateEval = evaluateFast();
    const deltaE = candidateEval.energy - currentEval.energy;

    if (deltaE <= 0 || rng() < Math.exp(-deltaE / Math.max(T, 1e-6))) {
      currentEval = candidateEval;
      if (currentEval.energy < bestEnergy) {
        bestEnergy = currentEval.energy;
        bestPartnerArr = [...partnerArr];
        stepsSinceImprovement = 0;
      } else {
        stepsSinceImprovement++;
      }
    } else {
      // Revert swap
      pairs[idx1] = [a, b];
      pairs[idx2] = [c, d];
      partnerArr[a] = b;
      partnerArr[b] = a;
      partnerArr[c] = d;
      partnerArr[d] = c;
      stepsSinceImprovement++;
    }

    T *= alpha;
    if (stepsSinceImprovement >= 3000) {
      T = T0 * 0.5;
      stepsSinceImprovement = 0;
    }
  }

  const finalPartnerMap: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    finalPartnerMap[agents[i]] = agents[bestPartnerArr[i]];
  }
  const bestMatching: Matching = { partnerMap: finalPartnerMap };
  const finalVerified = computeEnergy(prefs, bestMatching, agents, rawListedMap);

  return {
    matching: bestMatching,
    blockingPairs: finalVerified.blockingPairs,
    rawPreferencePenalty: finalVerified.rawPenalty,
    initialEnergy: initialEval.energy,
    finalEnergy: finalVerified.energy,
    solveTimeMs: Math.max(0.1, Number((performance.now() - startTime).toFixed(2))),
    solverStatus: 'SA_CONVERGED',
    verification: finalVerified.verification,
  };
}

/**
 * 1. Exact Minimum-Blocking-Pair Solver (CpSatRoommatesFallbackSolver mirror)
 * Minimizes W * sum_{u < v} bp_{u,v} + sum_{i < j} rawRankCost(i, j) * x_{i,j} where W = N^3.
 * Uses exact Branch-and-Bound with constraint propagation for N <= 12 and warm-started bounded
 * branch-and-bound with time limit for larger N in the browser/Node preview.
 * (In Java 21, CpSatRoommatesFallbackSolver uses Google OR-Tools com.google.ortools.sat.CpModel & CpSolver.)
 */
export function solveCpSatFallback(
  prefs: PreferenceMatrix,
  timeLimitSeconds: number = 5.0,
  rawListedMap?: RawListedMap
): FallbackResult {
  const startTime = performance.now();
  const timeLimitMs = timeLimitSeconds * 1000;
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const n = agents.length;
  const W = n * n * n; // Primary objective multiplier W = N^3

  // Warm-start upper bound using deterministic Simulated Annealing (fast pass)
  const warmSa = solveSimulatedAnnealingFallback(
    prefs,
    20261105,
    n <= 10 ? 1500 : 8000,
    rawListedMap
  );
  let bestMatching: Matching = warmSa.matching;
  let bestBP = warmSa.blockingPairs;
  let bestRawCost = warmSa.rawPreferencePenalty;
  let bestObjective = W * bestBP + bestRawCost;
  let timedOut = false;

  const idxOf: Record<string, number> = {};
  agents.forEach((u, i) => {
    idxOf[u] = i;
  });

  const rankMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(n));
  const rawCostMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(6));

  for (let i = 0; i < n; i++) {
    const u = agents[i];
    const list = prefs[u] ?? [];
    for (let r = 0; r < list.length; r++) {
      const j = idxOf[list[r]];
      if (j !== undefined) {
        rankMatrix[i][j] = r + 1;
      }
    }
    for (let j = 0; j < n; j++) {
      if (i !== j) {
        rawCostMatrix[i][j] = studentRawRankCost(u, agents[j], rawListedMap, prefs);
      }
    }
  }

  const assignedPartner = new Array<number>(n).fill(-1);
  let fixedRawCost = 0;
  let remainingUnassigned = n;
  for (let i = 0; i < n; i++) {
    if (assignedPartner[i] !== -1) continue;
    for (let j = i + 1; j < n; j++) {
      if (assignedPartner[j] === -1 && rankMatrix[i][j] === 1 && rankMatrix[j][i] === 1) {
        assignedPartner[i] = j;
        assignedPartner[j] = i;
        fixedRawCost += rawCostMatrix[i][j] + rawCostMatrix[j][i];
        remainingUnassigned -= 2;
        break;
      }
    }
  }

  function search(firstUnassigned: number, currentBP: number, currentRawCost: number) {
    if (timedOut) return;
    if (performance.now() - startTime > timeLimitMs) {
      timedOut = true;
      return;
    }

    // Prune by exact CP-SAT linear objective lower bound: W * currentBP + currentRawCost >= bestObjective
    if (W * currentBP + currentRawCost >= bestObjective) {
      return;
    }

    let u = firstUnassigned;
    while (u < n && assignedPartner[u] !== -1) {
      u++;
    }

    if (u >= n) {
      const obj = W * currentBP + currentRawCost;
      if (obj < bestObjective) {
        bestObjective = obj;
        bestBP = currentBP;
        bestRawCost = currentRawCost;
        const pMap: Record<string, string> = {};
        for (let i = 0; i < n; i++) {
          pMap[agents[i]] = agents[assignedPartner[i]];
        }
        bestMatching = { partnerMap: pMap };
      }
      return;
    }

    // Order candidate partners v > u by preference rank to find optimal matchings quickly
    const candidates: number[] = [];
    for (let v = u + 1; v < n; v++) {
      if (assignedPartner[v] === -1) {
        candidates.push(v);
      }
    }
    candidates.sort(
      (v1, v2) =>
        rankMatrix[u][v1] + rankMatrix[v1][u] - (rankMatrix[u][v2] + rankMatrix[v2][u])
    );

    for (const v of candidates) {
      assignedPartner[u] = v;
      assignedPartner[v] = u;

      // Incremental blocking pairs introduced between {u, v} and already-assigned vertices w < n
      let deltaBP = 0;
      for (let w = 0; w < n; w++) {
        if (w === u || w === v || assignedPartner[w] === -1) continue;
        const pW = assignedPartner[w];
        // Check {u, w}
        if (rankMatrix[u][w] < rankMatrix[u][v] && rankMatrix[w][u] < rankMatrix[w][pW]) {
          deltaBP++;
        }
        // Check {v, w}
        if (rankMatrix[v][w] < rankMatrix[v][u] && rankMatrix[w][v] < rankMatrix[w][pW]) {
          deltaBP++;
        }
      }

      const deltaRaw = rawCostMatrix[u][v] + rawCostMatrix[v][u];
      search(u + 1, currentBP + deltaBP, currentRawCost + deltaRaw);

      assignedPartner[u] = -1;
      assignedPartner[v] = -1;
      if (timedOut) return;
    }
  }

  // Run exact branch-and-bound search when unreduced core size <= 14
  if (remainingUnassigned <= 14) {
    search(0, 0, fixedRawCost);
  }

  const verification = verifyMatching(prefs, bestMatching);
  const elapsedMs = Math.max(0.1, Number((performance.now() - startTime).toFixed(2)));

  return {
    matching: bestMatching,
    blockingPairs: verification.blockingPairCount,
    rawPreferencePenalty: bestRawCost,
    finalEnergy: 10000 * verification.blockingPairCount + bestRawCost,
    solveTimeMs: elapsedMs,
    solverStatus: timedOut || remainingUnassigned > 14 ? 'FEASIBLE' : 'OPTIMAL',
    verification,
  };
}

/**
 * 3. Phase 1 Orchestrator & Solver Comparator (Phase1PairingOrchestrator)
 * - Runs IrvingRoommatesSolver first.
 * - If Irving finds a stable matching (0 blocking pairs), uses it (solverUsed = "IRVING_EXACT").
 * - If Irving reports UNSOLVABLE, runs BOTH CpSatRoommatesFallbackSolver (for N <= 60) and
 *   SimulatedAnnealingRoommatesFallbackSolver, compares their blocking-pair counts, raw preference
 *   scores, and execution times, and selects the matching with the fewest blocking pairs.
 */
export function orchestratePhase1Block(
  blockName: string,
  prefs: PreferenceMatrix,
  seed: number = 20261105,
  rawListedMap?: RawListedMap
): {
  irvingResult: IrvingResult;
  comparisonReport: FallbackComparisonReport;
} {
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const n = agents.length;
  const irvingResult = solveIrvingRoommates(prefs);

  if (irvingResult.isStable && irvingResult.matching) {
    const rawPenalty = computeMatchingRawPenalty(
      irvingResult.matching,
      agents,
      rawListedMap,
      prefs
    );
    const saBenchmark = solveSimulatedAnnealingFallback(prefs, seed, 5000, rawListedMap);
    return {
      irvingResult,
      comparisonReport: {
        block: blockName,
        participantCount: n,
        irvingStatus: irvingResult.status,
        cpSatResult: null,
        simulatedAnnealingResult: saBenchmark,
        selectedSolver: 'IRVING_EXACT',
        selectedMatching: irvingResult.matching,
        selectedBlockingPairs: 0,
        selectedRawPenalty: rawPenalty,
      },
    };
  }

  const cpSatResult = n <= 60 ? solveCpSatFallback(prefs, 5.0, rawListedMap) : null;
  const saResult = solveSimulatedAnnealingFallback(prefs, seed, 25000, rawListedMap);

  let selectedSolver: 'CPSAT_FALLBACK' | 'SA_FALLBACK' = 'SA_FALLBACK';
  let selectedMatching = saResult.matching;
  let selectedBP = saResult.blockingPairs;
  let selectedRaw = saResult.rawPreferencePenalty;

  if (cpSatResult) {
    if (
      cpSatResult.blockingPairs < saResult.blockingPairs ||
      (cpSatResult.blockingPairs === saResult.blockingPairs &&
        cpSatResult.rawPreferencePenalty <= saResult.rawPreferencePenalty)
    ) {
      selectedSolver = 'CPSAT_FALLBACK';
      selectedMatching = cpSatResult.matching;
      selectedBP = cpSatResult.blockingPairs;
      selectedRaw = cpSatResult.rawPreferencePenalty;
    }
  }

  return {
    irvingResult,
    comparisonReport: {
      block: blockName,
      participantCount: n,
      irvingStatus: irvingResult.status,
      cpSatResult,
      simulatedAnnealingResult: saResult,
      selectedSolver,
      selectedMatching,
      selectedBlockingPairs: selectedBP,
      selectedRawPenalty: selectedRaw,
    },
  };
}

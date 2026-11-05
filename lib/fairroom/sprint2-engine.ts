/**
 * FairRoom Sprint 2 Engine — Phase 1 Core:
 * 1. Independent Blocking-Pair Verifier (BlockingPairVerifier)
 * 2. Brute-Force Perfect-Matching Oracle (BruteForceRoommatesOracle)
 * 3. Irving's (1985) Stable Roommates Algorithm (IrvingRoommatesSolver) with Manlove's tail-before-cycle fix
 */

export type PreferenceMatrix = Record<string, string[]>;

export interface Matching {
  partnerMap: Record<string, string>;
}

export function partnerOf(matching: Matching, u: string): string | undefined {
  return matching.partnerMap[u];
}

export interface BlockingPair {
  studentU: string;
  studentV: string;
  currentPartnerOfU: string;
  currentPartnerOfV: string;
  uRankOfV: number;
  uRankOfPartner: number;
  vRankOfU: number;
  vRankOfPartner: number;
}

export interface VerificationResult {
  isStable: boolean;
  blockingPairCount: number;
  blockingPairs: BlockingPair[];
}

/**
 * 1. Independent Blocking-Pair Verifier (BlockingPairVerifier)
 * Shares ZERO code with IrvingRoommatesSolver.
 * An unordered pair {u, v} with u != v and M(u) != v is a blocking pair iff:
 * - u strictly prefers v over M(u) in completePaddedPrefs, AND
 * - v strictly prefers u over M(v) in completePaddedPrefs.
 */
export function verifyMatching(
  prefs: PreferenceMatrix,
  matching: Matching
): VerificationResult {
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const blockingPairs: BlockingPair[] = [];

  // Build O(1) rank lookup strictly inside the verifier
  const rankLookup: Record<string, Record<string, number>> = {};
  for (const u of agents) {
    rankLookup[u] = {};
    const list = prefs[u] ?? [];
    for (let idx = 0; idx < list.length; idx++) {
      rankLookup[u][list[idx]] = idx + 1; // 1-based rank
    }
  }

  for (let i = 0; i < agents.length; i++) {
    const u = agents[i];
    const partnerU = matching.partnerMap[u];
    if (!partnerU) continue;
    const uRankPartner = rankLookup[u][partnerU] ?? Number.MAX_SAFE_INTEGER;

    for (let j = i + 1; j < agents.length; j++) {
      const v = agents[j];
      if (partnerU === v) continue;
      const partnerV = matching.partnerMap[v];
      if (!partnerV) continue;

      const vRankPartner = rankLookup[v][partnerV] ?? Number.MAX_SAFE_INTEGER;
      const uRankV = rankLookup[u][v] ?? Number.MAX_SAFE_INTEGER;
      const vRankU = rankLookup[v][u] ?? Number.MAX_SAFE_INTEGER;

      if (uRankV < uRankPartner && vRankU < vRankPartner) {
        blockingPairs.push({
          studentU: u,
          studentV: v,
          currentPartnerOfU: partnerU,
          currentPartnerOfV: partnerV,
          uRankOfV: uRankV,
          uRankOfPartner: uRankPartner,
          vRankOfU: vRankU,
          vRankOfPartner: vRankPartner,
        });
      }
    }
  }

  return {
    isStable: blockingPairs.length === 0,
    blockingPairCount: blockingPairs.length,
    blockingPairs,
  };
}

export interface OracleResult {
  hasStableMatching: boolean;
  allStableMatchings: Matching[];
  minimumPossibleBlockingPairs: number;
  bestFallbackMatching: Matching;
  bestFallbackTotalRank: number;
  totalMatchingsEvaluated: number;
}

/**
 * 2. Brute-Force Perfect-Matching Oracle (BruteForceRoommatesOracle)
 * For even N <= 8, recursively generates all (N-1)!! perfect matchings (3 for N=4, 15 for N=6, 105 for N=8)
 * and evaluates each with BlockingPairVerifier.
 */
export function runBruteForceOracle(prefs: PreferenceMatrix): OracleResult {
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const n = agents.length;
  if (n === 0 || n % 2 !== 0) {
    throw new Error(`BruteForceRoommatesOracle requires positive even N, got N=${n}`);
  }
  if (n > 8) {
    throw new Error(`BruteForceRoommatesOracle is restricted to N <= 8, got N=${n}`);
  }

  const allStableMatchings: Matching[] = [];
  let minBP = Number.MAX_SAFE_INTEGER;
  let bestFallback: Matching | null = null;
  let bestTotalRank = Number.MAX_SAFE_INTEGER;
  let totalEvaluated = 0;

  const used = new Array<boolean>(n).fill(false);
  const currentPartner: Record<string, string> = {};

  function computeTotalAssignedRank(m: Matching): number {
    let sum = 0;
    for (const u of agents) {
      const p = m.partnerMap[u];
      const idx = prefs[u].indexOf(p);
      sum += idx >= 0 ? idx + 1 : n;
    }
    return sum;
  }

  function backtrack(firstUnusedIdx: number) {
    let idx = firstUnusedIdx;
    while (idx < n && used[idx]) {
      idx++;
    }
    if (idx >= n) {
      totalEvaluated++;
      const matching: Matching = { partnerMap: { ...currentPartner } };
      const verification = verifyMatching(prefs, matching);
      const bpCount = verification.blockingPairCount;
      const totalRank = computeTotalAssignedRank(matching);

      if (bpCount === 0) {
        allStableMatchings.push(matching);
      }
      if (bpCount < minBP || (bpCount === minBP && totalRank < bestTotalRank)) {
        minBP = bpCount;
        bestFallback = matching;
        bestTotalRank = totalRank;
      }
      return;
    }

    const u = agents[idx];
    used[idx] = true;
    for (let j = idx + 1; j < n; j++) {
      if (!used[j]) {
        const v = agents[j];
        used[j] = true;
        currentPartner[u] = v;
        currentPartner[v] = u;
        backtrack(idx + 1);
        delete currentPartner[u];
        delete currentPartner[v];
        used[j] = false;
      }
    }
    used[idx] = false;
  }

  backtrack(0);

  return {
    hasStableMatching: allStableMatchings.length > 0,
    allStableMatchings,
    minimumPossibleBlockingPairs: minBP === Number.MAX_SAFE_INTEGER ? 0 : minBP,
    bestFallbackMatching: bestFallback ?? { partnerMap: {} },
    bestFallbackTotalRank: bestTotalRank === Number.MAX_SAFE_INTEGER ? 0 : bestTotalRank,
    totalMatchingsEvaluated: totalEvaluated,
  };
}

export type IrvingSolverStatus = 'SOLVED' | 'UNSOLVABLE_PHASE_1' | 'UNSOLVABLE_PHASE_2';

export interface RotationPair {
  p: string;
  q: string;
}

export interface RotationRecord {
  walkPrefixTail: string[];
  cyclePairs: RotationPair[];
  description: string;
}

export interface IrvingResult {
  status: IrvingSolverStatus;
  isStable: boolean;
  matching: Matching | null;
  verification: VerificationResult | null;
  phase1ReducedLists: Record<string, string[]>;
  finalReducedLists: Record<string, string[]>;
  rotationsEliminated: RotationRecord[];
  traceLog: string[];
}

/**
 * 3. Irving's (1985) Stable Roommates Algorithm (IrvingRoommatesSolver)
 * Two-phase O(N^2) solver with Manlove's bug-proof rotation extraction (handling tail before cycle).
 */
export function solveIrvingRoommates(prefs: PreferenceMatrix): IrvingResult {
  const agents = Object.keys(prefs).sort((a, b) => a.localeCompare(b));
  const n = agents.length;
  const traceLog: string[] = [];
  const rotationsEliminated: RotationRecord[] = [];

  if (n === 0 || n % 2 !== 0) {
    return {
      status: 'UNSOLVABLE_PHASE_1',
      isStable: false,
      matching: null,
      verification: null,
      phase1ReducedLists: {},
      finalReducedLists: {},
      rotationsEliminated: [],
      traceLog: [`Invalid participant count N=${n} (must be positive and even).`],
    };
  }

  // Mutable reduced preference lists for each participant
  const reduced: Record<string, string[]> = {};
  const rankMap: Record<string, Record<string, number>> = {};
  for (const u of agents) {
    reduced[u] = [...(prefs[u] ?? [])];
    rankMap[u] = {};
    prefs[u].forEach((peer, i) => {
      rankMap[u][peer] = i;
    });
  }

  function removeSymmetric(u: string, v: string) {
    const uList = reduced[u];
    const uIdx = uList.indexOf(v);
    if (uIdx !== -1) uList.splice(uIdx, 1);

    const vList = reduced[v];
    const vIdx = vList.indexOf(u);
    if (vIdx !== -1) vList.splice(vIdx, 1);
  }

  function snapshotLists(): Record<string, string[]> {
    const snap: Record<string, string[]> = {};
    for (const u of agents) {
      snap[u] = [...reduced[u]];
    }
    return snap;
  }

  // =========================================================================
  // PHASE 1: Proposal & Symmetric Reduction
  // =========================================================================
  const proposerHeldBy: Record<string, string | null> = {};
  const holdingProposalTo: Record<string, string | null> = {};
  for (const u of agents) {
    proposerHeldBy[u] = null;
    holdingProposalTo[u] = null;
  }

  traceLog.push(`Phase 1 started for N=${n} participants.`);

  let changed = true;
  while (changed) {
    changed = false;
    for (const x of agents) {
      if (holdingProposalTo[x] !== null) continue;
      if (reduced[x].length === 0) {
        traceLog.push(`Phase 1 terminated: ${x}'s reduced preference list became empty.`);
        const snap = snapshotLists();
        return {
          status: 'UNSOLVABLE_PHASE_1',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists: snap,
          finalReducedLists: snap,
          rotationsEliminated,
          traceLog,
        };
      }

      changed = true;
      const y = reduced[x][0]; // First (leftmost) choice on x's current reduced list
      const z = proposerHeldBy[y];

      if (z !== null && rankMap[y][z] < rankMap[y][x]) {
        // y prefers current proposer z over x -> y rejects x
        removeSymmetric(x, y);
        traceLog.push(`Phase 1: ${x} proposed to ${y}, rejected (holds better ${z}).`);
      } else {
        // y accepts x's proposal
        if (z !== null) {
          holdingProposalTo[z] = null;
        }
        proposerHeldBy[y] = x;
        holdingProposalTo[x] = y;

        // Symmetrically delete all w strictly worse than x on y's current reduced list
        const yList = reduced[y];
        const xPosInY = yList.indexOf(x);
        const toDelete = yList.slice(xPosInY + 1);
        for (const w of toDelete) {
          removeSymmetric(y, w);
        }
        traceLog.push(
          `Phase 1: ${x} proposed to ${y}, accepted${z ? ` (displaced ${z})` : ''}${
            toDelete.length > 0 ? `; deleted [${toDelete.join(', ')}] from ${y}` : ''
          }.`
        );
      }

      // Check if any reduced list became empty
      for (const u of agents) {
        if (reduced[u].length === 0) {
          traceLog.push(`Phase 1 terminated: ${u}'s reduced list became empty.`);
          const snap = snapshotLists();
          return {
            status: 'UNSOLVABLE_PHASE_1',
            isStable: false,
            matching: null,
            verification: null,
            phase1ReducedLists: snap,
            finalReducedLists: snap,
            rotationsEliminated,
            traceLog,
          };
        }
      }
    }
  }

  const phase1ReducedLists = snapshotLists();
  traceLog.push(`Phase 1 complete. All ${n} participants hold a proposal.`);

  // =========================================================================
  // PHASE 2: All-or-Nothing Cycle / Rotation Elimination (Manlove Bug-Proofed)
  // =========================================================================
  while (true) {
    // Find the first participant a0 whose reduced list has length >= 2
    const a0 = agents.find((u) => reduced[u].length > 1);
    if (!a0) {
      break; // All reduced lists have length == 1!
    }

    // Build sequence: b_i = second element on a_i's reduced list; a_{i+1} = last element on b_i's reduced list
    const aSeq: string[] = [a0];
    const bSeq: string[] = [];
    const firstSeenIndex = new Map<string, number>();
    firstSeenIndex.set(a0, 0);

    let cycleStartIdx = -1;
    while (true) {
      const currA = aSeq[aSeq.length - 1];
      if (reduced[currA].length < 2) {
        // Cannot continue rotation walk -> no stable matching exists
        traceLog.push(
          `Phase 2 terminated: ${currA} has < 2 elements during rotation search (unsolvable).`
        );
        return {
          status: 'UNSOLVABLE_PHASE_2',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists,
          finalReducedLists: snapshotLists(),
          rotationsEliminated,
          traceLog,
        };
      }

      const b_i = reduced[currA][1]; // second element on a_i's reduced list
      const bList = reduced[b_i];
      if (bList.length === 0) {
        return {
          status: 'UNSOLVABLE_PHASE_2',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists,
          finalReducedLists: snapshotLists(),
          rotationsEliminated,
          traceLog,
        };
      }
      const nextA = bList[bList.length - 1]; // last element on b_i's reduced list
      bSeq.push(b_i);

      if (firstSeenIndex.has(nextA)) {
        cycleStartIdx = firstSeenIndex.get(nextA)!;
        break;
      }
      firstSeenIndex.set(nextA, aSeq.length);
      aSeq.push(nextA);
    }

    // Crucial Bug Fix (Manlove): Extract cycle strictly from cycleStartIdx (s) to m - 1,
    // discarding any prefix tail a_0 .. a_{s-1}.
    const walkPrefixTail = aSeq.slice(0, cycleStartIdx);
    const cyclePairs: RotationPair[] = [];
    for (let idx = cycleStartIdx; idx < aSeq.length; idx++) {
      cyclePairs.push({ p: aSeq[idx], q: bSeq[idx] });
    }

    const cycleDesc = cyclePairs.map((pair) => `(${pair.p}, ${pair.q})`).join(' -> ');
    const tailDesc =
      walkPrefixTail.length > 0 ? ` [prefix tail skipped: ${walkPrefixTail.join(' -> ')}]` : '';
    traceLog.push(`Phase 2: Eliminating rotation ${cycleDesc}${tailDesc}`);
    rotationsEliminated.push({
      walkPrefixTail,
      cyclePairs,
      description: `${cycleDesc}${tailDesc}`,
    });

    // Eliminate rotation: for each i in {0..r-1}, q_i accepts p_i (which was p_i's 2nd choice),
    // so symmetrically delete all successors of p_i on q_i's reduced list (making p_i the new last choice of q_i).
    for (const { p, q } of cyclePairs) {
      const qList = reduced[q];
      const pPosInQ = qList.indexOf(p);
      if (pPosInQ === -1) {
        traceLog.push(
          `Phase 2 terminated: ${p} was already removed from ${q}'s list during rotation elimination (odd rotation / unsolvable).`
        );
        return {
          status: 'UNSOLVABLE_PHASE_2',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists,
          finalReducedLists: snapshotLists(),
          rotationsEliminated,
          traceLog,
        };
      }
      const successors = qList.slice(pPosInQ + 1);
      for (const succ of successors) {
        removeSymmetric(q, succ);
      }
    }

    // Check if any reduced list became empty or if the table invariant broke
    for (const u of agents) {
      if (reduced[u].length === 0) {
        traceLog.push(`Phase 2 terminated: ${u}'s reduced list became empty after rotation elimination.`);
        return {
          status: 'UNSOLVABLE_PHASE_2',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists,
          finalReducedLists: snapshotLists(),
          rotationsEliminated,
          traceLog,
        };
      }
    }

    // Also verify the Phase 2 table invariant: for every u, first(u) = v <=> last(v) = u
    for (const u of agents) {
      const firstOfU = reduced[u][0];
      const fList = reduced[firstOfU];
      const lastOfFirst = fList[fList.length - 1];
      if (lastOfFirst !== u) {
        traceLog.push(
          `Phase 2 terminated: Table invariant violated for ${u} (first=${firstOfU}, but last(${firstOfU})=${lastOfFirst}).`
        );
        return {
          status: 'UNSOLVABLE_PHASE_2',
          isStable: false,
          matching: null,
          verification: null,
          phase1ReducedLists,
          finalReducedLists: snapshotLists(),
          rotationsEliminated,
          traceLog,
        };
      }
    }
  }

  // Construct final matching M from singleton reduced lists
  const partnerMap: Record<string, string> = {};
  for (const u of agents) {
    if (reduced[u].length !== 1) {
      return {
        status: 'UNSOLVABLE_PHASE_2',
        isStable: false,
        matching: null,
        verification: null,
        phase1ReducedLists,
        finalReducedLists: snapshotLists(),
        rotationsEliminated,
        traceLog,
      };
    }
    partnerMap[u] = reduced[u][0];
  }

  // Verify symmetric bijection
  for (const u of agents) {
    const v = partnerMap[u];
    if (partnerMap[v] !== u) {
      return {
        status: 'UNSOLVABLE_PHASE_2',
        isStable: false,
        matching: null,
        verification: null,
        phase1ReducedLists,
        finalReducedLists: snapshotLists(),
        rotationsEliminated,
        traceLog,
      };
    }
  }

  const matching: Matching = { partnerMap };
  const verification = verifyMatching(prefs, matching);

  if (!verification.isStable) {
    return {
      status: 'UNSOLVABLE_PHASE_2',
      isStable: false,
      matching: null,
      verification,
      phase1ReducedLists,
      finalReducedLists: snapshotLists(),
      rotationsEliminated,
      traceLog,
    };
  }

  traceLog.push(`Solved: Stable matching found and verified with 0 blocking pairs.`);
  return {
    status: 'SOLVED',
    isStable: true,
    matching,
    verification,
    phase1ReducedLists,
    finalReducedLists: snapshotLists(),
    rotationsEliminated,
    traceLog,
  };
}

/**
 * Few-Shot Exemplar A: Classic 4-Student Unsolvable Instance
 */
export const EXEMPLAR_A_UNSOLVABLE_4: PreferenceMatrix = {
  S1: ['S2', 'S3', 'S4'],
  S2: ['S3', 'S1', 'S4'],
  S3: ['S1', 'S2', 'S4'],
  S4: ['S1', 'S2', 'S3'],
};

/**
 * Few-Shot Exemplar B: Irving 1985 Paper 6-Student Solvable Instance
 * (Also demonstrates a prefix tail a0=2 before the cycle (3,2) -> (4,5)!)
 */
export const EXEMPLAR_B_IRVING_1985_6: PreferenceMatrix = {
  '1': ['4', '6', '2', '5', '3'],
  '2': ['6', '3', '5', '1', '4'],
  '3': ['4', '5', '1', '6', '2'],
  '4': ['2', '6', '5', '1', '3'],
  '5': ['4', '2', '3', '6', '1'],
  '6': ['5', '1', '4', '2', '3'],
};

/**
 * Exemplar C: 8-Student Solvable Instance with a prefix tail (a0 = S2) before the Phase 2 rotation cycle (S3, S2) -> (S4, S5)
 */
export const EXEMPLAR_C_TAIL_BEFORE_CYCLE_8: PreferenceMatrix = {
  S1: ['S4', 'S6', 'S2', 'S5', 'S3', 'S7', 'S8'],
  S2: ['S6', 'S3', 'S5', 'S1', 'S4', 'S7', 'S8'],
  S3: ['S4', 'S5', 'S1', 'S6', 'S2', 'S7', 'S8'],
  S4: ['S2', 'S6', 'S5', 'S1', 'S3', 'S7', 'S8'],
  S5: ['S4', 'S2', 'S3', 'S6', 'S1', 'S7', 'S8'],
  S6: ['S5', 'S1', 'S4', 'S2', 'S3', 'S7', 'S8'],
  S7: ['S8', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'],
  S8: ['S7', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'],
};

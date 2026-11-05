/**
 * FairRoom Sprint 5 Engine — Explainability Traces, Raw-Preference Fairness Benchmarks,
 * Baseline Suite (RANDOM vs FCFS vs FAIRROOM), Viva Demo Presets, and Manipulation Sandbox.
 *
 * Mirrors com.fairroom.engine.sprint5.* in Java 21.
 */

import {
  StudentRecord,
  RoomRecord,
  PaddedStudentPreferences,
  SOLO_SENTINEL_PREFIX,
  validateStudentsCsv,
  parseRoomsCsv,
  padCohortByBlock,
  padBlockPreferences,
  generateSyntheticCohort,
  isListedPreference,
  listedPreferenceRank,
  nonBlankListedPreferences,
} from './sprint1-engine';
import {
  Matching,
  PreferenceMatrix,
  IrvingResult,
  verifyMatching,
  solveIrvingRoommates,
} from './sprint2-engine';
import {
  FallbackComparisonReport,
  RawListedMap,
  orchestratePhase1Block,
} from './sprint3-engine';
import {
  PairAgent,
  Phase2AllocationResult,
  RoomAssignment,
  WelfareComparisonReport,
  buildPairAgents,
  solveSerialDictatorship,
  solveTopTradingCycles,
  comparePhase2Mechanisms,
  rankOfRoom,
} from './sprint4-engine';

export interface StudentDecisionTrace {
  enrollmentNo: string;
  studentName: string;
  block: string;
  // Phase 1 Roommate Explanation
  assignedRoommateEnrollmentNo: string;
  assignedRoommateName: string;
  preferenceStatus:
    | 'LISTED_PREF_1'
    | 'LISTED_PREF_2'
    | 'LISTED_PREF_3'
    | 'LISTED_PREF_4'
    | 'UNLISTED_PADDED_PARTNER'
    | 'SOLO_ROOM';
  phase1AlgorithmUsed:
    | 'IRVING_PHASE_1'
    | 'IRVING_PHASE_2_ROTATION'
    | 'CPSAT_MIN_BP_FALLBACK'
    | 'SA_MIN_BP_FALLBACK';
  rawListedPreferences: string[];
  higherRankedPreferenceExplanations: string[];
  phase1SolverSteps: string[];
  phase1Explanation: string;
  // Phase 2 Room Explanation
  assignedRoomId: string;
  roomBlock: string;
  roomFloor: number;
  roomAccessible: boolean;
  pairId: string;
  pairPriorityRank: number;
  phase2MechanismUsed: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES';
  roundAllocated: number;
  ttcCyclePath: string;
  assignedRoomRank: number;
  strictRoomPreferences: string[];
  higherRankedRoomExplanations: string[];
  phase2Explanation: string;
}

export interface CohortFairnessMetrics {
  pipelineName: 'RANDOM_BASELINE' | 'FCFS_GREEDY_BASELINE' | 'FAIRROOM_ENGINE' | string;
  totalStudents: number;
  studentsWithAtLeastOneListedPref: number;
  matchedToListedPref1Count: number;
  matchedToListedPref2Count: number;
  matchedToListedPref3Count: number;
  matchedToListedPref4Count: number;
  matchedToUnlistedPartnerCount: number;
  pctSatisfiedAmongStudentsWhoListedPrefs: number;
  averageListedRankAmongMatched: number;
  worstListedRank: number;
  blockingPairsOnCompleteLists: number;
  blockingPairsOnRawListedPrefsOnly: number;
  avgAssignedRoomRank: number;
  worstAssignedRoomRank: number;
  pctTop1Room: number;
  pctTop3Room: number;
}

export interface AllocationRunResponse {
  runId: string;
  masterSeed: number;
  phase2Mechanism: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES';
  students: StudentRecord[];
  rooms: RoomRecord[];
  paddedByBlock: Record<string, Record<string, PaddedStudentPreferences>>;
  irvingByBlock: Record<string, IrvingResult>;
  phase1ByBlock: Record<string, FallbackComparisonReport>;
  pairAgentsByBlock: Record<string, PairAgent[]>;
  phase2ByBlock: Record<string, Phase2AllocationResult>;
  welfareBenchmarkByBlock: Record<string, WelfareComparisonReport>;
  randomBaselineMetrics: CohortFairnessMetrics;
  fcfsGreedyBaselineMetrics: CohortFairnessMetrics;
  fairRoomMetrics: CohortFairnessMetrics;
  benchmarkComparisonTable: CohortFairnessMetrics[];
  decisionTraces: Record<string, StudentDecisionTrace>;
}

export interface ManipulationRequest {
  runId: string | number;
  enrollmentNo: string;
  manipulatedRoommatePrefs: string[];
  manipulatedRoomPrefs: string[];
}

export interface ManipulationExperimentResult {
  runId: string;
  enrollmentNo: string;
  truthfulRoommatePrefs: string[];
  manipulatedRoommatePrefs: string[];
  truthfulRoomPrefs: string[];
  manipulatedRoomPrefs: string[];
  phase1PartnerBefore: string;
  phase1PartnerAfter: string;
  phase1Changed: boolean;
  phase1TrueRankBefore: number;
  phase1TrueRankAfter: number;
  phase1Improved: boolean;
  phase2RoomBefore: string;
  phase2RoomAfter: string;
  phase2Changed: boolean;
  phase2TrueRoomRankBefore: number;
  phase2TrueRoomRankAfter: number;
  phase2Improved: boolean;
  explanation: string;
}

/**
 * Counts blocking pairs strictly on rawListedPrefs:
 * Two real students {u, v} form a raw-listed blocking pair iff:
 * 1. u explicitly listed v in u.rawListedPrefs AND v explicitly listed u in v.rawListedPrefs,
 * 2. u and v are not matched to each other,
 * 3. u strictly prefers v over u's assigned partner, AND
 * 4. v strictly prefers u over v's assigned partner.
 */
export function countRawListedBlockingPairs(
  blockPadded: Record<string, PaddedStudentPreferences>,
  matching: Matching
): number {
  const realStudents = Object.keys(blockPadded)
    .filter((id) => !id.startsWith(SOLO_SENTINEL_PREFIX))
    .sort((a, b) => a.localeCompare(b));

  let rawBpCount = 0;
  for (let i = 0; i < realStudents.length; i++) {
    const u = realStudents[i];
    const uPad = blockPadded[u];
    const partnerU = matching.partnerMap[u];
    const uRankPartner =
      partnerU && isListedPreference(uPad, partnerU)
        ? listedPreferenceRank(uPad, partnerU)
        : Number.MAX_SAFE_INTEGER;

    for (let j = i + 1; j < realStudents.length; j++) {
      const v = realStudents[j];
      if (v === partnerU) continue;

      const vPad = blockPadded[v];
      if (!isListedPreference(uPad, v) || !isListedPreference(vPad, u)) {
        continue;
      }

      const partnerV = matching.partnerMap[v];
      const vRankPartner =
        partnerV && isListedPreference(vPad, partnerV)
          ? listedPreferenceRank(vPad, partnerV)
          : Number.MAX_SAFE_INTEGER;

      const uRankV = listedPreferenceRank(uPad, v);
      const vRankU = listedPreferenceRank(vPad, u);

      if (uRankV < uRankPartner && vRankU < vRankPartner) {
        rawBpCount++;
      }
    }
  }
  return rawBpCount;
}

/**
 * 2. Strict Raw-Preference Fairness & Satisfaction Evaluator (FairnessMetricsService)
 * CRITICAL RULE: Evaluates roommate preference hits strictly on rawListedPrefs.
 * Padded partners from completePaddedPrefs are NEVER counted as a hit.
 */
export function evaluateCohortFairnessMetrics(
  pipelineName: string,
  students: StudentRecord[],
  paddedByBlock: Record<string, Record<string, PaddedStudentPreferences>>,
  phase1MatchingByBlock: Record<string, Matching>,
  phase2ResultByBlock: Record<string, Phase2AllocationResult>
): CohortFairnessMetrics {
  const totalStudents = students.length;
  let studentsWithAtLeastOneListedPref = 0;

  let pref1Count = 0;
  let pref2Count = 0;
  let pref3Count = 0;
  let pref4Count = 0;
  let unlistedPartnerCount = 0;

  let sumListedRank = 0;
  let matchedListedCount = 0;
  let worstListedRank = 0;

  for (const s of students) {
    const id = s.enrollmentNo;
    const block = s.block;
    const blockPadded = paddedByBlock[block] ?? {};
    const padded = blockPadded[id];
    const rawListed = padded ? padded.rawListedPrefs : nonBlankListedPreferences(s);

    if (rawListed.length > 0) {
      studentsWithAtLeastOneListedPref++;
    }

    const matching = phase1MatchingByBlock[block];
    const partnerId = matching?.partnerMap[id];
    const isSolo = !partnerId || partnerId.startsWith(SOLO_SENTINEL_PREFIX);

    let rank = -1;
    if (!isSolo && partnerId) {
      rank = padded ? listedPreferenceRank(padded, partnerId) : rawListed.indexOf(partnerId) + 1 || -1;
    }

    if (rank === 1) {
      pref1Count++;
      matchedListedCount++;
      sumListedRank += 1;
      worstListedRank = Math.max(worstListedRank, 1);
    } else if (rank === 2) {
      pref2Count++;
      matchedListedCount++;
      sumListedRank += 2;
      worstListedRank = Math.max(worstListedRank, 2);
    } else if (rank === 3) {
      pref3Count++;
      matchedListedCount++;
      sumListedRank += 3;
      worstListedRank = Math.max(worstListedRank, 3);
    } else if (rank === 4) {
      pref4Count++;
      matchedListedCount++;
      sumListedRank += 4;
      worstListedRank = Math.max(worstListedRank, 4);
    } else {
      // Strictly counted as UNLISTED_PARTNER (never count padded partner as a hit)
      unlistedPartnerCount++;
    }
  }

  const pctSatisfied =
    studentsWithAtLeastOneListedPref > 0
      ? Number(((matchedListedCount * 100) / studentsWithAtLeastOneListedPref).toFixed(1))
      : 0.0;

  const avgListedRank =
    matchedListedCount > 0 ? Number((sumListedRank / matchedListedCount).toFixed(2)) : 0.0;

  let totalCompleteBPs = 0;
  let totalRawBPs = 0;

  for (const [block, blockPadded] of Object.entries(paddedByBlock)) {
    const matching = phase1MatchingByBlock[block];
    if (!matching) continue;
    const completeMatrix: PreferenceMatrix = {};
    for (const [pId, pObj] of Object.entries(blockPadded)) {
      completeMatrix[pId] = pObj.completePaddedPrefs;
    }
    totalCompleteBPs += verifyMatching(completeMatrix, matching).blockingPairCount;
    totalRawBPs += countRawListedBlockingPairs(blockPadded, matching);
  }

  let totalRoomAssignments = 0;
  let sumRoomRank = 0;
  let worstRoomRank = 0;
  let top1Rooms = 0;
  let top3Rooms = 0;

  for (const p2 of Object.values(phase2ResultByBlock)) {
    for (const ra of p2.assignments) {
      totalRoomAssignments++;
      sumRoomRank += ra.assignedRoomRank;
      if (ra.assignedRoomRank > worstRoomRank) worstRoomRank = ra.assignedRoomRank;
      if (ra.assignedRoomRank === 1) top1Rooms++;
      if (ra.assignedRoomRank <= 3) top3Rooms++;
    }
  }

  const denom = Math.max(1, totalRoomAssignments);
  const avgRoomRank =
    totalRoomAssignments > 0 ? Number((sumRoomRank / denom).toFixed(2)) : 0.0;
  const pctTop1Room =
    totalRoomAssignments > 0 ? Number(((top1Rooms * 100) / denom).toFixed(1)) : 0.0;
  const pctTop3Room =
    totalRoomAssignments > 0 ? Number(((top3Rooms * 100) / denom).toFixed(1)) : 0.0;

  return {
    pipelineName,
    totalStudents,
    studentsWithAtLeastOneListedPref,
    matchedToListedPref1Count: pref1Count,
    matchedToListedPref2Count: pref2Count,
    matchedToListedPref3Count: pref3Count,
    matchedToListedPref4Count: pref4Count,
    matchedToUnlistedPartnerCount: unlistedPartnerCount,
    pctSatisfiedAmongStudentsWhoListedPrefs: pctSatisfied,
    averageListedRankAmongMatched: avgListedRank,
    worstListedRank,
    blockingPairsOnCompleteLists: totalCompleteBPs,
    blockingPairsOnRawListedPrefsOnly: totalRawBPs,
    avgAssignedRoomRank: avgRoomRank,
    worstAssignedRoomRank: worstRoomRank,
    pctTop1Room,
    pctTop3Room,
  };
}

function resolvePhase1AlgorithmUsed(
  p1Report?: FallbackComparisonReport,
  irvingRes?: IrvingResult
): StudentDecisionTrace['phase1AlgorithmUsed'] {
  if (!p1Report) return 'IRVING_PHASE_1';
  if (p1Report.selectedSolver === 'IRVING_EXACT') {
    if (irvingRes && irvingRes.rotationsEliminated.length > 0) {
      return 'IRVING_PHASE_2_ROTATION';
    }
    return 'IRVING_PHASE_1';
  }
  if (p1Report.selectedSolver === 'CPSAT_FALLBACK') {
    return 'CPSAT_MIN_BP_FALLBACK';
  }
  return 'SA_MIN_BP_FALLBACK';
}

/**
 * 1. Per-Student Explainable Decision Trace (DecisionTraceService)
 */
export function generateCohortDecisionTraces(
  students: StudentRecord[],
  rooms: RoomRecord[],
  paddedByBlock: Record<string, Record<string, PaddedStudentPreferences>>,
  irvingByBlock: Record<string, IrvingResult>,
  phase1ByBlock: Record<string, FallbackComparisonReport>,
  pairAgentsByBlock: Record<string, PairAgent[]>,
  phase2ByBlock: Record<string, Phase2AllocationResult>
): Record<string, StudentDecisionTrace> {
  const studentById = new Map<string, StudentRecord>();
  students.forEach((s) => studentById.set(s.enrollmentNo, s));

  const roomById = new Map<string, RoomRecord>();
  rooms.forEach((r) => roomById.set(r.roomId, r));

  const traces: Record<string, StudentDecisionTrace> = {};

  for (const s of students) {
    const id = s.enrollmentNo;
    const block = s.block;
    const blockPadded = paddedByBlock[block] ?? {};
    const padded = blockPadded[id];
    const rawListed = padded ? padded.rawListedPrefs : nonBlankListedPreferences(s);

    const p1Report = phase1ByBlock[block];
    const irvingRes = irvingByBlock[block];
    const matching = p1Report?.selectedMatching;
    const rawPartnerId = matching?.partnerMap[id];
    const isSolo = !rawPartnerId || rawPartnerId.startsWith(SOLO_SENTINEL_PREFIX);

    const assignedPartnerId = isSolo ? 'SOLO_ROOM' : rawPartnerId!;
    const partnerRecord = !isSolo && rawPartnerId ? studentById.get(rawPartnerId) : undefined;
    const assignedPartnerName = isSolo
      ? 'SOLO_ROOM'
      : partnerRecord?.name ?? rawPartnerId!;

    let preferenceStatus: StudentDecisionTrace['preferenceStatus'];
    let cutoffRankForHigherPicks: number;

    if (isSolo) {
      preferenceStatus = 'SOLO_ROOM';
      cutoffRankForHigherPicks = rawListed.length + 1;
    } else if (padded && isListedPreference(padded, rawPartnerId!)) {
      const rnk = listedPreferenceRank(padded, rawPartnerId!) as 1 | 2 | 3 | 4;
      preferenceStatus = `LISTED_PREF_${rnk}`;
      cutoffRankForHigherPicks = rnk;
    } else {
      const idx = rawListed.indexOf(rawPartnerId!);
      if (idx >= 0 && idx < 4) {
        const rnk = (idx + 1) as 1 | 2 | 3 | 4;
        preferenceStatus = `LISTED_PREF_${rnk}`;
        cutoffRankForHigherPicks = rnk;
      } else {
        preferenceStatus = 'UNLISTED_PADDED_PARTNER';
        cutoffRankForHigherPicks = rawListed.length + 1;
      }
    }

    const phase1Algo = resolvePhase1AlgorithmUsed(p1Report, irvingRes);

    const higherPrefReasons: string[] = [];
    for (let i = 0; i < Math.min(rawListed.length, cutoffRankForHigherPicks - 1); i++) {
      const targetId = rawListed[i];
      if (targetId === rawPartnerId) continue;

      const targetPartner = matching?.partnerMap[targetId];
      const targetPadded = blockPadded[targetId];
      const targetComplete = targetPadded?.completePaddedPrefs ?? [];
      const targetRaw = targetPadded?.rawListedPrefs ?? [];

      const targetRankOfAssigned =
        targetPartner && targetComplete.includes(targetPartner)
          ? targetComplete.indexOf(targetPartner) + 1
          : -1;
      const targetRankOfMe = targetComplete.includes(id) ? targetComplete.indexOf(id) + 1 : -1;
      const targetListedAssigned = Boolean(targetPartner && targetRaw.includes(targetPartner));

      const displayTargetPartner =
        !targetPartner || targetPartner.startsWith(SOLO_SENTINEL_PREFIX)
          ? 'SOLO_ROOM'
          : targetPartner;

      if (
        targetRankOfAssigned > 0 &&
        targetRankOfMe > 0 &&
        targetRankOfAssigned < targetRankOfMe
      ) {
        higherPrefReasons.push(
          `Your pref${i + 1} (${targetId}) matched with ${displayTargetPartner}, whom ${targetId} ranked #${targetRankOfAssigned}${
            targetListedAssigned ? ' (listed preference)' : ' (in complete table)'
          } ahead of your rank #${targetRankOfMe}; matching you with ${targetId} would create a blocking pair.`
        );
      } else {
        higherPrefReasons.push(
          `Your pref${i + 1} (${targetId}) matched with ${displayTargetPartner} via ${phase1Algo} global stability / blocking-pair minimization constraints.`
        );
      }
    }

    const relevantIrvingSteps = (irvingRes?.traceLog ?? []).filter(
      (line) =>
        line.includes(id) ||
        (rawPartnerId && line.includes(rawPartnerId)) ||
        line.startsWith('Solved:') ||
        line.includes('terminated')
    );

    const p1Parts: string[] = [];
    if (isSolo) {
      p1Parts.push(
        `Student ${id} (${s.name}) in ${block} was assigned SOLO_ROOM via ${phase1Algo} because ${block} has an odd number of students.`
      );
    } else {
      p1Parts.push(
        `Student ${id} (${s.name}) matched with ${assignedPartnerId} (${assignedPartnerName}) [${preferenceStatus}] via ${phase1Algo}.`
      );
    }
    if (higherPrefReasons.length > 0) {
      p1Parts.push(`Higher-ranked listed picks: ${higherPrefReasons.join(' ')}`);
    } else if (preferenceStatus === 'LISTED_PREF_1') {
      p1Parts.push('Assigned your #1 listed roommate choice.');
    } else if (rawListed.length === 0) {
      p1Parts.push(
        'You submitted 0 listed roommate preferences, so deterministic seeded padding paired you.'
      );
    }

    // Phase 2 Room Explanation
    const blockPairs = pairAgentsByBlock[block] ?? [];
    const p2Res = phase2ByBlock[block];
    const myPair = blockPairs.find((p) => p.studentA === id || p.studentB === id);
    const myRoomAssign = p2Res?.assignments.find((a) => a.pairId === myPair?.pairId);

    const assignedRoomId = myRoomAssign?.roomId ?? 'UNASSIGNED';
    const assignedRoom = roomById.get(assignedRoomId);
    const roomBlock = assignedRoom?.block ?? block;
    const roomFloor = assignedRoom?.floor ?? 1;
    const roomAccessible = assignedRoom?.accessible ?? false;
    const pairId = myPair?.pairId ?? id;
    const pairPriorityRank = myPair?.priorityRank ?? s.priorityRank;
    const phase2MechanismUsed: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES' =
      p2Res?.mechanism === 'SERIAL_DICTATORSHIP' ? 'SERIAL_DICTATORSHIP' : 'TOP_TRADING_CYCLES';
    const roundAllocated = myRoomAssign?.roundNumber ?? 1;
    const ttcCyclePath = myRoomAssign?.ttcCycleTrace ?? 'N/A';
    const assignedRoomRank = myRoomAssign?.assignedRoomRank ?? 1;
    const strictRoomPreferences = myPair?.strictRoomPreferences ?? [];

    const assignByRoom = new Map<string, RoomAssignment>();
    const pairById = new Map<string, PairAgent>();
    blockPairs.forEach((p) => pairById.set(p.pairId, p));
    p2Res?.assignments.forEach((a) => assignByRoom.set(a.roomId, a));

    const higherRoomReasons: string[] = [];
    if (myPair && assignedRoomRank > 1) {
      for (
        let rIdx = 0;
        rIdx < Math.min(strictRoomPreferences.length, assignedRoomRank - 1);
        rIdx++
      ) {
        const betterRoomId = strictRoomPreferences[rIdx];
        if (betterRoomId === assignedRoomId) continue;
        const holderAssign = assignByRoom.get(betterRoomId);
        const betterRoomObj = roomById.get(betterRoomId);

        if (holderAssign) {
          const holderPair = pairById.get(holderAssign.pairId);
          const holderPriority = holderPair?.priorityRank ?? holderAssign.roundNumber;
          if (holderAssign.pairNeedsAccessible && betterRoomObj?.accessible) {
            higherRoomReasons.push(
              `Room ${betterRoomId} (your rank #${rIdx + 1}) was reserved for accessible-need pair (${holderAssign.pairId}) with Priority Rank #${holderPriority} in Round ${holderAssign.roundNumber}.`
            );
          } else {
            higherRoomReasons.push(
              `Room ${betterRoomId} (your rank #${rIdx + 1}) was claimed in Round ${holderAssign.roundNumber} by Pair (${holderAssign.pairId}) with Priority Rank #${holderPriority}.`
            );
          }
        } else if (betterRoomObj?.accessible && !myPair.needsAccessible) {
          higherRoomReasons.push(
            `Room ${betterRoomId} (your rank #${rIdx + 1}) was reserved for accessible-need pairs.`
          );
        }
      }
    }

    const p2Parts: string[] = [
      `Pair (${pairId}) with Priority Rank #${pairPriorityRank} was allocated Room ${assignedRoomId} (${roomBlock}, Floor ${roomFloor}, Accessible=${roomAccessible}, Room Preference Rank #${assignedRoomRank}) in Round ${roundAllocated} via ${phase2MechanismUsed}.`,
    ];
    if (ttcCyclePath !== 'N/A') {
      p2Parts.push(`TTC trading cycle: ${ttcCyclePath}.`);
    }
    if (higherRoomReasons.length > 0) {
      p2Parts.push(`Unavailable higher-ranked rooms: ${higherRoomReasons.join(' ')}`);
    } else {
      p2Parts.push('Assigned your #1 top-ranked room in the block.');
    }

    traces[id] = {
      enrollmentNo: id,
      studentName: s.name,
      block,
      assignedRoommateEnrollmentNo: assignedPartnerId,
      assignedRoommateName: assignedPartnerName,
      preferenceStatus,
      phase1AlgorithmUsed: phase1Algo,
      rawListedPreferences: rawListed,
      higherRankedPreferenceExplanations: higherPrefReasons,
      phase1SolverSteps: relevantIrvingSteps,
      phase1Explanation: p1Parts.join(' '),
      assignedRoomId,
      roomBlock,
      roomFloor,
      roomAccessible,
      pairId,
      pairPriorityRank,
      phase2MechanismUsed,
      roundAllocated,
      ttcCyclePath,
      assignedRoomRank,
      strictRoomPreferences,
      higherRankedRoomExplanations: higherRoomReasons,
      phase2Explanation: p2Parts.join(' '),
    };
  }

  return traces;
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

function deterministicShuffle<T>(items: T[], seed32: number): T[] {
  const rng = createSeededRng(seed32);
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildRandomBaselineMatching(
  blockPadded: Record<string, PaddedStudentPreferences>,
  seed: number
): Matching {
  const participants = Object.keys(blockPadded).sort((a, b) => a.localeCompare(b));
  const shuffled = deterministicShuffle(participants, seed);
  const partnerMap: Record<string, string> = {};
  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    const u = shuffled[i];
    const v = shuffled[i + 1];
    partnerMap[u] = v;
    partnerMap[v] = u;
  }
  return { partnerMap };
}

export function buildFcfsGreedyBaselineMatching(
  blockStudentsInOrder: StudentRecord[],
  blockPadded: Record<string, PaddedStudentPreferences>
): Matching {
  const orderedIds = blockStudentsInOrder.map((s) => s.enrollmentNo);
  for (const k of Object.keys(blockPadded)) {
    if (!orderedIds.includes(k)) {
      orderedIds.push(k);
    }
  }

  const matched = new Set<string>();
  const partnerMap: Record<string, string> = {};

  for (const u of orderedIds) {
    if (matched.has(u)) continue;
    const rawListed = blockPadded[u]?.rawListedPrefs ?? [];
    let chosenPartner: string | null = null;

    for (const prefId of rawListed) {
      if (!matched.has(prefId) && prefId !== u && blockPadded[prefId]) {
        chosenPartner = prefId;
        break;
      }
    }
    if (!chosenPartner) {
      for (const candidate of orderedIds) {
        if (!matched.has(candidate) && candidate !== u) {
          chosenPartner = candidate;
          break;
        }
      }
    }
    if (chosenPartner) {
      matched.add(u);
      matched.add(chosenPartner);
      partnerMap[u] = chosenPartner;
      partnerMap[chosenPartner] = u;
    }
  }

  return { partnerMap };
}

function allocateBaselineRooms(
  mechanismName: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES',
  pairs: PairAgent[],
  rooms: RoomRecord[]
): Phase2AllocationResult {
  const assignments: RoomAssignment[] = [];
  const pairToRoomMap: Record<string, string> = {};
  let sumRank = 0;
  let worstRank = 0;
  let top1 = 0;
  let top3 = 0;

  for (let i = 0; i < pairs.length && i < rooms.length; i++) {
    const p = pairs[i];
    const r = rooms[i];
    const rnk = rankOfRoom(p, r.roomId);
    pairToRoomMap[p.pairId] = r.roomId;
    sumRank += rnk;
    if (rnk > worstRank) worstRank = rnk;
    if (rnk === 1) top1++;
    if (rnk <= 3) top3++;
    assignments.push({
      pairId: p.pairId,
      studentA: p.studentA,
      studentB: p.studentB,
      roomId: r.roomId,
      assignedRoomRank: rnk,
      accessibleRoom: r.accessible,
      pairNeedsAccessible: p.needsAccessible,
      roundNumber: i + 1,
      blockedByPairs: [],
      ttcCycleTrace: null,
    });
  }

  const count = Math.max(1, assignments.length);
  return {
    mechanism: mechanismName,
    assignments,
    pairToRoomMap,
    avgRoomRank: Number((sumRank / count).toFixed(2)),
    worstRoomRank: worstRank,
    pctTop1Room: Number(((top1 * 100) / count).toFixed(1)),
    pctTop3Room: Number(((top3 * 100) / count).toFixed(1)),
    traceLog: [],
  };
}

function ensureRoomsForBlock(
  block: string,
  studentCount: number,
  existingRooms: RoomRecord[]
): RoomRecord[] {
  const needed = Math.floor((studentCount + 1) / 2);
  if (existingRooms.length >= needed) return existingRooms;
  const augmented = [...existingRooms];
  const shortBlock = block.replace('Block-', '');
  for (let i = existingRooms.length + 1; i <= needed + 1; i++) {
    const floor = Math.floor((i - 1) / 4) + 1;
    augmented.push({
      roomId: `${shortBlock}-${floor}${String(i).padStart(2, '0')}`,
      block,
      floor,
      capacity: 2,
      accessible: floor === 1 && i === 1,
    });
  }
  return augmented;
}

/**
 * 3. Baseline Benchmark Suite & Full Two-Phase Pipeline Runner (BenchmarkComparisonService)
 */
export function runFullPipelineAndBenchmarks(
  runId: string,
  students: StudentRecord[],
  rooms: RoomRecord[],
  masterSeed: number = 20261105,
  phase2Mechanism: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES' = 'TOP_TRADING_CYCLES'
): AllocationRunResponse {
  const paddedByBlock = padCohortByBlock(students, masterSeed);

  const studentsByBlock: Record<string, StudentRecord[]> = {};
  for (const s of students) {
    if (!studentsByBlock[s.block]) studentsByBlock[s.block] = [];
    studentsByBlock[s.block].push(s);
  }

  const roomsByBlock: Record<string, RoomRecord[]> = {};
  for (const r of rooms) {
    if (!roomsByBlock[r.block]) roomsByBlock[r.block] = [];
    roomsByBlock[r.block].push(r);
  }

  const irvingByBlock: Record<string, IrvingResult> = {};
  const phase1ByBlock: Record<string, FallbackComparisonReport> = {};
  const fairRoomMatchingByBlock: Record<string, Matching> = {};
  const pairAgentsByBlock: Record<string, PairAgent[]> = {};
  const phase2ByBlock: Record<string, Phase2AllocationResult> = {};
  const welfareBenchmarkByBlock: Record<string, WelfareComparisonReport> = {};

  const randomMatchingByBlock: Record<string, Matching> = {};
  const randomPhase2ByBlock: Record<string, Phase2AllocationResult> = {};

  const fcfsMatchingByBlock: Record<string, Matching> = {};
  const fcfsPhase2ByBlock: Record<string, Phase2AllocationResult> = {};

  for (const [block, blockPadded] of Object.entries(paddedByBlock)) {
    const blockStudents = studentsByBlock[block] ?? [];
    const blockRooms = ensureRoomsForBlock(block, blockStudents.length, roomsByBlock[block] ?? []);

    const completeMatrix: PreferenceMatrix = {};
    const rawListedMap: RawListedMap = {};
    for (const [pId, pObj] of Object.entries(blockPadded)) {
      completeMatrix[pId] = pObj.completePaddedPrefs;
      rawListedMap[pId] = pObj.rawListedPrefs;
    }

    const { irvingResult, comparisonReport } = orchestratePhase1Block(
      block,
      completeMatrix,
      masterSeed,
      rawListedMap
    );
    irvingByBlock[block] = irvingResult;
    phase1ByBlock[block] = comparisonReport;
    fairRoomMatchingByBlock[block] = comparisonReport.selectedMatching;

    const pairs = buildPairAgents(blockStudents, blockRooms, comparisonReport.selectedMatching);
    pairAgentsByBlock[block] = pairs;

    const welfareComp = comparePhase2Mechanisms(block, pairs, blockRooms);
    welfareBenchmarkByBlock[block] = welfareComp;

    phase2ByBlock[block] =
      phase2Mechanism === 'SERIAL_DICTATORSHIP' ? welfareComp.sdResult : welfareComp.ttcResult;

    // Baseline 1: RANDOM_BASELINE
    const blockSeed = masterSeed ^ block.length * 7919;
    const randomMatch = buildRandomBaselineMatching(blockPadded, blockSeed);
    randomMatchingByBlock[block] = randomMatch;
    const randomPairs = buildPairAgents(blockStudents, blockRooms, randomMatch);
    const shuffledRooms = deterministicShuffle(blockRooms, blockSeed + 997);
    randomPhase2ByBlock[block] = allocateBaselineRooms(
      phase2Mechanism,
      randomPairs,
      shuffledRooms
    );

    // Baseline 2: FCFS_GREEDY_BASELINE
    const fcfsMatch = buildFcfsGreedyBaselineMatching(blockStudents, blockPadded);
    fcfsMatchingByBlock[block] = fcfsMatch;
    const fcfsPairs = buildPairAgents(blockStudents, blockRooms, fcfsMatch);
    fcfsPhase2ByBlock[block] = allocateBaselineRooms(phase2Mechanism, fcfsPairs, blockRooms);
  }

  const randomBaselineMetrics = evaluateCohortFairnessMetrics(
    'RANDOM_BASELINE',
    students,
    paddedByBlock,
    randomMatchingByBlock,
    randomPhase2ByBlock
  );
  const fcfsGreedyBaselineMetrics = evaluateCohortFairnessMetrics(
    'FCFS_GREEDY_BASELINE',
    students,
    paddedByBlock,
    fcfsMatchingByBlock,
    fcfsPhase2ByBlock
  );
  const fairRoomMetrics = evaluateCohortFairnessMetrics(
    'FAIRROOM_ENGINE',
    students,
    paddedByBlock,
    fairRoomMatchingByBlock,
    phase2ByBlock
  );

  const decisionTraces = generateCohortDecisionTraces(
    students,
    rooms,
    paddedByBlock,
    irvingByBlock,
    phase1ByBlock,
    pairAgentsByBlock,
    phase2ByBlock
  );

  return {
    runId,
    masterSeed,
    phase2Mechanism,
    students,
    rooms,
    paddedByBlock,
    irvingByBlock,
    phase1ByBlock,
    pairAgentsByBlock,
    phase2ByBlock,
    welfareBenchmarkByBlock,
    randomBaselineMetrics,
    fcfsGreedyBaselineMetrics,
    fairRoomMetrics,
    benchmarkComparisonTable: [
      randomBaselineMetrics,
      fcfsGreedyBaselineMetrics,
      fairRoomMetrics,
    ],
    decisionTraces,
  };
}

/**
 * 4. Manipulation Sandbox Service (ManipulationSandboxService)
 * Clones the cohort in memory, replaces only enrollmentNo's preferences with the manipulated ones,
 * re-runs the pipeline with the exact same seed, and evaluates both Original Outcome and
 * Manipulated Outcome using enrollmentNo's ORIGINAL TRUTHFUL preferences as the utility ruler!
 */
export function runManipulationExperiment(
  baselineRun: AllocationRunResponse,
  request: ManipulationRequest
): ManipulationExperimentResult {
  const targetId = request.enrollmentNo;
  const truthfulStudent = baselineRun.students.find((s) => s.enrollmentNo === targetId);
  if (!truthfulStudent) {
    throw new Error(`Unknown enrollmentNo: ${targetId}`);
  }

  const block = truthfulStudent.block;
  const seed = baselineRun.masterSeed;
  const mechanism = baselineRun.phase2Mechanism;

  const truthfulBlockStudents = baselineRun.students.filter((s) => s.block === block);
  const blockRooms = ensureRoomsForBlock(
    block,
    truthfulBlockStudents.length,
    baselineRun.rooms.filter((r) => r.block === block)
  );

  const truthfulPaddedMap = baselineRun.paddedByBlock[block] ?? {};
  const truthfulPadded = truthfulPaddedMap[targetId];
  const truthfulCompletePrefs = truthfulPadded?.completePaddedPrefs ?? [];
  const truthfulRawPrefs =
    truthfulPadded?.rawListedPrefs ?? nonBlankListedPreferences(truthfulStudent);

  const origP1 = baselineRun.phase1ByBlock[block];
  const partnerBefore = origP1?.selectedMatching?.partnerMap[targetId] ?? 'SOLO_ROOM';
  const phase1TrueRankBefore =
    truthfulCompletePrefs.indexOf(partnerBefore) >= 0
      ? truthfulCompletePrefs.indexOf(partnerBefore) + 1
      : truthfulCompletePrefs.length + 1;

  const origBlockPairs = baselineRun.pairAgentsByBlock[block] ?? [];
  const origPair = origBlockPairs.find(
    (p) => p.studentA === targetId || p.studentB === targetId
  )!;
  const truthfulRoomPrefs = origPair?.strictRoomPreferences ?? blockRooms.map((r) => r.roomId);
  const origP2 = baselineRun.phase2ByBlock[block];
  const roomBefore = (origPair && origP2?.pairToRoomMap[origPair.pairId]) ?? 'UNASSIGNED';
  const phase2TrueRoomRankBefore =
    truthfulRoomPrefs.indexOf(roomBefore) >= 0
      ? truthfulRoomPrefs.indexOf(roomBefore) + 1
      : truthfulRoomPrefs.length + 1;

  // Clone block students in memory and replace ONLY targetId's preferences
  const manipRoommateList = request.manipulatedRoommatePrefs ?? truthfulRawPrefs;
  const cleanPref = (idx: number): string | null => {
    const v = manipRoommateList[idx];
    return v && v.trim() !== '' ? v.trim() : null;
  };

  const clonedBlockStudents = truthfulBlockStudents.map((s) =>
    s.enrollmentNo === targetId
      ? {
          ...s,
          pref1: cleanPref(0),
          pref2: cleanPref(1),
          pref3: cleanPref(2),
          pref4: cleanPref(3),
        }
      : s
  );

  const manipPaddedMap = padBlockPreferences(clonedBlockStudents, seed);
  const manipCompleteMatrix: PreferenceMatrix = {};
  const manipRawMap: RawListedMap = {};
  for (const [pId, pObj] of Object.entries(manipPaddedMap)) {
    manipCompleteMatrix[pId] = pObj.completePaddedPrefs;
    manipRawMap[pId] = pObj.rawListedPrefs;
  }

  const { comparisonReport: manipP1 } = orchestratePhase1Block(
    block,
    manipCompleteMatrix,
    seed,
    manipRawMap
  );
  const partnerAfter = manipP1.selectedMatching?.partnerMap[targetId] ?? 'SOLO_ROOM';
  const phase1TrueRankAfter =
    truthfulCompletePrefs.indexOf(partnerAfter) >= 0
      ? truthfulCompletePrefs.indexOf(partnerAfter) + 1
      : truthfulCompletePrefs.length + 1;

  const phase1Changed = partnerBefore !== partnerAfter;
  const phase1Improved = phase1TrueRankAfter < phase1TrueRankBefore;

  // Build Phase 2 PairAgents and apply manipulatedRoomPrefs to targetId's pair
  const manipPairsRaw = buildPairAgents(
    clonedBlockStudents,
    blockRooms,
    manipP1.selectedMatching
  );

  const requestedRoomOrder: string[] = [];
  for (const r of request.manipulatedRoomPrefs ?? []) {
    const clean = r?.trim();
    if (clean && truthfulRoomPrefs.includes(clean) && !requestedRoomOrder.includes(clean)) {
      requestedRoomOrder.push(clean);
    }
  }
  for (const r of truthfulRoomPrefs) {
    if (!requestedRoomOrder.includes(r)) {
      requestedRoomOrder.push(r);
    }
  }

  let manipTargetPairId = '';
  const manipPairs = manipPairsRaw.map((p) => {
    if (p.studentA === targetId || p.studentB === targetId) {
      manipTargetPairId = p.pairId;
      return { ...p, strictRoomPreferences: requestedRoomOrder };
    }
    return p;
  });

  const manipP2 =
    mechanism === 'SERIAL_DICTATORSHIP'
      ? solveSerialDictatorship(manipPairs, blockRooms)
      : solveTopTradingCycles(manipPairs, blockRooms);

  const roomAfter = manipP2.pairToRoomMap[manipTargetPairId] ?? 'UNASSIGNED';
  const phase2TrueRoomRankAfter =
    truthfulRoomPrefs.indexOf(roomAfter) >= 0
      ? truthfulRoomPrefs.indexOf(roomAfter) + 1
      : truthfulRoomPrefs.length + 1;

  const phase2Changed = roomBefore !== roomAfter;
  const phase2Improved = !phase1Changed && phase2TrueRoomRankAfter < phase2TrueRoomRankBefore;

  let explanation: string;
  if (!phase1Changed) {
    if (!phase2Changed) {
      explanation = `Phase 1 Pairing unchanged: ${targetId} remained paired with ${partnerBefore} (True Rank #${phase1TrueRankBefore}). Phase 2 Room Allocation (${mechanism}) is strategy-proof for composite pair agents: misreporting room preferences failed to improve ${targetId}'s outcome, keeping Room ${roomBefore} (True Room Rank #${phase2TrueRoomRankBefore}).`;
    } else {
      explanation = `Phase 1 Pairing unchanged (${partnerBefore}). Phase 2 Room Allocation (${mechanism}) changed room from ${roomBefore} (True Room Rank #${phase2TrueRoomRankBefore}) to ${roomAfter} (True Room Rank #${phase2TrueRoomRankAfter}). Because ${mechanism} is strategy-proof under strict preferences, misreporting yielded a strictly worse room under ${targetId}'s true preferences (phase2Improved=false).`;
    }
  } else {
    explanation = `Phase 1 Pairing changed from ${partnerBefore} (True Rank #${phase1TrueRankBefore}) to ${partnerAfter} (True Rank #${phase1TrueRankAfter}, phase1Improved=${phase1Improved}). CLAIMS POLICY NOTE: While Phase 2 (${mechanism}) is strictly strategy-proof treating each paired roommate group as a single composite agent, Phase 1 non-bipartite roommate matching (Irving / Minimum-Blocking-Pair Fallback) is known in matching theory (Gale & Sotomayor 1985; Roth 1982) not to be strategy-proof.`;
  }

  return {
    runId: String(request.runId ?? baselineRun.runId),
    enrollmentNo: targetId,
    truthfulRoommatePrefs: truthfulRawPrefs,
    manipulatedRoommatePrefs: manipPaddedMap[targetId]?.rawListedPrefs ?? [],
    truthfulRoomPrefs,
    manipulatedRoomPrefs: requestedRoomOrder,
    phase1PartnerBefore: partnerBefore,
    phase1PartnerAfter: partnerAfter,
    phase1Changed,
    phase1TrueRankBefore,
    phase1TrueRankAfter,
    phase1Improved,
    phase2RoomBefore: roomBefore,
    phase2RoomAfter: roomAfter,
    phase2Changed,
    phase2TrueRoomRankBefore,
    phase2TrueRoomRankAfter,
    phase2Improved,
    explanation,
  };
}

/**
 * Viva Demo Preset 1:
 * Solvable + Unsolvable Demo Cohort (120 Students, 3 Blocks: Block-A, Block-B, Block-C).
 * - Block-A (40 students): Solvable via Irving's Algorithm (0 blocking pairs).
 * - Block-B (40 students): Contains an embedded 4-student unsolvable cycle (EN041..EN044) while
 *   EN045..EN080 form mutual top-1 pairs, deterministically triggering the CP-SAT / SA Minimum-Blocking-Pair Fallback!
 * - Block-C (40 students): Solvable via Irving's Algorithm (0 blocking pairs).
 */
export function generateViva120DemoCohort(seed: number = 20261105) {
  const base = generateSyntheticCohort(seed, 120, ['Block-A', 'Block-B', 'Block-C']);
  const updatedStudents = base.students.map((s) => {
    if (s.block !== 'Block-B') return s;
    const num = Number.parseInt(s.enrollmentNo.replace('EN', ''), 10);
    // EN041..EN044 form the classic 4-student unsolvable counterexample cycle at the top of Block-B
    if (num === 41) {
      return { ...s, pref1: 'EN042', pref2: 'EN043', pref3: 'EN044', pref4: null };
    }
    if (num === 42) {
      return { ...s, pref1: 'EN043', pref2: 'EN041', pref3: 'EN044', pref4: null };
    }
    if (num === 43) {
      return { ...s, pref1: 'EN041', pref2: 'EN042', pref3: 'EN044', pref4: null };
    }
    if (num === 44) {
      return { ...s, pref1: 'EN041', pref2: 'EN042', pref3: 'EN043', pref4: null };
    }
    // EN045..EN080 form mutual top-1 pairs (45<->46, 47<->48, ..., 79<->80)
    const partnerNum = num % 2 === 1 ? num + 1 : num - 1;
    const partnerId = `EN${String(partnerNum).padStart(3, '0')}`;
    return { ...s, pref1: partnerId, pref2: 'EN041', pref3: null, pref4: null };
  });

  const studentsCsv = [
    'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
    ...updatedStudents.map(
      (s) =>
        `${s.enrollmentNo},${s.name},${s.fatherName},${s.block},${s.pref1 ?? ''},${s.pref2 ?? ''},${s.pref3 ?? ''},${s.pref4 ?? ''}`
    ),
  ].join('\n');

  return {
    students: updatedStudents,
    rooms: base.rooms,
    studentsCsv,
    roomsCsv: base.roomsCsv,
  };
}

/**
 * Viva Demo Preset 2:
 * Classic 4-Student Unsolvable Counterexample (Irving 1985 / Gale & Shapley 1962).
 */
export function generateClassic4UnsolvableCounterexample() {
  const studentsCsv = [
    'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
    'EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN003,EN004,',
    'EN002,Vivaan Verma,Suresh Verma,Block-A,EN003,EN001,EN004,',
    'EN003,Aditya Nair,Mohan Nair,Block-A,EN001,EN002,EN004,',
    'EN004,Vihaan Patel,Ramesh Patel,Block-A,EN001,EN002,EN003,',
  ].join('\n');

  const roomsCsv = [
    'room_id,block,floor,capacity,accessible',
    'A-101,Block-A,1,2,true',
    'A-102,Block-A,1,2,false',
  ].join('\n');

  const report = validateStudentsCsv(studentsCsv);
  const rooms = parseRoomsCsv(roomsCsv);
  return {
    students: report.sanitizedStudents,
    rooms,
    studentsCsv,
    roomsCsv,
  };
}

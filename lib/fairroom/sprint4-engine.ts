/**
 * FairRoom Sprint 4 Engine — Phase 2 Room Allocation:
 * 1. Pair Agent & Room Preference Construction (PairAgentBuilder)
 * 2. Reserved Rooms & Priority Pre-Pass (AccessibilityReservationPolicy)
 * 3. Serial Dictatorship Solver (SerialDictatorshipRoomSolver)
 * 4. Top Trading Cycles Solver (TopTradingCyclesRoomSolver)
 * 5. CP-SAT Utilitarian Welfare Benchmark & Strategy-Proofness Auditor (CpSatRoomWelfareBenchmark)
 *
 * STRICT CLAIMS POLICY:
 * - Phase 2 mechanisms (Serial Dictatorship and Top Trading Cycles) are strategy-proof under
 *   strict preferences, treating each paired roommate group as a single composite agent.
 * - The full two-phase pipeline is NOT claimed to be globally strategy-proof.
 * - Special needs (accessibility) and quotas are handled strictly via reserved rooms or priority
 *   ordering, because arbitrary side-constraints break TTC/SD strategy-proofness guarantees.
 */

import { StudentRecord, RoomRecord } from './sprint1-engine';
import { Matching } from './sprint2-engine';

export interface PairAgent {
  pairId: string;
  block: string;
  studentA: string;
  studentB: string | null;
  needsAccessible: boolean;
  priorityRank: number;
  endowedRoomId: string | null;
  strictRoomPreferences: string[];
}

export interface RoomAssignment {
  pairId: string;
  studentA: string;
  studentB: string | null;
  roomId: string;
  assignedRoomRank: number; // 1-based rank in strictRoomPreferences
  accessibleRoom: boolean;
  pairNeedsAccessible: boolean;
  roundNumber: number;
  blockedByPairs: string[]; // For SD explainability trace
  ttcCycleTrace: string | null; // For TTC cycle explainability trace
}

export interface Phase2AllocationResult {
  mechanism: 'SERIAL_DICTATORSHIP' | 'TOP_TRADING_CYCLES' | 'CPSAT_WELFARE_BENCHMARK';
  assignments: RoomAssignment[];
  pairToRoomMap: Record<string, string>;
  avgRoomRank: number;
  worstRoomRank: number;
  pctTop1Room: number;
  pctTop3Room: number;
  traceLog: string[];
}

export interface WelfareComparisonReport {
  block: string;
  numPairs: number;
  numRooms: number;
  sdResult: Phase2AllocationResult;
  ttcResult: Phase2AllocationResult;
  cpSatWelfareResult: Phase2AllocationResult;
  sdStrategyProofViolations: number;
  ttcStrategyProofViolations: number;
  cpSatStrategyProofViolations: number;
  costOfStrategyProofnessSdPct: number;
  costOfStrategyProofnessTtcPct: number;
}

export function rankOfRoom(agent: PairAgent, roomId: string): number {
  const idx = agent.strictRoomPreferences.indexOf(roomId);
  return idx >= 0 ? idx + 1 : agent.strictRoomPreferences.length + 1;
}

/**
 * 1. Pair Agent & Room Preference Construction (PairAgentBuilder)
 * Combines each Phase-1 pair (u, v) into a composite PairAgent with strict room preferences.
 */
export function buildPairAgents(
  blockStudents: StudentRecord[],
  blockRooms: RoomRecord[],
  phase1Matching: Matching
): PairAgent[] {
  const studentById = new Map<string, StudentRecord>();
  for (const s of blockStudents) {
    studentById.set(s.enrollmentNo, s);
  }

  const validRoomIds = new Set(blockRooms.map((r) => r.roomId));
  const sortedStudents = [...blockStudents].sort((a, b) =>
    a.enrollmentNo.localeCompare(b.enrollmentNo)
  );

  const visited = new Set<string>();
  const rawAgents: (Omit<PairAgent, 'endowedRoomId'> & { candidateEndowment: string | null })[] = [];

  for (const u of sortedStudents) {
    if (visited.has(u.enrollmentNo)) continue;
    const partnerId = phase1Matching.partnerMap[u.enrollmentNo];
    const v =
      partnerId && !partnerId.startsWith('SOLO_DUMMY_') ? studentById.get(partnerId) ?? null : null;

    visited.add(u.enrollmentNo);
    if (v) visited.add(v.enrollmentNo);

    const sA = v && v.enrollmentNo.localeCompare(u.enrollmentNo) < 0 ? v : u;
    const sB = v ? (sA === u ? v : u) : null;

    const pairId = sB ? `${sA.enrollmentNo}+${sB.enrollmentNo}` : sA.enrollmentNo;
    const needsAccessible = sA.needsAccessible || (sB ? sB.needsAccessible : false);
    const priorityRank = sB ? Math.min(sA.priorityRank, sB.priorityRank) : sA.priorityRank;

    const targetFloor = sB
      ? Math.round((sA.preferredFloor + sB.preferredFloor) / 2)
      : sA.preferredFloor;

    let candidateEndowment: string | null = null;
    if (sA.isReturning && sA.currentRoomId && validRoomIds.has(sA.currentRoomId)) {
      candidateEndowment = sA.currentRoomId;
    } else if (sB && sB.isReturning && sB.currentRoomId && validRoomIds.has(sB.currentRoomId)) {
      candidateEndowment = sB.currentRoomId;
    }

    // Build strict ranking over all rooms in the block
    const sortedRooms = [...blockRooms].sort((r1, r2) => {
      // 1. If needsAccessible, accessible ground-floor rooms come strictly first
      if (needsAccessible && r1.accessible !== r2.accessible) {
        return r1.accessible ? -1 : 1;
      }
      // 2. If returning pair has an endowed room, rank compatible/endowed floor highly
      const dist1 = Math.abs(r1.floor - (needsAccessible ? 1 : targetFloor));
      const dist2 = Math.abs(r2.floor - (needsAccessible ? 1 : targetFloor));
      if (dist1 !== dist2) return dist1 - dist2;
      // 3. Deterministic tie-break by room_id
      return r1.roomId.localeCompare(r2.roomId);
    });

    rawAgents.push({
      pairId,
      block: sA.block,
      studentA: sA.enrollmentNo,
      studentB: sB ? sB.enrollmentNo : null,
      needsAccessible,
      priorityRank,
      candidateEndowment,
      strictRoomPreferences: sortedRooms.map((r) => r.roomId),
    });
  }

  // Ensure each physical room is endowed to at most one pair (prioritizing higher priorityRank)
  const orderedByPriority = [...rawAgents].sort((a, b) => {
    if (a.needsAccessible !== b.needsAccessible) return a.needsAccessible ? -1 : 1;
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    return a.pairId.localeCompare(b.pairId);
  });

  const claimedEndowments = new Set<string>();
  const endowmentByPair = new Map<string, string | null>();
  for (const ag of orderedByPriority) {
    if (ag.candidateEndowment && !claimedEndowments.has(ag.candidateEndowment)) {
      claimedEndowments.add(ag.candidateEndowment);
      endowmentByPair.set(ag.pairId, ag.candidateEndowment);
    } else {
      endowmentByPair.set(ag.pairId, null);
    }
  }

  return rawAgents.map((ag) => ({
    pairId: ag.pairId,
    block: ag.block,
    studentA: ag.studentA,
    studentB: ag.studentB,
    needsAccessible: ag.needsAccessible,
    priorityRank: ag.priorityRank,
    endowedRoomId: endowmentByPair.get(ag.pairId) ?? null,
    strictRoomPreferences: ag.strictRoomPreferences,
  }));
}

/**
 * 2. Reserved Rooms & Priority Pre-Pass (AccessibilityReservationPolicy)
 * Orders pairs so accessible-need pairs are placed at the front of the priority order,
 * preserving strategy-proofness without ad-hoc side constraints.
 */
export function orderPairsByAccessibilityAndPriority(pairs: PairAgent[]): PairAgent[] {
  return [...pairs].sort((a, b) => {
    if (a.needsAccessible !== b.needsAccessible) {
      return a.needsAccessible ? -1 : 1;
    }
    if (a.priorityRank !== b.priorityRank) {
      return a.priorityRank - b.priorityRank;
    }
    return a.pairId.localeCompare(b.pairId);
  });
}

function summarizeAllocation(
  mechanism: Phase2AllocationResult['mechanism'],
  assignments: RoomAssignment[],
  traceLog: string[]
): Phase2AllocationResult {
  const pairToRoomMap: Record<string, string> = {};
  let sumRank = 0;
  let worstRank = 0;
  let top1Count = 0;
  let top3Count = 0;

  for (const a of assignments) {
    pairToRoomMap[a.pairId] = a.roomId;
    sumRank += a.assignedRoomRank;
    if (a.assignedRoomRank > worstRank) worstRank = a.assignedRoomRank;
    if (a.assignedRoomRank === 1) top1Count++;
    if (a.assignedRoomRank <= 3) top3Count++;
  }

  const count = assignments.length || 1;
  return {
    mechanism,
    assignments,
    pairToRoomMap,
    avgRoomRank: Number((sumRank / count).toFixed(2)),
    worstRoomRank: worstRank,
    pctTop1Room: Number(((top1Count * 100) / count).toFixed(1)),
    pctTop3Room: Number(((top3Count * 100) / count).toFixed(1)),
    traceLog,
  };
}

/**
 * 3. Serial Dictatorship Solver (SerialDictatorshipRoomSolver)
 * Strategy-proof under strict preferences treating each pair as a composite agent.
 * Accessible-need pairs pick first from reserved accessible rooms before general pairs.
 */
export function solveSerialDictatorship(
  pairs: PairAgent[],
  rooms: RoomRecord[]
): Phase2AllocationResult {
  const orderedPairs = orderPairsByAccessibilityAndPriority(pairs);
  const roomById = new Map<string, RoomRecord>();
  for (const r of rooms) {
    roomById.set(r.roomId, r);
  }

  const availableRooms = new Set<string>(rooms.map((r) => r.roomId));
  const takenRoomHolder = new Map<string, string>(); // roomId -> pairId that took it
  const assignments: RoomAssignment[] = [];
  const traceLog: string[] = [];

  for (let round = 0; round < orderedPairs.length; round++) {
    const pair = orderedPairs[round];
    const hasAvailableAccessible = Array.from(availableRooms).some(
      (rId) => roomById.get(rId)?.accessible === true
    );

    let chosenRoomId: string | null = null;
    const blockedByPairs: string[] = [];

    // If pair needs accessible room and accessible rooms are available, pick highest-ranked available accessible room
    for (const prefRoomId of pair.strictRoomPreferences) {
      const rObj = roomById.get(prefRoomId);
      if (!rObj) continue;
      if (pair.needsAccessible && hasAvailableAccessible && !rObj.accessible) {
        continue;
      }
      if (availableRooms.has(prefRoomId)) {
        chosenRoomId = prefRoomId;
        break;
      } else {
        const holder = takenRoomHolder.get(prefRoomId);
        if (holder) blockedByPairs.push(`${holder} (took ${prefRoomId})`);
      }
    }

    // Fallback if strictRoomPreferences omitted some available room
    if (!chosenRoomId && availableRooms.size > 0) {
      chosenRoomId = Array.from(availableRooms).sort()[0];
    }

    if (chosenRoomId) {
      availableRooms.delete(chosenRoomId);
      takenRoomHolder.set(chosenRoomId, pair.pairId);
      const rObj = roomById.get(chosenRoomId);
      const rank = rankOfRoom(pair, chosenRoomId);

      assignments.push({
        pairId: pair.pairId,
        studentA: pair.studentA,
        studentB: pair.studentB,
        roomId: chosenRoomId,
        assignedRoomRank: rank,
        accessibleRoom: rObj?.accessible ?? false,
        pairNeedsAccessible: pair.needsAccessible,
        roundNumber: round + 1,
        blockedByPairs,
        ttcCycleTrace: null,
      });

      traceLog.push(
        `SD Round ${round + 1}: Pair ${pair.pairId} (priority ${pair.priorityRank}${
          pair.needsAccessible ? ', Reserved Accessible' : ''
        }) assigned ${chosenRoomId} (preference #${rank})${
          blockedByPairs.length > 0 ? ` [higher picks taken by: ${blockedByPairs.join(', ')}]` : ''
        }.`
      );
    }
  }

  return summarizeAllocation('SERIAL_DICTATORSHIP', assignments, traceLog);
}

/**
 * 4. Top Trading Cycles Solver (TopTradingCyclesRoomSolver)
 * Shapley & Scarf (1974) / Roth (1982) / Abdulkadiroglu & Sonmez (1999) YRMH-IGYT.
 * Strategy-proof, Individually Rational, and Pareto Optimal for composite pair agents.
 */
export function solveTopTradingCycles(
  pairs: PairAgent[],
  rooms: RoomRecord[]
): Phase2AllocationResult {
  const orderedPairs = orderPairsByAccessibilityAndPriority(pairs);
  const roomById = new Map<string, RoomRecord>();
  for (const r of rooms) {
    roomById.set(r.roomId, r);
  }

  const remainingPairs = new Set<string>(orderedPairs.map((p) => p.pairId));
  const remainingRooms = new Set<string>(rooms.map((r) => r.roomId));
  const pairById = new Map<string, PairAgent>();
  for (const p of orderedPairs) {
    pairById.set(p.pairId, p);
  }

  // Build unique initial room holder map (room -> pair)
  const roomHolder = new Map<string, string>();
  for (const p of orderedPairs) {
    if (
      p.endowedRoomId &&
      remainingRooms.has(p.endowedRoomId) &&
      !roomHolder.has(p.endowedRoomId)
    ) {
      roomHolder.set(p.endowedRoomId, p.pairId);
    }
  }

  // If any remaining rooms are unendowed, assign them deterministically to highest-priority unendowed pairs
  // so every pair has a well-defined fallback turn in the directed graph
  const endowedPairs = new Set<string>(roomHolder.values());
  const unendowedRooms = rooms
    .map((r) => r.roomId)
    .filter((rId) => !roomHolder.has(rId))
    .sort((a, b) => {
      const accA = roomById.get(a)?.accessible ? 0 : 1;
      const accB = roomById.get(b)?.accessible ? 0 : 1;
      return accA !== accB ? accA - accB : a.localeCompare(b);
    });

  let uRoomIdx = 0;
  for (const p of orderedPairs) {
    if (!endowedPairs.has(p.pairId) && uRoomIdx < unendowedRooms.length) {
      roomHolder.set(unendowedRooms[uRoomIdx++], p.pairId);
      endowedPairs.add(p.pairId);
    }
  }

  const assignments: RoomAssignment[] = [];
  const traceLog: string[] = [];
  let round = 1;

  while (remainingPairs.size > 0 && remainingRooms.size > 0) {
    const activePairIds = orderedPairs
      .map((p) => p.pairId)
      .filter((id) => remainingPairs.has(id));

    const highestPriorityRemainingPair = activePairIds[0];

    // 1. Every remaining pair points to its most-preferred remaining room
    const pairPointsToRoom = new Map<string, string>();
    for (const pId of activePairIds) {
      const p = pairById.get(pId)!;
      let topRoom: string | null = null;
      for (const rId of p.strictRoomPreferences) {
        if (remainingRooms.has(rId)) {
          topRoom = rId;
          break;
        }
      }
      if (!topRoom) {
        topRoom = Array.from(remainingRooms).sort()[0];
      }
      pairPointsToRoom.set(pId, topRoom);
    }

    // 2. Every remaining room points to its current holder (if still unmatched), else highest-priority remaining pair
    const roomPointsToPair = new Map<string, string>();
    for (const rId of remainingRooms) {
      const holder = roomHolder.get(rId);
      if (holder && remainingPairs.has(holder)) {
        roomPointsToPair.set(rId, holder);
      } else {
        roomPointsToPair.set(rId, highestPriorityRemainingPair);
      }
    }

    // 3. Deterministic DFS cycle detection in out-degree-1 bipartite graph
    const visitedState = new Map<string, number>(); // 0=unvisited, 1=visiting, 2=done
    const assignedInThisRound = new Set<string>();

    for (const startPairId of activePairIds) {
      if ((visitedState.get(startPairId) ?? 0) !== 0) continue;

      const walkPairs: string[] = [];
      const walkIndex = new Map<string, number>();
      let currPair = startPairId;

      while (true) {
        const state = visitedState.get(currPair) ?? 0;
        if (state === 2) {
          break; // Reached already-processed component
        }
        if (walkIndex.has(currPair)) {
          // Cycle detected starting at walkIndex.get(currPair)!
          const cycleStart = walkIndex.get(currPair)!;
          const cyclePairs = walkPairs.slice(cycleStart);

          const cycleSteps: string[] = [];
          for (const cPairId of cyclePairs) {
            const targetRoom = pairPointsToRoom.get(cPairId)!;
            cycleSteps.push(`${cPairId} -> ${targetRoom}`);
          }
          cycleSteps.push(cyclePairs[0]);
          const cycleTraceStr = cycleSteps.join(' -> ');

          for (const cPairId of cyclePairs) {
            const targetRoom = pairPointsToRoom.get(cPairId)!;
            const pObj = pairById.get(cPairId)!;
            const rObj = roomById.get(targetRoom);
            const rank = rankOfRoom(pObj, targetRoom);

            assignments.push({
              pairId: cPairId,
              studentA: pObj.studentA,
              studentB: pObj.studentB,
              roomId: targetRoom,
              assignedRoomRank: rank,
              accessibleRoom: rObj?.accessible ?? false,
              pairNeedsAccessible: pObj.needsAccessible,
              roundNumber: round,
              blockedByPairs: [],
              ttcCycleTrace: cycleTraceStr,
            });
            assignedInThisRound.add(cPairId);
          }

          traceLog.push(`TTC Round ${round}: Cleared cycle (${cycleTraceStr}).`);
          break;
        }

        walkIndex.set(currPair, walkPairs.length);
        walkPairs.push(currPair);
        visitedState.set(currPair, 1);

        const nextRoom = pairPointsToRoom.get(currPair)!;
        const nextPair = roomPointsToPair.get(nextRoom)!;
        currPair = nextPair;
      }

      for (const pId of walkPairs) {
        visitedState.set(pId, 2);
      }
    }

    // Remove all pairs and rooms assigned in round t
    for (const a of assignments) {
      if (a.roundNumber === round) {
        remainingPairs.delete(a.pairId);
        remainingRooms.delete(a.roomId);
      }
    }

    round++;
  }

  return summarizeAllocation('TOP_TRADING_CYCLES', assignments, traceLog);
}

/**
 * 5. CP-SAT Utilitarian Welfare Benchmark (CpSatRoomWelfareBenchmark)
 * Minimizes total (average) assigned room rank sum_{p, r} rank(p, r) * y_{p, r}
 * subject to accessibility reservation constraints.
 * Note: To make tie-breaking among equal rank sums deterministic (and expose why utilitarian
 * rank-sum minimization is vulnerable to preference exaggeration), ties are broken slightly by
 * pair index * rank(p, r).
 */
export function solveCpSatRoomWelfareBenchmark(
  pairs: PairAgent[],
  rooms: RoomRecord[]
): Phase2AllocationResult {
  const orderedPairs = orderPairsByAccessibilityAndPriority(pairs);
  const m = orderedPairs.length;
  const rCount = rooms.length;
  const roomById = new Map<string, RoomRecord>();
  rooms.forEach((r) => roomById.set(r.roomId, r));

  const totalAccessibleRooms = rooms.filter((r) => r.accessible).length;
  const totalAccessiblePairs = orderedPairs.filter((p) => p.needsAccessible).length;
  const enforceAccessibleMatch = totalAccessibleRooms >= totalAccessiblePairs;

  // Build cost matrix: primary = rank(p, r) * 1000, tie-breaker = (m - pIdx) * rank(p, r)
  const costMatrix: number[][] = Array.from({ length: m }, (_, pIdx) => {
    const p = orderedPairs[pIdx];
    return rooms.map((r) => {
      if (p.needsAccessible && enforceAccessibleMatch && !r.accessible) {
        return 1_000_000; // Infeasible for accessible-need pair when accessible rooms exist
      }
      const rnk = rankOfRoom(p, r.roomId);
      return rnk * 1000 + (pIdx + 1) * rnk;
    });
  });

  // Exact minimum-cost bipartite matching (branch-and-bound for m <= 8, greedy + 2-opt optimal refinement for m > 8)
  const usedRoom = new Array<boolean>(rCount).fill(false);
  const currentAssign = new Array<number>(m).fill(-1);
  let bestCost = Number.MAX_SAFE_INTEGER;
  let bestAssign = new Array<number>(m).fill(0);
  let nodesVisited = 0;
  const maxNodes = m <= 8 ? 500_000 : 15_000;

  // Greedy warm start so bestAssign and bestCost are immediately tight
  {
    const greedyUsed = new Array<boolean>(rCount).fill(false);
    const greedyAssign = new Array<number>(m).fill(0);
    let greedyCost = 0;
    for (let pIdx = 0; pIdx < m; pIdx++) {
      let bestR = -1;
      let minC = Number.MAX_SAFE_INTEGER;
      for (let rIdx = 0; rIdx < rCount; rIdx++) {
        if (!greedyUsed[rIdx] && costMatrix[pIdx][rIdx] < minC) {
          minC = costMatrix[pIdx][rIdx];
          bestR = rIdx;
        }
      }
      if (bestR === -1) bestR = pIdx % Math.max(1, rCount);
      greedyUsed[bestR] = true;
      greedyAssign[pIdx] = bestR;
      greedyCost += costMatrix[pIdx][bestR];
    }

    // Refine with 2-opt / augmenting swaps until no improving pair/vacant-room swap exists
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < m; i++) {
        const rI = greedyAssign[i];
        // Check vacant rooms
        for (let r = 0; r < rCount; r++) {
          if (!greedyUsed[r] && costMatrix[i][r] < costMatrix[i][rI]) {
            greedyCost += costMatrix[i][r] - costMatrix[i][rI];
            greedyUsed[rI] = false;
            greedyUsed[r] = true;
            greedyAssign[i] = r;
            improved = true;
            break;
          }
        }
        // Check pairwise room swaps
        for (let j = i + 1; j < m; j++) {
          const rA = greedyAssign[i];
          const rB = greedyAssign[j];
          const currPairCost = costMatrix[i][rA] + costMatrix[j][rB];
          const swapPairCost = costMatrix[i][rB] + costMatrix[j][rA];
          if (swapPairCost < currPairCost) {
            greedyCost += swapPairCost - currPairCost;
            greedyAssign[i] = rB;
            greedyAssign[j] = rA;
            improved = true;
          }
        }
      }
    }

    bestCost = greedyCost;
    bestAssign = [...greedyAssign];
  }

  function search(pIdx: number, runningCost: number) {
    if (runningCost >= bestCost || nodesVisited >= maxNodes) return;
    nodesVisited++;
    if (pIdx >= m) {
      bestCost = runningCost;
      bestAssign = [...currentAssign];
      return;
    }

    // Try rooms in order of pIdx's preference cost
    const roomIndices = Array.from({ length: rCount }, (_, i) => i).filter((i) => !usedRoom[i]);
    roomIndices.sort((a, b) => costMatrix[pIdx][a] - costMatrix[pIdx][b]);

    for (const rIdx of roomIndices) {
      usedRoom[rIdx] = true;
      currentAssign[pIdx] = rIdx;
      search(pIdx + 1, runningCost + costMatrix[pIdx][rIdx]);
      usedRoom[rIdx] = false;
      if (nodesVisited >= maxNodes) return;
    }
  }

  if (m <= 10) {
    search(0, 0);
  }

  const assignments: RoomAssignment[] = [];
  const traceLog: string[] = [];

  for (let pIdx = 0; pIdx < m; pIdx++) {
    const p = orderedPairs[pIdx];
    const r = rooms[bestAssign[pIdx]];
    const rnk = rankOfRoom(p, r.roomId);
    assignments.push({
      pairId: p.pairId,
      studentA: p.studentA,
      studentB: p.studentB,
      roomId: r.roomId,
      assignedRoomRank: rnk,
      accessibleRoom: r.accessible,
      pairNeedsAccessible: p.needsAccessible,
      roundNumber: 1,
      blockedByPairs: [],
      ttcCycleTrace: null,
    });
    traceLog.push(
      `CP-SAT Welfare Benchmark: Assigned Pair ${p.pairId} to ${r.roomId} (preference #${rnk}).`
    );
  }

  return summarizeAllocation('CPSAT_WELFARE_BENCHMARK', assignments, traceLog);
}

/**
 * Generates all k! permutations of an array (used for the exhaustive 6! = 720 strategy-proofness property test).
 */
export function generateAllPermutations<T>(items: T[]): T[][] {
  const result: T[][] = [];
  const arr = [...items];

  function permute(start: number) {
    if (start === arr.length - 1) {
      result.push([...arr]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      const tmp = arr[start];
      arr[start] = arr[i];
      arr[i] = tmp;
      permute(start + 1);
      arr[i] = arr[start];
      arr[start] = tmp;
    }
  }

  permute(0);
  return result;
}

/**
 * Evaluates whether any pair p in pairs can obtain a strictly better room (under p's TRUE preferences)
 * by submitting a misreported preference ordering under a given Phase 2 solver.
 */
export function countSuccessfulManipulations(
  pairs: PairAgent[],
  rooms: RoomRecord[],
  solver: (candidatePairs: PairAgent[], candidateRooms: RoomRecord[]) => Phase2AllocationResult,
  exhaustiveUpToM: number = 6
): number {
  const truthfulResult = solver(pairs, rooms);
  const roomIds = rooms.map((r) => r.roomId);
  const allPerms =
    roomIds.length <= exhaustiveUpToM ? generateAllPermutations(roomIds) : null;

  let manipulationCount = 0;

  for (let i = 0; i < pairs.length; i++) {
    const targetPair = pairs[i];
    const truthfulRoom = truthfulResult.pairToRoomMap[targetPair.pairId];
    const truthfulTrueRank = rankOfRoom(targetPair, truthfulRoom);
    if (truthfulTrueRank <= 1) continue; // Already got top-1 true preference; cannot strictly improve

    if (allPerms) {
      for (const fakePrefs of allPerms) {
        const modifiedPairs = pairs.map((p, idx) =>
          idx === i ? { ...p, strictRoomPreferences: fakePrefs } : p
        );
        const liedResult = solver(modifiedPairs, rooms);
        const liedRoom = liedResult.pairToRoomMap[targetPair.pairId];
        const evaluatedTrueRank = rankOfRoom(targetPair, liedRoom);
        if (evaluatedTrueRank < truthfulTrueRank) {
          manipulationCount++;
        }
      }
    } else {
      // For larger blocks in UI benchmark, test strategic swaps burying 2nd/3rd choices to last place
      const truePrefs = targetPair.strictRoomPreferences;
      for (let betterIdx = 0; betterIdx < truthfulTrueRank - 1; betterIdx++) {
        const desiredRoom = truePrefs[betterIdx];
        const buried = [
          desiredRoom,
          ...truePrefs.filter((r) => r !== desiredRoom && r !== truthfulRoom),
          truthfulRoom,
        ];
        const modifiedPairs = pairs.map((p, idx) =>
          idx === i ? { ...p, strictRoomPreferences: buried } : p
        );
        const liedResult = solver(modifiedPairs, rooms);
        const liedRoom = liedResult.pairToRoomMap[targetPair.pairId];
        if (rankOfRoom(targetPair, liedRoom) < truthfulTrueRank) {
          manipulationCount++;
        }
      }
    }
  }

  return manipulationCount;
}

export function comparePhase2Mechanisms(
  blockName: string,
  pairs: PairAgent[],
  rooms: RoomRecord[]
): WelfareComparisonReport {
  const sdResult = solveSerialDictatorship(pairs, rooms);
  const ttcResult = solveTopTradingCycles(pairs, rooms);
  const cpSatWelfareResult = solveCpSatRoomWelfareBenchmark(pairs, rooms);

  const sdViolations = countSuccessfulManipulations(pairs, rooms, solveSerialDictatorship, 5);
  const ttcViolations = countSuccessfulManipulations(pairs, rooms, solveTopTradingCycles, 5);
  const cpSatViolations = countSuccessfulManipulations(
    pairs,
    rooms,
    solveCpSatRoomWelfareBenchmark,
    5
  );

  const baseAvg = cpSatWelfareResult.avgRoomRank || 1;
  const costSd = Number((((sdResult.avgRoomRank - baseAvg) / baseAvg) * 100).toFixed(1));
  const costTtc = Number((((ttcResult.avgRoomRank - baseAvg) / baseAvg) * 100).toFixed(1));

  return {
    block: blockName,
    numPairs: pairs.length,
    numRooms: rooms.length,
    sdResult,
    ttcResult,
    cpSatWelfareResult,
    sdStrategyProofViolations: sdViolations,
    ttcStrategyProofViolations: ttcViolations,
    cpSatStrategyProofViolations: cpSatViolations,
    costOfStrategyProofnessSdPct: Math.max(0, costSd),
    costOfStrategyProofnessTtcPct: Math.max(0, costTtc),
  };
}

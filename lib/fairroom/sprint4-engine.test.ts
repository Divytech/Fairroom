import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomRecord } from './sprint1-engine';
import {
  PairAgent,
  solveSerialDictatorship,
  solveTopTradingCycles,
  solveCpSatRoomWelfareBenchmark,
  rankOfRoom,
  generateAllPermutations,
} from './sprint4-engine';

function createSeededRng(seed32: number): () => number {
  let a = seed32 >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('1. serialDictatorshipShouldRespectPriorityAndAccessibilityReservations: Accessible-need pairs always receive accessible rooms when capacity exists, and no two pairs share a 2-bed room beyond capacity', () => {
  const rooms: RoomRecord[] = [
    { roomId: 'R101', block: 'Block-A', floor: 1, capacity: 2, accessible: true },
    { roomId: 'R102', block: 'Block-A', floor: 1, capacity: 2, accessible: true },
    { roomId: 'R201', block: 'Block-A', floor: 2, capacity: 2, accessible: false },
    { roomId: 'R202', block: 'Block-A', floor: 2, capacity: 2, accessible: false },
    { roomId: 'R301', block: 'Block-A', floor: 3, capacity: 2, accessible: false },
  ];

  // Note: P3 and P5 have needsAccessible = true despite lower nominal priorityRank (3 and 5),
  // while P1 and P2 also list R101/R102 first. AccessibilityReservationPolicy reserves R101/R102 for P3 and P5!
  const pairs: PairAgent[] = [
    {
      pairId: 'P1',
      block: 'Block-A',
      studentA: 'EN001',
      studentB: 'EN002',
      needsAccessible: false,
      priorityRank: 1,
      endowedRoomId: null,
      strictRoomPreferences: ['R101', 'R102', 'R201', 'R202', 'R301'],
    },
    {
      pairId: 'P2',
      block: 'Block-A',
      studentA: 'EN003',
      studentB: 'EN004',
      needsAccessible: false,
      priorityRank: 2,
      endowedRoomId: null,
      strictRoomPreferences: ['R101', 'R201', 'R202', 'R102', 'R301'],
    },
    {
      pairId: 'P3',
      block: 'Block-A',
      studentA: 'EN005',
      studentB: 'EN006',
      needsAccessible: true,
      priorityRank: 3,
      endowedRoomId: null,
      strictRoomPreferences: ['R101', 'R102', 'R201', 'R202', 'R301'],
    },
    {
      pairId: 'P4',
      block: 'Block-A',
      studentA: 'EN007',
      studentB: 'EN008',
      needsAccessible: false,
      priorityRank: 4,
      endowedRoomId: null,
      strictRoomPreferences: ['R201', 'R202', 'R301', 'R101', 'R102'],
    },
    {
      pairId: 'P5',
      block: 'Block-A',
      studentA: 'EN009',
      studentB: 'EN010',
      needsAccessible: true,
      priorityRank: 5,
      endowedRoomId: null,
      strictRoomPreferences: ['R102', 'R101', 'R201', 'R202', 'R301'],
    },
  ];

  const sdResult = solveSerialDictatorship(pairs, rooms);

  assert.equal(sdResult.assignments.length, 5);

  // Every assigned room must be distinct (no two pairs share a 2-bed room)
  const assignedRoomIds = sdResult.assignments.map((a) => a.roomId);
  assert.equal(new Set(assignedRoomIds).size, 5);

  // Accessible-need pairs P3 and P5 must receive accessible rooms R101 and R102
  for (const a of sdResult.assignments) {
    if (a.pairNeedsAccessible) {
      assert.equal(a.accessibleRoom, true, `Accessible pair ${a.pairId} must get an accessible room`);
    }
  }
  assert.equal(sdResult.pairToRoomMap['P3'], 'R101');
  assert.equal(sdResult.pairToRoomMap['P5'], 'R102');
});

test('2. topTradingCyclesShouldDetectMultiHopTradingLoops: Round 1 clears 3-way cycle (P1 -> R_B -> P2 -> R_C -> P3 -> R_A -> P1) and Round 2 assigns P4 to R_D', () => {
  const rooms: RoomRecord[] = [
    { roomId: 'R_A', block: 'Block-A', floor: 1, capacity: 2, accessible: false },
    { roomId: 'R_B', block: 'Block-A', floor: 1, capacity: 2, accessible: false },
    { roomId: 'R_C', block: 'Block-A', floor: 2, capacity: 2, accessible: false },
    { roomId: 'R_D', block: 'Block-A', floor: 2, capacity: 2, accessible: false },
  ];

  const pairs: PairAgent[] = [
    {
      pairId: 'P1',
      block: 'Block-A',
      studentA: 'S1',
      studentB: 'S2',
      needsAccessible: false,
      priorityRank: 1,
      endowedRoomId: 'R_A',
      strictRoomPreferences: ['R_B', 'R_A', 'R_C', 'R_D'],
    },
    {
      pairId: 'P2',
      block: 'Block-A',
      studentA: 'S3',
      studentB: 'S4',
      needsAccessible: false,
      priorityRank: 2,
      endowedRoomId: 'R_B',
      strictRoomPreferences: ['R_C', 'R_B', 'R_A', 'R_D'],
    },
    {
      pairId: 'P3',
      block: 'Block-A',
      studentA: 'S5',
      studentB: 'S6',
      needsAccessible: false,
      priorityRank: 3,
      endowedRoomId: 'R_C',
      strictRoomPreferences: ['R_A', 'R_C', 'R_B', 'R_D'],
    },
    {
      pairId: 'P4',
      block: 'Block-A',
      studentA: 'S7',
      studentB: 'S8',
      needsAccessible: false,
      priorityRank: 4,
      endowedRoomId: 'R_D',
      strictRoomPreferences: ['R_A', 'R_D', 'R_B', 'R_C'],
    },
  ];

  const ttcResult = solveTopTradingCycles(pairs, rooms);

  assert.equal(ttcResult.pairToRoomMap['P1'], 'R_B');
  assert.equal(ttcResult.pairToRoomMap['P2'], 'R_C');
  assert.equal(ttcResult.pairToRoomMap['P3'], 'R_A');
  assert.equal(ttcResult.pairToRoomMap['P4'], 'R_D');

  const p1Assign = ttcResult.assignments.find((a) => a.pairId === 'P1')!;
  const p4Assign = ttcResult.assignments.find((a) => a.pairId === 'P4')!;

  assert.equal(p1Assign.roundNumber, 1);
  assert.equal(p1Assign.ttcCycleTrace, 'P1 -> R_B -> P2 -> R_C -> P3 -> R_A -> P1');
  assert.equal(p4Assign.roundNumber, 2);
});

test('3. ttcAndSdShouldBeIndividuallyRationalAndParetoOptimal: In TTC no returning pair gets a room worse than its endowment, and neither TTC nor SD admits a Pareto-improving room trade', () => {
  const rng = createSeededRng(20261105);
  const m = 6;
  const roomIds = Array.from({ length: m }, (_, i) => `R${i + 1}`);
  const rooms: RoomRecord[] = roomIds.map((rId, idx) => ({
    roomId: rId,
    block: 'Block-A',
    floor: Math.floor(idx / 2) + 1,
    capacity: 2,
    accessible: false,
  }));

  for (let trial = 0; trial < 25; trial++) {
    const pairs: PairAgent[] = Array.from({ length: m }, (_, i) => {
      const prefs = [...roomIds];
      for (let k = prefs.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        const tmp = prefs[k];
        prefs[k] = prefs[j];
        prefs[j] = tmp;
      }
      return {
        pairId: `P${i + 1}`,
        block: 'Block-A',
        studentA: `S${2 * i + 1}`,
        studentB: `S${2 * i + 2}`,
        needsAccessible: false,
        priorityRank: i + 1,
        endowedRoomId: roomIds[i],
        strictRoomPreferences: prefs,
      };
    });

    const ttcResult = solveTopTradingCycles(pairs, rooms);
    const sdResult = solveSerialDictatorship(pairs, rooms);

    // 1. Individual Rationality in TTC: rank(assignedRoom) <= rank(endowedRoom)
    for (const p of pairs) {
      const assignedRoom = ttcResult.pairToRoomMap[p.pairId];
      const assignedRank = rankOfRoom(p, assignedRoom);
      const endowedRank = rankOfRoom(p, p.endowedRoomId!);
      assert.equal(
        assignedRank <= endowedRank,
        true,
        `TTC Individual Rationality violated for ${p.pairId}: assigned rank ${assignedRank} > endowed rank ${endowedRank}`
      );
    }

    // 2. Pareto Optimality for both TTC and SD:
    // Verify across all 6! = 720 possible room assignments that NO assignment makes at least one pair
    // strictly better off without making another pair strictly worse off.
    const allRoomPerms = generateAllPermutations(roomIds);
    for (const result of [ttcResult, sdResult]) {
      for (const altAssignment of allRoomPerms) {
        let allAtLeastAsGood = true;
        let someStrictlyBetter = false;
        for (let i = 0; i < m; i++) {
          const p = pairs[i];
          const currRank = rankOfRoom(p, result.pairToRoomMap[p.pairId]);
          const altRank = rankOfRoom(p, altAssignment[i]);
          if (altRank > currRank) {
            allAtLeastAsGood = false;
            break;
          }
          if (altRank < currRank) {
            someStrictlyBetter = true;
          }
        }
        assert.equal(
          allAtLeastAsGood && someStrictlyBetter,
          false,
          `${result.mechanism} failed Pareto optimality at trial ${trial}`
        );
      }
    }
  }
});

test('4. phase2MechanismsShouldPassExhaustiveStrategyProofnessPropertyTest: Across 20 randomized cohorts x 6 pairs x 6! (720) fake preference permutations = 86,400 manipulation attempts, SD and TTC have 0 successful manipulations', () => {
  const rng = createSeededRng(7777777);
  const m = 6;
  const roomIds = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];
  const rooms: RoomRecord[] = roomIds.map((rId, idx) => ({
    roomId: rId,
    block: 'Block-A',
    floor: Math.floor(idx / 2) + 1,
    capacity: 2,
    accessible: false,
  }));

  const all720Permutations = generateAllPermutations(roomIds);
  assert.equal(all720Permutations.length, 720);

  let totalManipulationAttemptsPerMechanism = 0;
  let sdSuccessfulManipulations = 0;
  let ttcSuccessfulManipulations = 0;

  for (let cohortIdx = 0; cohortIdx < 20; cohortIdx++) {
    const truePairs: PairAgent[] = Array.from({ length: m }, (_, i) => {
      const prefs = [...roomIds];
      for (let k = prefs.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        const tmp = prefs[k];
        prefs[k] = prefs[j];
        prefs[j] = tmp;
      }
      return {
        pairId: `P${i + 1}`,
        block: 'Block-A',
        studentA: `S${2 * i + 1}`,
        studentB: `S${2 * i + 2}`,
        needsAccessible: false,
        priorityRank: i + 1,
        endowedRoomId: roomIds[i],
        strictRoomPreferences: prefs,
      };
    });

    const truthfulSd = solveSerialDictatorship(truePairs, rooms);
    const truthfulTtc = solveTopTradingCycles(truePairs, rooms);

    for (let pIdx = 0; pIdx < m; pIdx++) {
      const manipulator = truePairs[pIdx];
      const trueRankUnderSd = rankOfRoom(
        manipulator,
        truthfulSd.pairToRoomMap[manipulator.pairId]
      );
      const trueRankUnderTtc = rankOfRoom(
        manipulator,
        truthfulTtc.pairToRoomMap[manipulator.pairId]
      );

      for (let permIdx = 0; permIdx < 720; permIdx++) {
        totalManipulationAttemptsPerMechanism++;
        const fakePref = all720Permutations[permIdx];

        const manipulatedCohort = truePairs.map((pair, idx) =>
          idx === pIdx ? { ...pair, strictRoomPreferences: fakePref } : pair
        );

        const liedSd = solveSerialDictatorship(manipulatedCohort, rooms);
        const liedSdTrueRank = rankOfRoom(
          manipulator,
          liedSd.pairToRoomMap[manipulator.pairId]
        );
        if (liedSdTrueRank < trueRankUnderSd) {
          sdSuccessfulManipulations++;
        }

        const liedTtc = solveTopTradingCycles(manipulatedCohort, rooms);
        const liedTtcTrueRank = rankOfRoom(
          manipulator,
          liedTtc.pairToRoomMap[manipulator.pairId]
        );
        if (liedTtcTrueRank < trueRankUnderTtc) {
          ttcSuccessfulManipulations++;
        }
      }
    }
  }

  assert.equal(totalManipulationAttemptsPerMechanism, 86400);
  assert.equal(sdSuccessfulManipulations, 0);
  assert.equal(ttcSuccessfulManipulations, 0);

  // Also verify that CP-SAT Utilitarian Welfare Benchmark runs cleanly on the same rooms
  const sampleCohort: PairAgent[] = roomIds.map((rId, i) => ({
    pairId: `P${i + 1}`,
    block: 'Block-A',
    studentA: `S${2 * i + 1}`,
    studentB: `S${2 * i + 2}`,
    needsAccessible: false,
    priorityRank: i + 1,
    endowedRoomId: rId,
    strictRoomPreferences: roomIds,
  }));
  const cpSatRes = solveCpSatRoomWelfareBenchmark(sampleCohort, rooms);
  assert.equal(cpSatRes.assignments.length, 6);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StudentRecord,
  RoomRecord,
  padCohortByBlock,
  generateSyntheticCohort,
} from './sprint1-engine';
import { Matching } from './sprint2-engine';
import {
  evaluateCohortFairnessMetrics,
  runFullPipelineAndBenchmarks,
  runManipulationExperiment,
  generateViva120DemoCohort,
} from './sprint5-engine';

test('1. shouldNeverCountPaddedPartnersAsListedPreferenceHits', () => {
  const students: StudentRecord[] = [
    {
      enrollmentNo: 'A',
      name: 'Student A',
      fatherName: 'Father A',
      block: 'Block-A',
      pref1: 'B',
      pref2: null,
      pref3: null,
      pref4: null,
      isReturning: false,
      currentRoomId: null,
      needsAccessible: false,
      priorityRank: 1,
      preferredFloor: 1,
    },
    {
      enrollmentNo: 'B',
      name: 'Student B',
      fatherName: 'Father B',
      block: 'Block-A',
      pref1: 'D',
      pref2: null,
      pref3: null,
      pref4: null,
      isReturning: false,
      currentRoomId: null,
      needsAccessible: false,
      priorityRank: 2,
      preferredFloor: 1,
    },
    {
      enrollmentNo: 'C',
      name: 'Student C',
      fatherName: 'Father C',
      block: 'Block-A',
      pref1: null,
      pref2: null,
      pref3: null,
      pref4: null,
      isReturning: false,
      currentRoomId: null,
      needsAccessible: false,
      priorityRank: 3,
      preferredFloor: 1,
    },
    {
      enrollmentNo: 'D',
      name: 'Student D',
      fatherName: 'Father D',
      block: 'Block-A',
      pref1: 'B',
      pref2: null,
      pref3: null,
      pref4: null,
      isReturning: false,
      currentRoomId: null,
      needsAccessible: false,
      priorityRank: 4,
      preferredFloor: 1,
    },
  ];

  const rooms: RoomRecord[] = [
    { roomId: 'A-101', block: 'Block-A', floor: 1, capacity: 2, accessible: false },
    { roomId: 'A-102', block: 'Block-A', floor: 1, capacity: 2, accessible: false },
  ];

  const paddedByBlock = padCohortByBlock(students, 42);
  const aPadded = paddedByBlock['Block-A']['A'];
  assert.deepEqual(aPadded.rawListedPrefs, ['B']);
  assert.equal(aPadded.completePaddedPrefs.includes('C'), true);

  const forcedMatching: Matching = {
    partnerMap: { A: 'C', C: 'A', B: 'D', D: 'B' },
  };

  const aOnlyMetrics = evaluateCohortFairnessMetrics(
    'TEST_A_ONLY',
    [students[0]],
    paddedByBlock,
    { 'Block-A': forcedMatching },
    {}
  );

  assert.equal(aOnlyMetrics.studentsWithAtLeastOneListedPref, 1);
  assert.equal(aOnlyMetrics.matchedToListedPref1Count, 0);
  assert.equal(aOnlyMetrics.matchedToListedPref2Count, 0);
  assert.equal(aOnlyMetrics.matchedToListedPref3Count, 0);
  assert.equal(aOnlyMetrics.matchedToListedPref4Count, 0);
  assert.equal(aOnlyMetrics.matchedToUnlistedPartnerCount, 1);
  assert.equal(aOnlyMetrics.pctSatisfiedAmongStudentsWhoListedPrefs, 0.0);

  const run = runFullPipelineAndBenchmarks('RUN-1', students, rooms, 42, 'TOP_TRADING_CYCLES');
  assert.equal(run.decisionTraces['A'].assignedRoommateEnrollmentNo, 'C');
  assert.equal(run.decisionTraces['A'].preferenceStatus, 'UNLISTED_PADDED_PARTNER');
});

test('2. shouldGenerateCompleteDecisionTraceForEveryStudent', () => {
  const cohort = generateSyntheticCohort(20261105, 24, ['Block-A', 'Block-B']);
  const run = runFullPipelineAndBenchmarks(
    'TRACE-24',
    cohort.students,
    cohort.rooms,
    20261105,
    'TOP_TRADING_CYCLES'
  );

  assert.equal(Object.keys(run.decisionTraces).length, 24);
  for (const s of cohort.students) {
    const trace = run.decisionTraces[s.enrollmentNo];
    assert.ok(trace);
    assert.ok(trace.phase1Explanation.length > 10);
    assert.ok(trace.phase2Explanation.length > 10);
    const expectedPartner =
      run.phase1ByBlock[s.block].selectedMatching.partnerMap[s.enrollmentNo];
    assert.equal(trace.assignedRoommateEnrollmentNo, expectedPartner);
    assert.ok(trace.phase1Explanation.includes(expectedPartner));
    assert.ok(trace.phase2Explanation.includes(trace.assignedRoomId));
  }
});

test('3. shouldProduceMeasuredBaselineComparisonWithoutHardcodedNumbers', () => {
  const cohort60 = generateSyntheticCohort(20261105, 60, ['Block-A', 'Block-B']);
  const run = runFullPipelineAndBenchmarks(
    'BENCH-60',
    cohort60.students,
    cohort60.rooms,
    20261105,
    'TOP_TRADING_CYCLES'
  );

  assert.equal(run.randomBaselineMetrics.totalStudents, 60);
  assert.equal(run.fcfsGreedyBaselineMetrics.totalStudents, 60);
  assert.equal(run.fairRoomMetrics.totalStudents, 60);

  assert.ok(
    run.fairRoomMetrics.blockingPairsOnCompleteLists <
      run.randomBaselineMetrics.blockingPairsOnCompleteLists,
    `Expected FairRoom BPs (${run.fairRoomMetrics.blockingPairsOnCompleteLists}) < Random BPs (${run.randomBaselineMetrics.blockingPairsOnCompleteLists})`
  );
});

test('4. manipulationSandboxAndViva120PresetShouldWorkDeterministically', () => {
  const demo120 = generateViva120DemoCohort(20261105);
  const run = runFullPipelineAndBenchmarks(
    'DEMO-120',
    demo120.students,
    demo120.rooms,
    20261105,
    'TOP_TRADING_CYCLES'
  );

  assert.equal(run.fairRoomMetrics.totalStudents, 120);
  assert.equal(run.phase1ByBlock['Block-A'].selectedSolver, 'IRVING_EXACT');
  assert.notEqual(run.phase1ByBlock['Block-B'].selectedSolver, 'IRVING_EXACT');

  // Test Phase 2 manipulation attempt (keeping roommate prefs unchanged, manipulating room prefs)
  const targetStudent = demo120.students[13]; // EN014
  const truthfulRaw = run.paddedByBlock[targetStudent.block][targetStudent.enrollmentNo].rawListedPrefs;
  const manipResult = runManipulationExperiment(run, {
    runId: run.runId,
    enrollmentNo: targetStudent.enrollmentNo,
    manipulatedRoommatePrefs: truthfulRaw,
    manipulatedRoomPrefs: ['A-310', 'A-205', 'A-101'],
  });

  assert.equal(manipResult.phase1Changed, false);
  assert.equal(manipResult.phase2Improved, false);
  assert.ok(manipResult.explanation.includes('strategy-proof'));
});

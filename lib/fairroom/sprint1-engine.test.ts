import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStudentsCsv,
  padBlockPreferences,
  generateSyntheticCohort,
  isListedPreference,
  listedPreferenceRank,
} from './sprint1-engine';

test('1. shouldDetectAllValidationErrors: Empty rows, duplicate enrollment numbers, self-selection, duplicate prefs in same row, unknown enrollment numbers, and cross-block references', () => {
  const csv = [
    'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
    'EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN001,,', // SELF_SELECTION on pref2
    'EN002,Vivaan Verma,Suresh Verma,Block-A,EN999,,,', // UNKNOWN_ENROLLMENT_NO (EN999)
    '   ', // EMPTY_ROW
    'EN001,Duplicate Student,Father Name,Block-A,,,,', // DUPLICATE_ENROLLMENT_NO
    'EN003,Aditya Nair,Mohan Nair,Block-A,EN002,EN002,,', // DUPLICATE_PREFERENCE_IN_ROW
    'EN004,Vihaan Patel,Ramesh Patel,Block-B,EN001,,,', // CROSS_BLOCK_PREFERENCE
  ].join('\n');

  const report = validateStudentsCsv(csv);

  assert.equal(report.isValid, false);
  assert.equal(report.errorCount, 6);

  const errorTypes = new Set(report.issues.map((i) => i.errorType));
  assert.equal(errorTypes.has('EMPTY_ROW'), true);
  assert.equal(errorTypes.has('DUPLICATE_ENROLLMENT_NO'), true);
  assert.equal(errorTypes.has('SELF_SELECTION'), true);
  assert.equal(errorTypes.has('DUPLICATE_PREFERENCE_IN_ROW'), true);
  assert.equal(errorTypes.has('UNKNOWN_ENROLLMENT_NO'), true);
  assert.equal(errorTypes.has('CROSS_BLOCK_PREFERENCE'), true);
});

test('2. shouldAcceptOneSidedPreferencesAsValid: When A lists B and B does not list A, zero errors are raised and oneSidedCount === 1', () => {
  const csv = [
    'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
    'EN001,Aarav Sharma,Rajesh Sharma,Block-A,,,,',
    'EN003,Aditya Nair,Mohan Nair,Block-A,EN001,,,',
  ].join('\n');

  const report = validateStudentsCsv(csv);

  assert.equal(report.isValid, true);
  assert.equal(report.errorCount, 0);
  assert.equal(report.oneSidedCount, 1);
  assert.equal(report.sanitizedStudents.length, 2);
});

test('3. shouldProduceCompleteAndDeterministicPaddedRankings: Block of N=20 students gets permutation of 19 peers, rawListedPrefs at 0..k-1, byte-identical across runs', () => {
  const masterSeed = 20261105;
  const cohort = generateSyntheticCohort(masterSeed, 20, ['Block-A']);
  assert.equal(cohort.students.length, 20);

  const run1 = padBlockPreferences(cohort.students, masterSeed);
  const run2 = padBlockPreferences(cohort.students, masterSeed);

  assert.equal(Object.keys(run1).length, 20);
  assert.deepEqual(run1, run2); // Byte-identical rankings across identical seeds

  const allIds = new Set(cohort.students.map((s) => s.enrollmentNo));

  for (const s of cohort.students) {
    const padded = run1[s.enrollmentNo];
    assert.ok(padded);
    assert.equal(padded.hasOddBlockSoloSentinel, false);

    // Complete padded ranking must be a strict permutation of all 19 other students
    const complete = padded.completePaddedPrefs;
    assert.equal(complete.length, 19);
    assert.equal(complete.includes(s.enrollmentNo), false);
    assert.equal(new Set(complete).size, 19);
    for (const peerId of complete) {
      assert.equal(allIds.has(peerId), true);
    }

    // rawListedPrefs must remain strictly at indices 0..k-1
    const rawListed = padded.rawListedPrefs;
    const k = rawListed.length;
    assert.equal(k >= 0 && k <= 4, true);
    assert.deepEqual(complete.slice(0, k), rawListed);

    // Critical Invariant: padded partners at indices k..18 must be UNLISTED_PARTNER
    for (let idx = k; idx < 19; idx++) {
      const paddedPartner = complete[idx];
      assert.equal(isListedPreference(padded, paddedPartner), false);
      assert.equal(listedPreferenceRank(padded, paddedPartner), -1);
    }
  }
});

test('4. shouldHandleOddBlockSizeGracefully: Block of N=5 students pads cleanly with SOLO_DUMMY_Block-A ranked last by every real student', () => {
  const masterSeed = 42;
  const cohort = generateSyntheticCohort(masterSeed, 5, ['Block-A']);
  assert.equal(cohort.students.length, 5);

  const paddedMap = padBlockPreferences(cohort.students, masterSeed);
  const expectedSentinel = 'SOLO_DUMMY_Block-A';

  // 5 real students + 1 virtual solo sentinel = 6 participants
  assert.equal(Object.keys(paddedMap).length, 6);
  assert.ok(paddedMap[expectedSentinel]);

  for (const s of cohort.students) {
    const p = paddedMap[s.enrollmentNo];
    assert.equal(p.hasOddBlockSoloSentinel, true);
    assert.equal(p.soloSentinelId, expectedSentinel);
    assert.equal(p.completePaddedPrefs.length, 5);
    assert.equal(p.completePaddedPrefs[4], expectedSentinel);
    assert.equal(isListedPreference(p, expectedSentinel), false);
  }

  const sentinelPrefs = paddedMap[expectedSentinel];
  assert.equal(sentinelPrefs.rawListedPrefs.length, 0);
  assert.equal(sentinelPrefs.completePaddedPrefs.length, 5);
});

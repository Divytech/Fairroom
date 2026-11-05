package com.fairroom;

import com.fairroom.engine.ingestion.CsvValidationService;
import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.ingestion.SyntheticCohortGenerator;
import com.fairroom.engine.ingestion.ValidationErrorType;
import com.fairroom.engine.ingestion.ValidationReport;
import com.fairroom.engine.model.StudentRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mandatory Sprint 1 JUnit 5 + AssertJ Test Suite:
 * 1. shouldDetectAllValidationErrors()
 * 2. shouldAcceptOneSidedPreferencesAsValid()
 * 3. shouldProduceCompleteAndDeterministicPaddedRankings()
 * 4. shouldHandleOddBlockSizeGracefully()
 */
class Sprint1IngestionAndPaddingTest {

    private CsvValidationService validationService;
    private PreferencePaddingService paddingService;
    private SyntheticCohortGenerator cohortGenerator;

    @BeforeEach
    void setUp() {
        validationService = new CsvValidationService();
        paddingService = new PreferencePaddingService();
        cohortGenerator = new SyntheticCohortGenerator();
    }

    @Test
    @DisplayName("1. shouldDetectAllValidationErrors: Empty rows, duplicate enrollments, self-selection, duplicate prefs in row, unknown enrollments, and cross-block references")
    void shouldDetectAllValidationErrors() {
        String csv = String.join("\n",
                "enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4",
                "EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN001,,",        // SELF_SELECTION on pref2
                "EN002,Vivaan Verma,Suresh Verma,Block-A,EN999,,,",              // UNKNOWN_ENROLLMENT_NO (EN999)
                "   ",                                                           // EMPTY_ROW (blank line)
                "EN001,Duplicate Student,Father Name,Block-A,,,,",               // DUPLICATE_ENROLLMENT_NO
                "EN003,Aditya Nair,Mohan Nair,Block-A,EN002,EN002,,",            // DUPLICATE_PREFERENCE_IN_ROW
                "EN004,Vihaan Patel,Ramesh Patel,Block-B,EN001,,,"               // CROSS_BLOCK_PREFERENCE (Block-B -> Block-A)
        );

        ValidationReport report = validationService.validateStudentsCsv(csv);

        assertThat(report.isValid()).isFalse();
        assertThat(report.errorCount()).isEqualTo(6);
        assertThat(report.hasErrorType(ValidationErrorType.EMPTY_ROW)).isTrue();
        assertThat(report.hasErrorType(ValidationErrorType.DUPLICATE_ENROLLMENT_NO)).isTrue();
        assertThat(report.hasErrorType(ValidationErrorType.SELF_SELECTION)).isTrue();
        assertThat(report.hasErrorType(ValidationErrorType.DUPLICATE_PREFERENCE_IN_ROW)).isTrue();
        assertThat(report.hasErrorType(ValidationErrorType.UNKNOWN_ENROLLMENT_NO)).isTrue();
        assertThat(report.hasErrorType(ValidationErrorType.CROSS_BLOCK_PREFERENCE)).isTrue();
    }

    @Test
    @DisplayName("2. shouldAcceptOneSidedPreferencesAsValid: When A lists B and B does not list A, zero errors are raised and oneSidedCount increments")
    void shouldAcceptOneSidedPreferencesAsValid() {
        String csv = String.join("\n",
                "enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4",
                "EN001,Aarav Sharma,Rajesh Sharma,Block-A,,,,",
                "EN003,Aditya Nair,Mohan Nair,Block-A,EN001,,,"
        );

        ValidationReport report = validationService.validateStudentsCsv(csv);

        assertThat(report.isValid()).isTrue();
        assertThat(report.errorCount()).isZero();
        assertThat(report.oneSidedCount()).isEqualTo(1);
        assertThat(report.sanitizedStudents()).hasSize(2);
    }

    @Test
    @DisplayName("3. shouldProduceCompleteAndDeterministicPaddedRankings: Block of N=20 students gets permutation of 19 peers, rawListedPrefs at 0..k-1, byte-identical across runs")
    void shouldProduceCompleteAndDeterministicPaddedRankings() {
        long masterSeed = 20261105L;
        SyntheticCohortGenerator.GeneratedCohort cohort =
                cohortGenerator.generateCohort(masterSeed, 20, List.of("Block-A"));

        List<StudentRecord> students = cohort.students();
        assertThat(students).hasSize(20);

        Map<String, PaddedStudentPreferences> run1 = paddingService.padBlockPreferences(students, masterSeed);
        Map<String, PaddedStudentPreferences> run2 = paddingService.padBlockPreferences(students, masterSeed);

        assertThat(run1).hasSize(20);
        assertThat(run1).isEqualTo(run2); // Byte-identical deterministic rankings

        Set<String> allIds = students.stream()
                .map(StudentRecord::enrollmentNo)
                .collect(Collectors.toSet());

        for (StudentRecord s : students) {
            PaddedStudentPreferences padded = run1.get(s.enrollmentNo());
            assertThat(padded).isNotNull();
            assertThat(padded.hasOddBlockSoloSentinel()).isFalse();

            // Complete padded ranking must be a strict permutation of all 19 other students
            List<String> complete = padded.completePaddedPrefs();
            assertThat(complete).hasSize(19);
            assertThat(complete).doesNotContain(s.enrollmentNo());
            assertThat(new HashSet<>(complete)).hasSize(19);
            assertThat(allIds).containsAll(complete);

            // rawListedPrefs must remain strictly at indices 0..k-1
            List<String> rawListed = padded.rawListedPrefs();
            int k = rawListed.size();
            assertThat(k).isBetween(0, 4);
            assertThat(complete.subList(0, k)).isEqualTo(rawListed);

            // Critical Invariant: padded partners at indices k..18 must NOT be marked as listed preferences
            for (int idx = k; idx < 19; idx++) {
                String paddedPartner = complete.get(idx);
                assertThat(padded.isListedPreference(paddedPartner)).isFalse();
                assertThat(padded.listedPreferenceRank(paddedPartner)).isEqualTo(-1);
            }
        }
    }

    @Test
    @DisplayName("4. shouldHandleOddBlockSizeGracefully: Block of N=5 students pads cleanly with SOLO_DUMMY_Block-A ranked last by every real student")
    void shouldHandleOddBlockSizeGracefully() {
        long masterSeed = 42L;
        SyntheticCohortGenerator.GeneratedCohort cohort =
                cohortGenerator.generateCohort(masterSeed, 5, List.of("Block-A"));

        List<StudentRecord> students = cohort.students();
        assertThat(students).hasSize(5);

        Map<String, PaddedStudentPreferences> paddedMap = paddingService.padBlockPreferences(students, masterSeed);

        String expectedSentinel = "SOLO_DUMMY_Block-A";
        // 5 real students + 1 virtual solo sentinel = 6 total participants
        assertThat(paddedMap).hasSize(6);
        assertThat(paddedMap).containsKey(expectedSentinel);

        for (StudentRecord s : students) {
            PaddedStudentPreferences p = paddedMap.get(s.enrollmentNo());
            assertThat(p.hasOddBlockSoloSentinel()).isTrue();
            assertThat(p.soloSentinelId()).isEqualTo(expectedSentinel);
            // 4 real peers + 1 virtual solo sentinel ranked last = 5 entries
            assertThat(p.completePaddedPrefs()).hasSize(5);
            assertThat(p.completePaddedPrefs().get(4)).isEqualTo(expectedSentinel);
            assertThat(p.isListedPreference(expectedSentinel)).isFalse();
        }

        // Virtual solo sentinel also has a complete ranking of all 5 real students
        PaddedStudentPreferences sentinelPrefs = paddedMap.get(expectedSentinel);
        assertThat(sentinelPrefs.rawListedPrefs()).isEmpty();
        assertThat(sentinelPrefs.completePaddedPrefs()).hasSize(5);
    }
}

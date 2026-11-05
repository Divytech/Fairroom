package com.fairroom;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.ingestion.SyntheticCohortGenerator;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.Matching;
import com.fairroom.engine.sprint5.AllocationRunResponse;
import com.fairroom.engine.sprint5.BenchmarkComparisonService;
import com.fairroom.engine.sprint5.CohortFairnessMetrics;
import com.fairroom.engine.sprint5.FairnessMetricsService;
import com.fairroom.engine.sprint5.StudentDecisionTrace;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Mandatory Sprint 5 JUnit 5 + AssertJ + Spring Boot MockMvc Test Suite:
 * 1. shouldNeverCountPaddedPartnersAsListedPreferenceHits()
 * 2. shouldGenerateCompleteDecisionTraceForEveryStudent()
 * 3. shouldProduceMeasuredBaselineComparisonWithoutHardcodedNumbers()
 * 4. restEndpointsShouldPassSpringBootMockMvcIntegrationTest()
 */
@SpringBootTest
@AutoConfigureMockMvc
class Sprint5MetricsTracesAndSandboxTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PreferencePaddingService paddingService;

    @Autowired
    private FairnessMetricsService fairnessMetricsService;

    @Autowired
    private BenchmarkComparisonService benchmarkService;

    @Autowired
    private SyntheticCohortGenerator cohortGenerator;

    @Test
    @DisplayName("1. shouldNeverCountPaddedPartnersAsListedPreferenceHits: Student A lists pref1=B, gets paired with C (padded #2 in completePaddedPrefs), and A is strictly counted as UNLISTED_PADDED_PARTNER (0% listed satisfaction for A)")
    void shouldNeverCountPaddedPartnersAsListedPreferenceHits() {
        // Student A ONLY lists B (pref1 = B, pref2..4 = null).
        // B and D mutually list each other (pref1 = D and pref1 = B), so B pairs with D,
        // forcing A to pair with C (who appears in A's completePaddedPrefs via padding, NOT in rawListedPrefs).
        List<StudentRecord> students = List.of(
                new StudentRecord("A", "Student A", "Father A", "Block-A", "B", null, null, null, 1),
                new StudentRecord("B", "Student B", "Father B", "Block-A", "D", null, null, null, 2),
                new StudentRecord("C", "Student C", "Father C", "Block-A", null, null, null, null, 3),
                new StudentRecord("D", "Student D", "Father D", "Block-A", "B", null, null, null, 4)
        );
        List<RoomRecord> rooms = List.of(
                new RoomRecord("A-101", "Block-A", 1, 2, false),
                new RoomRecord("A-102", "Block-A", 1, 2, false)
        );

        Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock =
                paddingService.padCohortByBlock(students, 42L);
        PaddedStudentPreferences aPadded = paddedByBlock.get("Block-A").get("A");

        // Verify C is in A's completePaddedPrefs via padding, but NOT in A's rawListedPrefs
        assertThat(aPadded.rawListedPrefs()).containsExactly("B");
        assertThat(aPadded.completePaddedPrefs()).contains("C");
        assertThat(aPadded.isListedPreference("C")).isFalse();

        // Matching pairs A <-> C and B <-> D
        Matching forcedMatching = new Matching(Map.of(
                "A", "C",
                "C", "A",
                "B", "D",
                "D", "B"
        ));

        // Evaluate Student A's individual satisfaction via FairnessMetricsService
        CohortFairnessMetrics aOnlyMetrics = fairnessMetricsService.evaluateCohort(
                "TEST_A_ONLY",
                List.of(students.get(0)),
                paddedByBlock,
                Map.of("Block-A", forcedMatching),
                Map.of()
        );

        assertThat(aOnlyMetrics.studentsWithAtLeastOneListedPref()).isEqualTo(1);
        assertThat(aOnlyMetrics.matchedToListedPref1Count()).isZero();
        assertThat(aOnlyMetrics.matchedToListedPref2Count()).isZero();
        assertThat(aOnlyMetrics.matchedToListedPref3Count()).isZero();
        assertThat(aOnlyMetrics.matchedToListedPref4Count()).isZero();
        assertThat(aOnlyMetrics.matchedToUnlistedPartnerCount()).isEqualTo(1);
        assertThat(aOnlyMetrics.pctSatisfiedAmongStudentsWhoListedPrefs()).isEqualTo(0.0);

        // Also run the full pipeline and verify A's decision trace marks A as UNLISTED_PADDED_PARTNER
        AllocationRunResponse fullRun = benchmarkService.runFullPipelineAndBenchmarks(
                "TEST-RUN-1", students, rooms, 42L, "TOP_TRADING_CYCLES"
        );
        StudentDecisionTrace traceA = fullRun.decisionTraces().get("A");
        assertThat(traceA.assignedRoommateEnrollmentNo()).isEqualTo("C");
        assertThat(traceA.preferenceStatus()).isEqualTo("UNLISTED_PADDED_PARTNER");
    }

    @Test
    @DisplayName("2. shouldGenerateCompleteDecisionTraceForEveryStudent: Full allocation produces non-empty phase1Explanation and phase2Explanation matching every student's assigned roommate and room")
    void shouldGenerateCompleteDecisionTraceForEveryStudent() {
        SyntheticCohortGenerator.GeneratedCohort cohort =
                cohortGenerator.generateCohort(20261105L, 24, List.of("Block-A", "Block-B"));

        AllocationRunResponse run = benchmarkService.runFullPipelineAndBenchmarks(
                "TRACE-RUN", cohort.students(), cohort.rooms(), 20261105L, "TOP_TRADING_CYCLES"
        );

        assertThat(run.decisionTraces()).hasSize(24);

        for (StudentRecord s : cohort.students()) {
            StudentDecisionTrace trace = run.decisionTraces().get(s.enrollmentNo());
            assertThat(trace).isNotNull();
            assertThat(trace.enrollmentNo()).isEqualTo(s.enrollmentNo());
            assertThat(trace.phase1Explanation()).isNotBlank();
            assertThat(trace.phase2Explanation()).isNotBlank();

            String expectedPartner = run.phase1ByBlock()
                    .get(s.block())
                    .selectedMatching()
                    .partnerOf(s.enrollmentNo());
            assertThat(trace.assignedRoommateEnrollmentNo()).isEqualTo(expectedPartner);
            assertThat(trace.phase1Explanation()).contains(s.enrollmentNo()).contains(expectedPartner);

            assertThat(trace.assignedRoomId()).isNotBlank().isNotEqualTo("UNASSIGNED");
            assertThat(trace.phase2Explanation()).contains(trace.assignedRoomId());
        }
    }

    @Test
    @DisplayName("3. shouldProduceMeasuredBaselineComparisonWithoutHardcodedNumbers: FairRoom achieves strictly fewer blocking pairs than RANDOM_BASELINE on a 60-student seeded cohort")
    void shouldProduceMeasuredBaselineComparisonWithoutHardcodedNumbers() {
        SyntheticCohortGenerator.GeneratedCohort cohort60 =
                cohortGenerator.generateCohort(20261105L, 60, List.of("Block-A", "Block-B"));

        AllocationRunResponse run = benchmarkService.runFullPipelineAndBenchmarks(
                "BENCH-60", cohort60.students(), cohort60.rooms(), 20261105L, "TOP_TRADING_CYCLES"
        );

        CohortFairnessMetrics random = run.randomBaselineMetrics();
        CohortFairnessMetrics fcfs = run.fcfsGreedyBaselineMetrics();
        CohortFairnessMetrics fairRoom = run.fairRoomMetrics();

        assertThat(random.totalStudents()).isEqualTo(60);
        assertThat(fcfs.totalStudents()).isEqualTo(60);
        assertThat(fairRoom.totalStudents()).isEqualTo(60);

        // FairRoom must achieve strictly fewer blocking pairs than RANDOM_BASELINE
        assertThat(fairRoom.blockingPairsOnCompleteLists())
                .as("FairRoom complete-list blocking pairs vs RANDOM_BASELINE")
                .isLessThan(random.blockingPairsOnCompleteLists());

        assertThat(fairRoom.pctSatisfiedAmongStudentsWhoListedPrefs())
                .as("FairRoom listed satisfaction vs RANDOM_BASELINE")
                .isGreaterThanOrEqualTo(random.pctSatisfiedAmongStudentsWhoListedPrefs());
    }

    @Test
    @DisplayName("4. restEndpointsShouldPassSpringBootMockMvcIntegrationTest: Tests /api/cohort/generate-synthetic, /api/allocation/run, /api/allocation/{runId}/trace/{enrollmentNo}, and /api/sandbox/manipulate end-to-end")
    void restEndpointsShouldPassSpringBootMockMvcIntegrationTest() throws Exception {
        // 1. POST /api/cohort/generate-synthetic
        mockMvc.perform(post("/api/cohort/generate-synthetic")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"seed\": 20261105, \"numStudents\": 16, \"blocks\": [\"Block-A\", \"Block-B\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.students.length()").value(16))
                .andExpect(jsonPath("$.students[0].enrollmentNo").value("EN001"));

        // 2. POST /api/allocation/run
        mockMvc.perform(post("/api/allocation/run")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"seed\": 20261105, \"phase2Mechanism\": \"TOP_TRADING_CYCLES\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").isNotEmpty())
                .andExpect(jsonPath("$.fairRoomMetrics.totalStudents").value(16))
                .andExpect(jsonPath("$.benchmarkComparisonTable.length()").value(3));

        // 3. GET /api/allocation/{runId}/trace/{enrollmentNo}
        mockMvc.perform(get("/api/allocation/1/trace/EN014"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enrollmentNo").value("EN014"))
                .andExpect(jsonPath("$.phase1Explanation").isNotEmpty())
                .andExpect(jsonPath("$.phase2Explanation").isNotEmpty());

        // 4. POST /api/sandbox/manipulate
        mockMvc.perform(post("/api/sandbox/manipulate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"runId\": \"1\", \"enrollmentNo\": \"EN014\", \"manipulatedRoommatePrefs\": [\"EN009\", \"EN010\", \"\", \"\"], \"manipulatedRoomPrefs\": [\"B-205\", \"B-101\", \"B-102\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enrollmentNo").value("EN014"))
                .andExpect(jsonPath("$.phase2Improved").value(false))
                .andExpect(jsonPath("$.explanation").isNotEmpty());
    }
}

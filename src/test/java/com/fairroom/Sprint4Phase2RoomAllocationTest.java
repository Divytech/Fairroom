package com.fairroom;

import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.phase2.AccessibilityReservationPolicy;
import com.fairroom.engine.phase2.CpSatRoomWelfareBenchmark;
import com.fairroom.engine.phase2.PairAgent;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.RoomAssignment;
import com.fairroom.engine.phase2.SerialDictatorshipRoomSolver;
import com.fairroom.engine.phase2.TopTradingCyclesRoomSolver;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mandatory Sprint 4 JUnit 5 + AssertJ Test Suite:
 * 1. serialDictatorshipShouldRespectPriorityAndAccessibilityReservations()
 * 2. topTradingCyclesShouldDetectMultiHopTradingLoops()
 * 3. ttcAndSdShouldBeIndividuallyRationalAndParetoOptimal()
 * 4. phase2MechanismsShouldPassExhaustiveStrategyProofnessPropertyTest()
 */
class Sprint4Phase2RoomAllocationTest {

    private SerialDictatorshipRoomSolver sdSolver;
    private TopTradingCyclesRoomSolver ttcSolver;
    private CpSatRoomWelfareBenchmark cpSatBenchmark;

    @BeforeEach
    void setUp() {
        AccessibilityReservationPolicy policy = new AccessibilityReservationPolicy();
        sdSolver = new SerialDictatorshipRoomSolver(policy);
        ttcSolver = new TopTradingCyclesRoomSolver(policy);
        cpSatBenchmark = new CpSatRoomWelfareBenchmark(policy);
    }

    @Test
    @DisplayName("1. serialDictatorshipShouldRespectPriorityAndAccessibilityReservations: Accessible-need pairs receive accessible rooms when capacity exists, and no two pairs share a 2-bed room")
    void serialDictatorshipShouldRespectPriorityAndAccessibilityReservations() {
        List<RoomRecord> rooms = List.of(
                new RoomRecord("R101", "Block-A", 1, 2, true),
                new RoomRecord("R102", "Block-A", 1, 2, true),
                new RoomRecord("R201", "Block-A", 2, 2, false),
                new RoomRecord("R202", "Block-A", 2, 2, false),
                new RoomRecord("R301", "Block-A", 3, 2, false)
        );

        List<PairAgent> pairs = List.of(
                new PairAgent("P1", "Block-A", "EN001", "EN002", false, 1, null,
                        List.of("R101", "R102", "R201", "R202", "R301")),
                new PairAgent("P2", "Block-A", "EN003", "EN004", false, 2, null,
                        List.of("R101", "R201", "R202", "R102", "R301")),
                new PairAgent("P3", "Block-A", "EN005", "EN006", true, 3, null,
                        List.of("R101", "R102", "R201", "R202", "R301")),
                new PairAgent("P4", "Block-A", "EN007", "EN008", false, 4, null,
                        List.of("R201", "R202", "R301", "R101", "R102")),
                new PairAgent("P5", "Block-A", "EN009", "EN010", true, 5, null,
                        List.of("R102", "R101", "R201", "R202", "R301"))
        );

        Phase2AllocationResult sdResult = sdSolver.allocate(pairs, rooms);

        assertThat(sdResult.assignments()).hasSize(5);

        // No two pairs share a 2-bed room beyond capacity
        Set<String> assignedRooms = new HashSet<>(sdResult.pairToRoomMap().values());
        assertThat(assignedRooms).hasSize(5);

        // Accessible-need pairs P3 and P5 always receive accessible rooms
        for (RoomAssignment ra : sdResult.assignments()) {
            if (ra.pairNeedsAccessible()) {
                assertThat(ra.accessibleRoom()).isTrue();
            }
        }
        assertThat(sdResult.roomOf("P3")).isEqualTo("R101");
        assertThat(sdResult.roomOf("P5")).isEqualTo("R102");
    }

    @Test
    @DisplayName("2. topTradingCyclesShouldDetectMultiHopTradingLoops: Round 1 clears 3-way cycle (P1 -> R_B -> P2 -> R_C -> P3 -> R_A -> P1) and Round 2 assigns P4 to R_D")
    void topTradingCyclesShouldDetectMultiHopTradingLoops() {
        List<RoomRecord> rooms = List.of(
                new RoomRecord("R_A", "Block-A", 1, 2, false),
                new RoomRecord("R_B", "Block-A", 1, 2, false),
                new RoomRecord("R_C", "Block-A", 2, 2, false),
                new RoomRecord("R_D", "Block-A", 2, 2, false)
        );

        List<PairAgent> pairs = List.of(
                new PairAgent("P1", "Block-A", "S1", "S2", false, 1, "R_A",
                        List.of("R_B", "R_A", "R_C", "R_D")),
                new PairAgent("P2", "Block-A", "S3", "S4", false, 2, "R_B",
                        List.of("R_C", "R_B", "R_A", "R_D")),
                new PairAgent("P3", "Block-A", "S5", "S6", false, 3, "R_C",
                        List.of("R_A", "R_C", "R_B", "R_D")),
                new PairAgent("P4", "Block-A", "S7", "S8", false, 4, "R_D",
                        List.of("R_A", "R_D", "R_B", "R_C"))
        );

        Phase2AllocationResult ttcResult = ttcSolver.allocate(pairs, rooms);

        assertThat(ttcResult.roomOf("P1")).isEqualTo("R_B");
        assertThat(ttcResult.roomOf("P2")).isEqualTo("R_C");
        assertThat(ttcResult.roomOf("P3")).isEqualTo("R_A");
        assertThat(ttcResult.roomOf("P4")).isEqualTo("R_D");

        RoomAssignment p1Assign = ttcResult.assignments().stream()
                .filter(a -> a.pairId().equals("P1"))
                .findFirst()
                .orElseThrow();
        RoomAssignment p4Assign = ttcResult.assignments().stream()
                .filter(a -> a.pairId().equals("P4"))
                .findFirst()
                .orElseThrow();

        assertThat(p1Assign.roundNumber()).isEqualTo(1);
        assertThat(p1Assign.ttcCycleTrace()).isEqualTo("P1 -> R_B -> P2 -> R_C -> P3 -> R_A -> P1");
        assertThat(p4Assign.roundNumber()).isEqualTo(2);
    }

    @Test
    @DisplayName("3. ttcAndSdShouldBeIndividuallyRationalAndParetoOptimal: TTC is individually rational and both TTC and SD are Pareto optimal")
    void ttcAndSdShouldBeIndividuallyRationalAndParetoOptimal() {
        Random rng = new Random(20261105L);
        int m = 6;
        List<String> roomIds = List.of("R1", "R2", "R3", "R4", "R5", "R6");
        List<RoomRecord> rooms = new ArrayList<>();
        for (int i = 0; i < m; i++) {
            rooms.add(new RoomRecord(roomIds.get(i), "Block-A", (i / 2) + 1, 2, false));
        }
        List<List<String>> allRoomPermutations = generateAllPermutations(roomIds);

        for (int trial = 0; trial < 25; trial++) {
            List<PairAgent> pairs = new ArrayList<>(m);
            for (int i = 0; i < m; i++) {
                List<String> prefs = new ArrayList<>(roomIds);
                Collections.shuffle(prefs, rng);
                pairs.add(new PairAgent(
                        "P" + (i + 1),
                        "Block-A",
                        "S" + (2 * i + 1),
                        "S" + (2 * i + 2),
                        false,
                        i + 1,
                        roomIds.get(i),
                        prefs
                ));
            }

            Phase2AllocationResult ttcResult = ttcSolver.allocate(pairs, rooms);
            Phase2AllocationResult sdResult = sdSolver.allocate(pairs, rooms);

            // Individual Rationality of TTC: no pair gets a room strictly worse than their endowed room
            for (PairAgent p : pairs) {
                int assignedRank = p.rankOfRoom(ttcResult.roomOf(p.pairId()));
                int endowedRank = p.rankOfRoom(p.endowedRoomId());
                assertThat(assignedRank)
                        .as("TTC Individual Rationality for %s", p.pairId())
                        .isLessThanOrEqualTo(endowedRank);
            }

            // Pareto Optimality of both TTC and SD across all 6! = 720 room assignments
            for (Phase2AllocationResult result : List.of(ttcResult, sdResult)) {
                for (List<String> altAssignment : allRoomPermutations) {
                    boolean allAtLeastAsGood = true;
                    boolean someStrictlyBetter = false;
                    for (int i = 0; i < m; i++) {
                        PairAgent p = pairs.get(i);
                        int currRank = p.rankOfRoom(result.roomOf(p.pairId()));
                        int altRank = p.rankOfRoom(altAssignment.get(i));
                        if (altRank > currRank) {
                            allAtLeastAsGood = false;
                            break;
                        }
                        if (altRank < currRank) {
                            someStrictlyBetter = true;
                        }
                    }
                    assertThat(allAtLeastAsGood && someStrictlyBetter)
                            .as("%s Pareto optimality check at trial %d", result.mechanism(), trial)
                            .isFalse();
                }
            }
        }
    }

    @Test
    @DisplayName("4. phase2MechanismsShouldPassExhaustiveStrategyProofnessPropertyTest: Across 20 cohorts x 6 pairs x 720 permutations = 86,400 manipulation attempts, SD and TTC have 0 successful manipulations")
    void phase2MechanismsShouldPassExhaustiveStrategyProofnessPropertyTest() {
        Random rng = new Random(7777777L);
        int m = 6;
        List<String> roomIds = List.of("R1", "R2", "R3", "R4", "R5", "R6");
        List<RoomRecord> rooms = new ArrayList<>();
        for (int i = 0; i < m; i++) {
            rooms.add(new RoomRecord(roomIds.get(i), "Block-A", (i / 2) + 1, 2, false));
        }

        List<List<String>> all720Permutations = generateAllPermutations(roomIds);
        assertThat(all720Permutations).hasSize(720);

        int totalAttempts = 0;
        int sdSuccessfulManipulations = 0;
        int ttcSuccessfulManipulations = 0;

        for (int cohortIdx = 0; cohortIdx < 20; cohortIdx++) {
            List<PairAgent> truePairs = new ArrayList<>(m);
            for (int i = 0; i < m; i++) {
                List<String> prefs = new ArrayList<>(roomIds);
                Collections.shuffle(prefs, rng);
                truePairs.add(new PairAgent(
                        "P" + (i + 1),
                        "Block-A",
                        "S" + (2 * i + 1),
                        "S" + (2 * i + 2),
                        false,
                        i + 1,
                        roomIds.get(i),
                        prefs
                ));
            }

            Phase2AllocationResult truthfulSd = sdSolver.allocate(truePairs, rooms);
            Phase2AllocationResult truthfulTtc = ttcSolver.allocate(truePairs, rooms);

            for (int pIdx = 0; pIdx < m; pIdx++) {
                PairAgent manipulator = truePairs.get(pIdx);
                int trueRankUnderSd = manipulator.rankOfRoom(truthfulSd.roomOf(manipulator.pairId()));
                int trueRankUnderTtc = manipulator.rankOfRoom(truthfulTtc.roomOf(manipulator.pairId()));

                for (List<String> fakePrefs : all720Permutations) {
                    totalAttempts++;
                    List<PairAgent> manipulatedCohort = new ArrayList<>(truePairs);
                    manipulatedCohort.set(pIdx, manipulator.withPreferences(fakePrefs));

                    Phase2AllocationResult liedSd = sdSolver.allocate(manipulatedCohort, rooms);
                    int liedSdEvaluatedTrueRank = manipulator.rankOfRoom(liedSd.roomOf(manipulator.pairId()));
                    if (liedSdEvaluatedTrueRank < trueRankUnderSd) {
                        sdSuccessfulManipulations++;
                    }

                    Phase2AllocationResult liedTtc = ttcSolver.allocate(manipulatedCohort, rooms);
                    int liedTtcEvaluatedTrueRank = manipulator.rankOfRoom(liedTtc.roomOf(manipulator.pairId()));
                    if (liedTtcEvaluatedTrueRank < trueRankUnderTtc) {
                        ttcSuccessfulManipulations++;
                    }
                }
            }

            // Also verify CP-SAT Utilitarian Welfare Benchmark runs cleanly on the cohort
            if (cohortIdx == 0) {
                Phase2AllocationResult cpSatRes = cpSatBenchmark.allocateUtilitarianOptimal(truePairs, rooms);
                assertThat(cpSatRes.assignments()).hasSize(6);
            }
        }

        assertThat(totalAttempts).isEqualTo(86_400);
        assertThat(sdSuccessfulManipulations).isZero();
        assertThat(ttcSuccessfulManipulations).isZero();
    }

    private static List<List<String>> generateAllPermutations(List<String> items) {
        List<List<String>> result = new ArrayList<>();
        permuteHelper(new ArrayList<>(items), 0, result);
        return result;
    }

    private static void permuteHelper(List<String> arr, int start, List<List<String>> result) {
        if (start == arr.size() - 1) {
            result.add(List.copyOf(arr));
            return;
        }
        for (int i = start; i < arr.size(); i++) {
            Collections.swap(arr, start, i);
            permuteHelper(arr, start + 1, result);
            Collections.swap(arr, start, i);
        }
    }
}

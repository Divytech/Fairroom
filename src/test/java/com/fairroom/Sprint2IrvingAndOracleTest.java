package com.fairroom;

import com.fairroom.engine.phase1.BlockingPairVerifier;
import com.fairroom.engine.phase1.BruteForceRoommatesOracle;
import com.fairroom.engine.phase1.IrvingRoommatesSolver;
import com.fairroom.engine.phase1.VerificationResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mandatory Sprint 2 JUnit 5 + AssertJ Test Suite:
 * 1. shouldRejectClassic4StudentUnsolvableInstance()
 * 2. shouldSolveIrving1985Paper6StudentExample()
 * 3. shouldMatchBruteForceOracleAcross1000RandomInstances()
 * 4. shouldHandleTailBeforeCycleInPhase2Rotation()
 */
class Sprint2IrvingAndOracleTest {

    private BlockingPairVerifier verifier;
    private BruteForceRoommatesOracle oracle;
    private IrvingRoommatesSolver irvingSolver;

    @BeforeEach
    void setUp() {
        verifier = new BlockingPairVerifier();
        oracle = new BruteForceRoommatesOracle(verifier);
        irvingSolver = new IrvingRoommatesSolver(verifier);
    }

    @Test
    @DisplayName("1. shouldRejectClassic4StudentUnsolvableInstance: Irving returns unsolvable and BruteForceOracle reports minBP == 1")
    void shouldRejectClassic4StudentUnsolvableInstance() {
        Map<String, List<String>> unsolvable4 = new LinkedHashMap<>();
        unsolvable4.put("S1", List.of("S2", "S3", "S4"));
        unsolvable4.put("S2", List.of("S3", "S1", "S4"));
        unsolvable4.put("S3", List.of("S1", "S2", "S4"));
        unsolvable4.put("S4", List.of("S1", "S2", "S3"));

        IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(unsolvable4);
        BruteForceRoommatesOracle.OracleResult oracleResult = oracle.evaluateAllMatchings(unsolvable4);

        assertThat(irvingResult.isStable()).isFalse();
        assertThat(irvingResult.matching()).isNull();

        assertThat(oracleResult.totalMatchingsEvaluated()).isEqualTo(3);
        assertThat(oracleResult.hasStableMatching()).isFalse();
        assertThat(oracleResult.allStableMatchings()).isEmpty();
        assertThat(oracleResult.minimumPossibleBlockingPairs()).isEqualTo(1);
    }

    @Test
    @DisplayName("2. shouldSolveIrving1985Paper6StudentExample: Irving finds a matching with 0 blocking pairs verified by BlockingPairVerifier")
    void shouldSolveIrving1985Paper6StudentExample() {
        Map<String, List<String>> irving6 = new LinkedHashMap<>();
        irving6.put("1", List.of("4", "6", "2", "5", "3"));
        irving6.put("2", List.of("6", "3", "5", "1", "4"));
        irving6.put("3", List.of("4", "5", "1", "6", "2"));
        irving6.put("4", List.of("2", "6", "5", "1", "3"));
        irving6.put("5", List.of("4", "2", "3", "6", "1"));
        irving6.put("6", List.of("5", "1", "4", "2", "3"));

        IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(irving6);
        BruteForceRoommatesOracle.OracleResult oracleResult = oracle.evaluateAllMatchings(irving6);

        assertThat(irvingResult.isStable()).isTrue();
        assertThat(irvingResult.status()).isEqualTo(IrvingRoommatesSolver.SolverStatus.SOLVED);
        assertThat(irvingResult.matching()).isNotNull();

        VerificationResult verification = verifier.verify(irving6, irvingResult.matching());
        assertThat(verification.isStable()).isTrue();
        assertThat(verification.blockingPairCount()).isZero();

        assertThat(oracleResult.hasStableMatching()).isTrue();
        assertThat(oracleResult.totalMatchingsEvaluated()).isEqualTo(15);
    }

    @Test
    @DisplayName("3. shouldMatchBruteForceOracleAcross1000RandomInstances: Differential fuzz test across 1,000 seeded random instances for N = 4, 6, 8")
    void shouldMatchBruteForceOracleAcross1000RandomInstances() {
        Random rng = new Random(20261105L);
        int[] sizes = {4, 6, 8};

        for (int trial = 0; trial < 1000; trial++) {
            int n = sizes[trial % sizes.length];
            Map<String, List<String>> instance = generateRandomPreferenceMatrix(n, rng);

            IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(instance);
            BruteForceRoommatesOracle.OracleResult oracleResult = oracle.evaluateAllMatchings(instance);

            assertThat(irvingResult.isStable())
                    .as("Trial %d (N=%d) stability agreement with BruteForceOracle", trial, n)
                    .isEqualTo(oracleResult.hasStableMatching());

            if (irvingResult.isStable()) {
                assertThat(irvingResult.matching()).isNotNull();
                VerificationResult v = verifier.verify(instance, irvingResult.matching());
                assertThat(v.blockingPairCount()).isZero();
                assertThat(v.isStable()).isTrue();
            }
        }
    }

    @Test
    @DisplayName("4. shouldHandleTailBeforeCycleInPhase2Rotation: Crafts an N=8 instance where the rotation walk has a prefix tail before the cycle, proving the Manlove cycle-extraction fix works")
    void shouldHandleTailBeforeCycleInPhase2Rotation() {
        Map<String, List<String>> instance8 = new LinkedHashMap<>();
        instance8.put("S1", List.of("S4", "S6", "S2", "S5", "S3", "S7", "S8"));
        instance8.put("S2", List.of("S6", "S3", "S5", "S1", "S4", "S7", "S8"));
        instance8.put("S3", List.of("S4", "S5", "S1", "S6", "S2", "S7", "S8"));
        instance8.put("S4", List.of("S2", "S6", "S5", "S1", "S3", "S7", "S8"));
        instance8.put("S5", List.of("S4", "S2", "S3", "S6", "S1", "S7", "S8"));
        instance8.put("S6", List.of("S5", "S1", "S4", "S2", "S3", "S7", "S8"));
        instance8.put("S7", List.of("S8", "S1", "S2", "S3", "S4", "S5", "S6"));
        instance8.put("S8", List.of("S7", "S1", "S2", "S3", "S4", "S5", "S6"));

        IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(instance8);
        BruteForceRoommatesOracle.OracleResult oracleResult = oracle.evaluateAllMatchings(instance8);

        assertThat(irvingResult.isStable()).isTrue();
        assertThat(oracleResult.hasStableMatching()).isTrue();
        assertThat(irvingResult.matching()).isNotNull();
        assertThat(irvingResult.rotationsEliminated()).isNotEmpty();

        // Confirm that the Phase 2 walk started at a0=S2 (prefix tail) before entering cycle (S3, S2) -> (S4, S5)
        boolean foundPrefixTail = irvingResult.rotationsEliminated().stream()
                .anyMatch(r -> !r.walkPrefixTail().isEmpty());
        assertThat(foundPrefixTail).isTrue();

        VerificationResult verification = verifier.verify(instance8, irvingResult.matching());
        assertThat(verification.isStable()).isTrue();
        assertThat(verification.blockingPairCount()).isZero();
    }

    private static Map<String, List<String>> generateRandomPreferenceMatrix(int n, Random rng) {
        List<String> ids = new ArrayList<>(n);
        for (int i = 1; i <= n; i++) {
            ids.add("S" + i);
        }
        Map<String, List<String>> matrix = new LinkedHashMap<>();
        for (String u : ids) {
            List<String> others = new ArrayList<>(n - 1);
            for (String v : ids) {
                if (!u.equals(v)) others.add(v);
            }
            Collections.shuffle(others, rng);
            matrix.put(u, Collections.unmodifiableList(others));
        }
        return matrix;
    }
}

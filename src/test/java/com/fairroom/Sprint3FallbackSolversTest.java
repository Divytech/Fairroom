package com.fairroom;

import com.fairroom.engine.phase1.BlockingPairVerifier;
import com.fairroom.engine.phase1.BruteForceRoommatesOracle;
import com.fairroom.engine.phase1.CpSatRoommatesFallbackSolver;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase1.FallbackResult;
import com.fairroom.engine.phase1.IrvingRoommatesSolver;
import com.fairroom.engine.phase1.Phase1PairingOrchestrator;
import com.fairroom.engine.phase1.SimulatedAnnealingRoommatesFallbackSolver;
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
 * Mandatory Sprint 3 JUnit 5 + AssertJ Test Suite:
 * 1. cpSatShouldMatchBruteForceMinimumBlockingPairs()
 * 2. simulatedAnnealingShouldBeDeterministicAndMonotonic()
 * 3. compareCpSatAndSimulatedAnnealingOnMediumBlock()
 */
class Sprint3FallbackSolversTest {

    private BlockingPairVerifier verifier;
    private BruteForceRoommatesOracle oracle;
    private IrvingRoommatesSolver irvingSolver;
    private CpSatRoommatesFallbackSolver cpSatSolver;
    private SimulatedAnnealingRoommatesFallbackSolver saSolver;
    private Phase1PairingOrchestrator orchestrator;

    @BeforeEach
    void setUp() {
        verifier = new BlockingPairVerifier();
        oracle = new BruteForceRoommatesOracle(verifier);
        irvingSolver = new IrvingRoommatesSolver(verifier);
        cpSatSolver = new CpSatRoommatesFallbackSolver(verifier);
        saSolver = new SimulatedAnnealingRoommatesFallbackSolver(verifier);
        orchestrator = new Phase1PairingOrchestrator(irvingSolver, cpSatSolver, saSolver);
    }

    @Test
    @DisplayName("1. cpSatShouldMatchBruteForceMinimumBlockingPairs: Across 50 unsolvable instances of size N = 4, 6, 8, CP-SAT blockingPairCount == BruteForceOracle.minimumPossibleBlockingPairs()")
    void cpSatShouldMatchBruteForceMinimumBlockingPairs() {
        Random rng = new Random(987654321L);
        int[] sizes = {4, 6, 8};
        int unsolvableCount = 0;
        int attempts = 0;

        while (unsolvableCount < 50 && attempts < 5_000) {
            attempts++;
            int n = sizes[unsolvableCount % sizes.length];
            Map<String, List<String>> instance = (attempts % 3 == 0)
                    ? generateGuaranteedUnsolvableInstance(n, attempts)
                    : generateRandomPreferenceMatrix(n, rng);

            IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(instance);
            if (irvingResult.isStable()) {
                continue; // Only benchmark on unsolvable instances
            }

            unsolvableCount++;
            BruteForceRoommatesOracle.OracleResult oracleResult = oracle.evaluateAllMatchings(instance);
            assertThat(oracleResult.hasStableMatching()).isFalse();

            FallbackResult cpSatResult = cpSatSolver.solve(instance);
            VerificationResult verified = verifier.verify(instance, cpSatResult.matching());

            assertThat(cpSatResult.blockingPairs()).isEqualTo(verified.blockingPairCount());
            assertThat(cpSatResult.blockingPairs())
                    .as("Unsolvable instance #%d (N=%d) minimum blocking pairs vs BruteForceOracle", unsolvableCount, n)
                    .isEqualTo(oracleResult.minimumPossibleBlockingPairs());
        }

        assertThat(unsolvableCount).isEqualTo(50);
    }

    @Test
    @DisplayName("2. simulatedAnnealingShouldBeDeterministicAndMonotonic: Same seed yields identical matching, and finalEnergy <= initialEnergy on 100% of test runs")
    void simulatedAnnealingShouldBeDeterministicAndMonotonic() {
        for (int trial = 1; trial <= 10; trial++) {
            int n = (trial % 2 == 0) ? 12 : 8;
            Map<String, List<String>> instance = generateGuaranteedUnsolvableInstance(n, 1000L + trial);
            long seed = 424242L + trial;

            FallbackResult run1 = saSolver.solve(instance, Map.of(), seed, 10_000);
            FallbackResult run2 = saSolver.solve(instance, Map.of(), seed, 10_000);

            // Deterministic output for identical seed
            assertThat(run1.matching()).isEqualTo(run2.matching());
            assertThat(run1.blockingPairs()).isEqualTo(run2.blockingPairs());
            assertThat(run1.finalEnergy()).isEqualTo(run2.finalEnergy());

            // Monotonic non-increasing energy compared to initial greedy state
            assertThat(run1.finalEnergy())
                    .as("Trial %d: finalEnergy (%d) must be <= initialEnergy (%d)", trial, run1.finalEnergy(), run1.initialEnergy())
                    .isLessThanOrEqualTo(run1.initialEnergy());
        }
    }

    @Test
    @DisplayName("3. compareCpSatAndSimulatedAnnealingOnMediumBlock: Unsolvable block of N = 24 students runs both CP-SAT and SA, returning valid perfect matchings verified by BlockingPairVerifier")
    void compareCpSatAndSimulatedAnnealingOnMediumBlock() {
        Map<String, List<String>> unsolvable24 = generateGuaranteedUnsolvableInstance(24, 20261105L);

        FallbackComparisonReport report = orchestrator.orchestrateBlock(
                "Block-A",
                unsolvable24,
                Map.of(),
                20261105L
        );

        assertThat(report).isNotNull();
        assertThat(report.participantCount()).isEqualTo(24);
        assertThat(report.cpSatResult()).isNotNull();
        assertThat(report.simulatedAnnealingResult()).isNotNull();

        assertThat(report.cpSatResult().matching().size()).isEqualTo(24);
        assertThat(report.simulatedAnnealingResult().matching().size()).isEqualTo(24);

        VerificationResult cpSatVerification = verifier.verify(unsolvable24, report.cpSatResult().matching());
        VerificationResult saVerification = verifier.verify(unsolvable24, report.simulatedAnnealingResult().matching());

        assertThat(report.cpSatResult().blockingPairs()).isEqualTo(cpSatVerification.blockingPairCount());
        assertThat(report.simulatedAnnealingResult().blockingPairs()).isEqualTo(saVerification.blockingPairCount());
        assertThat(report.selectedBlockingPairs())
                .isEqualTo(Math.min(cpSatVerification.blockingPairCount(), saVerification.blockingPairCount()));
    }

    private static Map<String, List<String>> generateRandomPreferenceMatrix(int n, Random rng) {
        List<String> ids = new ArrayList<>(n);
        for (int i = 1; i <= n; i++) {
            ids.add(String.format("S%02d", i));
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

    private static Map<String, List<String>> generateGuaranteedUnsolvableInstance(int n, long seed) {
        Random rng = new Random(seed);
        List<String> ids = new ArrayList<>(n);
        for (int i = 1; i <= n; i++) {
            ids.add(String.format("S%02d", i));
        }
        List<String> rest = ids.subList(4, n);

        Map<String, List<String>> matrix = new LinkedHashMap<>();
        List<String> s1 = new ArrayList<>(List.of("S02", "S03", "S04"));
        s1.addAll(rest);
        List<String> s2 = new ArrayList<>(List.of("S03", "S01", "S04"));
        s2.addAll(rest);
        List<String> s3 = new ArrayList<>(List.of("S01", "S02", "S04"));
        s3.addAll(rest);
        List<String> s4 = new ArrayList<>(List.of("S01", "S02", "S03"));
        s4.addAll(rest);

        matrix.put("S01", Collections.unmodifiableList(s1));
        matrix.put("S02", Collections.unmodifiableList(s2));
        matrix.put("S03", Collections.unmodifiableList(s3));
        matrix.put("S04", Collections.unmodifiableList(s4));

        for (int i = 4; i < n; i++) {
            String u = ids.get(i);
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

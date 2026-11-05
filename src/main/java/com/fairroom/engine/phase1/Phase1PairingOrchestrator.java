package com.fairroom.engine.phase1;

import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * Phase 1 Pairing Orchestrator & Solver Comparator.
 *
 * Workflow per hostel block:
 * 1. Runs IrvingRoommatesSolver first.
 * 2. If Irving finds a stable matching (0 blocking pairs), uses it and records solverUsed = "IRVING_EXACT".
 * 3. If Irving reports UNSOLVABLE, runs BOTH CpSatRoommatesFallbackSolver (for N <= 60) and
 *    SimulatedAnnealingRoommatesFallbackSolver, compares their blocking-pair counts, raw preference
 *    penalties, and execution times (ms), and selects the matching with the fewest blocking pairs.
 */
@Service
public class Phase1PairingOrchestrator {

    public static final int MAX_CPSAT_BLOCK_SIZE = 60;

    private final IrvingRoommatesSolver irvingSolver;
    private final CpSatRoommatesFallbackSolver cpSatSolver;
    private final SimulatedAnnealingRoommatesFallbackSolver saSolver;

    public Phase1PairingOrchestrator() {
        BlockingPairVerifier verifier = new BlockingPairVerifier();
        this.irvingSolver = new IrvingRoommatesSolver(verifier);
        this.cpSatSolver = new CpSatRoommatesFallbackSolver(verifier);
        this.saSolver = new SimulatedAnnealingRoommatesFallbackSolver(verifier);
    }

    public Phase1PairingOrchestrator(
            IrvingRoommatesSolver irvingSolver,
            CpSatRoommatesFallbackSolver cpSatSolver,
            SimulatedAnnealingRoommatesFallbackSolver saSolver
    ) {
        this.irvingSolver = irvingSolver;
        this.cpSatSolver = cpSatSolver;
        this.saSolver = saSolver;
    }

    public FallbackComparisonReport orchestrateBlock(
            String blockName,
            Map<String, List<String>> preferenceMatrix,
            Map<String, List<String>> rawListedPrefsMap,
            long seed
    ) {
        List<String> agents = preferenceMatrix.keySet().stream().sorted().toList();
        int n = agents.size();

        IrvingRoommatesSolver.IrvingResult irvingResult = irvingSolver.solve(preferenceMatrix);

        if (irvingResult.isStable() && irvingResult.matching() != null) {
            int rawPenalty = SimulatedAnnealingRoommatesFallbackSolver.computeTotalRawPenalty(
                    agents, irvingResult.matching(), rawListedPrefsMap, preferenceMatrix
            );
            FallbackResult saBenchmark = saSolver.solve(preferenceMatrix, rawListedPrefsMap, seed, 5_000);
            return new FallbackComparisonReport(
                    blockName,
                    n,
                    irvingResult.status().name(),
                    null,
                    saBenchmark,
                    "IRVING_EXACT",
                    irvingResult.matching(),
                    0,
                    rawPenalty
            );
        }

        // Unsolvable block: run both CP-SAT (for N <= 60) and Simulated Annealing
        FallbackResult cpSatResult = (n <= MAX_CPSAT_BLOCK_SIZE)
                ? cpSatSolver.solve(preferenceMatrix, rawListedPrefsMap, 5.0)
                : null;
        FallbackResult saResult = saSolver.solve(
                preferenceMatrix,
                rawListedPrefsMap,
                seed,
                SimulatedAnnealingRoommatesFallbackSolver.DEFAULT_MAX_ITERATIONS
        );

        String selectedSolver = "SA_FALLBACK";
        Matching selectedMatching = saResult.matching();
        int selectedBP = saResult.blockingPairs();
        int selectedRaw = saResult.rawPreferencePenalty();

        if (cpSatResult != null) {
            if (cpSatResult.blockingPairs() < saResult.blockingPairs()
                    || (cpSatResult.blockingPairs() == saResult.blockingPairs()
                    && cpSatResult.rawPreferencePenalty() <= saResult.rawPreferencePenalty())) {
                selectedSolver = "CPSAT_FALLBACK";
                selectedMatching = cpSatResult.matching();
                selectedBP = cpSatResult.blockingPairs();
                selectedRaw = cpSatResult.rawPreferencePenalty();
            }
        }

        return new FallbackComparisonReport(
                blockName,
                n,
                irvingResult.status().name(),
                cpSatResult,
                saResult,
                selectedSolver,
                selectedMatching,
                selectedBP,
                selectedRaw
        );
    }
}

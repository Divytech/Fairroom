package com.fairroom.engine.phase1;

/**
 * Output of a Phase 1 Minimum-Blocking-Pair Fallback Solver (CP-SAT or Simulated Annealing).
 */
public record FallbackResult(
        Matching matching,
        int blockingPairs,
        int rawPreferencePenalty,
        long initialEnergy,
        long finalEnergy,
        double solveTimeMs,
        String solverStatus
) {
    /**
     * Convenience constructor when initialEnergy equals finalEnergy (e.g. exact CP-SAT).
     */
    public FallbackResult(
            Matching matching,
            int blockingPairs,
            int rawPreferencePenalty,
            double solveTimeMs,
            String solverStatus
    ) {
        this(
                matching,
                blockingPairs,
                rawPreferencePenalty,
                10000L * blockingPairs + rawPreferencePenalty,
                10000L * blockingPairs + rawPreferencePenalty,
                solveTimeMs,
                solverStatus
        );
    }
}

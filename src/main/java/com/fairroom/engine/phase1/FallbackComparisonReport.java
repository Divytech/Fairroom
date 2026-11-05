package com.fairroom.engine.phase1;

/**
 * Side-by-side benchmark report produced by Phase1PairingOrchestrator when comparing
 * Irving's exact solver, OR-Tools CP-SAT fallback, and Simulated Annealing fallback.
 */
public record FallbackComparisonReport(
        String block,
        int participantCount,
        String irvingStatus,
        FallbackResult cpSatResult,
        FallbackResult simulatedAnnealingResult,
        String selectedSolver,
        Matching selectedMatching,
        int selectedBlockingPairs,
        int selectedRawPenalty
) {
}

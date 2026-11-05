package com.fairroom.engine.sprint5;

import java.util.List;

/**
 * Per-Student Explainable Decision Trace covering both Phase 1 (Roommate Pairing)
 * and Phase 2 (Room Allocation).
 */
public record StudentDecisionTrace(
        String enrollmentNo,
        String studentName,
        String block,
        // Phase 1 Roommate Explanation fields
        String assignedRoommateEnrollmentNo,
        String assignedRoommateName,
        String preferenceStatus, // LISTED_PREF_1..4, UNLISTED_PADDED_PARTNER, or SOLO_ROOM
        String phase1AlgorithmUsed, // IRVING_PHASE_1, IRVING_PHASE_2_ROTATION, CPSAT_MIN_BP_FALLBACK, SA_MIN_BP_FALLBACK
        List<String> rawListedPreferences,
        List<String> higherRankedPreferenceExplanations,
        String phase1Explanation,
        // Phase 2 Room Explanation fields
        String assignedRoomId,
        String roomBlock,
        int roomFloor,
        boolean roomAccessible,
        String pairId,
        int pairPriorityRank,
        String phase2MechanismUsed, // SERIAL_DICTATORSHIP or TOP_TRADING_CYCLES
        int roundAllocated,
        String ttcCyclePath,
        int assignedRoomRank,
        List<String> higherRankedRoomExplanations,
        String phase2Explanation
) {
}

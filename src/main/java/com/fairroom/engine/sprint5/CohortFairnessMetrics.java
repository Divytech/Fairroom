package com.fairroom.engine.sprint5;

/**
 * Strict Raw-Preference Fairness & Satisfaction Metrics for a cohort allocation run.
 *
 * CRITICAL INVARIANT:
 * Roommate preference satisfaction metrics (matchedToListedPref1Count..4, pctSatisfiedAmongStudentsWhoListedPrefs,
 * averageListedRankAmongMatched) are evaluated STRICTLY against rawListedPrefs (the pref1..pref4 columns
 * the student actually submitted in the CSV). A padded partner is NEVER counted as a listed hit.
 */
public record CohortFairnessMetrics(
        String pipelineName,
        int totalStudents,
        int studentsWithAtLeastOneListedPref,
        int matchedToListedPref1Count,
        int matchedToListedPref2Count,
        int matchedToListedPref3Count,
        int matchedToListedPref4Count,
        int matchedToUnlistedPartnerCount,
        double pctSatisfiedAmongStudentsWhoListedPrefs,
        double averageListedRankAmongMatched,
        int worstListedRank,
        int blockingPairsOnCompleteLists,
        int blockingPairsOnRawListedPrefsOnly,
        double avgAssignedRoomRank,
        int worstAssignedRoomRank,
        double pctTop1Room,
        double pctTop3Room
) {
}

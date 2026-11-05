package com.fairroom.engine.ingestion;

import java.util.List;

/**
 * Stores a student's preference lists after deterministic seeded-random padding.
 *
 * CRITICAL INVARIANT:
 * rawListedPrefs contains ONLY the student's actually listed valid in-block preferences (0..4 items).
 * completePaddedPrefs contains rawListedPrefs followed by the deterministically shuffled remaining
 * block peers (and SOLO_DUMMY_<BLOCK> ranked last if the block has an odd number of students).
 *
 * Fairness and satisfaction metrics MUST always check isListedPreference(partnerId) against
 * rawListedPrefs; matching with a padded partner is counted as UNLISTED_PARTNER.
 */
public record PaddedStudentPreferences(
        String enrollmentNo,
        String block,
        List<String> rawListedPrefs,
        List<String> completePaddedPrefs,
        boolean hasOddBlockSoloSentinel,
        String soloSentinelId
) {
    /**
     * Returns true ONLY if partnerId was explicitly listed by the student in rawListedPrefs.
     */
    public boolean isListedPreference(String partnerId) {
        return rawListedPrefs.contains(partnerId);
    }

    /**
     * Returns 1-based preference rank (1..4) if partnerId is in rawListedPrefs, or -1 if UNLISTED_PARTNER.
     */
    public int listedPreferenceRank(String partnerId) {
        int idx = rawListedPrefs.indexOf(partnerId);
        return idx >= 0 ? idx + 1 : -1;
    }
}

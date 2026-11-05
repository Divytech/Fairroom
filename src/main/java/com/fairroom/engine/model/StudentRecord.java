package com.fairroom.engine.model;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Immutable pure-Java record representing a student row from the Students CSV or MySQL table.
 * Note: Phone numbers are strictly excluded for privacy.
 */
public record StudentRecord(
        String enrollmentNo,
        String name,
        String fatherName,
        String block,
        String pref1,
        String pref2,
        String pref3,
        String pref4,
        boolean isReturning,
        String currentRoomId,
        boolean needsAccessible,
        int priorityRank,
        int preferredFloor
) {
    /**
     * Convenience constructor for the standard 8-column Google Forms CSV format.
     */
    public StudentRecord(
            String enrollmentNo,
            String name,
            String fatherName,
            String block,
            String pref1,
            String pref2,
            String pref3,
            String pref4,
            int defaultPriorityRank
    ) {
        this(enrollmentNo, name, fatherName, block, pref1, pref2, pref3, pref4,
                false, null, false, defaultPriorityRank, 1);
    }

    /**
     * Returns all non-blank listed preference values in order (pref1..pref4).
     */
    public List<String> nonBlankListedPreferences() {
        List<String> prefs = new ArrayList<>(4);
        if (pref1 != null && !pref1.isBlank()) prefs.add(pref1.trim());
        if (pref2 != null && !pref2.isBlank()) prefs.add(pref2.trim());
        if (pref3 != null && !pref3.isBlank()) prefs.add(pref3.trim());
        if (pref4 != null && !pref4.isBlank()) prefs.add(pref4.trim());
        return Collections.unmodifiableList(prefs);
    }
}

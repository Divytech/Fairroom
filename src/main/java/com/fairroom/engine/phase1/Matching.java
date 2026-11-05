package com.fairroom.engine.phase1;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Represents a symmetric perfect matching M where partnerOf(u) = v and partnerOf(v) = u.
 */
public record Matching(Map<String, String> partnerMap) {

    public Matching {
        partnerMap = Collections.unmodifiableMap(new LinkedHashMap<>(partnerMap));
    }

    public String partnerOf(String studentId) {
        return partnerMap.get(studentId);
    }

    public int size() {
        return partnerMap.size();
    }
}

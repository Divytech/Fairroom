package com.fairroom.engine.phase1;

/**
 * Represents an unordered pair {studentU, studentV} that mutually prefer each other
 * over their assigned partners in a candidate matching M.
 */
public record BlockingPair(
        String studentU,
        String studentV,
        String currentPartnerOfU,
        String currentPartnerOfV,
        int uRankOfV,
        int uRankOfPartner,
        int vRankOfU,
        int vRankOfPartner
) {
}

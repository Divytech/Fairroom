package com.fairroom.engine.phase2;

import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;

/**
 * Reserved Rooms & Priority Pre-Pass Policy.
 *
 * Places pairs with needsAccessible == true at the front of the priority order for rooms with
 * accessible == true (reserving accessible rooms for accessible-need pairs first before opening
 * any leftover accessible rooms to general pairs).
 *
 * Because needsAccessible is an exogenous attribute and not manipulable via submitted room
 * preference rankings, this priority reservation preserves strategy-proofness of SD and TTC.
 */
@Service
public class AccessibilityReservationPolicy {

    public static final Comparator<PairAgent> PRIORITY_COMPARATOR = (a, b) -> {
        if (a.needsAccessible() != b.needsAccessible()) {
            return a.needsAccessible() ? -1 : 1;
        }
        int rankCmp = Integer.compare(a.priorityRank(), b.priorityRank());
        if (rankCmp != 0) {
            return rankCmp;
        }
        return a.pairId().compareTo(b.pairId());
    };

    public List<PairAgent> orderByAccessibilityAndPriority(List<PairAgent> pairs) {
        return pairs.stream()
                .sorted(PRIORITY_COMPARATOR)
                .toList();
    }
}

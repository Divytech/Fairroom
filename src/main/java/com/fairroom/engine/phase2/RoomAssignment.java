package com.fairroom.engine.phase2;

import java.util.List;

/**
 * Represents a single Phase-2 room assignment for a paired roommate group (or solo student),
 * including explainability metadata (roundNumber, blockedByPairs for SD, ttcCycleTrace for TTC).
 */
public record RoomAssignment(
        String pairId,
        String studentA,
        String studentB,
        String roomId,
        int assignedRoomRank,
        boolean accessibleRoom,
        boolean pairNeedsAccessible,
        int roundNumber,
        List<String> blockedByPairs,
        String ttcCycleTrace
) {
}

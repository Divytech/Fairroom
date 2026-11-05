package com.fairroom.engine.phase2;

import java.util.Collections;
import java.util.List;

/**
 * Represents a Phase-1 paired roommate group (or solo student) treated as a single composite agent P_k
 * with strict preferences over rooms in their hostel block.
 *
 * STRICT CLAIMS POLICY:
 * Phase 2 mechanisms (Serial Dictatorship and Top Trading Cycles) are strategy-proof under strict
 * preferences, treating each paired roommate group as a single composite agent.
 */
public record PairAgent(
        String pairId,
        String block,
        String studentA,
        String studentB,
        boolean needsAccessible,
        int priorityRank,
        String endowedRoomId,
        List<String> strictRoomPreferences
) {
    public PairAgent {
        strictRoomPreferences = Collections.unmodifiableList(strictRoomPreferences);
    }

    /**
     * Returns 1-based preference rank of roomId in strictRoomPreferences (1..M),
     * or strictRoomPreferences.size() + 1 if not present.
     */
    public int rankOfRoom(String roomId) {
        int idx = strictRoomPreferences.indexOf(roomId);
        return idx >= 0 ? idx + 1 : strictRoomPreferences.size() + 1;
    }

    public PairAgent withPreferences(List<String> newPreferences) {
        return new PairAgent(
                pairId,
                block,
                studentA,
                studentB,
                needsAccessible,
                priorityRank,
                endowedRoomId,
                newPreferences
        );
    }
}

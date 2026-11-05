package com.fairroom.engine.phase2;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Output of a Phase-2 Room Allocation mechanism (Serial Dictatorship, Top Trading Cycles,
 * or CP-SAT Utilitarian Welfare Benchmark).
 */
public record Phase2AllocationResult(
        String mechanism,
        List<RoomAssignment> assignments,
        Map<String, String> pairToRoomMap,
        double avgRoomRank,
        int worstRoomRank,
        double pctTop1Room,
        double pctTop3Room,
        List<String> traceLog
) {
    public static Phase2AllocationResult summarize(
            String mechanism,
            List<RoomAssignment> assignments,
            List<String> traceLog
    ) {
        Map<String, String> pairToRoom = new LinkedHashMap<>();
        int sumRank = 0;
        int worstRank = 0;
        int top1Count = 0;
        int top3Count = 0;

        for (RoomAssignment a : assignments) {
            pairToRoom.put(a.pairId(), a.roomId());
            sumRank += a.assignedRoomRank();
            if (a.assignedRoomRank() > worstRank) {
                worstRank = a.assignedRoomRank();
            }
            if (a.assignedRoomRank() == 1) {
                top1Count++;
            }
            if (a.assignedRoomRank() <= 3) {
                top3Count++;
            }
        }

        int count = Math.max(1, assignments.size());
        double avgRank = Math.round((sumRank * 100.0) / count) / 100.0;
        double pctTop1 = Math.round((top1Count * 1000.0) / count) / 10.0;
        double pctTop3 = Math.round((top3Count * 1000.0) / count) / 10.0;

        return new Phase2AllocationResult(
                mechanism,
                Collections.unmodifiableList(assignments),
                Collections.unmodifiableMap(pairToRoom),
                avgRank,
                worstRank,
                pctTop1,
                pctTop3,
                Collections.unmodifiableList(traceLog)
        );
    }

    public String roomOf(String pairId) {
        return pairToRoomMap.get(pairId);
    }
}

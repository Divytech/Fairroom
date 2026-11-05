package com.fairroom.engine.phase2;

import com.fairroom.engine.model.RoomRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Serial Dictatorship (SD) Room Allocation Solver.
 *
 * Strategy-proof under strict preferences, treating each paired roommate group as a single
 * composite agent. Accessible-need pairs are placed at the front of the priority order via
 * AccessibilityReservationPolicy so accessible rooms are reserved for them first.
 */
@Service
public class SerialDictatorshipRoomSolver {

    private final AccessibilityReservationPolicy reservationPolicy;

    public SerialDictatorshipRoomSolver() {
        this.reservationPolicy = new AccessibilityReservationPolicy();
    }

    public SerialDictatorshipRoomSolver(AccessibilityReservationPolicy reservationPolicy) {
        this.reservationPolicy = reservationPolicy;
    }

    public Phase2AllocationResult allocate(List<PairAgent> pairs, List<RoomRecord> rooms) {
        List<PairAgent> orderedPairs = reservationPolicy.orderByAccessibilityAndPriority(pairs);
        Map<String, RoomRecord> roomById = rooms.stream()
                .collect(Collectors.toMap(RoomRecord::roomId, r -> r, (a, b) -> a, LinkedHashMap::new));

        Set<String> availableRooms = rooms.stream()
                .map(RoomRecord::roomId)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        Map<String, String> takenRoomHolder = new LinkedHashMap<>();
        List<RoomAssignment> assignments = new ArrayList<>(orderedPairs.size());
        List<String> traceLog = new ArrayList<>();

        for (int round = 0; round < orderedPairs.size(); round++) {
            PairAgent pair = orderedPairs.get(round);
            boolean hasAvailableAccessible = availableRooms.stream()
                    .anyMatch(rId -> {
                        RoomRecord r = roomById.get(rId);
                        return r != null && r.accessible();
                    });

            String chosenRoomId = null;
            List<String> blockedByPairs = new ArrayList<>();

            for (String prefRoomId : pair.strictRoomPreferences()) {
                RoomRecord rObj = roomById.get(prefRoomId);
                if (rObj == null) continue;

                // If pair needs accessible room and accessible rooms remain, reserve accessible choice
                if (pair.needsAccessible() && hasAvailableAccessible && !rObj.accessible()) {
                    continue;
                }

                if (availableRooms.contains(prefRoomId)) {
                    chosenRoomId = prefRoomId;
                    break;
                } else {
                    String holder = takenRoomHolder.get(prefRoomId);
                    if (holder != null) {
                        blockedByPairs.add(holder + " (took " + prefRoomId + ")");
                    }
                }
            }

            if (chosenRoomId == null && !availableRooms.isEmpty()) {
                chosenRoomId = availableRooms.stream().sorted().findFirst().orElse(null);
            }

            if (chosenRoomId != null) {
                availableRooms.remove(chosenRoomId);
                takenRoomHolder.put(chosenRoomId, pair.pairId());
                RoomRecord rObj = roomById.get(chosenRoomId);
                int assignedRank = pair.rankOfRoom(chosenRoomId);

                assignments.add(new RoomAssignment(
                        pair.pairId(),
                        pair.studentA(),
                        pair.studentB(),
                        chosenRoomId,
                        assignedRank,
                        rObj != null && rObj.accessible(),
                        pair.needsAccessible(),
                        round + 1,
                        List.copyOf(blockedByPairs),
                        null
                ));

                traceLog.add("SD Round " + (round + 1) + ": Pair " + pair.pairId()
                        + " (priority " + pair.priorityRank()
                        + (pair.needsAccessible() ? ", Reserved Accessible" : "")
                        + ") assigned " + chosenRoomId + " (preference #" + assignedRank + ")"
                        + (!blockedByPairs.isEmpty() ? " [blocked by: " + String.join(", ", blockedByPairs) + "]" : "")
                        + ".");
            }
        }

        return Phase2AllocationResult.summarize("SERIAL_DICTATORSHIP", assignments, traceLog);
    }
}

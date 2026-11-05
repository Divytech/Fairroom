package com.fairroom.engine.phase2;

import com.fairroom.engine.model.RoomRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Top Trading Cycles (TTC) Room Allocation Solver (Shapley & Scarf 1974; Roth 1982; YRMH-IGYT).
 *
 * Strategy-proof, Individually Rational, and Pareto Optimal under strict preferences,
 * treating each paired roommate group as a single composite agent.
 */
@Service
public class TopTradingCyclesRoomSolver {

    private final AccessibilityReservationPolicy reservationPolicy;

    public TopTradingCyclesRoomSolver() {
        this.reservationPolicy = new AccessibilityReservationPolicy();
    }

    public TopTradingCyclesRoomSolver(AccessibilityReservationPolicy reservationPolicy) {
        this.reservationPolicy = reservationPolicy;
    }

    public Phase2AllocationResult allocate(List<PairAgent> pairs, List<RoomRecord> rooms) {
        List<PairAgent> orderedPairs = reservationPolicy.orderByAccessibilityAndPriority(pairs);
        Map<String, RoomRecord> roomById = rooms.stream()
                .collect(Collectors.toMap(RoomRecord::roomId, r -> r, (a, b) -> a, LinkedHashMap::new));

        Map<String, PairAgent> pairById = orderedPairs.stream()
                .collect(Collectors.toMap(PairAgent::pairId, p -> p, (a, b) -> a, LinkedHashMap::new));

        Set<String> remainingPairs = orderedPairs.stream()
                .map(PairAgent::pairId)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        Set<String> remainingRooms = rooms.stream()
                .map(RoomRecord::roomId)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        // 1. Attach unique initial room endowments (room -> pairId)
        Map<String, String> roomHolder = new LinkedHashMap<>();
        for (PairAgent p : orderedPairs) {
            String endowed = p.endowedRoomId();
            if (endowed != null && remainingRooms.contains(endowed) && !roomHolder.containsKey(endowed)) {
                roomHolder.put(endowed, p.pairId());
            }
        }

        // For any unendowed pairs in mixed cohorts, assign vacant rooms deterministically by priority order
        Set<String> endowedPairs = new HashSet<>(roomHolder.values());
        List<String> unendowedRooms = rooms.stream()
                .map(RoomRecord::roomId)
                .filter(rId -> !roomHolder.containsKey(rId))
                .sorted((a, b) -> {
                    boolean accA = roomById.get(a) != null && roomById.get(a).accessible();
                    boolean accB = roomById.get(b) != null && roomById.get(b).accessible();
                    if (accA != accB) return accA ? -1 : 1;
                    return a.compareTo(b);
                })
                .toList();

        int uIdx = 0;
        for (PairAgent p : orderedPairs) {
            if (!endowedPairs.contains(p.pairId()) && uIdx < unendowedRooms.size()) {
                roomHolder.put(unendowedRooms.get(uIdx++), p.pairId());
                endowedPairs.add(p.pairId());
            }
        }

        List<RoomAssignment> assignments = new ArrayList<>(orderedPairs.size());
        List<String> traceLog = new ArrayList<>();
        int round = 1;

        while (!remainingPairs.isEmpty() && !remainingRooms.isEmpty()) {
            List<String> activePairIds = orderedPairs.stream()
                    .map(PairAgent::pairId)
                    .filter(remainingPairs::contains)
                    .toList();

            String highestPriorityRemainingPair = activePairIds.get(0);

            // Step 1: Every remaining pair P_i points to their most-preferred remaining room r*
            Map<String, String> pairPointsToRoom = new LinkedHashMap<>();
            for (String pId : activePairIds) {
                PairAgent p = pairById.get(pId);
                String topRoom = null;
                for (String rId : p.strictRoomPreferences()) {
                    if (remainingRooms.contains(rId)) {
                        topRoom = rId;
                        break;
                    }
                }
                if (topRoom == null) {
                    topRoom = remainingRooms.stream().sorted().findFirst().orElseThrow();
                }
                pairPointsToRoom.put(pId, topRoom);
            }

            // Step 2: Every remaining room r points to its current holder (or highest-priority remaining pair if vacant)
            Map<String, String> roomPointsToPair = new LinkedHashMap<>();
            for (String rId : remainingRooms) {
                String holder = roomHolder.get(rId);
                if (holder != null && remainingPairs.contains(holder)) {
                    roomPointsToPair.put(rId, holder);
                } else {
                    roomPointsToPair.put(rId, highestPriorityRemainingPair);
                }
            }

            // Step 3: Deterministic DFS to detect all directed cycles in round t
            Map<String, Integer> visitState = new HashMap<>(); // 0=unvisited, 1=visiting, 2=done
            List<RoomAssignment> roundAssignments = new ArrayList<>();

            for (String startPairId : activePairIds) {
                if (visitState.getOrDefault(startPairId, 0) != 0) continue;

                List<String> walkPairs = new ArrayList<>();
                Map<String, Integer> walkIndex = new HashMap<>();
                String currPair = startPairId;

                while (true) {
                    int state = visitState.getOrDefault(currPair, 0);
                    if (state == 2) {
                        break;
                    }
                    if (walkIndex.containsKey(currPair)) {
                        // Directed cycle found starting at walkIndex.get(currPair)
                        int cycleStart = walkIndex.get(currPair);
                        List<String> cyclePairs = walkPairs.subList(cycleStart, walkPairs.size());

                        List<String> cycleSteps = new ArrayList<>();
                        for (String cPairId : cyclePairs) {
                            String targetRoom = pairPointsToRoom.get(cPairId);
                            cycleSteps.add(cPairId + " -> " + targetRoom);
                        }
                        cycleSteps.add(cyclePairs.get(0));
                        String cycleTraceStr = String.join(" -> ", cycleSteps);

                        for (String cPairId : cyclePairs) {
                            String targetRoom = pairPointsToRoom.get(cPairId);
                            PairAgent pObj = pairById.get(cPairId);
                            RoomRecord rObj = roomById.get(targetRoom);
                            int rank = pObj.rankOfRoom(targetRoom);

                            roundAssignments.add(new RoomAssignment(
                                    cPairId,
                                    pObj.studentA(),
                                    pObj.studentB(),
                                    targetRoom,
                                    rank,
                                    rObj != null && rObj.accessible(),
                                    pObj.needsAccessible(),
                                    round,
                                    List.of(),
                                    cycleTraceStr
                            ));
                        }

                        traceLog.add("TTC Round " + round + ": Cleared cycle (" + cycleTraceStr + ").");
                        break;
                    }

                    walkIndex.put(currPair, walkPairs.size());
                    walkPairs.add(currPair);
                    visitState.put(currPair, 1);

                    String nextRoom = pairPointsToRoom.get(currPair);
                    currPair = roomPointsToPair.get(nextRoom);
                }

                for (String pId : walkPairs) {
                    visitState.put(pId, 2);
                }
            }

            // Step 5: Remove all assigned pairs and rooms from the graph
            for (RoomAssignment ra : roundAssignments) {
                assignments.add(ra);
                remainingPairs.remove(ra.pairId());
                remainingRooms.remove(ra.roomId());
            }

            round++;
        }

        return Phase2AllocationResult.summarize("TOP_TRADING_CYCLES", assignments, traceLog);
    }
}

package com.fairroom.engine.phase2;

import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.Matching;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Combines each Phase-1 pair (u, v) into a composite PairAgent:
 * - needsAccessible = u.needsAccessible() || v.needsAccessible()
 * - priorityRank = Math.min(u.priorityRank(), v.priorityRank())
 * - endowedRoomId: Existing room in the block held by a returning student (at most one pair per room).
 * - strictRoomPreferences: Strict ranking over all eligible rooms in the block, ranking accessible
 *   ground-floor rooms at the top for accessible-need pairs and breaking ties deterministically by room_id.
 */
@Service
public class PairAgentBuilder {

    public List<PairAgent> buildPairAgents(
            List<StudentRecord> blockStudents,
            List<RoomRecord> blockRooms,
            Matching phase1Matching
    ) {
        Map<String, StudentRecord> studentById = blockStudents.stream()
                .collect(Collectors.toMap(StudentRecord::enrollmentNo, s -> s));

        Set<String> validRoomIds = blockRooms.stream()
                .map(RoomRecord::roomId)
                .collect(Collectors.toSet());

        List<StudentRecord> sortedStudents = blockStudents.stream()
                .sorted(Comparator.comparing(StudentRecord::enrollmentNo))
                .toList();

        Set<String> visited = new HashSet<>();
        List<RawCandidate> rawCandidates = new ArrayList<>();

        for (StudentRecord u : sortedStudents) {
            if (visited.contains(u.enrollmentNo())) continue;

            String partnerId = phase1Matching != null ? phase1Matching.partnerOf(u.enrollmentNo()) : null;
            StudentRecord v = (partnerId != null && !partnerId.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX))
                    ? studentById.get(partnerId)
                    : null;

            visited.add(u.enrollmentNo());
            if (v != null) {
                visited.add(v.enrollmentNo());
            }

            StudentRecord sA = (v != null && v.enrollmentNo().compareTo(u.enrollmentNo()) < 0) ? v : u;
            StudentRecord sB = (v != null) ? (sA == u ? v : u) : null;

            String pairId = (sB != null) ? sA.enrollmentNo() + "+" + sB.enrollmentNo() : sA.enrollmentNo();
            boolean needsAccessible = sA.needsAccessible() || (sB != null && sB.needsAccessible());
            int priorityRank = (sB != null)
                    ? Math.min(sA.priorityRank(), sB.priorityRank())
                    : sA.priorityRank();

            int targetFloor = (sB != null)
                    ? Math.round((sA.preferredFloor() + sB.preferredFloor()) / 2.0f)
                    : sA.preferredFloor();

            String candidateEndowment = null;
            if (sA.isReturning() && sA.currentRoomId() != null && validRoomIds.contains(sA.currentRoomId())) {
                candidateEndowment = sA.currentRoomId();
            } else if (sB != null && sB.isReturning() && sB.currentRoomId() != null && validRoomIds.contains(sB.currentRoomId())) {
                candidateEndowment = sB.currentRoomId();
            }

            int effectiveTargetFloor = needsAccessible ? 1 : targetFloor;
            List<String> strictPrefs = blockRooms.stream()
                    .sorted((r1, r2) -> {
                        if (needsAccessible && r1.accessible() != r2.accessible()) {
                            return r1.accessible() ? -1 : 1;
                        }
                        int d1 = Math.abs(r1.floor() - effectiveTargetFloor);
                        int d2 = Math.abs(r2.floor() - effectiveTargetFloor);
                        if (d1 != d2) {
                            return Integer.compare(d1, d2);
                        }
                        return r1.roomId().compareTo(r2.roomId());
                    })
                    .map(RoomRecord::roomId)
                    .toList();

            rawCandidates.add(new RawCandidate(
                    pairId,
                    sA.block(),
                    sA.enrollmentNo(),
                    sB != null ? sB.enrollmentNo() : null,
                    needsAccessible,
                    priorityRank,
                    candidateEndowment,
                    strictPrefs
            ));
        }

        // Deduplicate room endowments by priority so at most one pair holds any given room endowment
        List<RawCandidate> priorityOrdered = rawCandidates.stream()
                .sorted((a, b) -> {
                    if (a.needsAccessible() != b.needsAccessible()) {
                        return a.needsAccessible() ? -1 : 1;
                    }
                    int cmp = Integer.compare(a.priorityRank(), b.priorityRank());
                    return cmp != 0 ? cmp : a.pairId().compareTo(b.pairId());
                })
                .toList();

        Set<String> claimedRooms = new HashSet<>();
        Map<String, String> finalEndowmentByPair = new HashMap<>();
        for (RawCandidate rc : priorityOrdered) {
            if (rc.candidateEndowment() != null && claimedRooms.add(rc.candidateEndowment())) {
                finalEndowmentByPair.put(rc.pairId(), rc.candidateEndowment());
            }
        }

        List<PairAgent> result = new ArrayList<>(rawCandidates.size());
        for (RawCandidate rc : rawCandidates) {
            result.add(new PairAgent(
                    rc.pairId(),
                    rc.block(),
                    rc.studentA(),
                    rc.studentB(),
                    rc.needsAccessible(),
                    rc.priorityRank(),
                    finalEndowmentByPair.get(rc.pairId()),
                    rc.strictRoomPreferences()
            ));
        }

        return Collections.unmodifiableList(result);
    }

    private record RawCandidate(
            String pairId,
            String block,
            String studentA,
            String studentB,
            boolean needsAccessible,
            int priorityRank,
            String candidateEndowment,
            List<String> strictRoomPreferences
    ) {}
}

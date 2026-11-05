package com.fairroom.engine.ingestion;

import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * Deterministic Synthetic Cohort Generator for FairRoom testing and live viva demonstrations.
 * Generates realistic students and rooms CSV data (including popular students, mutual friends,
 * one-sided picks, and accessible rooms).
 */
@Service
public class SyntheticCohortGenerator {

    private static final String[] FIRST_NAMES = {
            "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan",
            "Krishna", "Ishaan", "Shaurya", "Atharv", "Advik", "Pranav", "Advaith", "Aaryan",
            "Dhruv", "Kabir", "Ritvik", "Darsh", "Kunal", "Rohan", "Nikhil", "Siddharth"
    };

    private static final String[] LAST_NAMES = {
            "Sharma", "Verma", "Nair", "Patel", "Reddy", "Iyer", "Gupta", "Mehta",
            "Joshi", "Kulkarni", "Chatterjee", "Banerjee", "Rao", "Mishra", "Deshmukh", "Kapoor"
    };

    private static final String[] FATHER_FIRST_NAMES = {
            "Rajesh", "Suresh", "Mohan", "Ramesh", "Mahesh", "Dinesh", "Prakash", "Anil",
            "Sunil", "Sanjay", "Vijay", "Manoj", "Ashok", "Vinod", "Naresh", "Harish"
    };

    public record GeneratedCohort(
            List<StudentRecord> students,
            List<RoomRecord> rooms,
            String studentsCsv,
            String roomsCsv
    ) {}

    public GeneratedCohort generateCohort(long seed, int numStudents, List<String> blocks) {
        if (blocks == null || blocks.isEmpty()) {
            blocks = List.of("Block-A", "Block-B");
        }
        Random rng = new Random(seed);
        List<StudentRecord> allStudents = new ArrayList<>(numStudents);
        List<RoomRecord> allRooms = new ArrayList<>();

        int basePerBlock = numStudents / blocks.size();
        int remainder = numStudents % blocks.size();
        int globalCounter = 1;

        for (int bIdx = 0; bIdx < blocks.size(); bIdx++) {
            String block = blocks.get(bIdx);
            int countInBlock = basePerBlock + (bIdx < remainder ? 1 : 0);
            List<String> blockIds = new ArrayList<>(countInBlock);
            for (int i = 0; i < countInBlock; i++) {
                blockIds.add(String.format("EN%03d", globalCounter++));
            }

            // Generate rooms for this block (enough capacity for all students, plus 10% accessible rooms)
            int numDoubleRooms = (countInBlock + 1) / 2 + 1;
            for (int r = 1; r <= numDoubleRooms; r++) {
                int floor = ((r - 1) / 4) + 1;
                String roomId = String.format("%s-%d%02d", block.replace("Block-", ""), floor, r);
                boolean accessible = (floor == 1 && r <= Math.max(1, numDoubleRooms / 5));
                allRooms.add(new RoomRecord(roomId, block, floor, 2, accessible));
            }

            // Designate first 1-2 students in the block as "popular" targets for one-sided picks
            List<String> popularIds = blockIds.subList(0, Math.min(2, blockIds.size()));

            for (int i = 0; i < countInBlock; i++) {
                String myId = blockIds.get(i);
                String firstName = FIRST_NAMES[rng.nextInt(FIRST_NAMES.length)];
                String lastName = LAST_NAMES[rng.nextInt(LAST_NAMES.length)];
                String fatherName = FATHER_FIRST_NAMES[rng.nextInt(FATHER_FIRST_NAMES.length)] + " " + lastName;

                List<String> prefs = new ArrayList<>(4);

                // Mutual pair tendency between adjacent even-odd indices (e.g., 2 <-> 3)
                if (i >= 2 && i % 2 == 0 && i + 1 < countInBlock && rng.nextDouble() < 0.7) {
                    prefs.add(blockIds.get(i + 1));
                } else if (i >= 2 && i % 2 == 1 && rng.nextDouble() < 0.7) {
                    prefs.add(blockIds.get(i - 1));
                }

                // One-sided pick toward popular student(s)
                for (String popId : popularIds) {
                    if (!popId.equals(myId) && !prefs.contains(popId) && prefs.size() < 4 && rng.nextDouble() < 0.55) {
                        prefs.add(popId);
                    }
                }

                // Fill additional random in-block preferences (0 to 4 total)
                int targetPrefCount = rng.nextInt(5); // 0..4 preferences
                int attempts = 0;
                while (prefs.size() < targetPrefCount && attempts < 20 && blockIds.size() > 1) {
                    attempts++;
                    String candidate = blockIds.get(rng.nextInt(blockIds.size()));
                    if (!candidate.equals(myId) && !prefs.contains(candidate)) {
                        prefs.add(candidate);
                    }
                }

                while (prefs.size() < 4) {
                    prefs.add(null);
                }

                boolean isReturning = rng.nextDouble() < 0.25;
                String currentRoomId = (isReturning && !allRooms.isEmpty())
                        ? allRooms.get(rng.nextInt(allRooms.size())).roomId()
                        : null;
                boolean needsAccessible = (i == 0 && bIdx == 0) || rng.nextDouble() < 0.08;
                int priorityRank = allStudents.size() + 1;
                int preferredFloor = 1 + rng.nextInt(3);

                allStudents.add(new StudentRecord(
                        myId,
                        firstName + " " + lastName,
                        fatherName,
                        block,
                        prefs.get(0),
                        prefs.get(1),
                        prefs.get(2),
                        prefs.get(3),
                        isReturning,
                        currentRoomId,
                        needsAccessible,
                        priorityRank,
                        preferredFloor
                ));
            }
        }

        return new GeneratedCohort(
                Collections.unmodifiableList(allStudents),
                Collections.unmodifiableList(allRooms),
                toStudentsCsv(allStudents),
                toRoomsCsv(allRooms)
        );
    }

    public String toStudentsCsv(List<StudentRecord> students) {
        StringBuilder sb = new StringBuilder();
        sb.append("enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4\n");
        for (StudentRecord s : students) {
            sb.append(s.enrollmentNo()).append(',')
              .append(s.name()).append(',')
              .append(s.fatherName()).append(',')
              .append(s.block()).append(',')
              .append(s.pref1() != null ? s.pref1() : "").append(',')
              .append(s.pref2() != null ? s.pref2() : "").append(',')
              .append(s.pref3() != null ? s.pref3() : "").append(',')
              .append(s.pref4() != null ? s.pref4() : "").append('\n');
        }
        return sb.toString();
    }

    public String toRoomsCsv(List<RoomRecord> rooms) {
        StringBuilder sb = new StringBuilder();
        sb.append("room_id,block,floor,capacity,accessible\n");
        for (RoomRecord r : rooms) {
            sb.append(r.roomId()).append(',')
              .append(r.block()).append(',')
              .append(r.floor()).append(',')
              .append(r.capacity()).append(',')
              .append(r.accessible()).append('\n');
        }
        return sb.toString();
    }
}

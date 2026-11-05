package com.fairroom.engine.ingestion;

import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Pure-Java CSV Ingestion & Validation Engine for FairRoom.
 * Validates student and room CSV payloads and produces a structured ValidationReport.
 */
@Service
public class CsvValidationService {

    /**
     * Parses and validates a raw Students CSV string against all Sprint 1 contracts:
     * - Exact 8-column header: enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4
     *   (plus optional columns: is_returning,current_room_id,needs_accessible,priority_rank,preferred_floor)
     * - Detects EMPTY_ROW, DUPLICATE_ENROLLMENT_NO, SELF_SELECTION, DUPLICATE_PREFERENCE_IN_ROW,
     *   UNKNOWN_ENROLLMENT_NO, and CROSS_BLOCK_PREFERENCE.
     * - Explicitly treats one-sided preferences as valid and counts them in oneSidedCount.
     */
    public ValidationReport validateStudentsCsv(String csvContent) {
        if (csvContent == null || csvContent.isBlank()) {
            return new ValidationReport(List.of(), List.of(
                    new ValidationIssue(1, "", "row", ValidationErrorType.EMPTY_ROW, "CSV input is completely empty")
            ), 0, 0);
        }

        String[] rawLines = csvContent.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
        List<ValidationIssue> issues = new ArrayList<>();
        List<ParsedStudentRow> firstPassRows = new ArrayList<>();
        Map<String, StudentRecord> byEnrollment = new LinkedHashMap<>();
        Set<String> seenEnrollments = new HashSet<>();

        int startIdx = 0;
        if (rawLines.length > 0 && rawLines[0].trim().toLowerCase().startsWith("enrollment_no")) {
            startIdx = 1;
        }

        int totalDataRows = 0;
        for (int i = startIdx; i < rawLines.length; i++) {
            int rowNumber = i + 1;
            String line = rawLines[i];
            // Ignore a single trailing newline at the very end of the file
            if (i == rawLines.length - 1 && line.isEmpty()) {
                continue;
            }
            totalDataRows++;

            if (line.isBlank()) {
                issues.add(new ValidationIssue(
                        rowNumber, "", "row", ValidationErrorType.EMPTY_ROW,
                        "Row " + rowNumber + " is completely blank"
                ));
                continue;
            }

            List<String> cols = splitCsvLine(line);
            String enrollmentNo = getCol(cols, 0);
            String name = getCol(cols, 1);
            String fatherName = getCol(cols, 2);
            String block = getCol(cols, 3);

            if (enrollmentNo.isEmpty() || name.isEmpty() || block.isEmpty()) {
                issues.add(new ValidationIssue(
                        rowNumber, enrollmentNo, "enrollment_no/name/block",
                        ValidationErrorType.EMPTY_ROW,
                        "Row " + rowNumber + " is missing mandatory enrollment_no, name, or block"
                ));
                continue;
            }

            if (!seenEnrollments.add(enrollmentNo)) {
                issues.add(new ValidationIssue(
                        rowNumber, enrollmentNo, "enrollment_no",
                        ValidationErrorType.DUPLICATE_ENROLLMENT_NO,
                        "Duplicate enrollment_no '" + enrollmentNo + "' at row " + rowNumber
                ));
                continue;
            }

            String pref1 = getCol(cols, 4);
            String pref2 = getCol(cols, 5);
            String pref3 = getCol(cols, 6);
            String pref4 = getCol(cols, 7);

            boolean isReturning = parseBooleanOrDefault(getCol(cols, 8), false);
            String currentRoomId = emptyToNull(getCol(cols, 9));
            boolean needsAccessible = parseBooleanOrDefault(getCol(cols, 10), false);
            int priorityRank = parseIntOrDefault(getCol(cols, 11), totalDataRows);
            int preferredFloor = parseIntOrDefault(getCol(cols, 12), 1);

            StudentRecord rawRecord = new StudentRecord(
                    enrollmentNo, name, fatherName, block,
                    emptyToNull(pref1), emptyToNull(pref2), emptyToNull(pref3), emptyToNull(pref4),
                    isReturning, currentRoomId, needsAccessible, priorityRank, preferredFloor
            );
            firstPassRows.add(new ParsedStudentRow(rowNumber, rawRecord));
            byEnrollment.put(enrollmentNo, rawRecord);
        }

        // Second pass: validate pref1..pref4 (self-selection, duplicates, unknown enrollment, cross-block)
        List<StudentRecord> sanitizedStudents = new ArrayList<>();
        Map<String, Set<String>> validPrefsMap = new HashMap<>();

        for (ParsedStudentRow parsed : firstPassRows) {
            int rowNum = parsed.rowNumber();
            StudentRecord s = parsed.record();
            String[] rawPrefs = {s.pref1(), s.pref2(), s.pref3(), s.pref4()};
            String[] cleanPrefs = new String[4];
            Set<String> seenInRow = new HashSet<>();

            for (int pIdx = 0; pIdx < 4; pIdx++) {
                String pref = rawPrefs[pIdx];
                String fieldName = "pref" + (pIdx + 1);
                if (pref == null || pref.isBlank()) {
                    continue;
                }
                pref = pref.trim();

                if (pref.equals(s.enrollmentNo())) {
                    issues.add(new ValidationIssue(
                            rowNum, s.enrollmentNo(), fieldName,
                            ValidationErrorType.SELF_SELECTION,
                            "Student '" + s.enrollmentNo() + "' listed themselves in " + fieldName
                    ));
                    continue;
                }

                if (!seenInRow.add(pref)) {
                    issues.add(new ValidationIssue(
                            rowNum, s.enrollmentNo(), fieldName,
                            ValidationErrorType.DUPLICATE_PREFERENCE_IN_ROW,
                            "Student '" + s.enrollmentNo() + "' listed '" + pref + "' multiple times in the same row (" + fieldName + ")"
                    ));
                    continue;
                }

                StudentRecord target = byEnrollment.get(pref);
                if (target == null) {
                    issues.add(new ValidationIssue(
                            rowNum, s.enrollmentNo(), fieldName,
                            ValidationErrorType.UNKNOWN_ENROLLMENT_NO,
                            "Student '" + s.enrollmentNo() + "' listed unknown enrollment_no '" + pref + "' in " + fieldName
                    ));
                    continue;
                }

                if (!target.block().equals(s.block())) {
                    issues.add(new ValidationIssue(
                            rowNum, s.enrollmentNo(), fieldName,
                            ValidationErrorType.CROSS_BLOCK_PREFERENCE,
                            "Student '" + s.enrollmentNo() + "' (" + s.block() + ") listed cross-block student '" + pref + "' (" + target.block() + ") in " + fieldName
                    ));
                    continue;
                }

                cleanPrefs[pIdx] = pref;
            }

            // Compact valid in-block preferences into pref1..pref4 in order
            List<String> compacted = new ArrayList<>(4);
            for (String cp : cleanPrefs) {
                if (cp != null) compacted.add(cp);
            }
            while (compacted.size() < 4) {
                compacted.add(null);
            }

            StudentRecord sanitized = new StudentRecord(
                    s.enrollmentNo(), s.name(), s.fatherName(), s.block(),
                    compacted.get(0), compacted.get(1), compacted.get(2), compacted.get(3),
                    s.isReturning(), s.currentRoomId(), s.needsAccessible(), s.priorityRank(), s.preferredFloor()
            );
            sanitizedStudents.add(sanitized);
            validPrefsMap.put(s.enrollmentNo(), new HashSet<>(sanitized.nonBlankListedPreferences()));
        }

        // Count one-sided preferences (A lists B in valid preferences, but B does not list A)
        int oneSidedCount = 0;
        for (StudentRecord s : sanitizedStudents) {
            for (String targetId : s.nonBlankListedPreferences()) {
                Set<String> targetPrefs = validPrefsMap.getOrDefault(targetId, Set.of());
                if (!targetPrefs.contains(s.enrollmentNo())) {
                    oneSidedCount++;
                }
            }
        }

        return new ValidationReport(
                Collections.unmodifiableList(sanitizedStudents),
                Collections.unmodifiableList(issues),
                totalDataRows,
                oneSidedCount
        );
    }

    /**
     * Parses Rooms CSV with exact header: room_id,block,floor,capacity,accessible
     */
    public List<RoomRecord> parseRoomsCsv(String csvContent) {
        if (csvContent == null || csvContent.isBlank()) {
            return List.of();
        }
        String[] rawLines = csvContent.replace("\r\n", "\n").replace("\r", "\n").split("\n");
        List<RoomRecord> rooms = new ArrayList<>();
        int startIdx = (rawLines.length > 0 && rawLines[0].trim().toLowerCase().startsWith("room_id")) ? 1 : 0;

        for (int i = startIdx; i < rawLines.length; i++) {
            String line = rawLines[i].trim();
            if (line.isEmpty()) continue;
            List<String> cols = splitCsvLine(line);
            String roomId = getCol(cols, 0);
            String block = getCol(cols, 1);
            int floor = parseIntOrDefault(getCol(cols, 2), 1);
            int capacity = parseIntOrDefault(getCol(cols, 3), 2);
            boolean accessible = parseBooleanOrDefault(getCol(cols, 4), false);
            if (!roomId.isEmpty() && !block.isEmpty()) {
                rooms.add(new RoomRecord(roomId, block, floor, capacity, accessible));
            }
        }
        return Collections.unmodifiableList(rooms);
    }

    private record ParsedStudentRow(int rowNumber, StudentRecord record) {}

    private static List<String> splitCsvLine(String line) {
        List<String> tokens = new ArrayList<>();
        StringBuilder sb = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                inQuotes = !inQuotes;
            } else if (c == ',' && !inQuotes) {
                tokens.add(sb.toString().trim());
                sb.setLength(0);
            } else {
                sb.append(c);
            }
        }
        tokens.add(sb.toString().trim());
        return tokens;
    }

    private static String getCol(List<String> cols, int index) {
        return index < cols.size() ? cols.get(index).trim() : "";
    }

    private static String emptyToNull(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }

    private static boolean parseBooleanOrDefault(String val, boolean defaultValue) {
        if (val == null || val.isBlank()) return defaultValue;
        return val.equalsIgnoreCase("true") || val.equals("1") || val.equalsIgnoreCase("yes");
    }

    private static int parseIntOrDefault(String val, int defaultValue) {
        if (val == null || val.isBlank()) return defaultValue;
        try {
            return Integer.parseInt(val.trim());
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }
}

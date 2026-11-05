package com.fairroom.engine.ingestion;

import com.fairroom.engine.model.StudentRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Deterministic Seeded-Random Preference Padding Engine for Irving's Stable Roommates Algorithm.
 *
 * For each student s in block B of size N:
 * 1. Keeps an immutable copy of rawListedPrefs (valid in-block preferences, up to 4).
 * 2. Collects remaining students in B \ ({s} U rawListedPrefs), sorts them lexicographically
 *    by enrollment_no, and shuffles them using new Random(Objects.hash(masterSeed, s.enrollmentNo())).
 * 3. Appends the shuffled remaining students after rawListedPrefs to form completePaddedPrefs of length N - 1.
 * 4. If N is odd, appends the deterministic virtual solo sentinel ("SOLO_DUMMY_" + block) ranked last
 *    by every real student, and generates a deterministic ranking for the sentinel so Irving's
 *    2k x (2k - 1) preference matrix is complete and symmetric.
 */
@Service
public class PreferencePaddingService {

    public static final String SOLO_SENTINEL_PREFIX = "SOLO_DUMMY_";

    /**
     * Pads preferences for all students in a single block.
     */
    public Map<String, PaddedStudentPreferences> padBlockPreferences(
            List<StudentRecord> blockStudents,
            long masterSeed
    ) {
        if (blockStudents == null || blockStudents.isEmpty()) {
            return Map.of();
        }

        String block = blockStudents.get(0).block();
        List<StudentRecord> sortedBlockStudents = blockStudents.stream()
                .sorted(Comparator.comparing(StudentRecord::enrollmentNo))
                .toList();

        Set<String> validBlockIds = sortedBlockStudents.stream()
                .map(StudentRecord::enrollmentNo)
                .collect(Collectors.toSet());

        boolean isOddBlock = (sortedBlockStudents.size() % 2 != 0);
        String soloSentinelId = isOddBlock ? SOLO_SENTINEL_PREFIX + block : null;

        Map<String, PaddedStudentPreferences> result = new LinkedHashMap<>();

        for (StudentRecord s : sortedBlockStudents) {
            // 1. Immutable copy of actually listed valid in-block preferences
            List<String> rawListed = s.nonBlankListedPreferences().stream()
                    .filter(prefId -> !prefId.equals(s.enrollmentNo()) && validBlockIds.contains(prefId))
                    .distinct()
                    .toList();

            // 2. Remaining students in B \ ({s} U rawListedPrefs), sorted lexicographically
            List<String> remaining = sortedBlockStudents.stream()
                    .map(StudentRecord::enrollmentNo)
                    .filter(otherId -> !otherId.equals(s.enrollmentNo()) && !rawListed.contains(otherId))
                    .sorted()
                    .collect(Collectors.toCollection(ArrayList::new));

            // Deterministic seeded shuffle per student
            Random studentRng = new Random(Objects.hash(masterSeed, s.enrollmentNo()));
            Collections.shuffle(remaining, studentRng);

            // 3. Append shuffled remaining after rawListedPrefs
            List<String> completePadded = new ArrayList<>(sortedBlockStudents.size());
            completePadded.addAll(rawListed);
            completePadded.addAll(remaining);

            // 4. If block size N is odd, rank virtual solo sentinel last
            if (isOddBlock) {
                completePadded.add(soloSentinelId);
            }

            result.put(s.enrollmentNo(), new PaddedStudentPreferences(
                    s.enrollmentNo(),
                    block,
                    Collections.unmodifiableList(rawListed),
                    Collections.unmodifiableList(completePadded),
                    isOddBlock,
                    soloSentinelId
            ));
        }

        // Also register the virtual solo sentinel participant when N is odd so Irving's solver
        // sees an even number of participants (N + 1), each with N preferences.
        if (isOddBlock) {
            List<String> sentinelPrefs = sortedBlockStudents.stream()
                    .map(StudentRecord::enrollmentNo)
                    .sorted()
                    .collect(Collectors.toCollection(ArrayList::new));
            Collections.shuffle(sentinelPrefs, new Random(Objects.hash(masterSeed, soloSentinelId)));

            result.put(soloSentinelId, new PaddedStudentPreferences(
                    soloSentinelId,
                    block,
                    List.of(),
                    Collections.unmodifiableList(sentinelPrefs),
                    true,
                    soloSentinelId
            ));
        }

        return Collections.unmodifiableMap(result);
    }

    /**
     * Groups a multi-block cohort by block and pads each block deterministically.
     */
    public Map<String, Map<String, PaddedStudentPreferences>> padCohortByBlock(
            List<StudentRecord> allStudents,
            long masterSeed
    ) {
        Map<String, List<StudentRecord>> byBlock = allStudents.stream()
                .collect(Collectors.groupingBy(
                        StudentRecord::block,
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        Map<String, Map<String, PaddedStudentPreferences>> out = new LinkedHashMap<>();
        for (Map.Entry<String, List<StudentRecord>> entry : byBlock.entrySet()) {
            out.put(entry.getKey(), padBlockPreferences(entry.getValue(), masterSeed));
        }
        return Collections.unmodifiableMap(out);
    }
}

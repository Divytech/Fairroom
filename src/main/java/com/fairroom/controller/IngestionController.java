package com.fairroom.controller;

import com.fairroom.engine.ingestion.CsvValidationService;
import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.ingestion.SyntheticCohortGenerator;
import com.fairroom.engine.ingestion.ValidationReport;
import com.fairroom.engine.model.RoomRecord;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * REST endpoints for Sprint 1: CSV Ingestion, Validation Report, Seeded Preference Padding,
 * and Synthetic Cohort Generation.
 */
@RestController
@RequestMapping("/api/sprint1")
@CrossOrigin(origins = "*")
public class IngestionController {

    private final CsvValidationService validationService;
    private final PreferencePaddingService paddingService;
    private final SyntheticCohortGenerator cohortGenerator;

    public IngestionController(
            CsvValidationService validationService,
            PreferencePaddingService paddingService,
            SyntheticCohortGenerator cohortGenerator
    ) {
        this.validationService = validationService;
        this.paddingService = paddingService;
        this.cohortGenerator = cohortGenerator;
    }

    public record ValidateAndPadRequest(String studentsCsv, String roomsCsv, long masterSeed) {}

    public record ValidateAndPadResponse(
            ValidationReport validationReport,
            List<RoomRecord> rooms,
            Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock
    ) {}

    public record SyntheticRequest(long seed, int numStudents, List<String> blocks) {}

    @PostMapping("/validate-and-pad")
    public ValidateAndPadResponse validateAndPad(@RequestBody ValidateAndPadRequest req) {
        ValidationReport report = validationService.validateStudentsCsv(req.studentsCsv());
        List<RoomRecord> rooms = validationService.parseRoomsCsv(req.roomsCsv());
        Map<String, Map<String, PaddedStudentPreferences>> padded =
                paddingService.padCohortByBlock(report.sanitizedStudents(), req.masterSeed());
        return new ValidateAndPadResponse(report, rooms, padded);
    }

    @PostMapping("/synthetic")
    public SyntheticCohortGenerator.GeneratedCohort generateSynthetic(@RequestBody SyntheticRequest req) {
        return cohortGenerator.generateCohort(req.seed(), req.numStudents(), req.blocks());
    }
}

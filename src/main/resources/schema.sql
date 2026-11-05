-- FairRoom MySQL 8.x Schema
-- Explainable Two-Phase Hostel Roommate Pairing & Room Allocation System

CREATE TABLE IF NOT EXISTS students (
    enrollment_no VARCHAR(32) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    father_name VARCHAR(120) NOT NULL,
    block VARCHAR(32) NOT NULL,
    pref1 VARCHAR(32) NULL,
    pref2 VARCHAR(32) NULL,
    pref3 VARCHAR(32) NULL,
    pref4 VARCHAR(32) NULL,
    is_returning BOOLEAN NOT NULL DEFAULT FALSE,
    current_room_id VARCHAR(32) NULL,
    needs_accessible BOOLEAN NOT NULL DEFAULT FALSE,
    priority_rank INT NOT NULL,
    preferred_floor INT NOT NULL DEFAULT 1,
    INDEX idx_students_block (block),
    INDEX idx_students_priority (priority_rank)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rooms (
    room_id VARCHAR(32) PRIMARY KEY,
    block VARCHAR(32) NOT NULL,
    floor INT NOT NULL,
    capacity INT NOT NULL,
    accessible BOOLEAN NOT NULL DEFAULT FALSE,
    INDEX idx_rooms_block (block)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS allocation_runs (
    run_id VARCHAR(64) PRIMARY KEY,
    master_seed BIGINT NOT NULL,
    phase1_algorithm VARCHAR(48) NOT NULL,
    phase2_mechanism VARCHAR(48) NOT NULL,
    total_students INT NOT NULL,
    blocking_pairs_count INT NOT NULL DEFAULT 0,
    unlisted_Match_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roommate_matches (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL,
    block VARCHAR(32) NOT NULL,
    student_a VARCHAR(32) NOT NULL,
    student_b VARCHAR(32) NOT NULL,
    a_rank_of_b INT NULL,
    b_rank_of_a INT NULL,
    is_listed_for_a BOOLEAN NOT NULL DEFAULT FALSE,
    is_listed_for_b BOOLEAN NOT NULL DEFAULT FALSE,
    solver_used VARCHAR(48) NOT NULL,
    CONSTRAINT fk_matches_run FOREIGN KEY (run_id) REFERENCES allocation_runs(run_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS room_assignments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL,
    block VARCHAR(32) NOT NULL,
    room_id VARCHAR(32) NOT NULL,
    student_a VARCHAR(32) NOT NULL,
    student_b VARCHAR(32) NULL,
    mechanism VARCHAR(48) NOT NULL,
    reserved_accessible BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_assignments_run FOREIGN KEY (run_id) REFERENCES allocation_runs(run_id) ON DELETE CASCADE,
    CONSTRAINT fk_assignments_room FOREIGN KEY (room_id) REFERENCES rooms(room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS decision_traces (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL,
    enrollment_no VARCHAR(32) NOT NULL,
    phase VARCHAR(16) NOT NULL,
    step_order INT NOT NULL,
    explanation TEXT NOT NULL,
    CONSTRAINT fk_traces_run FOREIGN KEY (run_id) REFERENCES allocation_runs(run_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

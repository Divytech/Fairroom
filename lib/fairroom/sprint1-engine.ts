/**
 * FairRoom Sprint 1 Engine (Pure Deterministic Algorithm Core)
 * Mirrors com.fairroom.engine.ingestion.* in Java 21 for the live preview & Node test runner.
 */

export type ValidationErrorType =
  | 'EMPTY_ROW'
  | 'DUPLICATE_ENROLLMENT_NO'
  | 'SELF_SELECTION'
  | 'DUPLICATE_PREFERENCE_IN_ROW'
  | 'UNKNOWN_ENROLLMENT_NO'
  | 'CROSS_BLOCK_PREFERENCE';

export interface StudentRecord {
  enrollmentNo: string;
  name: string;
  fatherName: string;
  block: string;
  pref1: string | null;
  pref2: string | null;
  pref3: string | null;
  pref4: string | null;
  isReturning: boolean;
  currentRoomId: string | null;
  needsAccessible: boolean;
  priorityRank: number;
  preferredFloor: number;
}

export interface RoomRecord {
  roomId: string;
  block: string;
  floor: number;
  capacity: number;
  accessible: boolean;
}

export interface ValidationIssue {
  rowNumber: number;
  enrollmentNo: string;
  field: string;
  errorType: ValidationErrorType;
  message: string;
}

export interface ValidationReport {
  sanitizedStudents: StudentRecord[];
  issues: ValidationIssue[];
  totalRows: number;
  errorCount: number;
  oneSidedCount: number;
  isValid: boolean;
}

export interface PaddedStudentPreferences {
  enrollmentNo: string;
  block: string;
  /**
   * CRITICAL INVARIANT: Only actually listed valid in-block preferences (0..4 items).
   * Fairness and satisfaction metrics MUST only evaluate against rawListedPrefs.
   */
  rawListedPrefs: string[];
  /**
   * Complete strict ranking of length N-1 (or N when odd block size includes SOLO_DUMMY_<BLOCK> last).
   */
  completePaddedPrefs: string[];
  hasOddBlockSoloSentinel: boolean;
  soloSentinelId: string | null;
}

export const SOLO_SENTINEL_PREFIX = 'SOLO_DUMMY_';

export function nonBlankListedPreferences(s: StudentRecord): string[] {
  const out: string[] = [];
  if (s.pref1 && s.pref1.trim() !== '') out.push(s.pref1.trim());
  if (s.pref2 && s.pref2.trim() !== '') out.push(s.pref2.trim());
  if (s.pref3 && s.pref3.trim() !== '') out.push(s.pref3.trim());
  if (s.pref4 && s.pref4.trim() !== '') out.push(s.pref4.trim());
  return out;
}

export function isListedPreference(padded: PaddedStudentPreferences, partnerId: string): boolean {
  return padded.rawListedPrefs.includes(partnerId);
}

export function listedPreferenceRank(padded: PaddedStudentPreferences, partnerId: string): number {
  const idx = padded.rawListedPrefs.indexOf(partnerId);
  return idx >= 0 ? idx + 1 : -1;
}

function splitCsvLine(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      tokens.push(current.trim());
      current = '';
    } else {
      current += c;
    }
  }
  tokens.push(current.trim());
  return tokens;
}

function getCol(cols: string[], idx: number): string {
  return idx < cols.length ? cols[idx].trim() : '';
}

function emptyToNull(val: string): string | null {
  return !val || val.trim() === '' ? null : val.trim();
}

function parseBoolOrDefault(val: string, def: boolean): boolean {
  if (!val || val.trim() === '') return def;
  const v = val.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function parseIntOrDefault(val: string, def: number): number {
  if (!val || val.trim() === '') return def;
  const n = Number.parseInt(val.trim(), 10);
  return Number.isNaN(n) ? def : n;
}

/**
 * Validates Students CSV according to Sprint 1 rules:
 * - Detects EMPTY_ROW, DUPLICATE_ENROLLMENT_NO, SELF_SELECTION, DUPLICATE_PREFERENCE_IN_ROW,
 *   UNKNOWN_ENROLLMENT_NO, and CROSS_BLOCK_PREFERENCE.
 * - Explicitly treats one-sided preferences (A lists B, B does not list A) as valid and counts them in oneSidedCount.
 */
export function validateStudentsCsv(csvContent: string): ValidationReport {
  if (!csvContent || csvContent.trim() === '') {
    return {
      sanitizedStudents: [],
      issues: [
        {
          rowNumber: 1,
          enrollmentNo: '',
          field: 'row',
          errorType: 'EMPTY_ROW',
          message: 'CSV input is completely empty',
        },
      ],
      totalRows: 0,
      errorCount: 1,
      oneSidedCount: 0,
      isValid: false,
    };
  }

  const rawLines = csvContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const issues: ValidationIssue[] = [];
  const firstPassRows: { rowNumber: number; record: StudentRecord }[] = [];
  const byEnrollment = new Map<string, StudentRecord>();
  const seenEnrollments = new Set<string>();

  let startIdx = 0;
  if (rawLines.length > 0 && rawLines[0].trim().toLowerCase().startsWith('enrollment_no')) {
    startIdx = 1;
  }

  let totalDataRows = 0;
  for (let i = startIdx; i < rawLines.length; i++) {
    const rowNumber = i + 1;
    const line = rawLines[i];
    if (i === rawLines.length - 1 && line === '') {
      continue;
    }
    totalDataRows++;

    if (line.trim() === '') {
      issues.push({
        rowNumber,
        enrollmentNo: '',
        field: 'row',
        errorType: 'EMPTY_ROW',
        message: `Row ${rowNumber} is completely blank`,
      });
      continue;
    }

    const cols = splitCsvLine(line);
    const enrollmentNo = getCol(cols, 0);
    const name = getCol(cols, 1);
    const fatherName = getCol(cols, 2);
    const block = getCol(cols, 3);

    if (!enrollmentNo || !name || !block) {
      issues.push({
        rowNumber,
        enrollmentNo,
        field: 'enrollment_no/name/block',
        errorType: 'EMPTY_ROW',
        message: `Row ${rowNumber} is missing mandatory enrollment_no, name, or block`,
      });
      continue;
    }

    if (seenEnrollments.has(enrollmentNo)) {
      issues.push({
        rowNumber,
        enrollmentNo,
        field: 'enrollment_no',
        errorType: 'DUPLICATE_ENROLLMENT_NO',
        message: `Duplicate enrollment_no '${enrollmentNo}' at row ${rowNumber}`,
      });
      continue;
    }
    seenEnrollments.add(enrollmentNo);

    const rawRecord: StudentRecord = {
      enrollmentNo,
      name,
      fatherName,
      block,
      pref1: emptyToNull(getCol(cols, 4)),
      pref2: emptyToNull(getCol(cols, 5)),
      pref3: emptyToNull(getCol(cols, 6)),
      pref4: emptyToNull(getCol(cols, 7)),
      isReturning: parseBoolOrDefault(getCol(cols, 8), false),
      currentRoomId: emptyToNull(getCol(cols, 9)),
      needsAccessible: parseBoolOrDefault(getCol(cols, 10), false),
      priorityRank: parseIntOrDefault(getCol(cols, 11), totalDataRows),
      preferredFloor: parseIntOrDefault(getCol(cols, 12), 1),
    };

    firstPassRows.push({ rowNumber, record: rawRecord });
    byEnrollment.set(enrollmentNo, rawRecord);
  }

  const sanitizedStudents: StudentRecord[] = [];
  const validPrefsMap = new Map<string, Set<string>>();

  for (const parsed of firstPassRows) {
    const { rowNumber, record: s } = parsed;
    const rawPrefs = [s.pref1, s.pref2, s.pref3, s.pref4];
    const cleanPrefs: (string | null)[] = [null, null, null, null];
    const seenInRow = new Set<string>();

    for (let pIdx = 0; pIdx < 4; pIdx++) {
      const rawPref = rawPrefs[pIdx];
      const fieldName = `pref${pIdx + 1}`;
      if (!rawPref || rawPref.trim() === '') continue;
      const pref = rawPref.trim();

      if (pref === s.enrollmentNo) {
        issues.push({
          rowNumber,
          enrollmentNo: s.enrollmentNo,
          field: fieldName,
          errorType: 'SELF_SELECTION',
          message: `Student '${s.enrollmentNo}' listed themselves in ${fieldName}`,
        });
        continue;
      }

      if (seenInRow.has(pref)) {
        issues.push({
          rowNumber,
          enrollmentNo: s.enrollmentNo,
          field: fieldName,
          errorType: 'DUPLICATE_PREFERENCE_IN_ROW',
          message: `Student '${s.enrollmentNo}' listed '${pref}' multiple times in the same row (${fieldName})`,
        });
        continue;
      }
      seenInRow.add(pref);

      const target = byEnrollment.get(pref);
      if (!target) {
        issues.push({
          rowNumber,
          enrollmentNo: s.enrollmentNo,
          field: fieldName,
          errorType: 'UNKNOWN_ENROLLMENT_NO',
          message: `Student '${s.enrollmentNo}' listed unknown enrollment_no '${pref}' in ${fieldName}`,
        });
        continue;
      }

      if (target.block !== s.block) {
        issues.push({
          rowNumber,
          enrollmentNo: s.enrollmentNo,
          field: fieldName,
          errorType: 'CROSS_BLOCK_PREFERENCE',
          message: `Student '${s.enrollmentNo}' (${s.block}) listed cross-block student '${pref}' (${target.block}) in ${fieldName}`,
        });
        continue;
      }

      cleanPrefs[pIdx] = pref;
    }

    const compacted = cleanPrefs.filter((p): p is string => p !== null);
    const sanitized: StudentRecord = {
      ...s,
      pref1: compacted[0] ?? null,
      pref2: compacted[1] ?? null,
      pref3: compacted[2] ?? null,
      pref4: compacted[3] ?? null,
    };
    sanitizedStudents.push(sanitized);
    validPrefsMap.set(s.enrollmentNo, new Set(compacted));
  }

  let oneSidedCount = 0;
  for (const s of sanitizedStudents) {
    const myPrefs = nonBlankListedPreferences(s);
    for (const targetId of myPrefs) {
      const targetPrefs = validPrefsMap.get(targetId);
      if (!targetPrefs || !targetPrefs.has(s.enrollmentNo)) {
        oneSidedCount++;
      }
    }
  }

  return {
    sanitizedStudents,
    issues,
    totalRows: totalDataRows,
    errorCount: issues.length,
    oneSidedCount,
    isValid: issues.length === 0,
  };
}

export function parseRoomsCsv(csvContent: string): RoomRecord[] {
  if (!csvContent || csvContent.trim() === '') return [];
  const rawLines = csvContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const rooms: RoomRecord[] = [];
  const startIdx =
    rawLines.length > 0 && rawLines[0].trim().toLowerCase().startsWith('room_id') ? 1 : 0;

  for (let i = startIdx; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;
    const cols = splitCsvLine(line);
    const roomId = getCol(cols, 0);
    const block = getCol(cols, 1);
    const floor = parseIntOrDefault(getCol(cols, 2), 1);
    const capacity = parseIntOrDefault(getCol(cols, 3), 2);
    const accessible = parseBoolOrDefault(getCol(cols, 4), false);
    if (roomId && block) {
      rooms.push({ roomId, block, floor, capacity, accessible });
    }
  }
  return rooms;
}

/**
 * Deterministic 32-bit hash & seeded PRNG (Mulberry32) matching Java's Objects.hash(masterSeed, enrollmentNo)
 * semantics for reproducible seeded shuffling.
 */
function hashSeedAndId(masterSeed: number, id: string): number {
  let h = (Math.imul(31, Number(masterSeed) | 0) + 961) | 0;
  for (let i = 0; i < id.length; i++) {
    h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  }
  return h >>> 0;
}

function createSeededRng(seed32: number): () => number {
  let a = seed32 >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Deterministic Seeded-Random Preference Padding (`PreferencePaddingService`)
 */
export function padBlockPreferences(
  blockStudents: StudentRecord[],
  masterSeed: number
): Record<string, PaddedStudentPreferences> {
  if (!blockStudents || blockStudents.length === 0) return {};

  const block = blockStudents[0].block;
  const sortedBlockStudents = [...blockStudents].sort((a, b) =>
    a.enrollmentNo.localeCompare(b.enrollmentNo)
  );
  const validBlockIds = new Set(sortedBlockStudents.map((s) => s.enrollmentNo));
  const isOddBlock = sortedBlockStudents.length % 2 !== 0;
  const soloSentinelId = isOddBlock ? `${SOLO_SENTINEL_PREFIX}${block}` : null;

  const result: Record<string, PaddedStudentPreferences> = {};

  for (const s of sortedBlockStudents) {
    // 1. Immutable copy of actually listed valid in-block preferences
    const rawListed = Array.from(
      new Set(
        nonBlankListedPreferences(s).filter(
          (prefId) => prefId !== s.enrollmentNo && validBlockIds.has(prefId)
        )
      )
    );

    // 2. Remaining students in B \ ({s} U rawListedPrefs), sorted lexicographically
    const remaining = sortedBlockStudents
      .map((peer) => peer.enrollmentNo)
      .filter((otherId) => otherId !== s.enrollmentNo && !rawListed.includes(otherId))
      .sort((a, b) => a.localeCompare(b));

    const rng = createSeededRng(hashSeedAndId(masterSeed, s.enrollmentNo));
    const shuffledRemaining = deterministicShuffle(remaining, rng);

    // 3. Append shuffled remaining after rawListedPrefs
    const completePadded = [...rawListed, ...shuffledRemaining];

    // 4. If odd block size, rank virtual solo sentinel last
    if (isOddBlock && soloSentinelId) {
      completePadded.push(soloSentinelId);
    }

    result[s.enrollmentNo] = {
      enrollmentNo: s.enrollmentNo,
      block,
      rawListedPrefs: rawListed,
      completePaddedPrefs: completePadded,
      hasOddBlockSoloSentinel: isOddBlock,
      soloSentinelId,
    };
  }

  if (isOddBlock && soloSentinelId) {
    const sentinelPeers = sortedBlockStudents
      .map((s) => s.enrollmentNo)
      .sort((a, b) => a.localeCompare(b));
    const sentinelRng = createSeededRng(hashSeedAndId(masterSeed, soloSentinelId));
    result[soloSentinelId] = {
      enrollmentNo: soloSentinelId,
      block,
      rawListedPrefs: [],
      completePaddedPrefs: deterministicShuffle(sentinelPeers, sentinelRng),
      hasOddBlockSoloSentinel: true,
      soloSentinelId,
    };
  }

  return result;
}

export function padCohortByBlock(
  allStudents: StudentRecord[],
  masterSeed: number
): Record<string, Record<string, PaddedStudentPreferences>> {
  const byBlock = new Map<string, StudentRecord[]>();
  for (const s of allStudents) {
    const list = byBlock.get(s.block) ?? [];
    list.push(s);
    byBlock.set(s.block, list);
  }
  const out: Record<string, Record<string, PaddedStudentPreferences>> = {};
  for (const [block, students] of byBlock.entries()) {
    out[block] = padBlockPreferences(students, masterSeed);
  }
  return out;
}

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan',
  'Krishna', 'Ishaan', 'Shaurya', 'Atharv', 'Advik', 'Pranav', 'Advaith', 'Aaryan',
  'Dhruv', 'Kabir', 'Ritvik', 'Darsh', 'Kunal', 'Rohan', 'Nikhil', 'Siddharth',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Nair', 'Patel', 'Reddy', 'Iyer', 'Gupta', 'Mehta',
  'Joshi', 'Kulkarni', 'Chatterjee', 'Banerjee', 'Rao', 'Mishra', 'Deshmukh', 'Kapoor',
];

const FATHER_FIRST_NAMES = [
  'Rajesh', 'Suresh', 'Mohan', 'Ramesh', 'Mahesh', 'Dinesh', 'Prakash', 'Anil',
  'Sunil', 'Sanjay', 'Vijay', 'Manoj', 'Ashok', 'Vinod', 'Naresh', 'Harish',
];

export interface GeneratedCohort {
  students: StudentRecord[];
  rooms: RoomRecord[];
  studentsCsv: string;
  roomsCsv: string;
}

export function generateSyntheticCohort(
  seed: number,
  numStudents: number,
  blocks: string[] = ['Block-A', 'Block-B']
): GeneratedCohort {
  const activeBlocks = blocks.length > 0 ? blocks : ['Block-A', 'Block-B'];
  const rng = createSeededRng(seed);
  const allStudents: StudentRecord[] = [];
  const allRooms: RoomRecord[] = [];

  const basePerBlock = Math.floor(numStudents / activeBlocks.length);
  const remainder = numStudents % activeBlocks.length;
  let globalCounter = 1;

  for (let bIdx = 0; bIdx < activeBlocks.length; bIdx++) {
    const block = activeBlocks[bIdx];
    const countInBlock = basePerBlock + (bIdx < remainder ? 1 : 0);
    const blockIds: string[] = [];
    for (let i = 0; i < countInBlock; i++) {
      blockIds.push(`EN${String(globalCounter++).padStart(3, '0')}`);
    }

    const numDoubleRooms = Math.floor((countInBlock + 1) / 2) + 1;
    const blockRooms: RoomRecord[] = [];
    for (let r = 1; r <= numDoubleRooms; r++) {
      const floor = Math.floor((r - 1) / 4) + 1;
      const shortBlock = block.replace('Block-', '');
      const roomId = `${shortBlock}-${floor}${String(r).padStart(2, '0')}`;
      const accessible = floor === 1 && r <= Math.max(1, Math.floor(numDoubleRooms / 5));
      const room: RoomRecord = { roomId, block, floor, capacity: 2, accessible };
      blockRooms.push(room);
      allRooms.push(room);
    }

    const popularIds = blockIds.slice(0, Math.min(2, blockIds.length));

    for (let i = 0; i < countInBlock; i++) {
      const myId = blockIds[i];
      const firstName = FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)];
      const lastName = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)];
      const fatherFirst = FATHER_FIRST_NAMES[Math.floor(rng() * FATHER_FIRST_NAMES.length)];

      const prefs: (string | null)[] = [];

      // Mutual pair tendency between adjacent even-odd indices
      if (i >= 2 && i % 2 === 0 && i + 1 < countInBlock && rng() < 0.7) {
        prefs.push(blockIds[i + 1]);
      } else if (i >= 2 && i % 2 === 1 && rng() < 0.7) {
        prefs.push(blockIds[i - 1]);
      }

      // One-sided picks toward popular students
      for (const popId of popularIds) {
        if (popId !== myId && !prefs.includes(popId) && prefs.length < 4 && rng() < 0.55) {
          prefs.push(popId);
        }
      }

      // Additional random in-block preferences (0..4 total)
      const targetPrefCount = Math.floor(rng() * 5);
      let attempts = 0;
      while (prefs.length < targetPrefCount && attempts < 20 && blockIds.length > 1) {
        attempts++;
        const candidate = blockIds[Math.floor(rng() * blockIds.length)];
        if (candidate !== myId && !prefs.includes(candidate)) {
          prefs.push(candidate);
        }
      }

      while (prefs.length < 4) {
        prefs.push(null);
      }

      const isReturning = rng() < 0.25;
      const currentRoomId =
        isReturning && blockRooms.length > 0
          ? blockRooms[Math.floor(rng() * blockRooms.length)].roomId
          : null;
      const needsAccessible = (i === 0 && bIdx === 0) || rng() < 0.08;
      const priorityRank = allStudents.length + 1;
      const preferredFloor = 1 + Math.floor(rng() * 3);

      allStudents.push({
        enrollmentNo: myId,
        name: `${firstName} ${lastName}`,
        fatherName: `${fatherFirst} ${lastName}`,
        block,
        pref1: prefs[0],
        pref2: prefs[1],
        pref3: prefs[2],
        pref4: prefs[3],
        isReturning,
        currentRoomId,
        needsAccessible,
        priorityRank,
        preferredFloor,
      });
    }
  }

  const studentsCsv = [
    'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
    ...allStudents.map(
      (s) =>
        `${s.enrollmentNo},${s.name},${s.fatherName},${s.block},${s.pref1 ?? ''},${s.pref2 ?? ''},${s.pref3 ?? ''},${s.pref4 ?? ''}`
    ),
  ].join('\n');

  const roomsCsv = [
    'room_id,block,floor,capacity,accessible',
    ...allRooms.map((r) => `${r.roomId},${r.block},${r.floor},${r.capacity},${r.accessible}`),
  ].join('\n');

  return { students: allStudents, rooms: allRooms, studentsCsv, roomsCsv };
}

export const FEW_SHOT_VALIDATION_EXEMPLAR_CSV = [
  'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
  'EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN001,,',
  'EN002,Vivaan Verma,Suresh Verma,Block-A,EN999,,,',
  'EN003,Aditya Nair,Mohan Nair,Block-A,EN001,,,',
].join('\n');

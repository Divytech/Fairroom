import {
  StudentRecord,
  RoomRecord,
  generateSyntheticCohort,
} from './sprint1-engine';
import {
  AllocationRunResponse,
  runFullPipelineAndBenchmarks,
} from './sprint5-engine';

const DEFAULT_COHORT = generateSyntheticCohort(20261105, 16, ['Block-A', 'Block-B']);

interface FairRoomServerState {
  activeStudents: StudentRecord[];
  activeRooms: RoomRecord[];
  activeSeed: number;
  runCounter: number;
  runsById: Record<string, AllocationRunResponse>;
}

const globalForFairRoom = globalThis as unknown as {
  fairRoomState?: FairRoomServerState;
};

export function getFairRoomState(): FairRoomServerState {
  if (!globalForFairRoom.fairRoomState) {
    const initialRun = runFullPipelineAndBenchmarks(
      '1',
      DEFAULT_COHORT.students,
      DEFAULT_COHORT.rooms,
      20261105,
      'TOP_TRADING_CYCLES'
    );
    globalForFairRoom.fairRoomState = {
      activeStudents: DEFAULT_COHORT.students,
      activeRooms: DEFAULT_COHORT.rooms,
      activeSeed: 20261105,
      runCounter: 2,
      runsById: { '1': initialRun },
    };
  }
  return globalForFairRoom.fairRoomState;
}

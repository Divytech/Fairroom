import { NextRequest, NextResponse } from 'next/server';
import { validateStudentsCsv, parseRoomsCsv } from '@/lib/fairroom/sprint1-engine';
import { runFullPipelineAndBenchmarks } from '@/lib/fairroom/sprint5-engine';
import { getFairRoomState } from '@/lib/fairroom/server-state';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const state = getFairRoomState();

    const seed = body.seed !== undefined ? Number(body.seed) : state.activeSeed;
    const phase2Mechanism =
      body.phase2Mechanism === 'SERIAL_DICTATORSHIP'
        ? 'SERIAL_DICTATORSHIP'
        : 'TOP_TRADING_CYCLES';

    if (typeof body.studentsCsv === 'string' && body.studentsCsv.trim() !== '') {
      const rep = validateStudentsCsv(body.studentsCsv);
      state.activeStudents = rep.sanitizedStudents;
    }
    if (typeof body.roomsCsv === 'string' && body.roomsCsv.trim() !== '') {
      state.activeRooms = parseRoomsCsv(body.roomsCsv);
    }

    const runId = String(state.runCounter++);
    const response = runFullPipelineAndBenchmarks(
      runId,
      state.activeStudents,
      state.activeRooms,
      seed,
      phase2Mechanism
    );

    state.runsById[runId] = response;
    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Allocation run failed' },
      { status: 400 }
    );
  }
}

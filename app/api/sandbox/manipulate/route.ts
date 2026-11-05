import { NextRequest, NextResponse } from 'next/server';
import { runManipulationExperiment } from '@/lib/fairroom/sprint5-engine';
import { getFairRoomState } from '@/lib/fairroom/server-state';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const state = getFairRoomState();
    const runId = String(body.runId ?? '1');
    const baselineRun = state.runsById[runId] ?? Object.values(state.runsById)[0];

    const result = runManipulationExperiment(baselineRun, {
      runId,
      enrollmentNo: String(body.enrollmentNo ?? 'EN001'),
      manipulatedRoommatePrefs: Array.isArray(body.manipulatedRoommatePrefs)
        ? body.manipulatedRoommatePrefs.map(String)
        : [],
      manipulatedRoomPrefs: Array.isArray(body.manipulatedRoomPrefs)
        ? body.manipulatedRoomPrefs.map(String)
        : [],
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Manipulation experiment failed' },
      { status: 400 }
    );
  }
}

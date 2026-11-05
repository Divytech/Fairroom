import { NextRequest, NextResponse } from 'next/server';
import { getFairRoomState } from '@/lib/fairroom/server-state';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ runId: string; enrollmentNo: string }> }
) {
  const { runId, enrollmentNo } = await context.params;
  const state = getFairRoomState();
  const run = state.runsById[runId] ?? Object.values(state.runsById)[0];

  if (!run) {
    return NextResponse.json({ error: `Run ${runId} not found` }, { status: 404 });
  }

  const trace = run.decisionTraces[enrollmentNo];
  if (!trace) {
    return NextResponse.json(
      { error: `Student ${enrollmentNo} not found in run ${runId}` },
      { status: 404 }
    );
  }

  return NextResponse.json(trace);
}

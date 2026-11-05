import { NextRequest, NextResponse } from 'next/server';
import { generateSyntheticCohort } from '@/lib/fairroom/sprint1-engine';
import { getFairRoomState } from '@/lib/fairroom/server-state';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const seed = Number(body.seed ?? 20261105);
    const numStudents = Number(body.numStudents ?? 20);
    const blocks = Array.isArray(body.blocks) && body.blocks.length > 0
      ? body.blocks.map(String)
      : ['Block-A', 'Block-B'];

    const cohort = generateSyntheticCohort(seed, numStudents, blocks);
    const state = getFairRoomState();
    state.activeStudents = cohort.students;
    state.activeRooms = cohort.rooms;
    state.activeSeed = seed;

    return NextResponse.json(cohort);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate synthetic cohort' },
      { status: 400 }
    );
  }
}

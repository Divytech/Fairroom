import { NextRequest, NextResponse } from 'next/server';
import { validateStudentsCsv, parseRoomsCsv } from '@/lib/fairroom/sprint1-engine';
import { getFairRoomState } from '@/lib/fairroom/server-state';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const studentsCsv = String(body.studentsCsv ?? '');
    const roomsCsv = String(body.roomsCsv ?? '');
    const report = validateStudentsCsv(studentsCsv);
    const rooms = parseRoomsCsv(roomsCsv);
    const state = getFairRoomState();
    state.activeStudents = report.sanitizedStudents;
    state.activeRooms = rooms;
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid request payload' },
      { status: 400 }
    );
  }
}

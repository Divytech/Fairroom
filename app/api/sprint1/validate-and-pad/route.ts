import { NextRequest, NextResponse } from 'next/server';
import {
  validateStudentsCsv,
  parseRoomsCsv,
  padCohortByBlock,
} from '@/lib/fairroom/sprint1-engine';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const studentsCsv = typeof body.studentsCsv === 'string' ? body.studentsCsv : '';
  const roomsCsv = typeof body.roomsCsv === 'string' ? body.roomsCsv : '';
  const masterSeed = typeof body.masterSeed === 'number' ? body.masterSeed : 20261105;

  const validationReport = validateStudentsCsv(studentsCsv);
  const rooms = parseRoomsCsv(roomsCsv);
  const paddedByBlock = padCohortByBlock(validationReport.sanitizedStudents, masterSeed);

  return NextResponse.json({
    validationReport,
    rooms,
    paddedByBlock,
  });
}

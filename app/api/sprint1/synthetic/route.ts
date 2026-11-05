import { NextRequest, NextResponse } from 'next/server';
import { generateSyntheticCohort } from '@/lib/fairroom/sprint1-engine';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const seed = typeof body.seed === 'number' ? body.seed : 20261105;
  const numStudents = typeof body.numStudents === 'number' ? body.numStudents : 20;
  const blocks = Array.isArray(body.blocks) ? body.blocks : ['Block-A', 'Block-B'];

  const cohort = generateSyntheticCohort(seed, numStudents, blocks);
  return NextResponse.json(cohort);
}

import { NextRequest, NextResponse } from 'next/server';

import { getAccessibleLeagueTop } from '@/lib/fpl-league-access';
import { getBootstrapData } from '@/lib/fpl-live';
import type { LeagueTopResponse } from '@/types/fantasy';

export const dynamic = 'force-dynamic';

/** Top 50 of a FPL classic league. ?via=<our member entry> is required. */
export async function GET(
  request: NextRequest,
  { params }: { params: { leagueId: string } },
) {
  const access = await getAccessibleLeagueTop(
    params.leagueId,
    request.nextUrl.searchParams.get('via'),
  );
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { currentEvent } = await getBootstrapData();
  const body: LeagueTopResponse = {
    league: access.league,
    via: Number(request.nextUrl.searchParams.get('via')),
    currentGW: currentEvent,
    results: access.standings.slice(0, 50).map((row: any) => ({
      entry: Number(row.entry),
      entryName: String(row.entry_name ?? ''),
      playerName: String(row.player_name ?? ''),
      rank: Number(row.rank),
      lastRank: Number(row.last_rank),
      total: Number(row.total),
      eventTotal: Number(row.event_total),
    })),
  };

  return NextResponse.json(body, {
    headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' },
  });
}

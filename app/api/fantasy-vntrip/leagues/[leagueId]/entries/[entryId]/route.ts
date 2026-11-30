import { NextRequest, NextResponse } from 'next/server';

import { getAccessibleLeagueTop } from '@/lib/fpl-league-access';
import { getEntryInfo, getGameweekSquad, squadCacheHeaders } from '@/lib/fpl-squad-service';

export const dynamic = 'force-dynamic';

/**
 * Squad of a manager in the top 50 of a league, for ?gw= (default current GW).
 * ?via=<our member entry> is required.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { leagueId: string; entryId: string } },
) {
  const access = await getAccessibleLeagueTop(
    params.leagueId,
    request.nextUrl.searchParams.get('via'),
  );
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const entryId = Number(params.entryId);
  const standingsRow = access.standings
    .slice(0, 50)
    .find((row: any) => Number(row.entry) === entryId);
  if (!standingsRow) {
    return NextResponse.json({ error: 'Manager không nằm trong top 50 của league.' }, { status: 404 });
  }

  const entryInfo = await getEntryInfo(entryId);
  const result = await getGameweekSquad(
    standingsRow,
    entryInfo,
    request.nextUrl.searchParams.get('gw'),
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result.body, { headers: squadCacheHeaders(result.body) });
}

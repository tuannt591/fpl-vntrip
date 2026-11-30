import { NextRequest, NextResponse } from 'next/server';

import { TEAMS_CONFIG } from '@/lib/fpl-config';
import { getEntryInfo, getGameweekSquad, squadCacheHeaders } from '@/lib/fpl-squad-service';

export const dynamic = 'force-dynamic';

// Only managers of this app's league (avoids an open FPL proxy).
const ALLOWED_ENTRIES = new Set(Object.values(TEAMS_CONFIG).flat());

/** Squad of one of our league members for ?gw= (default current GW). */
export async function GET(
  request: NextRequest,
  { params }: { params: { entry: string } },
) {
  const entryId = Number(params.entry);
  if (!Number.isSafeInteger(entryId) || !ALLOWED_ENTRIES.has(entryId)) {
    return NextResponse.json({ error: 'Manager không thuộc league.' }, { status: 404 });
  }

  const entryInfo = await getEntryInfo(entryId);
  if (!entryInfo) {
    return NextResponse.json(
      { error: 'Không tải được dữ liệu manager từ FPL. Vui lòng thử lại.' },
      { status: 502 },
    );
  }

  const row = {
    entry: entryId,
    player_name: `${entryInfo.player_first_name ?? ''} ${entryInfo.player_last_name ?? ''}`.trim(),
    entry_name: String(entryInfo.name ?? ''),
    rank: 0, // rank badge is hidden in the squad view
    total: Number(entryInfo.summary_overall_points ?? 0),
    event_total: Number(entryInfo.summary_event_points ?? 0),
  };

  const result = await getGameweekSquad(row, entryInfo, request.nextUrl.searchParams.get('gw'));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result.body, { headers: squadCacheHeaders(result.body) });
}

import { NextRequest, NextResponse } from 'next/server';

import { getEntryInfo } from '@/lib/fpl-squad-service';
import { TEAMS_CONFIG } from '@/lib/fpl-config';
import { groupManagerLeagues } from '@/lib/fpl-leagues';

export const dynamic = 'force-dynamic';

// Only managers of this app's league can be looked up (avoids an open FPL proxy).
const ALLOWED_ENTRIES = new Set(Object.values(TEAMS_CONFIG).flat());

export async function GET(
  _request: NextRequest,
  { params }: { params: { entry: string } },
) {
  const entryId = Number(params.entry);
  if (!Number.isSafeInteger(entryId) || !ALLOWED_ENTRIES.has(entryId)) {
    return NextResponse.json({ error: 'Manager không thuộc league.' }, { status: 404 });
  }

  const entryData = await getEntryInfo(entryId);
  if (!entryData) {
    return NextResponse.json(
      { error: 'Không tải được thứ hạng từ FPL. Vui lòng thử lại.' },
      { status: 502 },
    );
  }

  return NextResponse.json(groupManagerLeagues(entryData), {
    headers: {
      // League ranks change at most a few times per GW.
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}

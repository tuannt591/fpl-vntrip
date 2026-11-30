import { NextResponse } from 'next/server';

import { TEAMS_CONFIG } from '@/lib/fpl-config';
import { findFeaturedLeagues } from '@/lib/fpl-leagues';
import { getEntryInfo } from '@/lib/fpl-squad-service';
import type { FeaturedLeaguesResponse } from '@/types/fantasy';

export const dynamic = 'force-dynamic';

/**
 * Overall + Vietnam leagues for the "Top FPL" tab. Uses the first league
 * member who plays in both (usually the first one), so the top-50 endpoint
 * can use them as `via`.
 */
export async function GET() {
  const members = Object.values(TEAMS_CONFIG).flat();

  for (const entryId of members) {
    const entryInfo = await getEntryInfo(entryId);
    const leagues = findFeaturedLeagues(entryInfo);
    if (leagues.length === 2) {
      const body: FeaturedLeaguesResponse = { via: entryId, leagues };
      return NextResponse.json(body, {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    }
  }

  return NextResponse.json(
    { error: 'Không tải được league Overall / Vietnam từ FPL. Vui lòng thử lại.' },
    { status: 502 },
  );
}

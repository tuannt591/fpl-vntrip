import 'server-only';

import { fetchFplJson } from '@/lib/fpl-api';
import { TEAMS_CONFIG } from '@/lib/fpl-config';

const MEMBER_ENTRIES = new Set(Object.values(TEAMS_CONFIG).flat());

export type LeagueAccess =
  | { ok: true; league: { id: number; name: string }; standings: any[] }
  | { ok: false; status: number; error: string };

/**
 * A league detail is only served when `via` is one of our league members and
 * that member plays in the league. This keeps the API from becoming an open
 * FPL proxy while allowing every league shown in "Thứ hạng FPL".
 * Returns the league's first standings page (top 50) - the app only shows top 50.
 */
export async function getAccessibleLeagueTop(
  leagueIdParam: string,
  viaParam: string | null,
): Promise<LeagueAccess> {
  const leagueId = Number(leagueIdParam);
  const via = Number(viaParam);
  if (!Number.isSafeInteger(leagueId) || leagueId <= 0) {
    return { ok: false, status: 400, error: 'League không hợp lệ.' };
  }
  if (!Number.isSafeInteger(via) || !MEMBER_ENTRIES.has(via)) {
    return { ok: false, status: 404, error: 'Manager không thuộc league.' };
  }

  // Same URL/revalidate as the "Thứ hạng FPL" endpoint -> served from cache.
  const entryData = await fetchFplJson(`/entry/${via}/`, 300, `entry/${via}`);
  if (!entryData) {
    return { ok: false, status: 502, error: 'Không tải được dữ liệu từ FPL. Vui lòng thử lại.' };
  }
  const joined = (entryData?.leagues?.classic ?? []).some(
    (league: any) => Number(league?.id) === leagueId,
  );
  if (!joined) {
    return { ok: false, status: 404, error: 'Manager không tham gia league này.' };
  }

  const standingsData = await fetchFplJson(
    `/leagues-classic/${leagueId}/standings/?page_standings=1`,
    60,
    `leagues-classic/${leagueId} page=1`,
  );
  if (!standingsData?.standings?.results) {
    return { ok: false, status: 502, error: 'Không tải được bảng xếp hạng từ FPL. Vui lòng thử lại.' };
  }

  return {
    ok: true,
    league: { id: leagueId, name: String(standingsData?.league?.name ?? '') },
    standings: standingsData.standings.results,
  };
}

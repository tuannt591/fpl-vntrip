import 'server-only';

import { fetchFplJson } from '@/lib/fpl-api';
import {
  buildManagerSquad,
  createLiveContext,
  getBootstrapData,
  getElementLiveByEventId,
  getFixturesByEventId,
  type StandingsEntry,
} from '@/lib/fpl-live';
import type { GameweekSquadResponse } from '@/types/fantasy';

export type SquadServiceResult =
  | { ok: true; body: GameweekSquadResponse }
  | { ok: false; status: number; error: string };

/** /entry/{id}/ - same URL/revalidate everywhere so it is served from cache. */
export function getEntryInfo(entryId: number): Promise<any> {
  return fetchFplJson(`/entry/${entryId}/`, 300, `entry/${entryId}`);
}

/**
 * Build a manager's squad for `gwParam` (default: current GW) with the shared
 * scoring logic, plus the selectable GW range (started_event .. current GW).
 */
export async function getGameweekSquad(
  row: StandingsEntry,
  entryInfo: any,
  gwParam: string | null,
): Promise<SquadServiceResult> {
  const { currentEvent, elements, teams } = await getBootstrapData();
  const firstGW = Math.min(
    Math.max(Number(entryInfo?.started_event) || 1, 1),
    currentEvent,
  );
  const gameweek = gwParam === null || gwParam === '' ? currentEvent : Number(gwParam);

  if (!Number.isSafeInteger(gameweek) || gameweek < firstGW || gameweek > currentEvent) {
    return {
      ok: false,
      status: 400,
      error: `Chỉ xem được từ GW${firstGW} đến GW${currentEvent}.`,
    };
  }

  const [liveData, fixtureData] = await Promise.all([
    getElementLiveByEventId(gameweek),
    getFixturesByEventId(gameweek, teams),
  ]);
  if (!liveData || !fixtureData) {
    return { ok: false, status: 502, error: 'Không tải được dữ liệu từ FPL. Vui lòng thử lại.' };
  }

  const context = createLiveContext(gameweek, elements, teams, liveData, fixtureData);
  const result = await buildManagerSquad(row, context);
  if (result.kind === 'notFound') {
    return { ok: false, status: 404, error: `Manager chưa có đội hình ở GW${gameweek}.` };
  }
  if (result.kind === 'failed') {
    return { ok: false, status: 502, error: 'Không tải được đội hình từ FPL. Vui lòng thử lại.' };
  }

  return {
    ok: true,
    body: { entry: result.data, gameweek, currentGW: currentEvent, firstGW },
  };
}

/** Cache headers: past GWs are final, the current GW is live. */
export function squadCacheHeaders(body: GameweekSquadResponse) {
  return {
    'Cache-Control':
      body.gameweek < body.currentGW
        ? 'public, s-maxage=600, stale-while-revalidate=3600'
        : 'public, s-maxage=30, stale-while-revalidate=60',
  };
}

import {
  type ManagerGameweekScore,
  type ManagerGameweekStat,
  type ManagerGameweekStatsData,
  type ManagerWeeklyHistory,
} from '@/types/fantasy';
import { TEAMS_CONFIG, WIN_LOSS_START_GW, EXCLUDED_ENTRIES, CACHE_DURATION } from '@/lib/fpl-config';
import { fetchFplJson } from '@/lib/fpl-api';
import {
  buildManagerSquad,
  createLiveContext,
  getBootstrapData,
  getElementLiveByEventId,
  getFixturesByEventId,
  getLeagueData,
} from '@/lib/fpl-live';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function getEntryHistory(entryId: number): Promise<any> {
  return fetchFplJson(`/entry/${entryId}/history/`, 60, `entry/${entryId}/history`);
}

// Team win/loss only counts gameweeks whose scores are final (completedGameweek),
// using net points (after transfer hits) - same as the official FPL GW score.
async function getWeeklyTeamResults(
  completedGameweek: number,
  loadEntryHistory: typeof getEntryHistory,
): Promise<any> {
  try {
    const allEntryIds = Object.values(TEAMS_CONFIG).flat();
    const histories = await Promise.all(allEntryIds.map(loadEntryHistory));

    const historyMap: Record<number, any[]> = {};
    allEntryIds.forEach((entryId, index) => {
      const history = histories[index];
      if (history?.current) {
        historyMap[entryId] = history.current;
      }
    });

    // A failed history request must not be counted as 0 points (it would
    // silently flip win/loss results). Return null so the UI shows no record.
    const failedEntries = allEntryIds.filter(id => !historyMap[id]);
    if (failedEntries.length > 0) {
      console.error(`[API] Missing history for entries ${failedEntries.join(',')} — skipping team results`);
      return null;
    }

    const weeklyResults: any[] = [];
    const firstGameweek = Math.max(1, WIN_LOSS_START_GW);
    for (let gw = firstGameweek; gw <= completedGameweek; gw++) {
      const teamResults = [];
      for (const [teamName, entryIds] of Object.entries(TEAMS_CONFIG)) {
        let teamTotal = 0;
        const members = [];
        for (const entryId of entryIds) {
          const gwData = historyMap[entryId]?.find((h: any) => h.event === gw);
          const points = gwData
            ? Number(gwData.points ?? 0) - Number(gwData.event_transfers_cost ?? 0)
            : 0;
          teamTotal += points;
          members.push({ entryId, points });
        }
        teamResults.push({ name: teamName, points: teamTotal, members });
      }

      const maxPoints = Math.max(...teamResults.map(t => t.points));
      const minPoints = Math.min(...teamResults.map(t => t.points));

      const teamsWithResult = teamResults.map(team => {
        let result = 'mid';
        if (team.points === maxPoints && maxPoints !== minPoints) {
          result = 'win';
        } else if (team.points === minPoints && maxPoints !== minPoints) {
          result = 'loss';
        }
        return { ...team, result };
      });
      teamsWithResult.sort((a, b) => b.points - a.points);
      weeklyResults.push({ gw, teams: teamsWithResult });
    }

    const teamRecords: Record<string, any> = {};
    Object.keys(TEAMS_CONFIG).forEach(teamName => {
      teamRecords[teamName] = { wins: 0, losses: 0, mid: 0 };
    });

    weeklyResults.forEach(week => {
      if (week.gw < WIN_LOSS_START_GW) return;
      week.teams.forEach((team: any) => {
        if (team.result === 'win') teamRecords[team.name].wins++;
        else if (team.result === 'loss') teamRecords[team.name].losses++;
        else teamRecords[team.name].mid++;
      });
    });

    const filteredWeeklyResults = weeklyResults.filter(week => week.gw >= WIN_LOSS_START_GW);
    return { teamRecords, weeklyResults: filteredWeeklyResults, totalGW: completedGameweek, winLossStartGW: WIN_LOSS_START_GW };
  } catch (err) {
    console.error('Error calculating weekly team results:', err);
    return null;
  }
}

let cachedManagerGameweekStats: {
  cacheKey: string;
  data: ManagerGameweekStatsData;
  fetchedAt: number;
} | null = null;

type GameweekPoints = {
  points: number;
  transferCost: number;
  overallRank: number | null;
  /** FPL rank of this GW's points among all managers (history `rank`). */
  overallGameweekRank: number | null;
};

function getNetGameweekPoints(history: any): Map<number, GameweekPoints> {
  const pointsByGameweek = new Map<number, GameweekPoints>();

  for (const event of history?.current ?? []) {
    const gameweek = Number(event?.event);
    const points = Number(event?.points);
    const transferCost = Number(event?.event_transfers_cost ?? 0);
    if (
      Number.isSafeInteger(gameweek) &&
      gameweek > 0 &&
      Number.isFinite(points) &&
      Number.isFinite(transferCost)
    ) {
      const overallRank = Number(event?.overall_rank);
      const overallGameweekRank = Number(event?.rank);
      pointsByGameweek.set(gameweek, {
        points: points - transferCost,
        transferCost,
        overallRank: Number.isSafeInteger(overallRank) && overallRank > 0 ? overallRank : null,
        overallGameweekRank:
          Number.isSafeInteger(overallGameweekRank) && overallGameweekRank > 0
            ? overallGameweekRank
            : null,
      });
    }
  }

  return pointsByGameweek;
}

async function getManagerGameweekStats(
  leagueEntries: any[],
  completedGameweek: number,
  loadEntryHistory: typeof getEntryHistory,
): Promise<ManagerGameweekStatsData> {
  const entryIds = leagueEntries
    .map((entry) => Number(entry?.entry))
    .filter(
      (entryId, index, source): entryId is number =>
        Number.isSafeInteger(entryId) &&
        entryId > 0 &&
        !EXCLUDED_ENTRIES.includes(entryId) &&
        source.indexOf(entryId) === index,
    );
  const cacheKey = `${completedGameweek}:${entryIds.join(',')}`;
  const now = Date.now();

  if (
    cachedManagerGameweekStats?.cacheKey === cacheKey &&
    now - cachedManagerGameweekStats.fetchedAt < CACHE_DURATION
  ) {
    return cachedManagerGameweekStats.data;
  }

  const histories = await Promise.all(
    entryIds.map(async (entryId) => [entryId, await loadEntryHistory(entryId)] as const),
  );
  const scoresByEntry = new Map(
    histories.map(([entryId, history]) => [entryId, getNetGameweekPoints(history)]),
  );
  const scoresByManager = new Map<number, ManagerGameweekScore[]>();
  const weeklyHistoryByManager = new Map<number, ManagerWeeklyHistory[]>();
  const firstWeeksByManager = new Map<number, ManagerGameweekScore[]>();
  const lastWeeksByManager = new Map<number, ManagerGameweekScore[]>();
  const cumulativePointsByEntry = new Map<number, number>();

  entryIds.forEach((entryId) => {
    scoresByManager.set(entryId, []);
    weeklyHistoryByManager.set(entryId, []);
    firstWeeksByManager.set(entryId, []);
    lastWeeksByManager.set(entryId, []);
    cumulativePointsByEntry.set(entryId, 0);
  });

  for (let gameweek = 1; gameweek <= completedGameweek; gameweek += 1) {
    const weeklyScores = entryIds.flatMap((entryId) => {
      const score = scoresByEntry.get(entryId)?.get(gameweek);
      return score === undefined ? [] : [{ entryId, ...score }];
    });

    if (weeklyScores.length === 0) continue;

    const highestPoints = Math.max(...weeklyScores.map((item) => item.points));
    const lowestPoints = Math.min(...weeklyScores.map((item) => item.points));
    const topCount = weeklyScores.filter((item) => item.points === highestPoints).length;
    const bottomCount = weeklyScores.filter((item) => item.points === lowestPoints).length;

    // Rank of each manager's points within this GW only. Ties share a rank,
    // except the lowest score: it is always the last place (#N), exactly like
    // "Bét tuần" counts every manager tied on the lowest points.
    const gameweekRankByEntry = new Map<number, { rank: number; shared: boolean }>();
    const sortedWeek = [...weeklyScores].sort((first, second) => second.points - first.points);
    sortedWeek.forEach((item, index) => {
      const shared = weeklyScores.filter((other) => other.points === item.points).length > 1;
      const isLast = item.points === lowestPoints && highestPoints !== lowestPoints;
      const rank = isLast
        ? weeklyScores.length
        : sortedWeek.findIndex((other) => other.points === item.points) + 1;
      gameweekRankByEntry.set(item.entryId, { rank, shared });
    });

    weeklyScores.forEach(({ entryId, points }) => {
      cumulativePointsByEntry.set(
        entryId,
        (cumulativePointsByEntry.get(entryId) ?? 0) + points,
      );
    });

    const leagueRankByEntry = new Map<number, number>();
    let previousPoints: number | null = null;
    let currentRank = 0;
    [...entryIds]
      .sort((first, second) => {
        const pointDifference =
          (cumulativePointsByEntry.get(second) ?? 0) -
          (cumulativePointsByEntry.get(first) ?? 0);
        return pointDifference || first - second;
      })
      .forEach((entryId, index) => {
        const totalPoints = cumulativePointsByEntry.get(entryId) ?? 0;
        if (totalPoints !== previousPoints) currentRank = index + 1;
        leagueRankByEntry.set(entryId, currentRank);
        previousPoints = totalPoints;
      });

    weeklyScores.forEach(({ entryId, points, transferCost, overallRank, overallGameweekRank }) => {
      const score: ManagerGameweekScore = {
        gameweek,
        points,
        shared:
          (points === highestPoints && topCount > 1) ||
          (points === lowestPoints && bottomCount > 1),
      };
      scoresByManager.get(entryId)?.push(score);
      weeklyHistoryByManager.get(entryId)?.push({
        gameweek,
        points,
        transferCost,
        totalPoints: cumulativePointsByEntry.get(entryId) ?? points,
        leagueRank: leagueRankByEntry.get(entryId) ?? entryIds.length,
        overallRank,
        gameweekRank: gameweekRankByEntry.get(entryId)?.rank ?? weeklyScores.length,
        gameweekRankShared: gameweekRankByEntry.get(entryId)?.shared ?? false,
        overallGameweekRank,
      });

      // A full-league tie should not count as both Nhất tuần and Bét tuần.
      if (highestPoints === lowestPoints) return;

      if (points === highestPoints) {
        firstWeeksByManager.get(entryId)?.push(score);
      }
      if (points === lowestPoints) {
        lastWeeksByManager.get(entryId)?.push(score);
      }
    });
  }

  const managers: ManagerGameweekStat[] = entryIds.map((entryId) => {
    const scores = scoresByManager.get(entryId) ?? [];
    const highestScore = scores.length ? Math.max(...scores.map((score) => score.points)) : null;
    const lowestScore = scores.length ? Math.min(...scores.map((score) => score.points)) : null;

    // Overall rank: latest row of the FPL history (may be the live GW) vs the
    // row before it -> shows the movement like the FPL website.
    const rankedWeeks = Array.from(scoresByEntry.get(entryId)?.entries() ?? [])
      .filter(([, score]) => score.overallRank !== null)
      .sort(([first], [second]) => first - second);
    const latestRankWeek = rankedWeeks[rankedWeeks.length - 1];
    const previousRankWeek = rankedWeeks[rankedWeeks.length - 2];

    return {
      entry: entryId,
      overallRank: latestRankWeek?.[1].overallRank ?? null,
      previousOverallRank: previousRankWeek?.[1].overallRank ?? null,
      overallRankGameweek: latestRankWeek?.[0] ?? null,
      weeklyHistory: weeklyHistoryByManager.get(entryId) ?? [],
      firstWeeks: firstWeeksByManager.get(entryId) ?? [],
      lastWeeks: lastWeeksByManager.get(entryId) ?? [],
      highestScore,
      highestScoreWeeks:
        highestScore === null
          ? []
          : scores.filter((score) => score.points === highestScore),
      lowestScore,
      lowestScoreWeeks:
        lowestScore === null
          ? []
          : scores.filter((score) => score.points === lowestScore),
    };
  });

  const data = {
    fromGameweek: 1,
    toGameweek: completedGameweek,
    managers,
  };
  // Do not cache a result built from partially failed history requests.
  if (histories.every(([, history]) => history?.current)) {
    cachedManagerGameweekStats = { cacheKey, data, fetchedAt: now };
  }

  return data;
}


export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const leagueId = searchParams.get('leagueId') || '314';
  const phase = searchParams.get('phase') || '1';
  const gw = searchParams.get('gw') || '0';

  const historiesByEntry = new Map<number, ReturnType<typeof getEntryHistory>>();
  const loadEntryHistory: typeof getEntryHistory = (entryId) => {
    const existingRequest = historiesByEntry.get(entryId);
    if (existingRequest) return existingRequest;

    const historyRequest = getEntryHistory(entryId);
    historiesByEntry.set(entryId, historyRequest);
    return historyRequest;
  };

  try {
    const leagueRequest = getLeagueData(leagueId, phase);
    const { currentEvent, elements, teams, events } = await getBootstrapData();
    const eventID = gw && parseInt(gw) > 0 ? parseInt(gw) : currentEvent;

    console.log(`[API] Request: leagueId=${leagueId}, phase=${phase}, gw=${eventID}`);

    // Latest gameweek whose scores are locked by FPL (finished + data checked).
    const completedGameweek = (events ?? []).reduce(
      (latestCompleted: number, event: any) =>
        event?.finished === true &&
        event?.data_checked !== false &&
        Number.isSafeInteger(event?.id)
          ? Math.max(latestCompleted, event.id)
          : latestCompleted,
      0,
    );

    const teamWeeklyRequest = getWeeklyTeamResults(completedGameweek, loadEntryHistory);
    const [liveData, fixtureData, leagueData] = await Promise.all([
      getElementLiveByEventId(eventID),
      getFixturesByEventId(eventID, teams),
      leagueRequest,
    ]);

    // Null checks — FPL API có thể block IP Vercel hoặc rate-limit
    if (!liveData) {
      console.error('[API] liveData is null — FPL event/live API failed');
      return NextResponse.json(
        { error: 'FPL API unavailable: could not fetch live data. Possibly rate-limited.' },
        { status: 502 },
      );
    }
    if (!fixtureData) {
      console.error('[API] fixtureData is null — FPL fixtures API failed');
      return NextResponse.json(
        { error: 'FPL API unavailable: could not fetch fixture data. Possibly rate-limited.' },
        { status: 502 },
      );
    }
    if (!leagueData?.standings?.results) {
      console.error('[API] leagueData is null or missing standings — FPL league API failed');
      return NextResponse.json(
        { error: 'FPL API unavailable: could not fetch league data. Possibly rate-limited.' },
        { status: 502 },
      );
    }

    const leagueEntries = leagueData.standings.results.filter(
      (entry: any) => !EXCLUDED_ENTRIES.includes(entry.entry),
    );
    const managerStatsRequest = getManagerGameweekStats(
      leagueEntries,
      completedGameweek,
      loadEntryHistory,
    );

    const liveContext = createLiveContext(eventID, elements, teams, liveData, fixtureData);

    // When viewing a past GW, total / GW points / league rank must be the
    // values at that GW (from each manager's history), not today's standings.
    // Only for phase 1 (overall) - other phases have their own totals.
    const isPastGameweek = eventID < currentEvent && phase === '1';
    const warnings: string[] = [];
    const historySnapshotByEntry = new Map<
      number,
      { totalPoint: number; eventTotal: number; leagueRank: number }
    >();
    const snapshotRequest = isPastGameweek
      ? Promise.all(leagueEntries.map(async (entry: any) =>
          [entry.entry, await loadEntryHistory(entry.entry)] as const,
        ))
      : Promise.resolve([]);

    const missingEntries: { entry: number; manager: string; teamName: string }[] = [];
    const squadsRequest = Promise.all(
      leagueEntries.map(async (entry: any) => {
        const result = await buildManagerSquad(entry, liveContext);
        if (result.kind === 'notFound') return null;
        if (result.kind === 'failed') {
          console.warn(`[API] picksData is null for entry ${entry.entry} — skipping`);
          missingEntries.push({
            entry: entry.entry,
            manager: entry.player_name,
            teamName: entry.entry_name,
          });
          return null;
        }
        return result.data;
      }),
    );
    const [squads, histories, teamWeeklyData, managerGameweekStats] = await Promise.all([
      squadsRequest,
      snapshotRequest,
      teamWeeklyRequest,
      managerStatsRequest,
    ]);

    if (isPastGameweek) {
      const rows = histories.flatMap(([entryId, history]) => {
        const row = history?.current?.find((h: any) => h.event === eventID);
        return row
          ? [{ entryId, totalPoint: Number(row.total_points ?? 0), eventTotal: Number(row.points ?? 0) }]
          : [];
      });
      rows.sort((a, b) => b.totalPoint - a.totalPoint);
      let previousTotal: number | null = null;
      let currentRank = 0;
      rows.forEach((row, index) => {
        if (row.totalPoint !== previousTotal) currentRank = index + 1;
        previousTotal = row.totalPoint;
        historySnapshotByEntry.set(row.entryId, {
          totalPoint: row.totalPoint,
          eventTotal: row.eventTotal,
          leagueRank: currentRank,
        });
      });
      if (histories.some(([, history]) => !history?.current)) {
        warnings.push(
          `Không tải đủ lịch sử manager nên tổng điểm/hạng ở GW${eventID} có thể chưa chính xác.`,
        );
      }
    }

    // Filter out null entries (failed picks fetches)
    const entriesWithPicks = squads
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.gwPoint - a.gwPoint)
      .map((entry, index) => ({
        ...entry,
        ...historySnapshotByEntry.get(entry.entry),
        rank: index + 1,
      }));

    // Add current gameweek to the response
    const enhancedData = {
      entries: entriesWithPicks,
      leagueName: leagueData?.league.name || 'Unknown League',
      currentGW: currentEvent,
      teamWeeklyData,
      managerGameweekStats,
      // Managers whose picks could not be loaded (after retries): their points
      // are missing, so team totals are incomplete.
      missingEntries,
      warnings,
    };

    return NextResponse.json(enhancedData, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      },
    });
  } catch (error) {
    console.error('Error fetching leaderboard data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch leaderboard data' },
      {
        status: 500,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

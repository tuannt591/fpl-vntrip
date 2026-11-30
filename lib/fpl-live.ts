import 'server-only';

import { fetchFplJson } from '@/lib/fpl-api';
import { getFplBootstrapStatic } from '@/lib/fpl-bootstrap';
import { MANAGER_AVATARS, TEAMS_CONFIG } from '@/lib/fpl-config';
import { PlayerMatchStatus } from '@/types/fantasy';

/*
 * Shared FPL live data + scoring logic (moved from app/api/fantasy-vntrip/route.ts
 * so several API routes can build a manager's squad the same way).
 */

export async function getBootstrapData(): Promise<any> {
  try {
    const data = await getFplBootstrapStatic();
    const currentEvent = data.events.find((event: any) => event.is_current);
    return {
      currentEvent: currentEvent ? currentEvent.id : 1,
      elements: data.elements,
      teams: data.teams,
      events: data.events,
    };
  } catch (error) {
    console.error('[API] Error fetching bootstrap-static:', error);
  }

  return { currentEvent: 1, elements: [], teams: [], events: [] }; // fallback
}

export async function getElementLiveByEventId(eventId: number): Promise<any> {
  return fetchFplJson(`/event/${eventId}/live/`, 30, `event/${eventId}/live`);
}

export async function getLeagueData(leagueId: string, phase: string): Promise<any> {
  try {
    let page = 1;
    let hasNext = true;
    let firstPageData: any = null;
    const results: any[] = [];

    while (hasNext && page <= 20) {
      const pageData = await fetchFplJson(
        `/leagues-classic/${leagueId}/standings/?page_standings=${page}&phase=${phase}`,
        60,
        `leagues-classic/${leagueId} page=${page}`,
      );
      if (!pageData) {
        throw new Error(`Could not fetch league ${leagueId} page ${page}`);
      }
      if (!firstPageData) firstPageData = pageData;
      results.push(...(pageData?.standings?.results ?? []));
      hasNext = pageData?.standings?.has_next === true;
      page += 1;
    }

    if (!firstPageData) return null;
    return {
      ...firstPageData,
      standings: {
        ...firstPageData.standings,
        results,
        has_next: hasNext,
      },
    };
  } catch (error) {
    console.error(`[API] Error fetching league ${leagueId}:`, error);
  }
  return null;
}

export async function getFixturesByEventId(
  eventId: number,
  teams: any[],
): Promise<any> {
  const data = await fetchFplJson(`/fixtures/?event=${eventId}`, 30, `fixtures/?event=${eventId}`);
  return Array.isArray(data) ? calculateBonus(data, teams) : null;
}

export async function getPicksByEntryId(
  entryId: number,
  eventId: number,
): Promise<any> {
  return fetchFplJson(
    `/entry/${entryId}/event/${eventId}/picks/`,
    30,
    `entry/${entryId}/event/${eventId}/picks`,
    // 404 = manager has no team for this GW (e.g. joined later), not an error
    { notFound: true },
  );
}

export async function getTransferByEntryId(entryId: number): Promise<any> {
  return fetchFplJson(`/entry/${entryId}/transfers/`, 30, `entry/${entryId}/transfers`);
}

// Calculate real-time bonus points for players
export function calculateBonus(fixtures: any[], teams: any[]) {
  return fixtures.map(fixture => {
    const teamHome = teams.find(t => t.id === fixture.team_h);
    const teamAway = teams.find(t => t.id === fixture.team_a);

    const fixture_name = `${teamHome?.name || 'Unknown'} - ${teamAway?.name || 'Unknown'
      }`;

    const bpsStat = fixture.stats.find((s: any) => s.identifier === 'bps');
    if (!bpsStat) {
      return {
        fixtureId: fixture.id,
        fixture_name,
        team_h: fixture.team_h,
        team_a: fixture.team_a,
        started: fixture.started,
        finished_provisional: fixture.finished_provisional,
        minutes: fixture.minutes,
        bonus: {},
      };
    }

    // Group all BPS from home and away
    const allBps = [...bpsStat.a, ...bpsStat.h];

    // Sort descending by value
    allBps.sort((a, b) => b.value - a.value);

    const bonusMap: Record<number, number> = {};

    let currentRank = 1;
    let i = 0;

    while (i < allBps.length && currentRank <= 3) {
      const sameScoreGroup = allBps.filter(p => p.value === allBps[i].value);
      let bonus = 0;
      if (currentRank === 1) bonus = 3;
      else if (currentRank === 2) bonus = 2;
      else if (currentRank === 3) bonus = 1;

      sameScoreGroup.forEach(p => {
        bonusMap[p.element] = (bonusMap[p.element] || 0) + bonus;
      });

      i += sameScoreGroup.length;
      currentRank += sameScoreGroup.length;
    }

    return {
      fixtureId: fixture.id,
      fixture_name,
      team_h: fixture.team_h,
      team_a: fixture.team_a,
      started: fixture.started,
      finished_provisional: fixture.finished_provisional,
      minutes: fixture.minutes,
      bonus: bonusMap,
    };
  });
}

// Helper to determine team by entryId
export function getTeamByEntryId(entryId: number): string | undefined {
  for (const [teamName, ids] of Object.entries(TEAMS_CONFIG)) {
    if (ids.includes(entryId)) return teamName;
  }
  return undefined;
}

// Check if all matches for a player are finished
export function checkAllMatchesFinished(pick: any): boolean {
  // Preferred: derived from the team's fixtures this GW (blank GW -> true,
  // DGW -> only true when both matches are finished).
  if (typeof pick?.allFixturesFinished === 'boolean') {
    return pick.allFixturesFinished;
  }
  const explain = pick?.explain ?? [];
  if (explain.length === 0) return false;
  return explain.every((exp: any) => exp.finished_provisional === true);
}

// Calculate effective multiplier based on captain/vice-captain status
export function calculateEffectiveMultiplier(
  pick: any,
  captain: any,
  viceCaptain: any,
  captainDidNotPlay: boolean,
  isTripleCaptain: boolean,
): number {
  // If captain played or match is not finished -> keep original multiplier
  if (!captainDidNotPlay) {
    return pick.multiplier;
  }

  // Captain did not play (matches finished) -> captain multiplier = 0
  if (pick.is_captain) {
    return 0;
  }

  // Vice-captain gets multiplier instead of captain
  if (pick.is_vice_captain) {
    const viceMinutes = pick?.stats?.minutes ?? 0;
    if (viceMinutes > 0) {
      return isTripleCaptain ? 3 : 2;
    }
  }

  // Keep original multiplier for other players
  return pick.multiplier;
}

// Determine match status for a player in current Gameweek
export function getMatchStatus(fixture: any, exp: any): string {
  const minutesStat = exp.stats?.find((s: any) => s.identifier === 'minutes');
  const minutes = minutesStat ? minutesStat.value : 0;

  const fixtureMinutes = fixture?.minutes ?? 0;
  const finished = fixture?.finished_provisional ?? false;

  const started = fixture?.started === true || fixtureMinutes > 0;

  if (!fixture) return PlayerMatchStatus.UNKNOWN;

  if (finished) {
    // Match finished
    return minutes > 0 ? PlayerMatchStatus.PLAYED : PlayerMatchStatus.SUBSTITUTE;
  }
  if (started) {
    // Match in progress (incl. stoppage time when fixture minutes stay at 90)
    return minutes > 0 ? PlayerMatchStatus.PLAYING : PlayerMatchStatus.SUBSTITUTE;
  }
  // Match not started
  return PlayerMatchStatus.NOT_STARTED;
}

/**
 * Apply auto-sub logic
 * FPL Rules:
 * - GK only replaces GK (position 12)
 * - Outfield replaces outfield in order (position 13, 14, 15)
 * - Only replace when starter has 0 mins AND all matches finished
 * - Sub must have > 0 mins to be counted
 *
 * @param requireFinished - If true, only auto-sub when matches finish (for calculating points).
 *                          If false, show potential auto-sub (for UI display).
 */
export function applyAutoSub(
  picks: any[],
  liveData: any,
  requireFinished: boolean = false,
): any[] {
  // Create copy to avoid mutating original array
  const result = picks.map(p => ({
    ...p,
    isAutoSubIn: false,
    isAutoSubOut: false,
    autoSubPartnerElement: undefined,
  }));

  const starters = result.filter(p => p.position <= 11);
  const bench = result
    .filter(p => p.position > 11)
    .sort((a, b) => a.position - b.position);

  const getMinutes = (pick: any) => {
    const live = liveData.elements.find((el: any) => el.id === pick.element);
    return live?.stats?.minutes ?? 0;
  };

  const isGK = (pick: any) => pick.element_type === 1; // element_type 1 = GK

  // Find starters who did not play (0 mins AND all matches finished)
  // Only auto-sub when certain player will not play
  // Do not auto-sub if match is not started or ongoing
  const startersNotPlayed = starters.filter(pick => {
    const minutes = getMinutes(pick);
    const allFinished = checkAllMatchesFinished(pick);
    return minutes === 0 && allFinished;
  });

  // Process auto-sub for each non-playing starter
  let usedBenchPositions: number[] = [];

  // Track the current formation (count per element_type) of the effective XI
  // so a substitution never leaves fewer than 3 DEF / 2 MID / 1 FWD.
  const MIN_BY_TYPE: Record<number, number> = { 1: 1, 2: 3, 3: 2, 4: 1 };
  const formation: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  starters.forEach(p => {
    formation[p.element_type] = (formation[p.element_type] ?? 0) + 1;
  });
  const keepsValidFormation = (outType: number, inType: number) => {
    if (outType === inType) return true;
    const next = { ...formation };
    next[outType] -= 1;
    next[inType] = (next[inType] ?? 0) + 1;
    return Object.entries(MIN_BY_TYPE).every(
      ([type, min]) => (next[Number(type)] ?? 0) >= min,
    );
  };

  startersNotPlayed.forEach(starter => {
    const starterIsGK = isGK(starter);

    // Walk the bench in order and take the first eligible substitute.
    let sub: any = null;
    for (const candidate of bench) {
      // Skip if already used
      if (usedBenchPositions.includes(candidate.position)) continue;

      // GK only replaces GK, outfield only replaces outfield
      if (starterIsGK !== isGK(candidate)) continue;

      // Skip subs that would break the formation (e.g. 3 DEF -> 2 DEF)
      if (!keepsValidFormation(starter.element_type, candidate.element_type)) {
        continue;
      }

      if (getMinutes(candidate) > 0) {
        sub = candidate;
        break;
      }

      // 0 mins but match(es) not finished yet: this bench player still has
      // priority, so do not jump to a lower bench player for now.
      if (!checkAllMatchesFinished(candidate)) break;
    }

    if (sub) {
      usedBenchPositions.push(sub.position);
      formation[starter.element_type] -= 1;
      formation[sub.element_type] = (formation[sub.element_type] ?? 0) + 1;

      // Mark sub as subbed in
      const subIndex = result.findIndex(p => p.element === sub.element);
      const starterIndex = result.findIndex(p => p.element === starter.element);
      if (subIndex !== -1) {
        result[subIndex] = {
          ...result[subIndex],
          isAutoSubIn: true,
          autoSubPartnerElement: starter.element,
        };
      }
      if (starterIndex !== -1) {
        result[starterIndex] = {
          ...result[starterIndex],
          isAutoSubOut: true,
          autoSubPartnerElement: sub.element,
        };
      }
    }
  });

  return result;
}

// Count players who played (including auto-subs)
export function calculatePlayed(picks: any[], liveData: any, activeChip?: string) {
  let played = 0;

  const captain = picks.find((p: any) => p.is_captain);
  const viceCaptain = picks.find((p: any) => p.is_vice_captain);

  const isTripleCaptain = activeChip === '3xc';
  const isBenchBoost = activeChip === 'bboost';

  // Apply auto-sub to determine scoring players
  const picksWithAutoSub = applyAutoSub(picks, liveData);

  // Determine players who count towards points
  const playersToCheck = isBenchBoost
    ? picksWithAutoSub // Bench Boost: all 15 players
    : picksWithAutoSub.filter((p: any) => p.position <= 11 || p.isAutoSubIn); // Starters + auto-subs

  playersToCheck.forEach(pick => {
    const playerLive = liveData.elements.find(
      (el: any) => el.id === pick.element,
    );
    const minutes = playerLive?.stats?.minutes ?? 0;

    if (minutes > 0) {
      played += 1;

      // ✅ Captain multiplier (applies even in bboost)
      if (pick.is_captain) {
        played += isTripleCaptain ? 2 : 1; // double or triple
      }
    }
  });

  // ✅ If captain did not play AND all captain matches finished -> VC replaces
  if (captain) {
    const capLive = liveData.elements.find(
      (el: any) => el.id === captain.element,
    );
    const capMinutes = capLive?.stats?.minutes ?? 0;
    const captainPick = picks.find((p: any) => p.element === captain.element);
    const allCaptainMatchesFinished = checkAllMatchesFinished(captainPick);

    // Only when captain has 0 mins AND all captain matches finished
    if (capMinutes === 0 && allCaptainMatchesFinished && viceCaptain) {
      const viceLive = liveData.elements.find(
        (el: any) => el.id === viceCaptain.element,
      );
      const viceMinutes = viceLive?.stats?.minutes ?? 0;
      if (viceMinutes > 0) {
        // VC was already counted once in the loop above -> add the extra copies only
        played += isTripleCaptain ? 2 : 1;
      }
    }
  }

  // ✅ Total slots based on chips
  const total = (() => {
    if (isBenchBoost) return 16; // 15 players + doubled captain
    if (isTripleCaptain) return 13;
    return 12;
  })();

  return { played, total };
}

// Get player transfers in current Gameweek
export async function getTransfersThisGW(
  entryID: number,
  eventID: number,
  elements: any[],
  picksData: any,
) {
  const chipUsed = picksData.active_chip;
  const eventTransfers = picksData.entry_history?.event_transfers ?? 0;

  if (
    chipUsed === 'wildcard' ||
    chipUsed === 'freehit' ||
    eventTransfers === 0
  ) {
    return [];
  }

  const allTransfers = await getTransferByEntryId(entryID);

  const transfersThisGW = Array.isArray(allTransfers)
    ? allTransfers.filter((t: any) => t.event === eventID)
    : [];

  const transfersWithNames = transfersThisGW.map((t: any) => {
    const inPlayer = elements.find((el: any) => el.id === t.element_in);
    const outPlayer = elements.find((el: any) => el.id === t.element_out);
    return {
      element_in_name: inPlayer?.web_name,
      element_out_name: outPlayer?.web_name,
    };
  });

  return transfersWithNames;
}

// Calculate total bonus points for a player based on explain object
export function calculateBonusPoints(explain: any[]): number {
  return explain.reduce((totalBonus: number, exp: any) => {
    const bonusStat = exp.stats.find((s: any) => s.identifier === 'bonus');
    return totalBonus + (bonusStat?.points ?? 0);
  }, 0);
}

// Calculate total points for a player based on explain object
export function calculatePlayerPoints(explain: any[]): number {
  return explain.reduce((playerSum: number, exp: any) => {
    const fixturePoints = exp.stats.reduce(
      (statSum: number, s: any) => statSum + (s.points ?? 0),
      0,
    );
    return playerSum + fixturePoints;
  }, 0);
}

/**
 * Calculate total Gameweek points (including bonus, minus transfer hits).
 * If Bench Boost is active, include subs.
 * If not, include auto-subs.
 */
export function calculateGWPoints(
  picksWithBonus: any[],
  transferCost: number,
  liveData: any,
  activeChip?: string,
): number {
  const isBenchBoost = activeChip === 'bboost';
  const isTripleCaptain = activeChip === '3xc';

  // Find captain and vice-captain
  const captain = picksWithBonus.find((p: any) => p.is_captain);
  const viceCaptain = picksWithBonus.find((p: any) => p.is_vice_captain);

  // Check if captain played (only when all matches finished)
  const captainMinutes = captain?.stats?.minutes ?? 0;
  const allCaptainMatchesFinished = checkAllMatchesFinished(captain);
  const captainDidNotPlay = captainMinutes === 0 && allCaptainMatchesFinished;

  // Apply auto-sub (requireFinished = true to only score when matches finished)
  const picksWithAutoSub = applyAutoSub(picksWithBonus, liveData, true);

  // Determine players who count towards points
  const validPicks = isBenchBoost
    ? picksWithAutoSub
    : picksWithAutoSub.filter(
      (pick: any) => pick.position <= 11 || pick.isAutoSubIn,
    );

  // Calculate total player points
  let gwPoint = validPicks.reduce((sum: number, pick: any) => {
    const explain = pick?.explain ?? [];
    const playerPoints = calculatePlayerPoints(explain);

    // Auto-sub players get 1x multiplier
    if (pick.isAutoSubIn) {
      return sum + playerPoints * 1;
    }

    // Calculate effective multiplier for starters
    const realMultiplier = calculateEffectiveMultiplier(
      pick,
      captain,
      viceCaptain,
      captainDidNotPlay,
      isTripleCaptain,
    );

    return sum + playerPoints * realMultiplier;
  }, 0);

  // Subtract transfer cost hits
  gwPoint -= transferCost;

  return gwPoint;
}


/** Lookup maps built once per request from the live / fixtures / bootstrap data. */
export type LiveContext = {
  eventID: number;
  elements: any[];
  liveData: any;
  fixtureData: any[];
  liveDataByElementId: Map<number, any>;
  elementsById: Map<number, any>;
  teamsById: Map<number, any>;
  fixturesById: Map<string, any>;
  fplBonusFixtures: Set<string>;
};

export function createLiveContext(
  eventID: number,
  elements: any[],
  teams: any[],
  liveData: any,
  fixtureData: any[],
): LiveContext {
  // Fixtures where FPL itself already put (projected or confirmed) bonus
  // into the live explain. Since 2026/27 FPL projects bonus live from the
  // 20th minute, so for these fixtures we must not add our own BPS bonus.
  const fplBonusFixtures = new Set<string>();
  liveData.elements.forEach((el: any) => {
    (el.explain ?? []).forEach((exp: any) => {
      if ((exp.stats ?? []).some((st: any) => st.identifier === 'bonus')) {
        fplBonusFixtures.add(String(exp.fixture));
      }
    });
  });

  return {
    eventID,
    elements,
    liveData,
    fixtureData,
    liveDataByElementId: new Map(liveData.elements.map((element: any) => [element.id, element])),
    elementsById: new Map(elements.map((element: any) => [element.id, element])),
    teamsById: new Map(teams.map((team: any) => [team.id, team])),
    fixturesById: new Map(fixtureData.map((fixture: any) => [String(fixture.fixtureId), fixture])),
    fplBonusFixtures,
  };
}

/** Minimal standings row needed to build a squad (classic league result item). */
export type StandingsEntry = {
  entry: number;
  player_name: string;
  entry_name: string;
  rank: number;
  total: number;
  event_total: number;
};

export type SquadResult =
  | { kind: 'ok'; data: any }
  | { kind: 'notFound' }
  | { kind: 'failed' };

/**
 * Build one manager's GW squad with live points, bonus, auto-subs, effective
 * multipliers, GW points and played count - the same data the main screen uses.
 */
export async function buildManagerSquad(
  entry: StandingsEntry,
  ctx: LiveContext,
): Promise<SquadResult> {
  const {
    eventID,
    elements,
    liveData,
    fixtureData,
    liveDataByElementId,
    elementsById,
    teamsById,
    fixturesById,
    fplBonusFixtures,
  } = ctx;

  const entryId = entry.entry;
  const picksData = await getPicksByEntryId(entryId, eventID);
  if (picksData?.notFound) return { kind: 'notFound' };
  if (!picksData) return { kind: 'failed' };
  const activeChip = picksData.active_chip;
  const transferCost = picksData.entry_history?.event_transfers_cost ?? 0;

  // Get transfer list for player
  const transfers = await getTransfersThisGW(
    entryId,
    eventID,
    elements,
    picksData,
  );

  const picksWithLive = picksData.picks.map((pick: any) => {
    let live: any = null;
    let elementName: string | undefined = undefined;
    let avatar: string | undefined = undefined;
    let clubName: string | undefined = undefined;
    let elementType: number | undefined = undefined;
    let player: any = null;

    if (liveData) {
      live = liveDataByElementId.get(pick.element) || null;
    }
    if (elements) {
      player = elementsById.get(pick.element) || null;
      elementName = player ? player.web_name : undefined;
      avatar = player ? `${player.code}.png` : undefined;
      elementType = player ? player.element_type : undefined;
      const team = player ? teamsById.get(player.team) : undefined;
      clubName = team ? team.name : undefined;
    }

    const teamFixtures = player
      ? fixtureData.filter(
        (f: any) => f.team_h === player.team || f.team_a === player.team,
      )
      : [];
    const allFixturesFinished = player
      ? teamFixtures.every((f: any) => f.finished_provisional === true)
      : undefined;

    // Make sure every fixture of the player's team this GW is present
    // in explain (FPL may omit fixtures that have not started yet),
    // so DGW / not-started matches are always visible to the UI.
    const liveExplain: any[] = live?.explain ?? [];
    const explainFixtureIds = new Set(
      liveExplain.map((exp: any) => String(exp.fixture)),
    );
    const explain = [
      ...liveExplain,
      ...teamFixtures
        .filter((f: any) => !explainFixtureIds.has(String(f.fixtureId)))
        .map((f: any) => ({ fixture: f.fixtureId, stats: [] })),
    ];

    return {
      ...pick,
      allFixturesFinished,
      elementName,
      avatar,
      clubName,
      element_type: elementType,
      explain,
      stats: live?.stats ?? {},
      projection: {
        form: Number(player?.form) || 0,
        pointsPerGame: Number(player?.points_per_game) || 0,
        // FPL field is chance_of_playing_this_round (null = no news = fit).
        chanceOfPlaying:
          typeof player?.chance_of_playing_this_round === 'number'
            ? player.chance_of_playing_this_round
            : null,
        // FPL expected points for this GW (string in the API, e.g. "4.5").
        expectedPoints: Number.isFinite(Number.parseFloat(player?.ep_this))
          ? Number.parseFloat(player.ep_this)
          : null,
      },
    };
  });

  // 2. Merge bonus into explain array (after fixtureData is ready)
  const picksWithBonus = picksWithLive.map((pick: any) => {
    if (Array.isArray(pick.explain)) {
      // 1️⃣ Update explain array with bonus
      pick.explain = pick.explain.map((exp: any) => {
        const fixture = fixturesById.get(String(exp.fixture));

        const match_status = getMatchStatus(fixture, exp);

        // Check if bonus already exists in exp.stats
        const existingBonusStat = exp.stats.find(
          (s: any) => s.identifier === 'bonus',
        );

        // If match finished -> use bonus from API (if any)
        // If match in progress -> calculate realtime bonus from BPS
        let bonusToAdd: number | null = null;

        // Use realtime bonus from BPS until FPL writes the official
        // bonus into explain (also covers the gap after
        // finished_provisional but before bonus is confirmed).
        // Once the official 'bonus' stat exists we never add twice.
        // FPL only projects bonus after 20 minutes -> follow the same rule.
        const realtimeBonus = fixture?.bonus?.[pick.element];
        const bonusWindowOpen =
          fixture?.finished_provisional === true ||
          (fixture?.minutes ?? 0) >= 20;
        if (
          realtimeBonus &&
          !existingBonusStat &&
          bonusWindowOpen &&
          !fplBonusFixtures.has(String(exp.fixture))
        ) {
          bonusToAdd = realtimeBonus;
        }

        if (bonusToAdd !== null) {
          return {
            match_status,
            ...fixture,
            ...exp,
            stats: [
              ...exp.stats,
              {
                identifier: 'bonus',
                points: bonusToAdd,
                value: bonusToAdd,
                points_modification: 0,
              },
            ],
          };
        }

        return { ...exp, ...fixture, match_status };
      });

      // 2️⃣ After merging bonus -> recalculate player total points
      const explain = pick.explain ?? [];
      const playerPointsFromExplain = calculatePlayerPoints(explain);
      const bonusPointsFromExplain = calculateBonusPoints(explain);

      // Check if any match has finished
      const hasFinishedMatch = explain.some(
        (exp: any) => exp.finished_provisional === true,
      );

      // If a match finished -> prioritize bonus from API (pick.stats.bonus)
      // If all matches in progress -> use realtime bonus from explain
      const apiBonusPoints = pick.stats?.bonus ?? 0;
      const finalBonusPoints = hasFinishedMatch
        ? Math.max(apiBonusPoints, bonusPointsFromExplain) // Take the larger value to ensure no missing bonus
        : bonusPointsFromExplain;

      // Total points = explain points + bonus (if not in explain)
      const totalPoints = playerPointsFromExplain;

      // 3️⃣ Update live.stats
      pick.stats = {
        ...(pick.stats || {}),
        bonus: finalBonusPoints,
        total_points: totalPoints,
      };
    }

    return pick;
  });

  // Apply auto-sub logic to mark subbed-in players
  // (Apply only when NOT using Bench Boost)
  const isBenchBoost = activeChip === 'bboost';
  const subbedPicks = isBenchBoost
    ? picksWithBonus.map((p: any) => ({ ...p, isAutoSubIn: false }))
    : applyAutoSub(picksWithBonus, liveData);

  // Expose the effective multiplier (captain -> VC handover) so the UI
  // shows the same per-player points that gwPoint is built from.
  const captainPick = picksWithBonus.find((p: any) => p.is_captain);
  const captainDidNotPlay =
    (captainPick?.stats?.minutes ?? 0) === 0 &&
    checkAllMatchesFinished(captainPick);
  const finalPicks = subbedPicks.map((p: any) =>
    p.isAutoSubIn
      ? { ...p, multiplier: 1 }
      : {
        ...p,
        multiplier: calculateEffectiveMultiplier(
          p,
          captainPick,
          null,
          captainDidNotPlay,
          activeChip === '3xc',
        ),
      },
  );

  const picksDataWithLive = {
    ...picksData,
    picks: finalPicks,
  };

  const gwPoint = calculateGWPoints(
    picksWithBonus,
    transferCost,
    liveData,
    activeChip,
  );

  const team = getTeamByEntryId(entryId);
  const playedInfo = calculatePlayed(
    picksDataWithLive.picks,
    liveData,
    activeChip,
  );

  const data = {
    // Keep the official classic-league rank for the Managers tab. The
    // legacy `rank` is recalculated from live GW points for Teams.
    leagueRank: entry.rank,
    rank: entry.rank,
    manager: entry.player_name,
    teamName: entry.entry_name,
    totalPoint: entry.total,
    eventTotal: entry.event_total,
    entry: entryId,
    gwPoint,
    team,
    managerAvatar: MANAGER_AVATARS[entryId] || null,
    playedInfo,
    transfers,
    activeChip,
    entryHistory: {
      transferCost: picksData.entry_history?.event_transfers_cost ?? 0,
      bank: picksData.entry_history?.bank,
      value: picksData.entry_history?.value,
    },
    picks: picksDataWithLive.picks,
  };
  return { kind: 'ok', data };
}

import type { FeaturedLeague, ManagerLeagueRank, ManagerLeaguesResponse } from "@/types/fantasy";

const toNumber = (value: unknown): number | null => {
  const number = Number(value);
  return value === null || value === undefined || !Number.isFinite(number) ? null : number;
};

/** League name exactly as FPL returns it, plus an optional extra note. */
function describeLeague(league: any): { displayName: string; note: string | null } {
  const shortName: string = league?.short_name ?? "";
  const startEvent = toNumber(league?.start_event);
  return {
    displayName: String(league?.name ?? "League"),
    note: shortName === "sc" && startEvent ? `Tính điểm từ GW${startEvent}` : null,
  };
}

function toLeagueRank(league: any): ManagerLeagueRank {
  const rank = toNumber(league?.entry_rank);
  const rankCount = toNumber(league?.rank_count);
  return {
    id: Number(league?.id),
    name: String(league?.name ?? ""),
    ...describeLeague(league),
    rank,
    lastRank: toNumber(league?.entry_last_rank),
    rankCount,
    topPercent: rank && rankCount ? (rank / rankCount) * 100 : null,
  };
}

// Order of the list, like the FPL website; broadcaster / partner leagues last.
const MAIN_ORDER = ["overall", "region-", "team-", "event-", "sc", "top-", "brd-", "partner-"];
const mainOrder = (shortName: string) => {
  const index = MAIN_ORDER.findIndex((prefix) => shortName.startsWith(prefix));
  return index === -1 ? MAIN_ORDER.length : index;
};

/**
 * Turn /entry/{id}/ leagues into:
 * - leagues: every system league in one list - Overall first, then country,
 *            club, start GW, Second Chance, elite, broadcaster / partner
 * Private leagues (league_type "x", e.g. our own mini-league) and H2H are left out.
 */
export function groupManagerLeagues(entryData: any): ManagerLeaguesResponse {
  const classic: any[] = Array.isArray(entryData?.leagues?.classic)
    ? entryData.leagues.classic
    : [];

  const main = classic.filter((league) => league?.league_type !== "x");

  main.sort(
    (first, second) => mainOrder(first?.short_name ?? "") - mainOrder(second?.short_name ?? ""),
  );

  return {
    entry: Number(entryData?.id),
    teamName: String(entryData?.name ?? ""),
    gameweek: toNumber(entryData?.current_event),
    leagues: main.map(toLeagueRank),
  };
}

/** short_name of FPL's Vietnam region league. */
const VIETNAM_REGION = "region-234";

/**
 * Overall + Vietnam league ids for the "Top FPL" tab, read from a member's
 * /entry/{id}/ (league ids can change between seasons, short_names don't).
 */
export function findFeaturedLeagues(entryData: any): FeaturedLeague[] {
  const classic: any[] = Array.isArray(entryData?.leagues?.classic)
    ? entryData.leagues.classic
    : [];
  const pick = (key: FeaturedLeague["key"], shortName: string): FeaturedLeague[] => {
    const league = classic.find((item) => item?.short_name === shortName);
    return league
      ? [{ key, id: Number(league.id), name: String(league.name ?? ""), rankCount: toNumber(league.rank_count) }]
      : [];
  };
  return [...pick("overall", "overall"), ...pick("vietnam", VIETNAM_REGION)];
}

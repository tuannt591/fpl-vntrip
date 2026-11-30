import { loadClientData, readClientData, setClientData } from "@/lib/client-data-cache";
import type {
  TeamWeeklyData,
  LeaderboardEntry,
  ManagerGameweekStatsData,
  ManagerLeaguesResponse,
  LeagueTopResponse,
  GameweekSquadResponse,
  FeaturedLeaguesResponse,
} from "@/types/fantasy";
import type {
  AppProfile,
  ClaimedManager,
  H2HGameweekContext,
  H2HGroupMatch,
  H2HManagerOption,
} from "@/types/h2h";

const FANTASY_STALE_TIME = 60_000;
const FANTASY_CACHE_VERSION = "v2";
const H2H_STALE_TIME = 30_000;
const MANAGERS_KEY = "h2h:managers";
const MATCHES_KEY = "h2h:matches";

export type FantasyLeaderboardResponse = {
  entries: LeaderboardEntry[];
  currentGW: number;
  teamWeeklyData?: TeamWeeklyData | null;
  managerGameweekStats?: ManagerGameweekStatsData | null;
  /** Managers whose data could not be loaded from FPL (after retries). */
  missingEntries?: { entry: number; manager: string; teamName: string }[];
  /** Other data-quality warnings to show to the user. */
  warnings?: string[];
  error?: string;
};

export type ManagerOptionsResponse = {
  season: string;
  leagueId: string;
  profile: AppProfile;
  myManager: ClaimedManager | null;
  managers: H2HManagerOption[];
};

export type MatchesResponse = {
  season: string;
  leagueId: string;
  myManager: ClaimedManager | null;
  gameweek: H2HGameweekContext;
  matches: H2HGroupMatch[];
};

export class ApiRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

function fantasyKey(leagueId: string, phase: number, gw: number) {
  return `fantasy:${FANTASY_CACHE_VERSION}:${leagueId}:${phase}:${gw}`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  const data = (await response.json().catch(() => null)) as T | { error?: string } | null;
  const errorMessage =
    data && typeof data === "object" && "error" in data
      ? data.error
      : undefined;
  if (!response.ok || !data) {
    throw new ApiRequestError(
      errorMessage || `Không thể tải dữ liệu (mã ${response.status}).`,
      response.status,
    );
  }
  return data as T;
}

export function getCachedFantasyLeaderboardData(leagueId: string, phase: number, gw: number) {
  return readClientData<FantasyLeaderboardResponse>(fantasyKey(leagueId, phase, gw));
}

export function loadFantasyLeaderboardData(
  leagueId: string,
  phase: number,
  gw: number,
  force = false,
) {
  const params = new URLSearchParams({ leagueId, phase: phase.toString() });
  if (gw > 0) params.append("gw", gw.toString());
  const key = fantasyKey(leagueId, phase, gw);

  return loadClientData(
    key,
    async () => {
      const data = await fetchJson<FantasyLeaderboardResponse>(`/api/fantasy-vntrip?${params}`);
      if (!Array.isArray(data.entries)) {
        throw new ApiRequestError("Không thể tải bảng xếp hạng.", 500);
      }
      return data;
    },
    FANTASY_STALE_TIME,
    force,
  );
}

export function getCachedManagerOptions() {
  return readClientData<ManagerOptionsResponse>(MANAGERS_KEY);
}

export function setCachedManagerOptions(data: ManagerOptionsResponse) {
  setClientData(MANAGERS_KEY, data, H2H_STALE_TIME);
}

export function loadManagerOptions(force = false) {
  return loadClientData(
    MANAGERS_KEY,
    () => fetchJson<ManagerOptionsResponse>("/api/h2h/managers"),
    H2H_STALE_TIME,
    force,
  );
}

export function getCachedMatches() {
  return readClientData<MatchesResponse>(MATCHES_KEY);
}

export function loadMatches(force = false) {
  return loadClientData(
    MATCHES_KEY,
    () => fetchJson<MatchesResponse>("/api/h2h/matches"),
    H2H_STALE_TIME,
    force,
  );
}

const MANAGER_LEAGUES_STALE_TIME = 5 * 60_000;

export function getCachedManagerLeagues(entryId: number) {
  return readClientData<ManagerLeaguesResponse>(`manager-leagues:${entryId}`);
}

export function loadManagerLeagues(entryId: number, force = false) {
  return loadClientData(
    `manager-leagues:${entryId}`,
    () => fetchJson<ManagerLeaguesResponse>(`/api/fantasy-vntrip/manager/${entryId}/leagues`),
    MANAGER_LEAGUES_STALE_TIME,
    force,
  );
}

export function getCachedLeagueTop(leagueId: number, via: number) {
  return readClientData<LeagueTopResponse>(`league-top:${leagueId}:${via}`);
}

export function loadLeagueTop(leagueId: number, via: number, force = false) {
  return loadClientData(
    `league-top:${leagueId}:${via}`,
    () => fetchJson<LeagueTopResponse>(`/api/fantasy-vntrip/leagues/${leagueId}?via=${via}`),
    60_000,
    force,
  );
}

const squadKey = (scope: string, gw: number | null) => `squad:${scope}:${gw ?? "current"}`;
const squadStaleTime = (gw: number | null) => (gw === null ? 30_000 : 10 * 60_000);

export function getCachedLeagueEntrySquad(
  leagueId: number,
  entryId: number,
  via: number,
  gw: number | null,
) {
  return readClientData<GameweekSquadResponse>(squadKey(`league:${leagueId}:${entryId}:${via}`, gw));
}

/** Squad of a league top-50 manager; gw null = current GW. */
export function loadLeagueEntrySquad(
  leagueId: number,
  entryId: number,
  via: number,
  gw: number | null,
  force = false,
) {
  const query = new URLSearchParams({ via: String(via) });
  if (gw !== null) query.set("gw", String(gw));
  return loadClientData(
    squadKey(`league:${leagueId}:${entryId}:${via}`, gw),
    () =>
      fetchJson<GameweekSquadResponse>(
        `/api/fantasy-vntrip/leagues/${leagueId}/entries/${entryId}?${query}`,
      ),
    squadStaleTime(gw),
    force,
  );
}

export function getCachedMemberSquad(entryId: number, gw: number | null) {
  return readClientData<GameweekSquadResponse>(squadKey(`member:${entryId}`, gw));
}

/** Squad of one of our 8 members; gw null = current GW. */
export function loadMemberSquad(entryId: number, gw: number | null, force = false) {
  return loadClientData(
    squadKey(`member:${entryId}`, gw),
    () =>
      fetchJson<GameweekSquadResponse>(
        `/api/fantasy-vntrip/manager/${entryId}/squad${gw !== null ? `?gw=${gw}` : ""}`,
      ),
    squadStaleTime(gw),
    force,
  );
}

export function getCachedFeaturedLeagues() {
  return readClientData<FeaturedLeaguesResponse>("featured-leagues");
}

export function loadFeaturedLeagues(force = false) {
  return loadClientData(
    "featured-leagues",
    () => fetchJson<FeaturedLeaguesResponse>("/api/fantasy-vntrip/top-leagues"),
    5 * 60_000,
    force,
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from "next/dynamic";
import { Check, ChevronLeft, ChevronRight, RefreshCw, Search, Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ManagerAccordionList } from './ui/manager-accordion-list';
import { Button } from './ui/button';
import {
  FantasyLeaderboardContentSkeleton,
  FantasyLeaderboardLoadingSkeleton,
} from "@/components/fantasy-leaderboard-loading";
import {
  LeaderboardEntry,
  PlayerMatchStatus,
  TeamConfig,
  TeamStats,
  TeamWeeklyData,
  ManagerGameweekStatsData,
} from '@/types/fantasy';
import { VNTRIP_LEAGUE_ID, CURRENT_PHASE } from '@/lib/fpl-config';
import { primaryPageContainerClassName } from "@/lib/page-layout";
import { computeWinProbability, type ProbabilityPlayer } from "@/lib/win-probability";
import {
  getCachedFantasyLeaderboardData,
  loadFantasyLeaderboardData,
} from "@/lib/tab-data";

const ManagerLeagueLeaderboard = dynamic(
  () => import("./manager-league-leaderboard").then((module) => module.ManagerLeagueLeaderboard),
  { loading: () => <FantasyLeaderboardContentSkeleton activeTab="managers" /> },
);

type TeamFilter = "all" | "Vinno" | "Americano";
type HomeTab = "teams" | "managers";

const TEAM_FILTERS: ReadonlyArray<readonly [TeamFilter, string]> = [
  ["all", "Tất cả"],
  ["Vinno", "Vinno"],
  ["Americano", "Americano"],
];

// Team Config
const TEAMS: TeamConfig[] = [
  {
    name: "Vinno",
    entries: [2673641, 2799618, 2673983, 3620408],
    color: "text-red-500"
  },
  {
    name: "Americano",
    entries: [1672330, 1640295, 3781088, 4849930],
    color: "text-violet-500"
  }
];

// Calculate team stats based on current GW points
const calculateTeamStats = (entries: LeaderboardEntry[]): TeamStats[] => {
  return TEAMS.map(team => {
    const teamMembers = entries.filter(entry => team.entries.includes(entry.entry));
    const totalPoints = teamMembers.reduce((sum, member) => sum + member.gwPoint, 0);
    const averagePoints = teamMembers.length > 0 ? Math.round(totalPoints / teamMembers.length) : 0;
    const bestRank = teamMembers.length > 0 ? Math.min(...teamMembers.map(member => member.rank)) : 0;
    const totalPlayed = teamMembers.reduce((sum, member) => sum + (member.playedInfo?.played ?? 0), 0);
    const totalPlayedMax = teamMembers.reduce((sum, member) => sum + (member.playedInfo?.total ?? 0), 0);

    return {
      name: team.name,
      color: team.color,
      totalPoints,
      averagePoints,
      bestRank,
      memberCount: teamMembers.length,
      members: teamMembers.sort((a, b) => a.rank - b.rank),
      totalPlayed,
      totalPlayedMax,
    };
  });
  // Keep the TEAMS order (Vinno left, Americano right) - no sorting by points.
};

// Team color mapping
const TEAM_COLORS: Record<string, {
  text: string;
  bg: string;
  border: string;
  bar: string;
  surface: string;
}> = {
  Vinno: {
    text: "text-red-500",
    bg: "bg-red-500/10",
    border: "border-red-500/30",
    bar: "bg-red-500",
    surface: "from-red-500/[0.12] via-transparent to-transparent",
  },
  Americano: {
    text: "text-violet-500",
    bg: "bg-violet-500/10",
    border: "border-violet-500/30",
    bar: "bg-violet-500",
    surface: "from-violet-500/[0.12] via-transparent to-transparent",
  },
};

// Get team key name for lookups
const getTeamShortName = (fullName: string) => fullName;

type RemainingPlayer = {
  element: number;
  name: string;
  copies: number;
  captainCopies: number;
  /** Summed effective multipliers of this player in the team. */
  effectiveWeight: number;
  availability: number;
  /** Fixtures not started yet / currently being played (player on the pitch). */
  notStartedFixtures: number;
  liveRemaining: number[];
  /** Expected points of a full fixture when the player plays. */
  meanPerFixture: number;
  fixtures: string[];
};

type TeamLiveScenario = {
  name: string;
  currentPoints: number;
  remainingScoringSlots: number;
  uniqueRemainingPlayers: number;
  players: RemainingPlayer[];
};


const H2H_WIN_CLASS = {
  left: "bg-red-500/15 text-red-800 dark:text-red-200",
  right: "bg-violet-500/15 text-violet-800 dark:text-violet-200",
} as const;


/** Fixtures of this pick still able to add points: not started, or in progress with the player on. */
function getOpenFixtures(pick: LeaderboardEntry['picks'][number]) {
  const explain: any[] = pick.explain ?? [];
  const notStarted = explain.filter(
    (fixture) => fixture.match_status === PlayerMatchStatus.NOT_STARTED,
  );
  const live = explain.filter((fixture) => fixture.match_status === PlayerMatchStatus.PLAYING);
  return {
    notStarted,
    // Share of the match still to play (fixture minutes stay at 90 in stoppage time).
    liveRemaining: live.map((fixture) => Math.max(0, 90 - (Number(fixture.minutes) || 0)) / 90),
    names: Array.from(
      new Set(
        [...notStarted, ...live]
          .map((fixture) => fixture.fixture_name)
          .filter((name: unknown): name is string => typeof name === 'string'),
      ),
    ),
  };
}

function getAvailability(pick: LeaderboardEntry['picks'][number]) {
  return Math.max(0, Math.min(pick.projection?.chanceOfPlaying ?? 100, 100)) / 100;
}

/**
 * Expected points of one full fixture when the player plays.
 * Prefers FPL's ep_this (GW total incl. availability), else form / points per game.
 */
function getMeanPerFixture(pick: LeaderboardEntry['picks'][number]) {
  const availability = getAvailability(pick);
  const fixturesThisGw = Math.max((pick.explain ?? []).length, 1);
  const fplExpected = pick.projection?.expectedPoints;
  if (typeof fplExpected === 'number' && fplExpected > 0 && availability > 0) {
    return Math.min(Math.max(fplExpected / fixturesThisGw / availability, 1), 15);
  }

  const form = pick.projection?.form ?? 0;
  const pointsPerGame = pick.projection?.pointsPerGame ?? 0;
  const historicalAverage = form > 0 && pointsPerGame > 0
    ? form * 0.7 + pointsPerGame * 0.3
    : Math.max(form, pointsPerGame, 3);
  return Math.max(1, Math.min(historicalAverage, 10));
}

function calculateTeamLiveScenarios(entries: LeaderboardEntry[]): TeamLiveScenario[] {
  return TEAMS.map((team) => {
    const members = entries.filter((entry) => team.entries.includes(entry.entry));
    const playerMap = new Map<number, RemainingPlayer>();
    let remainingScoringSlots = 0;

    members.forEach((member) => {
      const isBenchBoost = member.activeChip === 'bboost';

      member.picks.forEach((pick) => {
        const open = getOpenFixtures(pick);
        if (open.notStarted.length === 0 && open.liveRemaining.length === 0) return;

        const canScore =
          isBenchBoost || pick.position <= 11 || pick.isAutoSubIn === true;

        if (!canScore) return;

        remainingScoringSlots += 1;
        const existing = playerMap.get(pick.element);
        // Effective multiplier from the API (2/3 for captain, 1 otherwise).
        const effectiveWeight = pick.multiplier ?? 1;

        if (existing) {
          existing.copies += 1;
          if (pick.is_captain) existing.captainCopies += 1;
          existing.effectiveWeight += effectiveWeight;
          return;
        }

        playerMap.set(pick.element, {
          element: pick.element,
          name: pick.elementName ?? 'Không rõ cầu thủ',
          copies: 1,
          captainCopies: pick.is_captain ? 1 : 0,
          effectiveWeight,
          availability: getAvailability(pick),
          notStartedFixtures: open.notStarted.length,
          liveRemaining: open.liveRemaining,
          meanPerFixture: getMeanPerFixture(pick),
          fixtures: open.names,
        });
      });
    });

    return {
      name: team.name,
      currentPoints: members.reduce((sum, member) => sum + member.gwPoint, 0),
      remainingScoringSlots,
      uniqueRemainingPlayers: playerMap.size,
      players: Array.from(playerMap.values()).sort(
        (a, b) => b.copies - a.copies || a.name.localeCompare(b.name),
      ),
    };
  });
}

type ComebackAnalysis = {
  winChances: Record<string, number>;
  drawChance: number;
  /** Players whose result decides the matchup most (biggest ownership gap × spread). */
  keyPlayers: { element: number; name: string; team: string; difference: number }[];
};

/** Exact win / draw probability of the two teams (see lib/win-probability). */
function analyseMatchup(teams: TeamLiveScenario[]): ComebackAnalysis | null {
  if (teams.length !== 2) return null;
  const [teamA, teamB] = teams;

  const byElement = new Map<number, ProbabilityPlayer>();
  const add = (player: RemainingPlayer, side: "A" | "B") => {
    const current = byElement.get(player.element) ?? {
      element: player.element,
      name: player.name,
      weightA: 0,
      weightB: 0,
      availability: player.availability,
      notStartedFixtures: player.notStartedFixtures,
      liveRemaining: player.liveRemaining,
      meanPerFixture: player.meanPerFixture,
    };
    if (side === "A") current.weightA += player.effectiveWeight;
    else current.weightB += player.effectiveWeight;
    byElement.set(player.element, current);
  };
  teamA.players.forEach((player) => add(player, "A"));
  teamB.players.forEach((player) => add(player, "B"));

  const result = computeWinProbability(
    teamA.currentPoints,
    teamB.currentPoints,
    Array.from(byElement.values()),
  );

  return {
    winChances: { [teamA.name]: result.winA, [teamB.name]: result.winB },
    drawChance: result.draw,
    keyPlayers: result.keyPlayers.map((player) => ({
      element: player.element,
      name: player.name,
      team: player.difference > 0 ? teamA.name : teamB.name,
      difference: Math.abs(player.difference),
    })),
  };
}

export const FantasyLeaderboard = () => {
  const currentLeagueId = VNTRIP_LEAGUE_ID;
  const initialData = getCachedFantasyLeaderboardData(
    currentLeagueId,
    CURRENT_PHASE,
    0,
  )?.data;
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardEntry[]>(
    () => initialData?.entries ?? [],
  );
  const [teamStats, setTeamStats] = useState<TeamStats[]>(
    () => (initialData ? calculateTeamStats(initialData.entries) : []),
  );
  const [currentGW, setCurrentGW] = useState<number>(() => initialData?.currentGW ?? 0);
  const [isLoading, setIsLoading] = useState(() => !initialData);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedGW, setSelectedGW] = useState<number>(0);
  const [teamWeeklyData, setTeamWeeklyData] = useState<TeamWeeklyData | null>(
    () => initialData?.teamWeeklyData ?? null,
  );
  const [managerGameweekStats, setManagerGameweekStats] = useState<ManagerGameweekStatsData | null>(
    () => initialData?.managerGameweekStats ?? null,
  );
  const [selectedTeamDialog, setSelectedTeamDialog] = useState<string | null>(null);
  const [isScenarioOpen, setIsScenarioOpen] = useState(false);
  const [selectedScenarioTeam, setSelectedScenarioTeam] = useState<string | null>(null);
  const [showAllScenarioPlayers, setShowAllScenarioPlayers] = useState(false);
  const [activeTab, setActiveTab] = useState<HomeTab>("teams");
  const [teamFilter, setTeamFilter] = useState<TeamFilter>("all");
  const [managerQuery, setManagerQuery] = useState("");
  const [hasLoadedData, setHasLoadedData] = useState(() => Boolean(initialData));
  const [missingEntries, setMissingEntries] = useState<{ entry: number; manager: string }[]>(
    () => initialData?.missingEntries ?? [],
  );
  const [dataWarnings, setDataWarnings] = useState<string[]>(() => initialData?.warnings ?? []);
  const [refreshResult, setRefreshResult] = useState<"idle" | "updated">("idle");
  const forceReloadRef = useRef(false);
  const refreshResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadData = () => {
    if (refreshResultTimerRef.current) clearTimeout(refreshResultTimerRef.current);
    setRefreshResult("idle");
    forceReloadRef.current = true;
    setReloadKey(prev => prev + 1);
    setSelectedGW(0);
  };

  useEffect(() => () => {
    if (refreshResultTimerRef.current) clearTimeout(refreshResultTimerRef.current);
  }, []);

  const selectHomeTab = (tab: HomeTab) => {
    setActiveTab(tab);
    if (tab === "managers") {
      setSelectedGW(0);
      setSelectedTeamDialog(null);
      setIsScenarioOpen(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const forceReload = forceReloadRef.current;
    forceReloadRef.current = false;
    const cached = getCachedFantasyLeaderboardData(
      currentLeagueId,
      CURRENT_PHASE,
      selectedGW,
    );

    const applyResult = (result: Awaited<ReturnType<typeof loadFantasyLeaderboardData>>) => {
      setLeaderboardData(result.entries);
      setCurrentGW(result.currentGW);
      setTeamStats(calculateTeamStats(result.entries));
      setTeamWeeklyData(result.teamWeeklyData ?? null);
      setManagerGameweekStats(result.managerGameweekStats ?? null);
      setMissingEntries(result.missingEntries ?? []);
      setDataWarnings(result.warnings ?? []);
      setHasLoadedData(true);
    };

    const loadAllData = async () => {
      if (cached) applyResult(cached.data);
      setIsLoading(!cached || forceReload);
      setError(null);
      setSelectedTeamDialog(null);
      if (cached?.fresh && !forceReload) return;

      try {
        const result = await loadFantasyLeaderboardData(
          currentLeagueId,
          CURRENT_PHASE,
          selectedGW,
          forceReload,
        );
        if (cancelled) return;
        applyResult(result);
        if (forceReload) {
          setRefreshResult("updated");
          refreshResultTimerRef.current = setTimeout(() => {
            setRefreshResult("idle");
          }, 2500);
        }
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof Error ? err.message : 'Không thể tải bảng xếp hạng.',
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadAllData();

    return () => {
      cancelled = true;
    };
  }, [currentLeagueId, reloadKey, selectedGW]);

  // Head-to-head history: one row per finalised GW, first team always on the left.
  const headToHead = useMemo(() => {
    const [leftTeam, rightTeam] = TEAMS;
    const weeks = [...(teamWeeklyData?.weeklyResults ?? [])]
      .reverse()
      .flatMap((week) => {
        const left = week.teams.find((team) => team.name === leftTeam.name);
        const right = week.teams.find((team) => team.name === rightTeam.name);
        if (!left || !right) return [];
        const winner: "left" | "right" | "draw" =
          left.points === right.points ? "draw" : left.points > right.points ? "left" : "right";
        return [{
          gw: week.gw,
          leftPoints: left.points,
          rightPoints: right.points,
          winner,
        }];
      });

    return {
      left: leftTeam.name,
      right: rightTeam.name,
      weeks,
      leftWins: weeks.filter((week) => week.winner === "left").length,
      rightWins: weeks.filter((week) => week.winner === "right").length,
      draws: weeks.filter((week) => week.winner === "draw").length,
    };
  }, [teamWeeklyData]);
  const filteredLeaderboardData = leaderboardData.filter((entry) => {
    const matchesTeam = teamFilter === "all" || entry.team === teamFilter;
    const query = managerQuery.trim().toLocaleLowerCase();
    const matchesQuery =
      !query ||
      entry.manager.toLocaleLowerCase().includes(query) ||
      entry.teamName.toLocaleLowerCase().includes(query);

    return matchesTeam && matchesQuery;
  });
  const activeTeamFilterIndex = TEAM_FILTERS.findIndex(([filter]) => filter === teamFilter);
  const highestTeamPoints = Math.max(...teamStats.map((team) => team.totalPoints), 0);
  const teamPointGap =
    teamStats.length === 2
      ? Math.abs(teamStats[0].totalPoints - teamStats[1].totalPoints)
      : 0;
  // Teams no longer swap sides, so the gap badge points at the leading team.
  const leadingTeamIndex =
    teamStats.length === 2 && teamPointGap > 0
      ? teamStats[0].totalPoints > teamStats[1].totalPoints ? 0 : 1
      : null;
  const leadingTeamColor =
    leadingTeamIndex !== null
      ? TEAM_COLORS[getTeamShortName(teamStats[leadingTeamIndex].name)]?.text
      : undefined;
  const selectedGameweek = selectedGW || currentGW;
  const teamLiveScenarios = useMemo(
    () => calculateTeamLiveScenarios(leaderboardData),
    [leaderboardData],
  );
  const hasRemainingFixture = teamLiveScenarios.some(
    (team) => team.remainingScoringSlots > 0,
  );
  const canShowScenario =
    selectedGameweek === currentGW && hasRemainingFixture && teamLiveScenarios.length === 2;
  const comebackAnalysis = useMemo(
    () => (isScenarioOpen && hasRemainingFixture ? analyseMatchup(teamLiveScenarios) : null),
    [isScenarioOpen, hasRemainingFixture, teamLiveScenarios],
  );
  const activeScenarioTeam =
    teamLiveScenarios.find((team) => team.name === selectedScenarioTeam) ??
    teamLiveScenarios[0] ??
    null;
  const activeScenarioTeamIndex = Math.max(
    0,
    teamLiveScenarios.findIndex((team) => team.name === activeScenarioTeam?.name),
  );
  const visibleScenarioPlayers = activeScenarioTeam
    ? (showAllScenarioPlayers
      ? activeScenarioTeam.players
      : activeScenarioTeam.players.slice(0, 4))
    : [];
  const closeScenario = () => {
    setIsScenarioOpen(false);
    setSelectedScenarioTeam(null);
    setShowAllScenarioPlayers(false);
  };
  const refreshLabel = isLoading
    ? "Đang cập nhật"
    : refreshResult === "updated"
      ? "Đã cập nhật"
      : null;

  if (isLoading && !hasLoadedData) {
    return <FantasyLeaderboardLoadingSkeleton />;
  }

  if (!hasLoadedData && error) {
    return (
      <div className={`${primaryPageContainerClassName} py-4`}>
        <Card className="mx-auto max-w-xl rounded-3xl border-destructive/40">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={reloadData}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className={`${primaryPageContainerClassName} py-4`}>
      <Card className='border-none shadow-none bg-transparent'>
        <CardHeader className='px-0 pt-0'>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/80 p-3 shadow-sm backdrop-blur sm:p-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Trophy className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  FPL Vntrip
                </p>
                <h1 className="text-lg font-black tracking-tight">Bảng xếp hạng</h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === "teams" ? (
                <label className="inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-2.5 text-xs font-semibold shadow-sm">
                  <span className="text-muted-foreground">GW</span>
                  {isLoading ? (
                    <span className="inline-block h-4 w-8 animate-pulse rounded bg-muted" />
                  ) : (
                    <select
                      aria-label="Chọn Gameweek"
                      value={selectedGW || currentGW}
                      onChange={(event) => {
                        const gameweek = Number(event.target.value);
                        setSelectedGW(gameweek === currentGW ? 0 : gameweek);
                      }}
                      className="min-w-11 bg-transparent font-mono text-sm font-bold outline-none"
                    >
                      {Array.from({ length: currentGW }, (_, index) => currentGW - index).map((gw) => (
                        <option key={gw} value={gw}>
                          {gw}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              ) : (
                <span className="inline-flex h-9 items-center rounded-xl border bg-background px-2.5 font-mono text-sm font-bold shadow-sm">
                  GW {currentGW || "—"}
                </span>
              )}
              <button
                onClick={reloadData}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border bg-background shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 ${refreshLabel
                  ? "border-primary/40 bg-primary/5 text-primary"
                  : "text-muted-foreground"
                  }`}
                disabled={isLoading}
                aria-label={refreshLabel ?? "Làm mới bảng xếp hạng"}
                title={refreshLabel ?? "Làm mới"}
                type="button"
              >
                {refreshResult === "updated" && !isLoading ? (
                  <Check className="h-4 w-4" aria-hidden />
                ) : (
                  <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} aria-hidden />
                )}
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-0">
          <div
            role="tablist"
            aria-label="Chế độ bảng xếp hạng"
            className="relative mb-4 grid grid-cols-2 rounded-xl border border-primary/20 bg-primary/[0.08] p-1 text-sm font-semibold"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-1 left-1 top-1 rounded-lg bg-primary shadow-sm shadow-primary/20 transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{
                width: "calc((100% - 0.5rem) / 2)",
                transform: `translateX(${activeTab === "managers" ? 100 : 0}%)`,
              }}
            />
            {([
              ["teams", "Teams"],
              ["managers", "Managers"],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => selectHomeTab(tab)}
                className={`relative z-10 h-9 rounded-lg transition-colors duration-200 motion-reduce:transition-none ${activeTab === tab
                  ? "text-primary-foreground"
                  : "text-primary/65 hover:text-primary"
                  }`}
              >
                {label}
              </button>
            ))}
          </div>
          {((isLoading && hasLoadedData) || refreshResult === "updated") && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200 ${isLoading
                ? "border-primary/15 bg-background/95 text-primary backdrop-blur"
                : "border-emerald-500/20 bg-background/95 text-emerald-700 backdrop-blur dark:text-emerald-400"
                }`}
            >
              {isLoading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden />
              )}
              {isLoading ? "Đang cập nhật dữ liệu mới…" : "Đã cập nhật dữ liệu mới"}
            </div>
          )}
          {isLoading && !hasLoadedData ? (
            <FantasyLeaderboardContentSkeleton activeTab={activeTab} />
          ) : (
            <>
              {error && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/[0.05] p-3 text-sm text-destructive">
                  <span>{error}</span>
                  <Button type="button" size="sm" variant="outline" onClick={reloadData}>
                    Thử lại
                  </Button>
                </div>
              )}

              {(missingEntries.length > 0 || dataWarnings.length > 0) && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-400/[0.08] p-3 text-sm text-amber-800 dark:text-amber-300">
                  <div className="space-y-1">
                    {missingEntries.length > 0 && (
                      <p>
                        Không tải được dữ liệu của{" "}
                        <strong>{missingEntries.map((item) => item.manager).join(", ")}</strong>
                        {" "}từ FPL, điểm đội chưa đầy đủ.
                      </p>
                    )}
                    {dataWarnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={reloadData}>
                    Tải lại
                  </Button>
                </div>
              )}

              {activeTab === "teams" && teamStats.length > 0 && currentLeagueId === VNTRIP_LEAGUE_ID && (
                <section className="mb-5 overflow-hidden rounded-3xl border bg-card shadow-[0_16px_34px_-30px_hsl(var(--foreground)/0.45)]">
                  <div className="flex items-center justify-between gap-2 border-b bg-muted/35 px-3 py-2 text-xs sm:px-4">
                    <span className="font-semibold text-muted-foreground">Matchday scoreboard</span>
                    <div className="flex items-center gap-1.5">
                      {canShowScenario && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setIsScenarioOpen(true)}
                          className="h-7 rounded-lg border-sky-600 bg-sky-600 px-2 text-[10px] font-bold text-white shadow-sm hover:border-sky-700 hover:bg-sky-700 hover:text-white dark:border-sky-500 dark:bg-sky-500 dark:hover:border-sky-400 dark:hover:bg-sky-400 sm:px-2.5 sm:text-xs"
                        >
                          Phân tích
                        </Button>
                      )}
                      <span className="rounded-full bg-background px-2 py-0.5 font-mono font-bold text-foreground shadow-sm">
                        GW {selectedGameweek}
                      </span>
                    </div>
                  </div>
                  <div className="relative grid grid-cols-2 divide-x">
                    {teamStats.map((team) => {
                      const shortName = getTeamShortName(team.name);
                      const record = teamWeeklyData?.teamRecords[shortName];
                      const colors = TEAM_COLORS[shortName];
                      const pointShare = highestTeamPoints
                        ? Math.max((team.totalPoints / highestTeamPoints) * 100, 8)
                        : 0;

                      return (
                        <div
                          key={team.name}
                          className={`relative min-w-0 bg-gradient-to-br p-3 text-left sm:p-4 ${colors?.surface || "from-muted/60 to-transparent"}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className={`truncate text-sm font-black tracking-tight sm:text-base ${colors?.text || team.color}`}>
                                {team.name}
                              </p>
                              <p className="mt-0.5 text-[10px] text-muted-foreground sm:text-xs">
                                Đã chơi {team.totalPlayed}/{team.totalPlayedMax}
                              </p>
                            </div>
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${colors?.bg || "bg-muted"} ${colors?.text || "text-foreground"}`}>
                              {team.name.charAt(0)}
                            </span>
                          </div>
                          <p className="mt-4 font-mono text-3xl font-black tracking-tight sm:text-4xl text-center">
                            {team.totalPoints.toLocaleString()}
                          </p>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted/80">
                            <span
                              className={`block h-full rounded-full transition-[width] duration-500 ${colors?.bar || "bg-primary"}`}
                              style={{ width: `${pointShare}%` }}
                            />
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2 text-[10px] font-semibold sm:text-xs">
                            {record ? (
                              <>
                                <span className="font-mono">
                                  <span className="text-emerald-600 dark:text-emerald-400">{record.wins}W</span>
                                  <span className="mx-1 text-muted-foreground">·</span>
                                  <span className="text-amber-600 dark:text-amber-400">{record.mid}H</span>
                                  <span className="mx-1 text-muted-foreground">·</span>
                                  <span className="text-destructive">{record.losses}L</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedTeamDialog(shortName)}
                                  aria-label="Xem lịch sử đối đầu"
                                  title="Xem lịch sử đối đầu"
                                  className="-mr-1 inline-flex h-8 shrink-0 items-center gap-0.5 rounded-md px-1 text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:text-xs"
                                >
                                  Lịch sử
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                                </button>
                              </>
                            ) : (
                              <span className="text-muted-foreground">Chưa có đối đầu</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {teamStats.length === 2 && (
                      <span
                        className={`pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full border bg-background px-1.5 font-mono text-xs font-black shadow-sm ${leadingTeamColor ?? ""}`}
                        aria-label={
                          leadingTeamIndex === null
                            ? "Hai đội bằng điểm"
                            : `${teamStats[leadingTeamIndex].name} dẫn ${teamPointGap} điểm`
                        }
                      >
                        {leadingTeamIndex === 0 && <ChevronLeft className="h-3 w-3" aria-hidden />}
                        {teamPointGap ? `+${teamPointGap}` : "="}
                        {leadingTeamIndex === 1 && <ChevronRight className="h-3 w-3" aria-hidden />}
                      </span>
                    )}
                  </div>
                </section>
              )}

              {activeTab === "teams" ? (
                <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                  <div className="flex flex-col gap-2 border-b bg-muted/25 p-2 sm:flex-row sm:items-center sm:justify-between sm:px-3">
                    <div
                      role="tablist"
                      aria-label="Lọc theo đội"
                      className="relative grid grid-cols-3 rounded-xl bg-muted p-1 text-xs font-semibold"
                    >
                      <span
                        aria-hidden
                        className="pointer-events-none absolute bottom-1 left-1 top-1 rounded-lg bg-background shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
                        style={{
                          width: "calc((100% - 0.5rem) / 3)",
                          transform: `translateX(${activeTeamFilterIndex * 100}%)`,
                        }}
                      />
                      {TEAM_FILTERS.map(([filter, label]) => (
                        <button
                          key={filter}
                          type="button"
                          role="tab"
                          aria-selected={teamFilter === filter}
                          onClick={() => setTeamFilter(filter)}
                          className={`relative z-10 h-8 rounded-lg px-3 transition-colors duration-200 motion-reduce:transition-none ${teamFilter === filter ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="relative hidden w-full max-w-xs md:block">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="search"
                        value={managerQuery}
                        onChange={(event) => setManagerQuery(event.target.value)}
                        placeholder="Tìm manager hoặc đội..."
                        className="h-8 w-full rounded-xl border bg-background pl-8 pr-3 text-xs outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15"
                      />
                    </label>
                  </div>

                  <div className="relative">


                    {filteredLeaderboardData.length === 0 ? (
                      <div className="py-10 text-center text-sm text-muted-foreground">
                        Không tìm thấy manager phù hợp.
                      </div>
                    ) : (
                      <ManagerAccordionList managers={filteredLeaderboardData} />
                    )}
                  </div>
                </section>
              ) : (
                <ManagerLeagueLeaderboard
                  managers={leaderboardData}
                  currentGameweek={currentGW}
                  managerGameweekStats={managerGameweekStats}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={isScenarioOpen}
        onOpenChange={(open) => {
          if (open) {
            setIsScenarioOpen(true);
            return;
          }
          closeScenario();
        }}
      >
        <DialogContent
          bottomSheet
          overlayClassName="!bg-black/35 backdrop-blur-sm"
          onMobileSwipeDown={closeScenario}
          className="max-h-[78dvh] rounded-t-3xl border-x-0 border-b-0 max-sm:data-[state=closed]:![--tw-exit-scale:1] max-sm:data-[state=closed]:![--tw-exit-translate-x:0] max-sm:data-[state=closed]:![--tw-exit-translate-y:100%] max-sm:data-[state=open]:![--tw-enter-scale:1] max-sm:data-[state=open]:![--tw-enter-translate-x:0] max-sm:data-[state=open]:![--tw-enter-translate-y:100%] sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:max-h-[85dvh] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border"
        >
          <div className="shrink-0 border-b bg-background/95 px-4 pb-3 pt-0 backdrop-blur sm:px-6 sm:pb-4 sm:pt-5">
            <div
              aria-hidden="true"
              data-bottom-sheet-drag-handle
              className="flex h-8 w-full touch-none items-center justify-center sm:hidden"
            >
              <span className="bottom-sheet-drag-indicator" />
            </div>
            <DialogHeader className="pr-9 text-left">
              <DialogTitle>Cầu thủ còn lại & xác suất</DialogTitle>
              <DialogDescription>
                GW {selectedGameweek} · Tính các cầu thủ còn trận chưa đá hoặc đang đá.
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:py-4">
            {comebackAnalysis && (
              <section className="rounded-2xl border border-primary/20 bg-primary/[0.035] p-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-black">Xác suất thắng GW</h3>
                  <span className="rounded-full bg-background px-2 py-1 text-[10px] font-semibold text-muted-foreground">
                    Ước tính
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                  {teamLiveScenarios.slice(0, 2).flatMap((team, index) => {
                    const teamSummary = (
                      <div key={team.name} className={index === 1 ? "min-w-0 text-right" : "min-w-0"}>
                        <p className={`truncate text-xs font-black ${TEAM_COLORS[team.name]?.text ?? "text-foreground"}`}>
                          {team.name}
                        </p>
                        <p className="mt-0.5 font-mono text-2xl font-black tracking-tight">
                          {Math.round((comebackAnalysis.winChances[team.name] ?? 0) * 100)}%
                        </p>
                        <p className="text-[10px] text-muted-foreground">thắng</p>
                      </div>
                    );

                    return index === 1
                      ? [
                        <span key="draw-chance" className="rounded-full border bg-background px-2 py-1 text-center text-[10px] font-bold text-muted-foreground">
                          {Math.round(comebackAnalysis.drawChance * 100)}% hòa
                        </span>,
                        teamSummary,
                      ]
                      : [teamSummary];
                  })}
                </div>

                {comebackAnalysis.keyPlayers.length > 0 && (
                  <div className="mt-3 border-t pt-2.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">Cầu thủ quyết định</p>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {comebackAnalysis.keyPlayers.map((player) => (
                        <li
                          key={player.element}
                          title={`${player.team} sở hữu nhiều hơn ${player.difference} suất (tính cả hệ số đội trưởng)`}
                          className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[11px]"
                        >
                          <span className="font-bold">{player.name}</span>
                          <span className={`font-mono font-bold ${TEAM_COLORS[player.team]?.text ?? ""}`}>
                            {player.team} +{player.difference}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {teamLiveScenarios.length > 0 && (
              <div
                role="tablist"
                aria-label="Chọn đội để xem cầu thủ còn lại"
                className="relative grid grid-cols-2 rounded-xl bg-muted p-1"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc((100%_-_0.5rem)_/_2)] rounded-lg bg-background shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `translateX(${activeScenarioTeamIndex * 100}%)` }}
                />
                {teamLiveScenarios.map((team) => {
                  const isActive = activeScenarioTeam?.name === team.name;

                  return (
                    <button
                      key={team.name}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setSelectedScenarioTeam(team.name);
                        setShowAllScenarioPlayers(false);
                      }}
                      className={`relative z-10 min-w-0 rounded-lg px-3 py-2 text-xs font-black transition-colors duration-200 motion-reduce:transition-none ${isActive ? "" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      <span className={`truncate ${isActive ? TEAM_COLORS[team.name]?.text ?? "text-foreground" : ""}`}>
                        {team.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeScenarioTeam && (
              <section className="rounded-2xl border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className={`truncate text-sm font-black ${TEAM_COLORS[activeScenarioTeam.name]?.text ?? "text-foreground"}`}>
                      {activeScenarioTeam.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Cầu thủ còn fixture
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
                    {activeScenarioTeam.remainingScoringSlots} lượt còn đá
                  </span>
                </div>

                {activeScenarioTeam.players.length > 0 ? (
                  <>
                    <ul className="mt-3 divide-y rounded-xl border bg-muted/20 px-3">
                      {visibleScenarioPlayers.map((player) => (
                        <li key={player.element} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">
                              {player.name} <span className="font-mono text-muted-foreground">×{player.copies}</span>
                              {player.captainCopies > 0 && (
                                <span className="ml-1 text-amber-600 dark:text-amber-400">
                                  C{player.captainCopies > 1 ? ` ×${player.captainCopies}` : ""}
                                </span>
                              )}
                            </p>
                            {player.fixtures.length > 0 && (
                              <p className="truncate text-[10px] text-muted-foreground">
                                {player.fixtures.join(" · ")}
                              </p>
                            )}
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${player.liveRemaining.length > 0 ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-background text-muted-foreground"}`}>
                            {player.liveRemaining.length > 0 ? "đang đá" : "chưa đá"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {activeScenarioTeam.players.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllScenarioPlayers((showAll) => !showAll)}
                        className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-xs font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        {showAllScenarioPlayers
                          ? "Thu gọn danh sách"
                          : `Xem thêm ${activeScenarioTeam.players.length - 4} cầu thủ`}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="mt-3 rounded-xl bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
                    Không còn suất tính điểm chưa đá.
                  </p>
                )}
              </section>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Team Weekly Dialog */}
      <Dialog
        open={!!selectedTeamDialog}
        onOpenChange={(open) => {
          if (!open) setSelectedTeamDialog(null);
        }}
      >
        <DialogContent
          bottomSheet
          overlayClassName="!bg-black/40 backdrop-blur-sm"
          onMobileSwipeDown={() => setSelectedTeamDialog(null)}
          className="flex max-h-[88dvh] max-w-none flex-col gap-0 overflow-hidden rounded-t-[1.75rem] border-x-0 border-b-0 p-0 shadow-2xl max-sm:data-[state=closed]:![--tw-exit-scale:1] max-sm:data-[state=closed]:![--tw-exit-translate-x:0] max-sm:data-[state=closed]:![--tw-exit-translate-y:100%] max-sm:data-[state=open]:![--tw-enter-scale:1] max-sm:data-[state=open]:![--tw-enter-translate-x:0] max-sm:data-[state=open]:![--tw-enter-translate-y:100%] [&>button]:right-4 [&>button]:top-4 [&>button]:z-10 [&>button]:rounded-full [&>button]:bg-background/85 [&>button]:p-1 [&>button]:shadow-sm sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
        >
          <div className="shrink-0 border-b bg-background/95 px-4 pb-3 pt-0 backdrop-blur sm:px-6 sm:pt-5">
            <div
              aria-hidden="true"
              data-bottom-sheet-drag-handle
              className="flex h-8 w-full touch-none items-center justify-center sm:hidden"
            >
              <span className="bottom-sheet-drag-indicator" />
            </div>
            <DialogHeader className="pr-10 text-left">
              <DialogTitle className="text-lg font-black tracking-tight">Lịch sử đối đầu</DialogTitle>
              <DialogDescription className="text-xs">
                {headToHead.weeks.length > 0
                  ? `GW ${headToHead.weeks[headToHead.weeks.length - 1].gw} – GW ${headToHead.weeks[0].gw}`
                  : "Chưa có Gameweek hoàn tất"}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-6">
            {/* Overall tally: Vinno 7 – 4 Americano · 1 hòa */}
            <section
              aria-label="Tỉ số tổng"
              className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-2xl border bg-muted/30 px-4 py-3"
            >
              <div className="min-w-0">
                <p className={`truncate text-xs font-bold ${TEAM_COLORS[headToHead.left]?.text ?? ""}`}>{headToHead.left}</p>
                <p className="font-mono text-2xl font-black">{headToHead.leftWins}</p>
              </div>
              <p className="text-center text-[11px] leading-tight text-muted-foreground">
                trận thắng
                {headToHead.draws > 0 && <><br />{headToHead.draws} hòa</>}
              </p>
              <div className="min-w-0 text-right">
                <p className={`truncate text-xs font-bold ${TEAM_COLORS[headToHead.right]?.text ?? ""}`}>{headToHead.right}</p>
                <p className="font-mono text-2xl font-black">{headToHead.rightWins}</p>
              </div>
            </section>

            {headToHead.weeks.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-10 text-center">
                <p className="text-sm font-semibold">Chưa có kết quả đối đầu</p>
                <p className="mt-1 text-xs text-muted-foreground">Kết quả sẽ xuất hiện sau khi Gameweek được chốt điểm.</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border" role="table" aria-label="Tỉ số từng Gameweek">
                <div
                  role="row"
                  className="grid grid-cols-[40px_minmax(0,1fr)_40px_minmax(0,1fr)] items-center gap-1 border-b bg-muted/35 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  <span>GW</span>
                  <span className={TEAM_COLORS[headToHead.left]?.text}>{headToHead.left}</span>
                  <span />
                  <span className={`text-right ${TEAM_COLORS[headToHead.right]?.text ?? ""}`}>{headToHead.right}</span>
                </div>

                {headToHead.weeks.map((week) => {
                  const scoreClass = (side: "left" | "right") => {
                    if (week.winner === "draw") {
                      return "rounded-md bg-amber-500/15 px-2 py-0.5 font-black text-amber-800 dark:text-amber-200";
                    }
                    if (week.winner === side) {
                      return `rounded-md px-2 py-0.5 font-black ${H2H_WIN_CLASS[side]}`;
                    }
                    return "px-2 font-semibold text-muted-foreground";
                  };
                  const trophy = <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Thắng" />;

                  return (
                    <div
                      key={week.gw}
                      role="row"
                      className="grid min-h-10 grid-cols-[40px_minmax(0,1fr)_40px_minmax(0,1fr)] items-center gap-1 border-b px-3 py-2 font-mono text-sm last:border-b-0"
                    >
                      <span className="text-xs font-bold text-muted-foreground">{week.gw}</span>
                      <span className="flex items-center gap-1">
                        <span className={scoreClass("left")}>{week.leftPoints}</span>
                        {week.winner === "left" && trophy}
                      </span>
                      <span className={`text-center font-sans text-[11px] ${week.winner === "draw" ? "font-bold text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>
                        {week.winner === "draw" ? "Hòa" : "–"}
                      </span>
                      <span className="flex items-center justify-end gap-1">
                        {week.winner === "right" && trophy}
                        <span className={scoreClass("right")}>{week.rightPoints}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export type Pick = {
  element: number;
  position: number;
  multiplier: number;
  is_captain: boolean;
  is_vice_captain: boolean;
  stats: any;
  explain: any[];
};

export type LivePlayerData = {
  id: number;
  stats: {
    total_points: number;
    minutes: number;
    goals_scored: number;
    assists: number;
    clean_sheets: number;
    goals_conceded: number;
    own_goals: number;
    penalties_saved: number;
    penalties_missed: number;
    yellow_cards: number;
    red_cards: number;
    saves: number;
    bonus: number;
    bps: number;
  };
  explain: Array<{
    fixture: number;
    stats: Array<{
      identifier: string;
      points: number;
      value: number;
    }>;
  }>;
};

export type PickWithLive = Pick & {
  liveData?: LivePlayerData | null;
  elementName?: string;
  element_type?: number;
  clubName?: string;
  avatar?: string;
  isAutoSubIn?: boolean;
  isAutoSubOut?: boolean;
  autoSubPartnerElement?: number;
  projection?: {
    form: number;
    pointsPerGame: number;
    chanceOfPlaying: number | null;
    /** FPL's own expected points for the current GW (ep_this), null if missing. */
    expectedPoints?: number | null;
  };
};

export type PicksData = {
  active_chip: string | null;
  automatic_subs: any[];
  entry_history: {
    event: number;
    points: number;
    total_points: number;
    rank: number;
    rank_sort: number;
    overall_rank: number;
    bank: number;
    value: number;
    event_transfers: number;
    event_transfers_cost: number;
    points_on_bench: number;
  };
  picks: Pick[];
};

export type PicksDataWithLive = Omit<PicksData, 'picks'> & {
  picks: PickWithLive[];
};

export type Transfer = {
  element_in: number;
  element_in_cost: number;
  element_out: number;
  element_out_cost: number;
  event: number;
  time: string;
};

export type LeaderboardEntry = {
  // Weekly rank is retained for the existing Teams experience.
  rank: number;
  // Official FPL rank inside the classic league, ordered by total points.
  leagueRank: number;
  manager: string;
  teamName: string;
  gwPoint: number;
  eventTotal: number;
  totalPoint: number;
  entry: number;
  transfers: Transfer[];
  team: string | undefined;
  managerAvatar: string | null;
  playedInfo: any;
  picks: PickWithLive[];
  entryHistory: any;
  activeChip: string;
};

export type TeamConfig = {
  name: string;
  entries: number[];
  color: string;
};

export type TeamStats = {
  name: string;
  color: string;
  totalPoints: number;
  averagePoints: number;
  bestRank: number;
  memberCount: number;
  members: LeaderboardEntry[];
  totalPlayed: number;
  totalPlayedMax: number;
};

export enum PlayerMatchStatus {
  NOT_STARTED = 'not_started', // Trận chưa bắt đầu
  PLAYING = 'playing', // Đang thi đấu
  PLAYED = 'played', // Đã thi đấu
  SUBSTITUTE = 'substitute', // Dự bị (không ra sân)
  // SUB_ON = 'sub_on', // Vào sân từ ghế dự bị
  // SUB_OFF = 'sub_off', // Bị thay ra khỏi sân
  UNKNOWN = 'unknown', // Không xác định
}

// Team Weekly Win/Loss types
export type WeeklyTeamResult = {
  name: string;
  points: number;
  result: 'win' | 'loss' | 'mid';
  members: { entryId: number; points: number }[];
};

export type WeeklyResult = {
  gw: number;
  teams: WeeklyTeamResult[];
};

export type TeamRecord = {
  wins: number;
  losses: number;
  mid: number;
};

export type TeamWeeklyData = {
  teamRecords: Record<string, TeamRecord>;
  weeklyResults: WeeklyResult[];
  totalGW: number;
  winLossStartGW: number;
};

export type ManagerGameweekScore = {
  gameweek: number;
  points: number;
  shared: boolean;
};

export type ManagerWeeklyHistory = {
  gameweek: number;
  points: number;
  transferCost: number;
  totalPoints: number;
  leagueRank: number;
  /** FPL overall rank after this GW (null if FPL did not return one). */
  overallRank?: number | null;
  /** Rank of this GW's points among the league members (1 = most points that GW). */
  gameweekRank?: number;
  /** True when another member had the same points that GW (đồng hạng). */
  gameweekRankShared?: boolean;
  /** FPL worldwide rank of this GW's points only. */
  overallGameweekRank?: number | null;
};

export type ManagerGameweekStat = {
  entry: number;
  /** Latest FPL overall rank (may be the live GW). */
  overallRank?: number | null;
  /** Overall rank of the GW before, to show movement. */
  previousOverallRank?: number | null;
  /** GW that overallRank belongs to. */
  overallRankGameweek?: number | null;
  weeklyHistory: ManagerWeeklyHistory[];
  firstWeeks: ManagerGameweekScore[];
  lastWeeks: ManagerGameweekScore[];
  highestScore: number | null;
  highestScoreWeeks: ManagerGameweekScore[];
  lowestScore: number | null;
  lowestScoreWeeks: ManagerGameweekScore[];
};

export type ManagerGameweekStatsData = {
  fromGameweek: number;
  toGameweek: number;
  managers: ManagerGameweekStat[];
};

/** One FPL league row of a manager (from /entry/{id}/ leagues). */
export type ManagerLeagueRank = {
  id: number;
  name: string;
  /** League name as returned by FPL (e.g. "Vietnam", "Man Utd"). */
  displayName: string;
  /** Extra explanation shown under the name (e.g. Second Chance start GW). */
  note: string | null;
  rank: number | null;
  lastRank: number | null;
  rankCount: number | null;
  /** rank / rankCount in %, e.g. 26.9 -> "Top 27%". */
  topPercent: number | null;
};

export type ManagerLeaguesResponse = {
  entry: number;
  teamName: string;
  /** GW the ranks belong to (FPL current_event). */
  gameweek: number | null;
  /** All system leagues, Overall first (private leagues and H2H excluded). */
  leagues: ManagerLeagueRank[];
};

/** One row of a league's top 50 (classic league standings page 1). */
export type LeagueStandingRow = {
  entry: number;
  entryName: string;
  playerName: string;
  rank: number;
  lastRank: number;
  total: number;
  eventTotal: number;
};

export type LeagueTopResponse = {
  league: { id: number; name: string };
  /** Entry of our league member the user came from (used for access checks). */
  via: number;
  results: LeagueStandingRow[];
  currentGW: number;
};

/** A manager's squad for one GW (any manager: our 8 members or a league top 50). */
export type GameweekSquadResponse = {
  entry: LeaderboardEntry;
  /** GW of this squad. */
  gameweek: number;
  /** Current FPL GW (latest selectable). */
  currentGW: number;
  /** First GW the manager had a team (FPL started_event). */
  firstGW: number;
};

/** League shown in the "Top FPL" tab of Managers. */
export type FeaturedLeague = {
  key: "overall" | "vietnam";
  id: number;
  name: string;
  rankCount: number | null;
};

export type FeaturedLeaguesResponse = {
  /** A league member that plays in these leagues (used as `via` for top 50). */
  via: number;
  leagues: FeaturedLeague[];
};

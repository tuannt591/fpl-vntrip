"use client";

import Image from "next/image";
import { useState } from "react";
import { ChevronRight, Trophy } from "lucide-react";

import { FplTopLeaguesTab } from "@/components/fpl-top-leagues-tab";
import { ManagerGameweekStats } from "@/components/manager-gameweek-stats";
import { ManagerWeeklyDetail } from "@/components/manager-weekly-detail";
import { RankChange } from "@/components/ui/rank-change";
import { formatCompactRank, formatRank, getRankMovement } from "@/lib/rank-format";
import type {
  LeaderboardEntry,
  ManagerGameweekStatsData,
} from "@/types/fantasy";

type ManagerLeagueLeaderboardProps = {
  managers: LeaderboardEntry[];
  currentGameweek: number;
  myEntryId?: number;
  managerGameweekStats?: ManagerGameweekStatsData | null;
};

function getRankClass(rank: number, isLast: boolean) {
  if (rank === 1) return "bg-amber-400/20 text-amber-800 ring-1 ring-amber-500/25 dark:text-amber-200";
  if (isLast) return "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/25 dark:text-rose-300";
  return "bg-muted text-muted-foreground";
}

function getRowClass(rank: number, isLast: boolean) {
  if (rank === 1) return "border-l-2 border-l-amber-500 bg-amber-500/[0.07] dark:bg-amber-500/[0.1]";
  if (isLast) return "border-l-2 border-l-rose-500 bg-rose-500/[0.06] dark:bg-rose-500/[0.1]";
  return "";
}

export function ManagerLeagueLeaderboard({
  managers,
  currentGameweek,
  myEntryId,
  managerGameweekStats,
}: ManagerLeagueLeaderboardProps) {
  const [view, setView] = useState<"standings" | "gameweek-stats" | "top-fpl">("standings");
  const [selectedEntryId, setSelectedEntryId] = useState<number | null>(null);
  const rankedManagers = [...managers].sort(
    (first, second) => first.leagueRank - second.leagueRank,
  );
  const gameweekRange = managerGameweekStats?.toGameweek
    ? `GW ${managerGameweekStats.fromGameweek}–${managerGameweekStats.toGameweek}`
    : "Chưa có Gameweek hoàn tất";

  return (
    <section className="scroll-mt-[calc(4rem+env(safe-area-inset-top))] overflow-clip rounded-2xl border bg-card shadow-sm md:scroll-mt-4">
      <div className="flex flex-col gap-3 border-b bg-muted/25 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Trophy className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-black tracking-tight sm:text-base">Managers</h2>
            <p className="truncate text-[10px] text-muted-foreground sm:text-xs">
              {view === "standings"
                ? `Theo tổng điểm mùa · ${rankedManagers.length} manager · GW ${currentGameweek}`
                : view === "gameweek-stats"
                  ? `Nhất & Bét tuần · ${gameweekRange}`
                  : "Top 50 Overall & Vietnam"}
            </p>
          </div>
        </div>
        <div
          role="tablist"
          aria-label="Chế độ xem manager"
          className="grid w-full shrink-0 grid-cols-3 rounded-xl bg-muted p-1 text-[11px] font-bold sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "standings"}
            onClick={() => setView("standings")}
            className={`rounded-lg px-2.5 py-1.5 transition-colors ${view === "standings" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            Bảng xếp hạng
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "gameweek-stats"}
            onClick={() => setView("gameweek-stats")}
            className={`rounded-lg px-2.5 py-1.5 transition-colors ${view === "gameweek-stats" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            Nhất &amp; Bét GW
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "top-fpl"}
            onClick={() => setView("top-fpl")}
            className={`rounded-lg px-2.5 py-1.5 transition-colors ${view === "top-fpl" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            Top FPL
          </button>
        </div>
      </div>

      {view === "top-fpl" ? (
        <FplTopLeaguesTab memberEntries={managers.map((manager) => manager.entry)} />
      ) : view === "gameweek-stats" ? (
        <ManagerGameweekStats
          embedded
          managers={managers}
          stats={managerGameweekStats}
          myEntryId={myEntryId}
        />
      ) : rankedManagers.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          Chưa có dữ liệu manager.
        </p>
      ) : (
        <div role="table" aria-label="Bảng xếp hạng manager theo tổng điểm">
          <div
            role="row"
            className="grid grid-cols-[34px_minmax(0,1fr)_44px_56px] items-center gap-2 border-b bg-muted/20 px-3 py-2 text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:grid-cols-[42px_minmax(0,1fr)_64px_76px] sm:px-4 sm:text-[10px]"
          >
            <span>Hạng</span>
            <span>Manager</span>
            <span className="text-right">GW</span>
            <span className="text-right">Total</span>
          </div>

          {rankedManagers.map((manager, index) => {
            const isLast = index === rankedManagers.length - 1;
            const isMe = myEntryId === manager.entry;
            const rankStats = managerGameweekStats?.managers.find(
              (item) => item.entry === manager.entry,
            );
            const overallRank = rankStats?.overallRank ?? null;

            return (
              <button
                type="button"
                key={manager.entry}
                role="row"
                aria-label={isMe ? `${manager.teamName}, manager của bạn` : undefined}
                onClick={() => {
                  setSelectedEntryId(manager.entry);
                }}
                className={`group grid min-h-[61px] w-full grid-cols-[34px_minmax(0,1fr)_44px_56px] items-center gap-2 border-b px-3 py-2.5 text-left transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset last:border-b-0 sm:grid-cols-[42px_minmax(0,1fr)_64px_76px] sm:px-4 ${isMe ? "border-l-2 border-l-primary bg-primary/10 shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.2)]" : getRowClass(manager.leagueRank, isLast)}`}
              >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg font-mono text-[10px] font-black sm:h-8 sm:w-8 sm:text-xs ${getRankClass(manager.leagueRank, isLast)}`}
                aria-label={`Hạng ${manager.leagueRank}`}
              >
                {manager.leagueRank}
              </span>

              <div className="flex min-w-0 items-center gap-2">
                {manager.managerAvatar ? (
                  <Image
                    src={manager.managerAvatar}
                    alt=""
                    width={32}
                    height={32}
                    className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-border sm:h-8 sm:w-8"
                    unoptimized
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-black text-primary ring-1 ring-primary/10 sm:h-8 sm:w-8"
                  >
                    {manager.manager.charAt(0).toLocaleUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="truncate text-xs font-semibold sm:text-sm">{manager.teamName}</p>
                    {isMe && (
                      <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-primary-foreground">
                        Bạn
                      </span>
                    )}
                  </div>
                  <div className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground sm:text-xs">
                    <p className="min-w-0 flex-1 truncate">{manager.manager}</p>
                    {overallRank && (
                      <span
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted/70 px-1 py-0.5 text-[9px] sm:text-[10px]"
                        title={`Hạng Overall FPL: ${formatRank(overallRank)}`}
                      >
                        <span className="font-bold text-muted-foreground">OR</span>
                        <span className="font-mono font-bold text-foreground">{formatCompactRank(overallRank)}</span>
                        <RankChange
                          movement={getRankMovement(overallRank, rankStats?.previousOverallRank)}
                          className="text-[9px] sm:text-[10px]"
                        />
                      </span>
                    )}
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1 py-0.5 text-[9px] font-bold text-primary transition-colors group-hover:bg-primary/10 group-hover:text-primary group-focus-visible:bg-primary/10">
                      <span className="hidden sm:inline">Chi tiết</span>
                      <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      <span className="sr-only">Xem chi tiết manager</span>
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-right font-mono text-xs font-bold text-foreground sm:text-sm">
                {manager.eventTotal.toLocaleString()}
              </p>
              <p className="text-right font-mono text-sm font-black tracking-tight text-emerald-700 dark:text-emerald-400 sm:text-base">
                {manager.totalPoint.toLocaleString()}
              </p>
              </button>
            );
          })}
        </div>
      )}
      <ManagerWeeklyDetail
        managers={managers}
        stats={managerGameweekStats}
        selectedEntryId={selectedEntryId}
        onClose={() => setSelectedEntryId(null)}
      />
    </section>
  );
}

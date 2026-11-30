"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { GameweekSquadView } from "@/components/gameweek-squad-view";
import { ManagerLeagueRanks } from "@/components/manager-league-ranks";
import { getCachedMemberSquad, loadMemberSquad } from "@/lib/tab-data";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  LeaderboardEntry,
  ManagerGameweekStatsData,
  ManagerWeeklyHistory,
} from "@/types/fantasy";
import { formatCompactRank, formatRank } from "@/lib/rank-format";

type ManagerWeeklyDetailProps = {
  managers: LeaderboardEntry[];
  stats: ManagerGameweekStatsData | null | undefined;
  selectedEntryId: number | null;
  onClose: () => void;
};

function ManagerAvatar({ manager }: { manager: LeaderboardEntry }) {
  if (manager.managerAvatar) {
    return (
      <Image
        src={manager.managerAvatar}
        alt=""
        width={44}
        height={44}
        unoptimized
        className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-border"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-black text-primary ring-1 ring-primary/10"
    >
      {manager.manager.charAt(0).toLocaleUpperCase()}
    </span>
  );
}

type RankMode = "group" | "overall";

/**
 * Rank of each GW on its own over the whole season (all finalised GWs).
 * The y-axis is inverted (rank 1 on top).
 * - group: rank of that GW's points among our league members (fixed 1..N axis)
 * - overall: FPL worldwide rank of that GW's points (axis fitted to the season)
 */
function ManagerRankChart({
  weeks,
  groupSize,
}: {
  weeks: ManagerWeeklyHistory[];
  groupSize: number;
}) {
  const [mode, setMode] = useState<RankMode>("group");
  const visibleWeeks = weeks;
  const count = visibleWeeks.length;
  // With many GWs only label every few weeks on the x-axis (always first & last).
  const labelStep = count <= 8 ? 1 : count <= 16 ? 2 : count <= 24 ? 4 : 5;
  const showGwLabel = (index: number) =>
    index === 0 ||
    index === count - 1 ||
    (index % labelStep === 0 && count - 1 - index >= labelStep / 2);
  const rankOf = (week: ManagerWeeklyHistory) =>
    mode === "group" ? week.gameweekRank ?? null : week.overallGameweekRank ?? null;
  const ranked = visibleWeeks
    .map((week) => ({ week, rank: rankOf(week) }))
    .filter((item): item is { week: ManagerWeeklyHistory; rank: number } => typeof item.rank === "number" && item.rank > 0);

  const chartWidth = 340;
  // Taller plot so the 8 rank lines (#1..#8) are ~18 units apart.
  // Same height in both modes so switching does not move the layout.
  const chartHeight = 206;
  const plot = { left: 44, right: 14, top: 22, bottom: 34 };
  const plotWidth = chartWidth - plot.left - plot.right;
  const plotHeight = chartHeight - plot.top - plot.bottom;
  // Keep points away from the y-axis labels and the plot edges so the
  // value labels above / beside them never overlap the axis text.
  const insetX = 16;
  const insetY = 10;
  const xAt = (index: number) =>
    count === 1
      ? plot.left + plotWidth / 2
      : plot.left + insetX + (index / (count - 1)) * (plotWidth - insetX * 2);

  // Axis: best rank on top.
  let best: number;
  let worst: number;
  if (mode === "group") {
    best = 1;
    worst = Math.max(groupSize, 2);
  } else {
    const ranks = ranked.map((item) => item.rank);
    // Axis = the real best / worst rank of the season (insetY gives the breathing room),
    // so the tick labels are meaningful values instead of padded ones like "484K".
    best = ranks.length ? Math.min(...ranks) : 1;
    worst = ranks.length ? Math.max(...ranks) : 2;
  }
  const range = Math.max(worst - best, 1);
  const toY = (rank: number) => plot.top + insetY + ((rank - best) / range) * (plotHeight - insetY * 2);

  // Group: one grid line per rank (#1..#N) so every dot sits exactly on a line.
  // Overall: 5 evenly spaced lines between the best and worst rank of the season.
  const ticks =
    mode === "group"
      ? Array.from({ length: worst }, (_, index) => index + 1)
      : Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map((share) => Math.round(best + share * (worst - best)))));
  const formatTick = (rank: number) => (mode === "group" ? `#${rank}` : formatCompactRank(rank));

  const points = ranked.map((item) => {
    const index = visibleWeeks.indexOf(item.week);
    return {
      gameweek: item.week.gameweek,
      rank: item.rank,
      shared: mode === "group" && item.week.gameweekRankShared === true,
      x: xAt(index),
      y: toY(item.rank),
    };
  });
  const linePath = points.map((point) => `${point.x},${point.y}`).join(" ");
  const bestRank = points.length ? Math.min(...points.map((point) => point.rank)) : null;
  const bestIndex = points.findIndex((point) => point.rank === bestRank);
  // Rank labels: all points when few, otherwise first, last and best only.
  const showRankLabel = (index: number) =>
    points.length <= 8 || index === 0 || index === points.length - 1 || index === bestIndex;
  const radius = points.length > 24 ? 2.25 : points.length > 12 ? 2.75 : 3.25;
  // Put a label below its point when the line arrives from above (or there is
  // no room on top), so it never sits on the line or the neighbouring point.
  const labelBelow = (index: number) => {
    const point = points[index];
    if (point.y - 8 < plot.top) return true;
    const neighbour =
      index === points.length - 1 ? points[index - 1] : index === 0 ? points[index + 1] : undefined;
    return Boolean(neighbour && neighbour.y < point.y - 2);
  };

  if (visibleWeeks.length === 0) return null;

  return (
    <section aria-label="Biểu đồ xếp hạng theo Gameweek">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black">Xếp hạng từng GW</h3>
          <p className="truncate text-[10px] text-muted-foreground">
            Hạng điểm của riêng mỗi GW · GW {visibleWeeks[0].gameweek}–{visibleWeeks[count - 1].gameweek}
            {bestRank !== null && <> · cao nhất {mode === "group" ? `#${bestRank}` : formatRank(bestRank)}</>}
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Chọn loại xếp hạng"
          className="grid shrink-0 grid-cols-2 rounded-lg bg-muted p-0.5 text-[10px] font-bold"
        >
          {([
            ["group", "Nhóm"],
            ["overall", "Overall"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={`rounded-md px-2.5 py-1 transition-colors ${mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-gradient-to-b from-primary/[0.08] via-transparent to-muted/[0.15] px-1 py-1">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-auto w-full"
          role="img"
          aria-label={mode === "group" ? "Hạng điểm từng Gameweek trong nhóm" : "Hạng điểm từng Gameweek toàn cầu"}
        >
          {ticks.map((tick) => {
            const y = toY(tick);
            return (
              <g key={tick}>
                <line x1={plot.left} x2={chartWidth - plot.right} y1={y} y2={y} className="stroke-border/70" strokeWidth="1" />
                <text x={plot.left - 8} y={y} dy="0.35em" textAnchor="end" className="fill-muted-foreground text-[10px] font-medium">
                  {formatTick(tick)}
                </text>
              </g>
            );
          })}
          {points.length > 1 && (
            <polyline points={linePath} fill="none" className="stroke-primary" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          )}
          {visibleWeeks.map((week, index) => {
            if (!showGwLabel(index)) return null;
            const x = xAt(index);
            return (
              <text key={week.gameweek} x={x} y={chartHeight - 12} textAnchor="middle" className="fill-muted-foreground text-[10px] font-medium">
                {count > 8 ? week.gameweek : `GW ${week.gameweek}`}
              </text>
            );
          })}
          {points.map((point, index) => (
            <g key={point.gameweek}>
              <title>{`GW ${point.gameweek}: hạng ${mode === "group" ? `#${point.rank}` : formatRank(point.rank)}${point.shared ? " (đồng hạng)" : ""}`}</title>
              <circle cx={point.x} cy={point.y} r={radius} className="fill-background stroke-primary" strokeWidth={1.5} />
              {showRankLabel(index) && (
                <text
                  x={point.x}
                  y={labelBelow(index) ? point.y + 14 : point.y - 7}
                  textAnchor={
                    points.length > 1 && index === 0
                      ? "start"
                      : points.length > 1 && index === points.length - 1
                        ? "end"
                        : "middle"
                  }
                  dx={points.length > 1 && index === 0 ? -4 : points.length > 1 && index === points.length - 1 ? 4 : 0}
                  className="fill-foreground text-[10px] font-black"
                  paintOrder="stroke"
                  stroke="hsl(var(--background))"
                  strokeWidth={3}
                  strokeLinejoin="round"
                >
                  {mode === "group" ? `#${point.rank}` : formatCompactRank(point.rank)}
                </text>
              )}
            </g>
          ))}
          {points.length === 0 && (
            <text x={chartWidth / 2} y={chartHeight / 2} textAnchor="middle" className="fill-muted-foreground text-[11px]">
              Chưa có dữ liệu hạng
            </text>
          )}
        </svg>
      </div>
    </section>
  );
}

function ManagerWeeklyHistoryTable({
  weeks,
  page,
  totalPages,
  onPageChange,
}: {
  weeks: ManagerWeeklyHistory[];
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  const firstGameweek = weeks[0]?.gameweek;
  const lastGameweek = weeks[weeks.length - 1]?.gameweek;
  const rangeLabel = firstGameweek && lastGameweek
    ? firstGameweek === lastGameweek ? `GW ${firstGameweek}` : `GW ${firstGameweek}–${lastGameweek}`
    : "—";

  return (
    <section aria-label="Lịch sử điểm từng Gameweek">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black">Lịch sử Gameweek</h3>
          <p className="text-[10px] text-muted-foreground">Điểm đã trừ hit chuyển nhượng</p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border bg-muted/30 p-0.5" aria-label="Chọn cụm Gameweek">
          <button type="button" aria-label="Xem các Gameweek cũ hơn" disabled={page >= totalPages - 1} onClick={() => onPageChange(page + 1)} className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-35">
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          </button>
          <span aria-live="polite" className="min-w-[60px] text-center font-mono text-[10px] font-black text-foreground">{rangeLabel}</span>
          <button type="button" aria-label="Xem các Gameweek mới hơn" disabled={page === 0} onClick={() => onPageChange(page - 1)} className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-35">
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border">
        <div className="grid grid-cols-[42px_minmax(0,1fr)_64px_44px] items-center gap-2 border-b bg-muted/35 px-3 py-2 text-[9px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          <span>GW</span><span>Điểm</span><span className="text-right" title="Hạng Overall FPL">OR</span><span className="text-right">Hạng</span>
        </div>
        {[...weeks].reverse().map((week) => (
          <div key={week.gameweek} className="grid min-h-10 grid-cols-[42px_minmax(0,1fr)_64px_44px] items-center gap-2 border-b px-3 py-2 last:border-b-0">
            <span className="font-mono text-xs font-black">{week.gameweek}</span>
            <span className="min-w-0 font-mono text-sm font-black text-foreground">
              {week.points.toLocaleString()}
              {week.transferCost > 0 && <span className="ml-1.5 rounded bg-destructive/10 px-1 py-0.5 font-sans text-[9px] font-bold text-destructive">−{week.transferCost}</span>}
            </span>
            <span className="text-right font-mono text-[11px] font-bold text-muted-foreground" title={week.overallRank ? `Hạng Overall: ${formatRank(week.overallRank)}` : undefined}>
              {week.overallRank ? formatCompactRank(week.overallRank) : "—"}
            </span>
            <span className="justify-self-end rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-black text-muted-foreground">#{week.leagueRank}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ManagerWeeklyDetail({ managers, stats, selectedEntryId, onClose }: ManagerWeeklyDetailProps) {
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"weekly" | "squad" | "leagues">("weekly");
  const manager = managers.find((item) => item.entry === selectedEntryId) ?? null;
  const managerStats = manager ? stats?.managers.find((item) => item.entry === manager.entry) ?? null : null;
  const weeklyHistory = managerStats?.weeklyHistory ?? [];
  const totalPages = Math.max(Math.ceil(weeklyHistory.length / 8), 1);
  const visiblePage = Math.min(page, totalPages - 1);
  const start = Math.max(0, weeklyHistory.length - (visiblePage + 1) * 8);
  const pageWeeks = weeklyHistory.slice(start, weeklyHistory.length - visiblePage * 8);

  useEffect(() => {
    setPage(0);
    setView("weekly");
  }, [selectedEntryId]);

  if (!manager || !managerStats) return null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        bottomSheet
        overlayClassName="!bg-black/35 backdrop-blur-sm"
        onMobileSwipeDown={onClose}
        className="h-[86dvh] max-h-[86dvh] rounded-t-3xl border-x-0 border-b-0 max-sm:data-[state=closed]:![--tw-exit-scale:1] max-sm:data-[state=closed]:![--tw-exit-translate-x:0] max-sm:data-[state=closed]:![--tw-exit-translate-y:100%] max-sm:data-[state=open]:![--tw-enter-scale:1] max-sm:data-[state=open]:![--tw-enter-translate-x:0] max-sm:data-[state=open]:![--tw-enter-translate-y:100%] sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:h-[min(85dvh,760px)] sm:max-h-[85dvh] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border"
      >
        <div className="shrink-0 border-b bg-gradient-to-br from-primary/[0.14] via-primary/[0.045] to-transparent px-4 pb-4 pt-0 sm:px-6 sm:pb-5 sm:pt-5">
          <div aria-hidden data-bottom-sheet-drag-handle className="flex h-8 w-full touch-none items-center justify-center sm:hidden"><span className="bottom-sheet-drag-indicator" /></div>
          <DialogHeader className="pr-9 text-left">
            <div className="flex min-w-0 items-center gap-2.5">
              <ManagerAvatar manager={manager} />
              <div className="min-w-0"><DialogTitle className="truncate">{manager.teamName}</DialogTitle><DialogDescription className="truncate">{manager.manager}</DialogDescription></div>
            </div>
          </DialogHeader>
          <div
            role="tablist"
            aria-label="Chọn nội dung chi tiết manager"
            className="mt-3 grid grid-cols-3 rounded-xl bg-muted p-1 text-[11px] font-bold"
          >
            {([
              ["weekly", "Điểm theo GW"],
              ["squad", "Đội hình"],
              ["leagues", "Thứ hạng FPL"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={view === value}
                onClick={() => setView(value)}
                className={`truncate rounded-lg px-1.5 py-1.5 transition-colors ${view === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:py-5">
          {view === "leagues" ? (
            <ManagerLeagueRanks entryId={manager.entry} />
          ) : view === "squad" ? (
            <GameweekSquadView
              key={manager.entry}
              scopeKey={`member:${manager.entry}`}
              readCache={(gw) => getCachedMemberSquad(manager.entry, gw)}
              load={(gw, force) => loadMemberSquad(manager.entry, gw, force)}
            />
          ) : (
            <>
              <ManagerRankChart weeks={weeklyHistory} groupSize={stats?.managers.length ?? 8} />
              <ManagerWeeklyHistoryTable weeks={pageWeeks} page={visiblePage} totalPages={totalPages} onPageChange={setPage} />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

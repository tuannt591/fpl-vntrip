"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Info, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GameweekSquadView } from "@/components/gameweek-squad-view";
import { RankChange } from "@/components/ui/rank-change";
import { formatRank, getRankMovement } from "@/lib/rank-format";
import {
  getCachedLeagueEntrySquad,
  getCachedLeagueTop,
  loadLeagueEntrySquad,
  loadLeagueTop,
} from "@/lib/tab-data";
import type { LeagueStandingRow, LeagueTopResponse } from "@/types/fantasy";

const SHEET_CLASS =
  "h-[86dvh] max-h-[86dvh] rounded-t-3xl border-x-0 border-b-0 max-sm:data-[state=closed]:![--tw-exit-scale:1] max-sm:data-[state=closed]:![--tw-exit-translate-x:0] max-sm:data-[state=closed]:![--tw-exit-translate-y:100%] max-sm:data-[state=open]:![--tw-enter-scale:1] max-sm:data-[state=open]:![--tw-enter-translate-x:0] max-sm:data-[state=open]:![--tw-enter-translate-y:100%] sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:h-[min(85dvh,760px)] sm:max-h-[85dvh] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border";

/** Bottom-sheet shell shared by the league and squad sheets. */
function Sheet({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        bottomSheet
        overlayClassName="!bg-black/35 backdrop-blur-sm"
        onMobileSwipeDown={onClose}
        className={SHEET_CLASS}
      >
        <div className="shrink-0 border-b bg-gradient-to-br from-primary/[0.14] via-primary/[0.045] to-transparent px-4 pb-4 pt-0 sm:px-6 sm:pb-5 sm:pt-5">
          <div aria-hidden data-bottom-sheet-drag-handle className="flex h-8 w-full touch-none items-center justify-center sm:hidden">
            <span className="bottom-sheet-drag-indicator" />
          </div>
          <DialogHeader className="pr-9 text-left">
            <DialogTitle className="truncate">{title}</DialogTitle>
            <DialogDescription className="truncate">{description}</DialogDescription>
          </DialogHeader>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:py-4">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.05] p-4 text-center text-sm text-destructive">
      <p>{message}</p>
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        Thử lại
      </Button>
    </div>
  );
}

/** Generic loader hook for the two sheets (client cache + retry). */
function useSheetData<T>(
  key: string,
  readCache: () => { data: T } | null,
  load: (force: boolean) => Promise<T>,
) {
  const [data, setData] = useState<T | null>(() => readCache()?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setData(readCache()?.data ?? null);
    load(reloadKey > 0)
      .then((result) => !cancelled && setData(result))
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được dữ liệu.");
      });
    return () => {
      cancelled = true;
    };
    // readCache/load are derived from `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadKey]);

  return { data, error, retry: () => setReloadKey((value) => value + 1) };
}

export function LeagueEntrySquadSheet({
  leagueId,
  row,
  via,
  onClose,
}: {
  leagueId: number;
  row: LeagueStandingRow;
  via: number;
  onClose: () => void;
}) {
  return (
    <Sheet
      title={row.entryName}
      description={`${row.playerName} · Hạng ${formatRank(row.rank)}`}
      onClose={onClose}
    >
      <GameweekSquadView
        scopeKey={`league:${leagueId}:${row.entry}:${via}`}
        readCache={(gw) => getCachedLeagueEntrySquad(leagueId, row.entry, via, gw)}
        load={(gw, force) => loadLeagueEntrySquad(leagueId, row.entry, via, gw, force)}
      />
    </Sheet>
  );
}

const STANDINGS_GRID = "grid grid-cols-[52px_minmax(0,1fr)_36px_48px] items-center gap-2";

/** Placeholder rows with the same height as real standings rows. */
function StandingsSkeletonRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, row) => (
        <div key={row} className={`${STANDINGS_GRID} min-h-12 border-b px-3 py-2 last:border-b-0`}>
          <div className="space-y-1">
            <Skeleton className="h-3 w-8" />
            <Skeleton className="h-2.5 w-6" />
          </div>
          <div className="space-y-1">
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
          <Skeleton className="ml-auto h-3 w-5" />
          <Skeleton className="ml-auto h-3 w-9" />
        </div>
      ))}
    </>
  );
}

/** Loading state of the whole panel (info note + header + rows). */
export function LeagueTopSkeleton({ rows = 14 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Đang tải top 50">
      <Skeleton className="mb-3 h-[34px] rounded-xl" />
      <div className="overflow-hidden rounded-2xl border">
        <div className={`${STANDINGS_GRID} border-b bg-muted/35 px-3 py-2`}>
          <Skeleton className="h-2.5 w-8" />
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="ml-auto h-2.5 w-5" />
          <Skeleton className="ml-auto h-2.5 w-8" />
        </div>
        <StandingsSkeletonRows count={rows} />
      </div>
    </div>
  );
}

/**
 * Info note + top-50 table of a league (with loading / error states).
 * Used inside the league sheet and in the "Top FPL" tab of Managers.
 *
 * `stickyClassName` makes the column header stick while scrolling
 * (e.g. "top-0" inside a sheet's scroll area).
 */
export function LeagueTop50Panel({
  leagueId,
  leagueName,
  via,
  rankCount,
  highlightEntries,
  highlightLabel,
  onSelect,
  stickyClassName,
}: {
  leagueId: number;
  leagueName: string;
  /** League member used for the access check. */
  via: number;
  rankCount: number | null;
  /** Entries to highlight (our members). */
  highlightEntries: number[];
  /** Optional badge next to highlighted rows, e.g. "Nhóm". */
  highlightLabel?: string;
  onSelect: (row: LeagueStandingRow) => void;
  stickyClassName?: string;
}) {
  const { data, error, retry } = useSheetData<LeagueTopResponse>(
    `${leagueId}:${via}`,
    () => getCachedLeagueTop(leagueId, via),
    (force) => loadLeagueTop(leagueId, via, force),
  );
  const rows = data?.results ?? [];

  return (
    <>
      <div className="mb-3 flex items-start gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <p>
          Chỉ hiển thị <strong className="font-semibold text-foreground">top 50</strong> của league
          {rankCount !== null && <> (trên tổng {formatRank(rankCount)} người)</>}.
        </p>
      </div>

      {/* overflow-clip (not hidden) so the sticky header keeps working */}
      <div className="overflow-clip rounded-2xl border" role="table" aria-label={`Top 50 ${leagueName}`}>
        <div className={stickyClassName ? `sticky z-10 bg-card ${stickyClassName}` : undefined}>
          <div
            role="row"
            className={`${STANDINGS_GRID} border-b bg-muted/35 px-3 py-2 text-[9px] font-bold uppercase tracking-[0.08em] text-muted-foreground`}
          >
            <span>Hạng</span>
            <span>Đội / Manager</span>
            <span className="text-right">GW</span>
            <span className="text-right">Tổng</span>
          </div>
        </div>

        {data ? (
          rows.map((row) => {
            const isHighlighted = highlightEntries.includes(row.entry);
            return (
              <button
                type="button"
                role="row"
                key={row.entry}
                onClick={() => onSelect(row)}
                aria-current={isHighlighted ? "true" : undefined}
                className={`group ${STANDINGS_GRID} min-h-12 w-full border-b px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${isHighlighted ? "border-l-2 border-l-primary bg-primary/10" : ""}`}
              >
                <span className="flex flex-col items-start gap-0.5">
                  <span className="font-mono text-xs font-black">{formatRank(row.rank)}</span>
                  <span className="text-[9px]">
                    <RankChange movement={getRankMovement(row.rank, row.lastRank)} />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 truncate text-xs font-semibold">{row.entryName}</span>
                    {isHighlighted && highlightLabel && (
                      <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-black uppercase text-primary-foreground">
                        {highlightLabel}
                      </span>
                    )}
                  </span>
                  <span className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
                    <span className="min-w-0 truncate">{row.playerName}</span>
                    <ChevronRight className="h-3 w-3 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
                <span className="text-right font-mono text-xs font-bold">{row.eventTotal}</span>
                <span className="text-right font-mono text-xs font-black text-emerald-700 dark:text-emerald-400">
                  {formatRank(row.total)}
                </span>
              </button>
            );
          })
        ) : error ? (
          <div className="p-3">
            <ErrorBox message={error} onRetry={retry} />
          </div>
        ) : (
          <div aria-busy="true" aria-label="Đang tải top 50">
            <StandingsSkeletonRows count={14} />
          </div>
        )}

      </div>
    </>
  );
}

export function LeagueTopSheet({
  leagueId,
  leagueName,
  via,
  rankCount,
  onClose,
}: {
  leagueId: number;
  leagueName: string;
  /** Our league member the user came from (access check + highlight). */
  via: number;
  /** Number of managers in the league. */
  rankCount: number | null;
  onClose: () => void;
}) {
  const [selectedRow, setSelectedRow] = useState<LeagueStandingRow | null>(null);

  return (
    <>
      <Sheet title={leagueName} description="Top 50 · chạm manager để xem đội hình" onClose={onClose}>
        <LeagueTop50Panel
          leagueId={leagueId}
          leagueName={leagueName}
          via={via}
          rankCount={rankCount}
          highlightEntries={[via]}
          onSelect={setSelectedRow}
          stickyClassName="top-0"
        />
      </Sheet>

      {selectedRow && (
        <LeagueEntrySquadSheet
          leagueId={leagueId}
          row={selectedRow}
          via={via}
          onClose={() => setSelectedRow(null)}
        />
      )}
    </>
  );
}

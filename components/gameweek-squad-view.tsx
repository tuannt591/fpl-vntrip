"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ManagerAccordionList } from "@/components/ui/manager-accordion-list";
import { Skeleton } from "@/components/ui/skeleton";
import type { GameweekSquadResponse } from "@/types/fantasy";

type GameweekSquadViewProps = {
  /** Identifies the manager; render with key={…} so a new manager starts fresh. */
  scopeKey: string;
  readCache: (gw: number | null) => { data: GameweekSquadResponse } | null;
  load: (gw: number | null, force: boolean) => Promise<GameweekSquadResponse>;
};

const STARTER_SLOTS = Array.from({ length: 11 }, (_, index) => index);
const BENCH_SLOTS = [0, 1, 2, 3];

/** Same boxes/heights as the GW selector, so nothing moves when it appears. */
function GameweekNavSkeleton() {
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2" aria-hidden>
      <Skeleton className="h-8 w-8 rounded-md" />
      <Skeleton className="h-8 rounded-lg" />
      <Skeleton className="h-8 w-8 rounded-md" />
    </div>
  );
}

/** Mirrors an opened ManagerAccordionList item (header + 11 starters + bench). */
function SquadSkeleton() {
  return (
    <div className="px-2 py-1 sm:px-3" aria-busy="true" aria-label="Đang tải đội hình">
      <div className="my-2 space-y-3 rounded-2xl border bg-card px-2 py-2.5 sm:px-2.5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-7 shrink-0 rounded-full sm:h-8 sm:w-8" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="ml-auto h-3 w-10" />
            <Skeleton className="h-5 w-8" />
          </div>
        </div>
        <Skeleton className="h-3 w-48" />
        <div className="flex items-start justify-between gap-3 px-1">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-2.5 w-36" />
          </div>
          <Skeleton className="h-8 w-40 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border p-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {STARTER_SLOTS.map((slot) => (
            <Skeleton key={slot} className="h-[34px] rounded-xl sm:h-[38px]" />
          ))}
        </div>
        <div className="flex items-center justify-between px-1">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-12" />
            <Skeleton className="h-2.5 w-28" />
          </div>
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border p-1.5 sm:grid-cols-4">
          {BENCH_SLOTS.map((slot) => (
            <Skeleton key={slot} className="h-[28px] rounded-xl sm:h-[32px]" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * A manager's squad with a GW selector (‹ GW ▾ ›). Starts at the current GW;
 * the range comes from the first response (started_event .. current GW).
 * Used for both our 8 members and league top-50 managers.
 */
export function GameweekSquadView({ scopeKey, readCache, load }: GameweekSquadViewProps) {
  // null = current GW (server default) until the first response tells us the number.
  const [gw, setGw] = useState<number | null>(null);
  const [data, setData] = useState<GameweekSquadResponse | null>(() => readCache(null)?.data ?? null);
  const [range, setRange] = useState<{ first: number; current: number } | null>(() => {
    const cached = readCache(null)?.data;
    return cached ? { first: cached.firstGW, current: cached.currentGW } : null;
  });
  // Last squad shown: kept on screen (dimmed) while another GW loads, so the
  // layout does not collapse into a skeleton and jump back.
  const [lastShown, setLastShown] = useState<GameweekSquadResponse | null>(
    () => readCache(null)?.data ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setData(readCache(gw)?.data ?? null);

    load(gw, reloadKey > 0)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLastShown(result);
        setRange({ first: result.firstGW, current: result.currentGW });
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được đội hình.");
      });

    return () => {
      cancelled = true;
    };
    // readCache/load are bound to scopeKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, gw, reloadKey]);

  const selectedGw = gw ?? range?.current ?? null;
  const goTo = (next: number) => {
    if (!range) return;
    setGw(Math.min(Math.max(next, range.first), range.current));
  };
  // Only show data that belongs to the selected GW (avoid flashing another GW).
  const visibleData = data && (selectedGw === null || data.gameweek === selectedGw) ? data : null;
  const isSwitching = !visibleData && !error && lastShown !== null;

  return (
    <div className="space-y-3">
      {!range || selectedGw === null ? (
        <GameweekNavSkeleton />
      ) : (
        <nav
          aria-label="Chọn Gameweek"
          className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2"
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Gameweek trước"
            onClick={() => goTo(selectedGw - 1)}
            disabled={selectedGw <= range.first}
            className="h-8 w-8 p-0"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </Button>

          <label className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg border bg-muted/40 px-2">
            <select
              aria-label="Chọn Gameweek"
              value={selectedGw}
              onChange={(event) => goTo(Number(event.target.value))}
              className="min-w-0 cursor-pointer bg-transparent font-mono text-sm font-bold outline-none"
            >
              {Array.from(
                { length: range.current - range.first + 1 },
                (_, index) => range.current - index,
              ).map((option) => (
                <option key={option} value={option}>
                  GW {option}
                </option>
              ))}
            </select>
            {selectedGw === range.current && (
              <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                Hiện tại
              </span>
            )}
          </label>

          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Gameweek sau"
            onClick={() => goTo(selectedGw + 1)}
            disabled={selectedGw >= range.current}
            className="h-8 w-8 p-0"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
        </nav>
      )}

      {visibleData || isSwitching ? (
        <div
          aria-busy={isSwitching}
          className={`relative transition-opacity ${isSwitching ? "pointer-events-none opacity-50" : ""}`}
        >
          <ManagerAccordionList
            key={`${scopeKey}:${(visibleData ?? lastShown)!.gameweek}`}
            managers={[(visibleData ?? lastShown)!.entry]}
            defaultOpenItems={[String((visibleData ?? lastShown)!.entry.entry)]}
            showRank={false}
          />
          {isSwitching && (
            <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground shadow-sm">
              Đang tải GW {selectedGw}…
            </span>
          )}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.05] p-4 text-center text-sm text-destructive">
          <p>{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setReloadKey((value) => value + 1)}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Thử lại
          </Button>
        </div>
      ) : (
        <SquadSkeleton />
      )}
    </div>
  );
}

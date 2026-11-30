"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, RefreshCw } from "lucide-react";

import { LeagueTopSheet } from "@/components/league-top-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRank, formatTopPercent, getRankMovement } from "@/lib/rank-format";
import { getCachedManagerLeagues, loadManagerLeagues } from "@/lib/tab-data";
import type { ManagerLeagueRank, ManagerLeaguesResponse } from "@/types/fantasy";

/** "↑ 20 bậc" / "↓ 5 bậc" / "Giữ nguyên" - movement in words, colored. */
function MovementText({
  rank,
  lastRank,
}: {
  rank: number | null;
  lastRank: number | null;
}) {
  const movement = getRankMovement(rank, lastRank);
  if (movement === null) return null;
  if (movement === 0) {
    return <span className="text-muted-foreground">Giữ nguyên hạng</span>;
  }

  const improved = movement > 0;
  const Icon = improved ? ArrowUp : ArrowDown;
  const steps = `${formatRank(Math.abs(movement))} bậc`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 font-semibold ${improved ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
      title="So với Gameweek trước"
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      {steps}
      <span className="sr-only">{improved ? " (tăng hạng)" : " (giảm hạng)"} so với Gameweek trước</span>
    </span>
  );
}

function LeagueRow({ league, onOpen }: { league: ManagerLeagueRank; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${league.displayName}: xem top 50`}
      className="group block w-full border-b px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold" title={league.name}>
            {league.displayName}
          </span>
          {league.note && (
            <span className="block text-[10px] text-muted-foreground">{league.note}</span>
          )}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-black">
          {league.topPercent !== null ? formatTopPercent(league.topPercent) : "—"}
          <ChevronRight
            className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        </span>
      </span>
      <span className="mt-0.5 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="min-w-0 truncate font-mono">
          {league.rank !== null ? `Hạng ${formatRank(league.rank)}` : "Chưa có hạng"}
          {league.rankCount !== null && ` / ${formatRank(league.rankCount)}`}
        </span>
        <span className="shrink-0">
          <MovementText rank={league.rank} lastRank={league.lastRank} />
        </span>
      </span>
    </button>
  );
}

const SKELETON_LEAGUE_ROWS = [0, 1, 2, 3, 4, 5, 6];

/** Mirrors the loaded layout: "Số liệu sau GW", heading, league rows, footnote. */
function LeagueRanksSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Đang tải thứ hạng">
      <Skeleton className="mx-1 h-3 w-28" />
      <section>
        <Skeleton className="mx-1 mb-1.5 h-3.5 w-44" />
        <div className="overflow-hidden rounded-2xl border">
          {SKELETON_LEAGUE_ROWS.map((row) => (
            <div key={row} className="space-y-1.5 border-b px-3 py-2.5 last:border-b-0">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-16" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-3 w-14" />
              </div>
            </div>
          ))}
        </div>
      </section>
      <Skeleton className="mx-1 h-2.5 w-64" />
    </div>
  );
}

export function ManagerLeagueRanks({ entryId }: { entryId: number }) {
  const [data, setData] = useState<ManagerLeaguesResponse | null>(
    () => getCachedManagerLeagues(entryId)?.data ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [openLeague, setOpenLeague] = useState<ManagerLeagueRank | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setData(getCachedManagerLeagues(entryId)?.data ?? null);

    loadManagerLeagues(entryId, reloadKey > 0)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không tải được thứ hạng.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [entryId, reloadKey]);

  if (!data && error) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.05] p-4 text-center text-sm text-destructive">
        <p>{error}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Thử lại
        </Button>
      </div>
    );
  }

  if (!data) return <LeagueRanksSkeleton />;

  return (
    <div className="space-y-4">
      {data.gameweek !== null && (
        <p className="px-1 text-[11px] text-muted-foreground">Số liệu sau GW{data.gameweek}</p>
      )}

      {data.leagues.length > 0 && (
        <section aria-label="Thứ hạng trong từng nhóm">
          <h3 className="mb-1.5 px-1 text-xs text-muted-foreground">Bạn đứng ở đâu trong từng nhóm</h3>
          <div className="overflow-hidden rounded-2xl border">
            {data.leagues.map((league) => (
              <LeagueRow key={league.id} league={league} onOpen={() => setOpenLeague(league)} />
            ))}
          </div>
        </section>
      )}

      <p className="px-1 text-[10px] text-muted-foreground">
        Chạm vào league để xem top 50 (app chỉ hiển thị top 50 của mỗi league). Mũi tên so với hạng ở Gameweek trước.
      </p>

      {openLeague && (
        <LeagueTopSheet
          leagueId={openLeague.id}
          leagueName={openLeague.displayName}
          via={entryId}
          rankCount={openLeague.rankCount}
          onClose={() => setOpenLeague(null)}
        />
      )}
    </div>
  );
}

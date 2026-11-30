"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Flag, Globe2, RefreshCw } from "lucide-react";

import {
  LeagueEntrySquadSheet,
  LeagueTop50Panel,
  LeagueTopSkeleton,
} from "@/components/league-top-sheet";
import { Button } from "@/components/ui/button";
import { getCachedFeaturedLeagues, loadFeaturedLeagues } from "@/lib/tab-data";
import type { FeaturedLeague, FeaturedLeaguesResponse, LeagueStandingRow } from "@/types/fantasy";

/** "Top FPL" tab of Managers: top 50 of Vietnam / Overall, one tap away. */
export function FplTopLeaguesTab({ memberEntries }: { memberEntries: number[] }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [meta, setMeta] = useState<FeaturedLeaguesResponse | null>(
    () => getCachedFeaturedLeagues()?.data ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedKey, setSelectedKey] = useState<FeaturedLeague["key"]>("vietnam");
  const [selectedRow, setSelectedRow] = useState<LeagueStandingRow | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    loadFeaturedLeagues(reloadKey > 0)
      .then((result) => !cancelled && setMeta(result))
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được league.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // "↑ Lên đầu" appears once the Managers tab bar is well out of view.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = rootRef.current?.getBoundingClientRect().top ?? 0;
      setShowBackToTop(top < -window.innerHeight * 0.6);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const scrollToTabs = () => {
    // The Managers section (with its tab bar) has a scroll-margin for the navbar.
    (rootRef.current?.closest("section") ?? rootRef.current)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const league = meta?.leagues.find((item) => item.key === selectedKey) ?? meta?.leagues[0] ?? null;

  // Sky-blue segmented control: stands out without adding more orange.
  const leagueSwitcher = (
    <div
      role="tablist"
      aria-label="Chọn league"
      className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-sky-500/25 bg-sky-500/10 p-1 dark:border-sky-400/25 dark:bg-sky-400/10"
    >
      {(["vietnam", "overall"] as const).map((key) => {
        const item = meta?.leagues.find((leagueItem) => leagueItem.key === key);
        if (meta && !item) return null;
        const isActive = selectedKey === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => setSelectedKey(key)}
            className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isActive ? "bg-sky-600 text-white shadow-sm dark:bg-sky-500" : "text-sky-800/80 hover:bg-sky-500/10 hover:text-sky-900 dark:text-sky-200/80 dark:hover:text-sky-100"}`}
          >
            {key === "vietnam" ? (
              <Flag className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Globe2 className="h-3.5 w-3.5" aria-hidden />
            )}
            {item?.name ?? (key === "vietnam" ? "Vietnam" : "Overall")}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={rootRef} className="px-3 py-3 sm:px-4">
      {leagueSwitcher}

      {league && meta ? (
        <LeagueTop50Panel
          key={league.id}
          leagueId={league.id}
          leagueName={league.name}
          via={meta.via}
          rankCount={league.rankCount}
          highlightEntries={memberEntries}
          highlightLabel="Nhóm"
          onSelect={setSelectedRow}
        />
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.05] p-4 text-center text-sm text-destructive">
          <p>{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Thử lại
          </Button>
        </div>
      ) : (
        <LeagueTopSkeleton />
      )}

      {showBackToTop && (
        <button
          type="button"
          onClick={scrollToTabs}
          aria-label="Lên đầu"
          title="Lên đầu"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border bg-background/95 shadow-lg backdrop-blur transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:bottom-6 md:right-6"
        >
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      )}

      {selectedRow && league && meta && (
        <LeagueEntrySquadSheet
          leagueId={league.id}
          row={selectedRow}
          via={meta.via}
          onClose={() => setSelectedRow(null)}
        />
      )}
    </div>
  );
}

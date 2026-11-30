/** Full rank with Vietnamese thousand separators: 3388361 -> "3.388.361". */
export function formatRank(rank: number): string {
  return rank.toLocaleString("vi-VN");
}

/** Compact rank for tight rows: 4060 -> "4.060", 543910 -> "544K", 3388361 -> "3,39Tr". */
export function formatCompactRank(rank: number): string {
  const abs = Math.abs(rank);
  if (abs < 10_000) return rank.toLocaleString("vi-VN");
  if (abs < 1_000_000) return `${Math.round(rank / 1_000).toLocaleString("vi-VN")}K`;
  return `${(rank / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}Tr`;
}

/**
 * Rank movement: positive = improved (rank number went down), negative = dropped.
 * Returns null when there is no previous rank to compare with.
 */
export function getRankMovement(
  rank: number | null | undefined,
  previousRank: number | null | undefined,
): number | null {
  if (!rank || !previousRank) return null;
  return previousRank - rank;
}

/** "Top 27%" from a percentage; one decimal below 1% ("Top 0,4%"). */
export function formatTopPercent(topPercent: number): string {
  const value =
    topPercent < 1
      ? Math.max(topPercent, 0.1).toLocaleString("vi-VN", { maximumFractionDigits: 1 })
      : Math.max(Math.round(topPercent), 1).toLocaleString("vi-VN");
  return `Top ${value}%`;
}

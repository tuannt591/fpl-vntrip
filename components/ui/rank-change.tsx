import { ArrowDown, ArrowUp, Minus } from "lucide-react";

import { formatCompactRank, formatRank } from "@/lib/rank-format";

type RankChangeProps = {
  /** Positive = improved, negative = dropped, 0 = unchanged. */
  movement: number | null;
  className?: string;
};

/** Green ▲ / red ▼ rank movement, compact number with the full value as tooltip. */
export function RankChange({ movement, className = "" }: RankChangeProps) {
  if (movement === null) return null;

  if (movement === 0) {
    return (
      <span className={`inline-flex items-center text-muted-foreground ${className}`} title="Không đổi hạng">
        <Minus className="h-3 w-3" aria-hidden />
        <span className="sr-only">Không đổi hạng</span>
      </span>
    );
  }

  const improved = movement > 0;
  const Icon = improved ? ArrowUp : ArrowDown;
  const label = `${improved ? "Tăng" : "Giảm"} ${formatRank(Math.abs(movement))} hạng`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 font-mono font-bold ${improved ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"} ${className}`}
      title={label}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span aria-hidden>{formatCompactRank(Math.abs(movement))}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

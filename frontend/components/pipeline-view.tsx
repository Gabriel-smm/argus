"use client";

import type { FC } from "react";
import {
  ActivityIcon,
  CheckIcon,
  ClipboardCheckIcon,
  EarIcon,
  MapPinIcon,
  RulerIcon,
  ScaleIcon,
  TagsIcon,
  type LucideIcon,
} from "lucide-react";

import { useT } from "@/lib/i18n";
import { STAGES, type StageId } from "@/lib/pipeline-trace";
import { cn } from "@/lib/utils";

const ICONS: Record<StageId, LucideIcon> = {
  listen: EarIcon,
  detect: ActivityIcon,
  measure: RulerIcon,
  classify: TagsIcon,
  check_site: MapPinIcon,
  decide: ScaleIcon,
  act: ClipboardCheckIcon,
};

/**
 * The seven pipeline stages in a row, each with its running count since listening started
 * (lib/live-thinking.ts). A stage lights up once something has reached it.
 */
export const PipelineView: FC<{
  /** Per stage, in STAGES order. */
  counts: readonly number[];
  /** Listening now; otherwise the stages are shown at rest. */
  active: boolean;
}> = ({ counts, active }) => {
  const { t } = useT();
  const most = Math.max(1, ...counts.slice(1));
  return (
    <ol aria-label={t("pipe.label")} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {STAGES.map((stage, index) => {
        const Icon = ICONS[stage];
        const done = counts[index] ?? 0;
        const reached = done > 0;
        const name = t(`stage.${stage}`);
        const unit = t(`think.unit.${stage}`);
        return (
          <li
            key={stage}
            aria-label={t("think.stageSr", { stage: name, n: done, unit })}
            className={cn(
              "relative flex min-w-[5.25rem] flex-1 flex-col items-center gap-1 rounded-xl border px-1.5 pt-2.5 pb-2 text-center transition-colors duration-500 motion-reduce:transition-none",
              reached
                ? active
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-foreground/20 bg-muted/60 text-foreground"
                : "bg-muted/30 text-muted-foreground border-transparent",
            )}
          >
            {reached && <CheckIcon aria-hidden className="absolute top-1 right-1 size-3.5 text-emerald-400" strokeWidth={3} />}
            <Icon aria-hidden className="size-5" />
            <span className="text-[11px] leading-tight font-medium">{name}</span>
            <span aria-hidden className="text-sm font-medium tabular-nums">
              {done.toLocaleString()}
            </span>
            <span aria-hidden className="text-muted-foreground text-[10px] leading-tight">
              {unit}
            </span>
            <span aria-hidden className="bg-muted mt-0.5 h-1 w-full overflow-hidden rounded-full">
              <span
                className="block h-full rounded-full bg-emerald-400/80 transition-[width] duration-500 motion-reduce:transition-none"
                style={{ width: index === 0 ? (reached ? "100%" : "0%") : `${Math.min(100, (done / most) * 100)}%` }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
};

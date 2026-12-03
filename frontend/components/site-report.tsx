"use client";

import { useState, type FC, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon, MapPinIcon } from "lucide-react";

import type { SiteGroup, SiteReport as SiteReportData } from "@/lib/report-types";
import { FrequencyStrip } from "@/components/frequency-strip";
import { LiveThinking } from "@/components/live-thinking";
import { LocationLine } from "@/components/location-line";
import { ReviewCard } from "@/components/review-card";
import { frequencyText, LEVEL_DOT, likelyKey } from "@/lib/level-style";
import { translateKind, translateTitle, useT, type MessageKey } from "@/lib/i18n";
import { hasGpsInterference, type SensorLocation } from "@/lib/packet";
import type { CardField } from "@/lib/review";
import {
  countOf,
  headline,
  LEVEL_LABEL,
  LEVELS,
  logText,
  shownLevels,
  type Level,
  type RiskItem,
  type RiskRow,
  type RiskSummary,
} from "@/lib/risk";
import { cn } from "@/lib/utils";
import { useProfile } from "@/hooks/use-profile";
import { antennaOf } from "@/lib/sensor";

const LEVEL_STYLE: Record<Level, { text: string; ring: string; bar: string }> = {
  urgent: { text: "text-rose-300", ring: "border-rose-500/40 bg-rose-500/10", bar: "bg-rose-500" },
  soon: { text: "text-amber-200", ring: "border-amber-400/40 bg-amber-400/10", bar: "bg-amber-400" },
  log: { text: "text-sky-200", ring: "border-sky-400/40 bg-sky-400/10", bar: "bg-sky-400" },
  normal: { text: "text-emerald-300", ring: "border-emerald-500/30 bg-emerald-500/5", bar: "bg-emerald-500" },
};

/** What a row's "Next steps" shows: the card without its title, urgency and background. */
const NEXT_STEP_FIELDS: CardField[] = ["detected", "do_now", "walk", "characteristics", "contacts", "report_info", "dont"];

/** Site-check colours, only for a packet made before risk levels existed. */
const GROUP_DOT: Record<SiteGroup, string> = {
  needs_review: "bg-rose-500",
  unknown: "bg-amber-400",
  expected: "bg-emerald-500",
};

const SectionTitle: FC<{ children: ReactNode }> = ({ children }) => (
  <h3 className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">{children}</h3>
);

const SeeAll: FC<{ open: boolean; onToggle: () => void; controls: string }> = ({ open, onToggle, controls }) => {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="text-foreground shrink-0 text-xs font-medium underline-offset-2 hover:underline"
    >
      {open ? t("risk.hide") : t("risk.seeAll")}
    </button>
  );
};

/**
 * The verdict in the chosen language. Rebuilt from the counts with the same wording as
 * build_site_report in pipeline/context.py, so it can be translated.
 */
export function verdictText(
  report: SiteReportData,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): { headline: string; explain: string; explainInEnglish?: boolean } {
  const site = report.site;
  if (report.jamming?.flagged) {
    // The reason comes from the scenario's jamming assessment, in English.
    return { headline: t("verdict.jamming"), explain: report.jamming.reason, explainInEnglish: true };
  }
  if (report.verdict === "review") {
    const n = report.counts.needs_review;
    const form = n === 1 ? "one" : "other";
    return { headline: t(`verdict.review.${form}`, { n }), explain: t(`explain.review.${form}`, { n, site }) };
  }
  if (report.verdict === "unknown") {
    const n = report.counts.unknown;
    return { headline: t("verdict.unknown"), explain: t(n === 1 ? "explain.unknown.one" : "explain.unknown.other", { n }) };
  }
  return { headline: t("verdict.normal"), explain: t("explain.normal", { site }) };
}

const ItemList: FC<{ id: string; items: RiskItem[]; level: Level }> = ({ id, items, level }) => (
  <ul id={id} className="mt-2 flex flex-col gap-1.5">
    {items.map((item) => (
      <li key={item.id} className="bg-muted/40 rounded-lg px-3 py-2 text-sm">
        <p className="flex items-center gap-2">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", LEVEL_DOT[level])} />
          <span className="min-w-0 truncate" lang="en">
            {item.title || item.kind}
          </span>
          <span className="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums">{frequencyText(item)}</span>
        </p>
        {item.line && (
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed" lang="en">
            {item.line}
          </p>
        )}
      </li>
    ))}
  </ul>
);

/** One Act now / Check soon row: what it is and the first step; tap for the full next steps. */
const RowView: FC<{ row: RiskRow; open: boolean; onToggle?: () => void }> = ({ row, open, onToggle }) => {
  const { t } = useT();
  const firstStep = row.first_step;
  const panelId = `next-steps-${row.card_signal}`;
  const body = (
    <>
      <span className="flex items-start gap-2">
        <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", LEVEL_DOT[row.level])} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium" lang="en">
            {row.title}
          </span>
          <span className="text-muted-foreground mt-0.5 block text-xs leading-relaxed" lang="en">
            {row.line}
          </span>
          {row.distance && (
            <span className="text-muted-foreground mt-1 flex items-center gap-1 text-xs" lang="en">
              <MapPinIcon aria-hidden className="size-3" />
              {row.distance}
            </span>
          )}
          {firstStep && (
            <span className="mt-1.5 block text-sm">
              <span className="text-muted-foreground">{t("risk.first")}</span>
              <span lang="en">{firstStep}</span>
            </span>
          )}
        </span>
      </span>
      {onToggle && (
        <span className="text-foreground mt-2 flex items-center gap-1 ps-4 text-xs font-medium">
          <ChevronDownIcon
            aria-hidden
            className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")}
          />
          {t("risk.nextSteps")}
        </span>
      )}
    </>
  );
  return (
    <li className={cn("rounded-xl border", open ? "border-foreground/25 bg-muted/50" : "bg-muted/30 border-transparent")}>
      {onToggle ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="focus-visible:ring-ring/50 block w-full rounded-xl px-3 py-3 text-start outline-none focus-visible:ring-2"
        >
          {body}
        </button>
      ) : (
        <div className="px-3 py-3">{body}</div>
      )}
      {open && (
        <div id={panelId} className="px-3 pb-3">
          <ReviewCard signalId={row.card_signal} fields={NEXT_STEP_FIELDS} />
        </div>
      )}
    </li>
  );
};

/** The scan's steps in one line, plus the full scan log on demand. */
const ScanStrip: FC<{ risk: RiskSummary }> = ({ risk }) => {
  const { t, language } = useT();
  const [showLog, setShowLog] = useState(false);
  const steps = [
    t("strip.detected", { n: risk.steps.detected }),
    t("strip.named", { n: risk.steps.named }),
    t("strip.checked"),
    t(risk.steps.cards === 1 ? "strip.cards.one" : "strip.cards.other", { n: risk.steps.cards }),
  ];
  return (
    <section aria-label={t("strip.label")} className="bg-muted/30 rounded-xl border px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {steps.map((step) => (
            <li key={step} className="flex items-center gap-1">
              <CheckIcon aria-hidden className="size-3.5 text-emerald-400" strokeWidth={3} />
              {step}
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        aria-expanded={showLog}
        aria-controls="scan-log"
        onClick={() => setShowLog((open) => !open)}
        className="text-muted-foreground hover:text-foreground mt-2 flex items-center gap-1 text-xs"
      >
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3.5 transition-transform motion-reduce:transition-none", showLog && "rotate-180")}
        />
        {showLog ? t("strip.hideLog") : t("strip.showLog")}
      </button>
      {showLog && (
        <ol id="scan-log" className="mt-2 flex list-decimal flex-col gap-1 ps-5 text-xs leading-relaxed">
          {risk.log.map((event, index) => (
            <li key={`${event.key}-${index}`}>{logText(event, language)}</li>
          ))}
        </ol>
      )}
    </section>
  );
};

/** The report ordered by risk: what to act on now, what to check soon, what to log, what is normal. */
const RiskReport: FC<{
  report: SiteReportData;
  risk: RiskSummary;
  reviewable: boolean;
}> = ({ report, risk, reviewable }) => {
  const { t, language } = useT();
  const antenna = useProfile((s) => antennaOf(s.active ? s.fields[s.active] : undefined));
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [openList, setOpenList] = useState<"log" | "normal" | null>(null);
  const total = risk.signals.length;
  const label = (level: Level) => t(LEVEL_LABEL[level]);
  const normalKinds = risk.normal.kinds.map((entry) => translateKind(entry.kind, language)).join(", ");

  return (
    <>
      <div className="flex flex-col gap-3">
        <div>
          <p role="status" className="text-2xl font-medium tracking-tight">
            {headline(risk, language, Boolean(report.jamming?.flagged))}
          </p>
          {report.jamming?.flagged && (
            <p lang="en" className="text-muted-foreground mt-1 text-sm">
              {report.jamming.reason}
            </p>
          )}
        </div>
        <ul aria-label={t("risk.levels")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shownLevels(risk).map((entry) => (
            <li key={entry.level} className={cn("rounded-xl border px-3 py-2", LEVEL_STYLE[entry.level].ring)}>
              <p className={cn("text-2xl font-medium tabular-nums", LEVEL_STYLE[entry.level].text)}>{entry.count}</p>
              <p className="text-xs">{label(entry.level)}</p>
            </li>
          ))}
        </ul>
        <div
          className="bg-muted flex h-2.5 w-full overflow-hidden rounded-full"
          role="img"
          aria-label={t("risk.bar", {
            act: countOf(risk, "urgent"),
            soon: countOf(risk, "soon"),
            log: countOf(risk, "log"),
            normal: countOf(risk, "normal"),
          })}
        >
          {LEVELS.map((level) =>
            countOf(risk, level) > 0 ? (
              <div
                key={level}
                className={cn("h-full", LEVEL_STYLE[level].bar)}
                style={{ width: `${(countOf(risk, level) / total) * 100}%` }}
              />
            ) : null,
          )}
        </div>
      </div>

      <p className="text-muted-foreground -mt-2 text-xs">{t(`overview.direction.${antenna}`)}</p>

      {/* Live only (the Overview): the seven stages, the growing log and Heard so far. */}
      {reviewable && <LiveThinking />}

      {language !== "en" && (risk.rows.urgent.length > 0 || risk.rows.soon.length > 0) && (
        <p className="text-muted-foreground -mb-2 text-xs italic">{t("report.detailsInEnglish")}</p>
      )}

      {(["urgent", "soon"] as const).map((level) =>
        risk.rows[level].length > 0 ? (
          <section key={level} aria-label={label(level)}>
            <SectionTitle>
              <span className={LEVEL_STYLE[level].text}>{label(level)}</span>
            </SectionTitle>
            <ol className="flex flex-col gap-2">
              {risk.rows[level].map((row) => (
                <RowView
                  key={row.card_signal}
                  row={row}
                  open={openRow === row.card_signal}
                  onToggle={
                    reviewable
                      ? () => setOpenRow((current) => (current === row.card_signal ? null : row.card_signal))
                      : undefined
                  }
                />
              ))}
            </ol>
          </section>
        ) : null,
      )}

      {risk.log_group.count > 0 && (
        <section aria-label={label("log")}>
          <SectionTitle>
            <span className={LEVEL_STYLE.log.text}>{label("log")}</span>
          </SectionTitle>
          <div className="bg-muted/30 rounded-xl px-3 py-3">
            <p className="flex items-center gap-2 text-sm">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", LEVEL_DOT.log)} />
              <span className="min-w-0 flex-1">
                {t(risk.log_group.count === 1 ? "risk.logRow.one" : "risk.logRow.other", { n: risk.log_group.count })}
              </span>
              <SeeAll
                open={openList === "log"}
                controls="risk-log-list"
                onToggle={() => setOpenList((current) => (current === "log" ? null : "log"))}
              />
            </p>
            {openList === "log" && <ItemList id="risk-log-list" items={risk.log_group.signals} level="log" />}
          </div>
        </section>
      )}

      <section aria-label={label("normal")}>
        <SectionTitle>
          <span className={LEVEL_STYLE.normal.text}>{label("normal")}</span>
        </SectionTitle>
        <div className="bg-muted/30 rounded-xl px-3 py-3">
          <p className="flex items-center gap-2 text-sm">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", LEVEL_DOT.normal)} />
            <span className="min-w-0 flex-1">
              {risk.normal.count > 0 ? t("risk.normalLine", { kinds: normalKinds }) : t("risk.noNormal")}
            </span>
            {risk.normal.count > 0 && (
              <SeeAll
                open={openList === "normal"}
                controls="risk-normal-list"
                onToggle={() => setOpenList((current) => (current === "normal" ? null : "normal"))}
              />
            )}
          </p>
          {openList === "normal" && <ItemList id="risk-normal-list" items={risk.normal.signals} level="normal" />}
        </div>
      </section>

      <ScanStrip risk={risk} />
    </>
  );
};

/** Browse by type: one tile per kind, coloured by its worst level, with how many share that colour. */
const BrowseByType: FC<{ report: SiteReportData; risk: RiskSummary | null }> = ({ report, risk }) => {
  const { t, language } = useT();
  const [openKind, setOpenKind] = useState<string | null>(null);
  const levelOf = new Map((risk?.signals ?? []).map((signal) => [signal.id, signal.level]));
  const tiles = risk
    ? risk.tiles.map((tile) => ({
        kind: tile.kind,
        dot: LEVEL_DOT[tile.level],
        k: tile.at_level,
        n: tile.count,
        level: t(LEVEL_LABEL[tile.level]),
      }))
    : report.kinds.map((tile) => ({
        kind: tile.kind,
        dot: GROUP_DOT[tile.worst],
        k: tile.count,
        n: tile.count,
        level: t(`group.${tile.worst}`),
      }));
  const inKind = openKind ? report.signals.filter((item) => item.kind === openKind) : [];

  return (
    <section aria-label={t("risk.browse")}>
      <SectionTitle>{t("risk.browse")}</SectionTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((tile) => {
          const open = openKind === tile.kind;
          return (
            <button
              key={tile.kind}
              type="button"
              aria-pressed={open}
              aria-controls="browse-details"
              onClick={() => setOpenKind(open ? null : tile.kind)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none",
                open ? "border-foreground/30 bg-muted" : "bg-muted/40 hover:bg-muted/70 border-transparent",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", tile.dot)} />
                <span className="leading-tight">{translateKind(tile.kind, language)}</span>
              </span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                <span aria-hidden>{tile.k === tile.n ? tile.n : t("risk.tileOf", { k: tile.k, n: tile.n })}</span>
                <span className="sr-only">{t("risk.tileSr", { k: tile.k, n: tile.n, level: tile.level })}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div id="browse-details" aria-live="polite" className="mt-3">
        {openKind && (
          <ul className="flex flex-col gap-2">
            {inKind.map((item) => {
              const level = levelOf.get(item.id);
              return (
                <li key={item.id} className="bg-muted/40 rounded-lg px-3 py-2.5">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span
                      aria-hidden
                      className={cn("size-2 shrink-0 rounded-full", level ? LEVEL_DOT[level] : GROUP_DOT[item.group])}
                    />
                    <span className="font-medium">{translateTitle(item.title, language)}</span>
                    <span className="text-muted-foreground text-xs">
                      {level ? t(LEVEL_LABEL[level]) : t(`group.${item.group}`)}
                    </span>
                    {item.protected && <span className="text-xs text-sky-300">{t("report.safety")}</span>}
                    <span className="text-muted-foreground ms-auto text-xs">{t("report.signal", { id: item.id })}</span>
                  </p>
                  <p lang="en" className="text-muted-foreground mt-1 text-xs leading-relaxed">
                    {item.reason}
                  </p>
                  {item.check_next && (
                    <p className="mt-1 text-xs leading-relaxed">
                      <span className="text-muted-foreground">{t("report.next")}</span>
                      <span lang="en">{item.check_next}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};

/** The scan's frequency strip, kept small at the top of the report: dots only, labels on hover. */
const CompactStrip: FC<{ risk: RiskSummary }> = ({ risk }) => {
  const { t } = useT();
  return (
    <FrequencyStrip
      compact
      signals={risk.signals.map((signal) => ({
        id: signal.id,
        frequency_hz: signal.frequency_hz,
        level: signal.level,
        label: `${t(likelyKey(signal))} · ${frequencyText(signal)}${signal.distance ? ` · ${signal.distance}` : ""}`,
      }))}
    />
  );
};

/** The site report: the scan ordered by risk, with a way to browse every signal by type. */
export const SiteReport: FC<{
  report: SiteReportData;
  /** The sensor's location from the site profile, shown at the top. */
  location?: SensorLocation | null;
  actions?: ReactNode;
  /** Act now and Check soon rows open their full next steps. Off for an opened packet. */
  reviewable?: boolean;
}> = ({ report, location, actions, reviewable = false }) => {
  const { t } = useT();
  const risk = report.risk ?? null;

  return (
    <section
      aria-label={t("report.label")}
      className="fade-in slide-in-from-bottom-1 animate-in fill-mode-both flex flex-col gap-5 duration-200 motion-reduce:animate-none"
    >
      {location && <LocationLine location={location} gpsInterference={hasGpsInterference(report.signals)} />}
      {risk && <CompactStrip risk={risk} />}
      {risk ? (
        <RiskReport report={report} risk={risk} reviewable={reviewable} />
      ) : (
        <p className="text-muted-foreground text-sm">{t("risk.oldPacket")}</p>
      )}
      <BrowseByType report={report} risk={risk} />
      {actions}
    </section>
  );
};

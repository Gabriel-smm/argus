"use client";

import { Fragment, useState, type FC, type ReactNode } from "react";
import { ChevronDownIcon, CircleCheckIcon, ClockIcon, CompassIcon, TriangleAlertIcon } from "lucide-react";

import { LocationLine } from "@/components/location-line";
import { ReviewCard } from "@/components/review-card";
import { rowText, threatFor, type DirectionSummary, type DirectionThreat } from "@/lib/direction";
import { translateKind, translateTitle, useT, type MessageKey } from "@/lib/i18n";
import { hasGpsInterference, type SensorLocation } from "@/lib/packet";
import type { SiteGroup, SiteReport as SiteReportData } from "@/lib/report-types";
import type { CardField } from "@/lib/review";
import {
  firstGroup,
  groupCount,
  GROUPS,
  headline,
  LEVEL_LABEL,
  signalRows,
  type Group,
  type RiskRow,
  type RiskSummary,
  type SignalRow,
} from "@/lib/risk";
import { cn } from "@/lib/utils";

/** Colour only where something needs doing; the icon and label say the same without it. */
const GROUP_STYLE: Record<Group, { label: MessageKey; Icon: typeof ClockIcon; icon: string; line: string }> = {
  urgent: {
    label: "review.urgent",
    Icon: TriangleAlertIcon,
    icon: "bg-destructive/20 text-error-text",
    line: "border-t-destructive",
  },
  soon: { label: "review.soon", Icon: ClockIcon, icon: "bg-mark-json/20 text-chart-3", line: "border-t-mark-json" },
  none: { label: "risk.none", Icon: CircleCheckIcon, icon: "bg-muted text-muted-foreground", line: "border-t-muted-foreground" },
};

/** What an opened line shows: the review card without its title, urgency and background. */
const NEXT_STEP_FIELDS: CardField[] = ["detected", "do_now", "walk", "characteristics", "contacts", "report_info", "dont"];

/** Three cards, one per priority; the chosen one fills the table below. */
const PriorityCards: FC<{ risk: RiskSummary; chosen: Group; onChoose: (group: Group) => void }> = ({
  risk,
  chosen,
  onChoose,
}) => {
  const { t } = useT();
  return (
    <div role="group" aria-label={t("risk.levels")} className="grid grid-cols-3 gap-2 sm:gap-4">
      {GROUPS.map((group) => {
        const { label, Icon, icon, line } = GROUP_STYLE[group];
        const count = groupCount(risk, group);
        const active = chosen === group;
        return (
          <button
            key={group}
            type="button"
            aria-pressed={active}
            onClick={() => onChoose(group)}
            className={cn(
              "bg-card focus-visible:ring-ring/50 flex flex-col gap-3 rounded-xl border border-t-2 p-3 text-start transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none sm:p-5",
              active ? cn("bg-secondary", line) : "hover:bg-secondary/50",
            )}
          >
            <span
              className={cn(
                "flex size-9 items-center justify-center rounded-lg",
                count ? icon : "bg-muted text-muted-foreground",
              )}
            >
              <Icon aria-hidden className="size-5" />
            </span>
            <span>
              <span className="block text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{count}</span>
              <span className="text-muted-foreground text-sm">{t(label)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
};

/** What an opened line says: the review card for an action, else one sentence. */
const Details: FC<{ row: SignalRow; reviewable: boolean; threat: DirectionThreat | null }> = ({ row, reviewable, threat }) => {
  const { t } = useT();
  // With the simulation's direction, the playbook's distance-band and trend rules pick the first step.
  const first = threat?.first_step ?? (reviewable ? null : row.action?.first_step);
  return (
    <div className="flex flex-col gap-3">
      {threat && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
          <CompassIcon aria-hidden className="size-4" />
          <span lang="en">{rowText(threat)}</span>
          <span className="rounded-full border px-1.5 text-[10px] tracking-wide uppercase">{t("direction.simulated")}</span>
        </p>
      )}
      {!(reviewable && row.action) && (
        <p className="text-muted-foreground text-sm" lang="en">
          {row.line}
        </p>
      )}
      {first && (
        <p className="text-sm">
          <span className="text-muted-foreground">{t("risk.first")}</span>
          <span lang="en">{first}</span>
        </p>
      )}
      {reviewable && row.action && <ReviewCard signalId={row.action.card_signal} fields={NEXT_STEP_FIELDS} />}
    </div>
  );
};

const SignalTable: FC<{
  rows: SignalRow[];
  group: Group;
  reviewable: boolean;
  threatOf: (row: RiskRow) => DirectionThreat | null;
}> = ({ rows, group, reviewable, threatOf }) => {
  const { t } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const withDistance = rows.some((row) => row.distance);
  const withStatus = group === "none";
  const columns = 3 + Number(withDistance) + Number(withStatus);

  if (!rows.length) {
    return <p className="bg-card text-muted-foreground rounded-xl border px-4 py-6 text-center text-sm">{t("risk.empty")}</p>;
  }
  return (
    <div className="bg-card overflow-x-auto rounded-xl border">
      <table className="w-full text-start text-sm">
        <thead className="text-muted-foreground font-mono text-[11px] tracking-wider uppercase">
          <tr className="[&>th]:px-3 [&>th]:py-3 [&>th]:text-start [&>th]:font-medium sm:[&>th]:px-4">
            <th scope="col">{t("col.signal")}</th>
            <th scope="col">{t("col.frequency")}</th>
            {withDistance && <th scope="col">{t("col.distance")}</th>}
            {withStatus && <th scope="col">{t("col.status")}</th>}
            <th scope="col">
              <span className="sr-only">{t("col.details")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const expanded = open === row.id;
            const detailsId = `signal-${row.id.replace(/[^\w-]/g, "-")}`;
            const toggle = () => setOpen(expanded ? null : row.id);
            return (
              <Fragment key={row.id}>
                <tr
                  onClick={toggle}
                  className="hover:bg-secondary/50 cursor-pointer border-t [&>td]:px-3 [&>td]:py-3 [&>th]:px-3 [&>th]:py-3 sm:[&>td]:px-4 sm:[&>th]:px-4"
                >
                  <th scope="row" className="text-start font-medium" lang={row.action ? "en" : undefined}>
                    {row.name}
                    {row.count > 1 && <span className="text-muted-foreground font-normal"> ×{row.count}</span>}
                  </th>
                  <td className="text-muted-foreground font-mono text-xs tabular-nums">{row.frequency || "–"}</td>
                  {withDistance && (
                    <td className="text-muted-foreground" lang="en">
                      {row.distance ?? "–"}
                    </td>
                  )}
                  {withStatus && <td className="text-muted-foreground">{t(LEVEL_LABEL[row.level])}</td>}
                  <td className="w-10 text-end">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      aria-label={`${t("col.details")}: ${row.name} ${row.frequency}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggle();
                      }}
                      className="focus-visible:ring-ring/50 rounded-md p-1 outline-none focus-visible:ring-2"
                    >
                      <ChevronDownIcon
                        aria-hidden
                        className={cn(
                          "text-muted-foreground size-4 transition-transform motion-reduce:transition-none",
                          expanded && "rotate-180",
                        )}
                      />
                    </button>
                  </td>
                </tr>
                {expanded && (
                  <tr id={detailsId}>
                    <td colSpan={columns} className="px-3 pt-3 pb-4 sm:px-4">
                      <Details row={row} reviewable={reviewable} threat={row.action ? threatOf(row.action) : null} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

/** The report by priority: a headline, three cards, and the chosen card's signals. */
const RiskReport: FC<{
  report: SiteReportData;
  risk: RiskSummary;
  reviewable: boolean;
  direction?: DirectionSummary | null;
}> = ({ report, risk, reviewable, direction }) => {
  const { t, language } = useT();
  // Until a card is picked, the most urgent one with signals stays open as results arrive.
  const [picked, setPicked] = useState<Group | null>(null);
  const group = picked ?? firstGroup(risk);
  const frequencyOf = new Map(risk.signals.map((signal) => [signal.id, signal.frequency_hz]));
  // Only drone rows get the simulated direction, matched by band.
  const threatOf = (row: RiskRow) =>
    row.review_id === "unexpected_drone_link"
      ? threatFor(row.signals.map((id) => frequencyOf.get(id) ?? null), direction ?? null)
      : null;

  return (
    <>
      <p role="status" className="text-xl font-medium tracking-tight">
        {headline(risk, language, Boolean(report.jamming?.flagged))}
      </p>
      <PriorityCards risk={risk} chosen={group} onChoose={setPicked} />
      <section aria-label={t(GROUP_STYLE[group].label)}>
        <SignalTable
          key={group}
          rows={signalRows(risk, group, language)}
          group={group}
          reviewable={reviewable}
          threatOf={threatOf}
        />
      </section>
    </>
  );
};

const GROUP_DOT: Record<SiteGroup, string> = {
  needs_review: "bg-destructive",
  unknown: "bg-mark-json",
  expected: "bg-muted-foreground",
};

/** For a packet made before risk levels: one tile per kind, marked by its worst site-check group. */
const BrowseByType: FC<{ report: SiteReportData }> = ({ report }) => {
  const { t, language } = useT();
  const [openKind, setOpenKind] = useState<string | null>(null);
  const inKind = openKind ? report.signals.filter((item) => item.kind === openKind) : [];

  return (
    <section aria-label={t("risk.browse")}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {report.kinds.map((tile) => {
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
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", GROUP_DOT[tile.worst])} />
                <span className="leading-tight">{translateKind(tile.kind, language)}</span>
              </span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {tile.count}
                <span className="sr-only">: {t(`group.${tile.worst}`)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div id="browse-details" aria-live="polite" className="mt-3">
        {openKind && (
          <ul className="flex flex-col gap-2">
            {inKind.map((item) => (
                <li key={item.id} className="bg-muted/40 rounded-lg px-3 py-2.5">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span
                      aria-hidden
                      className={cn("size-2 shrink-0 rounded-full", GROUP_DOT[item.group])}
                    />
                    <span className="font-medium">{translateTitle(item.title, language)}</span>
                    <span className="text-muted-foreground text-xs">
                      {t(`group.${item.group}`)}
                    </span>
                    {item.protected && <span className="text-xs text-link">{t("report.safety")}</span>}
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
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

/** The site report: signals by priority. Packets from before risk levels are browsed by type instead. */
export const SiteReport: FC<{
  report: SiteReportData;
  /** The sensor's location from the site profile, shown at the top. */
  location?: SensorLocation | null;
  actions?: ReactNode;
  /** Act now and Check soon lines open their review card. Off for an opened packet. */
  reviewable?: boolean;
  /** The simulated direction (GET /direction), added to drone lines; never for an opened packet. */
  direction?: DirectionSummary | null;
}> = ({ report, location, actions, reviewable = false, direction }) => {
  const { t } = useT();
  return (
    <section
      aria-label={t("report.label")}
      className="fade-in slide-in-from-bottom-1 animate-in fill-mode-both flex flex-col gap-5 duration-200 motion-reduce:animate-none"
    >
      {location && <LocationLine location={location} gpsInterference={hasGpsInterference(report.signals)} />}
      {report.risk ? (
        <RiskReport report={report} risk={report.risk} reviewable={reviewable} direction={direction} />
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{t("risk.oldPacket")}</p>
          <BrowseByType report={report} />
        </>
      )}
      {actions}
    </section>
  );
};

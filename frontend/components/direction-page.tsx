"use client";

import type { FC, ReactNode } from "react";
import { BatteryIcon, RadioTowerIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useDirection } from "@/hooks/use-direction";
import { type DirectionThreat, type SensorRow, type SquadMember } from "@/lib/direction";
import {
  bearingEnd,
  mapExtent,
  pageState,
  RINGS_M,
  rotDegrees,
  sensorKit,
  sensorProvides,
  sensorStatus,
  signalBars,
  toSvg,
  type Point,
} from "@/lib/direction-map";
import { useT, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Drone colour by distance band: close is the one to act on. */
const BAND_STYLE: Record<DirectionThreat["distance_band"], { fill: string; text: string; key: MessageKey }> = {
  near: { fill: "fill-rose-500", text: "text-rose-300", key: "dirmap.near" },
  medium: { fill: "fill-amber-400", text: "text-amber-200", key: "dirmap.medium" },
  far: { fill: "fill-sky-400", text: "text-sky-300", key: "dirmap.far" },
  unknown: { fill: "fill-muted-foreground", text: "text-muted-foreground", key: "dirmap.unknownBand" },
};

/** A small symbol per kit: EW backpack square, handheld direction finder triangle, wearable circle. */
function kitShape(kit: string): "square" | "triangle" | "circle" {
  const text = kit.toLowerCase();
  if (text.includes("backpack")) return "square";
  if (text.includes("direction finder") || text.includes("handheld")) return "triangle";
  return "circle";
}

const KitMark: FC<{ kit: string; x: number; y: number; size: number; className: string }> = ({ kit, x, y, size, className }) => {
  const shape = kitShape(kit);
  if (shape === "square") return <rect x={x - size} y={y - size} width={size * 2} height={size * 2} className={className} />;
  if (shape === "triangle") {
    return <polygon points={`${x},${y - size * 1.2} ${x + size * 1.1},${y + size} ${x - size * 1.1},${y + size}`} className={className} />;
  }
  return <circle cx={x} cy={y} r={size} className={className} />;
};

const hasPlace = (member: SquadMember): member is SquadMember & Point =>
  typeof member.east_m === "number" && typeof member.north_m === "number";

/** The top-down map: metres east and north of you, north up. */
const DirectionMap: FC<{ you: SquadMember; squad: SquadMember[]; threats: DirectionThreat[]; extent: number }> = ({
  you,
  squad,
  threats,
  extent,
}) => {
  const { t } = useT();
  const unit = extent / 100; // sizes scale with the map so marks stay readable
  const font = unit * 3.2;
  const members = [{ ...you, east_m: 0, north_m: 0 }, ...squad.filter(hasPlace)];

  return (
    <svg
      viewBox={`${-extent} ${-extent} ${extent * 2} ${extent * 2}`}
      role="img"
      aria-label={t("dirmap.mapLabel")}
      className="block h-auto w-full"
    >
      <defs>
        <marker id="dm-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-foreground" />
        </marker>
      </defs>
      <rect x={-extent} y={-extent} width={extent * 2} height={extent * 2} className="fill-background" />
      {/* Range rings, and a grid line each way through you. */}
      <line x1={-extent} y1={0} x2={extent} y2={0} className="stroke-foreground/10" strokeWidth={unit * 0.15} />
      <line x1={0} y1={-extent} x2={0} y2={extent} className="stroke-foreground/10" strokeWidth={unit * 0.15} />
      {RINGS_M.map((ring) => (
        <g key={ring}>
          <circle r={ring} className="fill-none stroke-foreground/25" strokeWidth={unit * 0.2} strokeDasharray={`${unit} ${unit}`} />
          <text x={unit} y={-ring - unit} className="fill-muted-foreground" fontSize={font * 0.9}>
            {ring >= 1000 ? `${ring / 1000} km` : `${ring} m`}
          </text>
        </g>
      ))}
      {/* North up. */}
      <g transform={`translate(${extent - unit * 8} ${-extent + unit * 9})`}>
        <circle r={unit * 5.5} className="fill-card stroke-foreground/30" strokeWidth={unit * 0.2} />
        <path d={`M0,${-unit * 4.2} L${unit * 1.6},${unit * 1.4} L0,${unit * 0.4} L${-unit * 1.6},${unit * 1.4} z`} className="fill-foreground" />
        <text y={unit * 4.6} textAnchor="middle" className="fill-foreground font-semibold" fontSize={font}>
          N
        </text>
      </g>

      {/* Lines of bearing, under everything else. */}
      {threats.flatMap((threat, index) =>
        (threat.bearings ?? []).map((line) => {
          const start = toSvg(line.from);
          const end = toSvg(bearingEnd(line.from, line.bearing_deg, extent * 3));
          return (
            <line
              key={`${index}-${line.callsign}`}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              className="stroke-sky-300/50"
              strokeWidth={unit * 0.25}
              strokeDasharray={`${unit * 1.5} ${unit}`}
            >
              <title>{`${line.callsign}: ${Math.round(line.bearing_deg)}°`}</title>
            </line>
          );
        }),
      )}

      {/* Drones: uncertainty ellipse, the dot by distance band, a trend arrow, the pilot. */}
      {threats.map((threat, index) => {
        if (!threat.position) return null;
        const at = toSvg(threat.position);
        const style = BAND_STYLE[threat.distance_band];
        const radius = Math.hypot(threat.position.east_m, threat.position.north_m) || 1;
        // Toward you when getting closer, away from you when moving away.
        const sign = threat.trend === "closer" ? -1 : threat.trend === "away" ? 1 : 0;
        const tip = { x: at.x + (at.x / radius) * unit * 7 * sign, y: at.y + (at.y / radius) * unit * 7 * sign };
        return (
          <g key={`drone-${index}`}>
            {threat.ellipse && threat.ellipse.a > 0 && (
              <ellipse
                rx={Math.min(threat.ellipse.a, extent * 2)}
                ry={Math.min(threat.ellipse.b, extent * 2)}
                transform={`translate(${at.x} ${at.y}) rotate(${rotDegrees(threat.ellipse.rot)})`}
                className={cn(style.fill, "stroke-foreground/30 opacity-20")}
                strokeWidth={unit * 0.2}
              />
            )}
            {sign !== 0 && (
              <line x1={at.x} y1={at.y} x2={tip.x} y2={tip.y} className="stroke-foreground" strokeWidth={unit * 0.5} markerEnd="url(#dm-arrow)" />
            )}
            <circle cx={at.x} cy={at.y} r={unit * 2} className={cn(style.fill, "stroke-background")} strokeWidth={unit * 0.5}>
              <title>{`${threat.protocol} (${threat.band}): ${threat.direction}, ${threat.distance_text}, ${threat.trend_text}`}</title>
            </circle>
            {threat.pilot && (
              <g transform={`translate(${toSvg(threat.pilot).x} ${toSvg(threat.pilot).y})`}>
                <rect x={-unit * 1.5} y={-unit * 1.5} width={unit * 3} height={unit * 3} transform="rotate(45)" className="fill-violet-400 stroke-background" strokeWidth={unit * 0.4} />
                <text y={unit * 4.5} textAnchor="middle" className="fill-violet-300" fontSize={font * 0.9}>
                  {t("dirmap.pilot")}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* The squad, with you at the centre. */}
      {members.map((member, index) => {
        const at = toSvg(member);
        const mine = index === 0;
        return (
          <g key={member.callsign ?? index}>
            <KitMark
              kit={member.kit ?? ""}
              x={at.x}
              y={at.y}
              size={unit * (mine ? 2 : 1.6)}
              className={mine ? "fill-emerald-400 stroke-background" : "fill-foreground/80 stroke-background"}
            />
            <text x={at.x + unit * 2.6} y={at.y + unit * 1} className={mine ? "fill-emerald-300" : "fill-muted-foreground"} fontSize={font * 0.85}>
              {mine ? `${t("direction.you")} (${member.callsign})` : member.callsign}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** One drone in the side panel: where, how sure, and the numbered actions. */
const DroneCard: FC<{ threat: DirectionThreat }> = ({ threat }) => {
  const { t } = useT();
  const style = BAND_STYLE[threat.distance_band];
  return (
    <li className="bg-card border-border rounded-xl border p-4">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium" lang="en">
          {threat.protocol}
        </span>
        <span className="text-muted-foreground text-xs">{threat.band}</span>
      </p>
      <p className={cn("mt-1 text-lg font-medium tracking-tight", style.text)} lang="en">
        {threat.direction !== "unknown" ? threat.direction : t("dirmap.noDirection")} · {threat.distance_text}
      </p>
      <p className="text-sm" lang="en">
        {threat.trend_text}
      </p>
      <dl className="text-muted-foreground mt-2 flex flex-col gap-1 text-xs">
        <div>
          <dt className="inline">{t("direction.located")} </dt>
          <dd className="inline" lang="en">
            {threat.how_located}
            {threat.uncertainty_m !== null && ` (±${threat.uncertainty_m} m)`}
          </dd>
        </div>
        {threat.precision_note && (
          <dd lang="en">{threat.precision_note}</dd>
        )}
      </dl>
      {threat.actions.length > 0 && (
        <ol className="mt-3 flex list-decimal flex-col gap-1.5 ps-5 text-sm" lang="en">
          {threat.actions.map((action, index) => (
            <li key={index} className={cn(action.kind === "alert" && "font-medium text-rose-300")}>
              {action.text}
              {action.detail && <span className="text-muted-foreground block text-xs">{action.detail}</span>}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
};

const LegendItem: FC<{ mark: ReactNode; label: string }> = ({ mark, label }) => (
  <li className="flex items-center gap-2">
    <svg viewBox="-6 -6 12 12" className="size-4 shrink-0" aria-hidden>
      {mark}
    </svg>
    {label}
  </li>
);

const Legend: FC = () => {
  const { t } = useT();
  return (
    <ul aria-label={t("dirmap.legend")} className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 text-xs">
      <LegendItem mark={<circle r={4} className="fill-emerald-400" />} label={t("dirmap.legendYou")} />
      <LegendItem mark={<rect x={-4} y={-4} width={8} height={8} className="fill-foreground/80" />} label={t("dirmap.legendBackpack")} />
      <LegendItem mark={<circle r={3.5} className="fill-foreground/80" />} label={t("dirmap.legendWearable")} />
      <LegendItem mark={<polygon points="0,-5 4.5,4 -4.5,4" className="fill-foreground/80" />} label={t("dirmap.legendHandheld")} />
      {(["near", "medium", "far"] as const).map((band) => (
        <LegendItem key={band} mark={<circle r={4} className={BAND_STYLE[band].fill} />} label={t(BAND_STYLE[band].key)} />
      ))}
      <LegendItem mark={<ellipse rx={5} ry={3} className="fill-amber-400/30 stroke-foreground/40" strokeWidth={0.6} />} label={t("dirmap.legendEllipse")} />
      <LegendItem mark={<line x1={-5} y1={0} x2={5} y2={0} className="stroke-sky-300" strokeWidth={1.2} strokeDasharray="2 1.2" />} label={t("dirmap.legendBearing")} />
      <LegendItem mark={<rect x={-3} y={-3} width={6} height={6} transform="rotate(45)" className="fill-violet-400" />} label={t("dirmap.pilot")} />
      <LegendItem mark={<path d="M-5,0 L3,0 M0,-3 L4,0 L0,3" className="fill-none stroke-foreground" strokeWidth={1.2} />} label={t("dirmap.legendTrend")} />
    </ul>
  );
};

const STATUS_DOT = { connected: "bg-emerald-400", lastHeard: "bg-amber-400", offline: "bg-muted-foreground" } as const;

/** Four bars, filled up to `bars`: the strongest drone signal this sensor reports. */
const SignalBars: FC<{ bars: number; label: string }> = ({ bars, label }) => (
  <span role="img" aria-label={label} title={label} className="inline-flex items-end gap-0.5">
    {[1, 2, 3, 4].map((bar) => (
      <span key={bar} className={cn("w-1 rounded-sm", bar <= bars ? "bg-sky-300" : "bg-foreground/15")} style={{ height: 3 + bar * 2 }} />
    ))}
  </span>
);

const SensorItem: FC<{ row: SensorRow }> = ({ row }) => {
  const { t } = useT();
  const status = sensorStatus(row);
  const signal =
    row.drone_rssi_dbm === null ? t("dirmap.noDroneSignal") : t("dirmap.droneSignal", { dbm: Math.round(row.drone_rssi_dbm) });
  return (
    <li className="flex flex-col gap-1 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono font-medium">{row.callsign}</span>
        {row.you && <span className="text-muted-foreground text-xs">({t("dirmap.you")})</span>}
        <span className="text-muted-foreground">{t(`dirmap.kit.${sensorKit(row.kit)}` as MessageKey)}</span>
        {row.emulated && (
          <span className="ms-auto rounded-full border border-amber-400/40 px-1.5 text-[10px] tracking-wide text-amber-200 uppercase">
            {t("dirmap.emulated")}
          </span>
        )}
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span>{t(`dirmap.provides.${sensorProvides(row.provides)}` as MessageKey)}</span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2 rounded-full", STATUS_DOT[status.key])} />
          {t(`dirmap.status.${status.key}`, { n: status.seconds })}
        </span>
        <SignalBars bars={signalBars(row.drone_rssi_dbm)} label={signal} />
        {row.battery_pct !== null && (
          <span className="flex items-center gap-1">
            <BatteryIcon aria-hidden className="size-3.5" />
            {t("dirmap.battery", { n: Math.round(row.battery_pct) })}
          </span>
        )}
      </div>
    </li>
  );
};

/** One row per sensor feeding the picture; each tagged emulated in the simulation. */
const SensorsPanel: FC<{ sensors: SensorRow[] }> = ({ sensors }) => {
  const { t } = useT();
  return (
    <section aria-label={t("dirmap.sensorsLabel")} className="flex flex-col gap-2">
      <h2 className="text-muted-foreground flex items-center gap-1.5 font-mono text-[11px] font-medium tracking-wider uppercase">
        <RadioTowerIcon aria-hidden className="size-3.5" />
        {t("dirmap.sensors")}
      </h2>
      {sensors.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("dirmap.noSensors")}</p>
      ) : (
        <ul className="bg-card border-border divide-border divide-y rounded-xl border">
          {sensors.map((row) => (
            <SensorItem key={row.callsign} row={row} />
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">{t("dirmap.fieldNote")}</p>
    </section>
  );
};

/**
 * Direction (sim): Juan Maddela's simulated squad direction finding, on its own tab so the
 * live pages show live data only. A top-down map in metres, each drone in a side panel.
 */
export const DirectionPage: FC = () => {
  const { t } = useT();
  const { summary, retry } = useDirection();
  const state = pageState(summary);
  const on = summary?.available ? summary : null;

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-5 sm:px-6">
      <h1 className="flex items-center gap-2 text-lg font-medium tracking-tight">
        {t("dirmap.title")}
        <span className="rounded-full border border-amber-400/40 px-2 py-0.5 text-[11px] font-normal tracking-wide text-amber-200">
          {t("dirmap.simChip")}
        </span>
      </h1>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t("dirmap.banner")}
      </p>

      {state === "loading" && <p className="text-muted-foreground text-sm">{t("direction.loading")}</p>}

      {state === "off" && (
        <section className="bg-card border-border flex flex-col items-start gap-3 rounded-xl border p-6">
          <h2 className="text-base font-medium">{t("dirmap.offTitle")}</h2>
          <p className="text-muted-foreground text-sm">{t("dirmap.offText")}</p>
          <pre className="bg-muted overflow-x-auto rounded-lg px-4 py-3 font-mono text-xs leading-relaxed">
            {"cd direction-sim\n..\\.venv\\Scripts\\python -m sim.field_demo"}
          </pre>
          <p className="text-muted-foreground text-xs">{t("dirmap.offOther")}</p>
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            <RefreshCwIcon data-icon="inline-start" />
            {t("dirmap.retry")}
          </Button>
        </section>
      )}

      {on && (
        <>
          <Legend />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section aria-label={t("dirmap.mapLabel")} className="bg-card border-border overflow-hidden rounded-xl border">
              <DirectionMap you={on.you} squad={on.squad ?? []} threats={on.threats} extent={mapExtent(on)} />
            </section>
            <aside className="flex flex-col gap-3">
              <SensorsPanel sensors={on.sensors ?? []} />
              <h2 className="text-muted-foreground font-mono text-[11px] font-medium tracking-wider uppercase">{t("dirmap.drones")}</h2>
              {on.threats.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t("direction.none")}</p>
              ) : (
                <ul aria-live="polite" className="flex flex-col gap-3">
                  {on.threats.map((threat, index) => (
                    <DroneCard key={`${threat.band}-${index}`} threat={threat} />
                  ))}
                </ul>
              )}
            </aside>
          </div>
        </>
      )}
    </main>
  );
};


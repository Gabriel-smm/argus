"use client";

import { useEffect, useState, type FC, type ReactNode } from "react";
import { ChevronDownIcon, DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useChatPanel } from "@/hooks/use-chat-panel";
import { labBars, mixUps, percent, placeGroups, reliabilityCsv, WEAK_BELOW, type ModelHealth } from "@/lib/backend-view";
import { translateClass, translatePlace, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Load = { status: "loading" | "failed" } | { status: "ready"; data: ModelHealth };

/** GET /model-health: the test results of the classifier the app uses, and its known problems. */
function useModelHealth(): Load {
  const [state, setState] = useState<Load>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pipeline/model-health", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: ModelHealth) => setState({ status: "ready", data }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      });
    return () => controller.abort();
  }, []);
  return state;
}

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** `model` says which model the panel's numbers come from: they are not all the one in use. */
const Panel: FC<{ title: string; model: string; className?: string; children: ReactNode }> = ({ title, model, className, children }) => (
  <section aria-label={title} className={cn("bg-card flex flex-col rounded-xl border", className)}>
    <h2 className="text-muted-foreground flex min-h-10 items-center border-b px-4 py-2 font-mono text-[11px] font-medium tracking-wider uppercase">
      {title}
    </h2>
    <div className="flex flex-1 flex-col gap-3 p-4">
      <p className="text-muted-foreground text-xs">{model}</p>
      {children}
    </div>
  </section>
);

const Figure: FC<{ value: string; label: string }> = ({ value, label }) => (
  <div className="bg-card rounded-xl border p-4 sm:p-5">
    <p className="text-3xl font-semibold tracking-tight sm:text-4xl">{value}</p>
    <p className="text-muted-foreground mt-1 text-sm">{label}</p>
  </div>
);

/** One horizontal bar, its value at the tip and its details on hover or focus. `max` is the axis end. */
const Bar: FC<{ label: ReactNode; value: number; details: string; max?: number; flagWeak?: boolean }> = ({
  label,
  value,
  details,
  max = 1,
  flagWeak = false,
}) => (
  <li>
    <Tooltip>
      <TooltipTrigger
        render={<div tabIndex={0} />}
        className="hover:bg-secondary/50 focus-visible:ring-ring/50 grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] items-center gap-3 rounded-md py-1 text-sm outline-none focus-visible:ring-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]"
      >
        <span className="leading-tight">{label}</span>
        <span className="border-input flex items-center border-s pe-14">
          <span
            className={cn("h-4 shrink-0 rounded-e", flagWeak && value < WEAK_BELOW ? "bg-mark-json" : "bg-link")}
            style={{ width: `${Math.min(1, value / max) * 100}%` }}
          />
          <span className="-me-14 ps-2 text-xs tabular-nums">{percent(value)}</span>
        </span>
        <span className="sr-only">{details}</span>
      </TooltipTrigger>
      <TooltipContent>{details}</TooltipContent>
    </Tooltip>
  </li>
);

const WeakLegend: FC = () => {
  const { t } = useT();
  return (
    <p className="text-muted-foreground mt-auto flex items-center gap-2 text-xs">
      <span aria-hidden className="bg-mark-json size-2.5 rounded-sm" />
      {t("backend.weak", { pct: percent(WEAK_BELOW) })}
    </p>
  );
};

const Charts: FC<{ data: ModelHealth }> = ({ data }) => {
  const { t, language } = useT();
  const { classes } = data.reliability;
  const nameOf = (entry: { id: string; name: string }) => translateClass(entry.id, entry.name, language);
  const lab = labBars(classes);
  const { tested, untested } = placeGroups(classes);
  const mixed = mixUps(classes);
  // Mix-ups are a few percent: their axis ends at the next 10% instead of 100%.
  const mixedMax = Math.ceil(Math.max(...mixed.map((item) => item.share), 0.1) * 10) / 10;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={t("backend.chart.places")} model={t("backend.model.places")}>
        <ul className="flex flex-col gap-3">
          {tested.map((group) => (
            <li key={group.id}>
              <p className="text-sm font-medium">{nameOf(group)}</p>
              <ul>
                {group.places.map((place) => (
                  <Bar
                    key={place.place}
                    label={<span className="text-muted-foreground">{translatePlace(place.place, language)}</span>}
                    value={place.with_other_places}
                    details={t("backend.samples", { pct: percent(place.with_other_places), n: place.detections.toLocaleString(language) })}
                    flagWeak
                  />
                ))}
              </ul>
            </li>
          ))}
        </ul>
        {untested.length > 0 && (
          <p className="text-muted-foreground text-xs">
            {t("backend.untested", { names: untested.map(nameOf).join(", ") })}
          </p>
        )}
        {tested.some((group) => group.places[0].with_other_places < WEAK_BELOW) && <WeakLegend />}
      </Panel>

      <div className="flex flex-col gap-4">
        <Panel title={t("backend.chart.lab")} model={t("backend.model.lab")}>
          <ul>
            {lab.map((bar) => (
              <Bar
                key={bar.id}
                label={nameOf(bar)}
                value={bar.score}
                details={t("backend.labSamples", { pct: percent(bar.score), n: bar.samples, clean: percent(bar.clean) })}
                flagWeak
              />
            ))}
          </ul>
          {lab.some((bar) => bar.score < WEAK_BELOW) && <WeakLegend />}
        </Panel>

        <Panel title={t("backend.chart.mixed")} model={t("backend.model.lab")} className="flex-1">
          <ul>
            {mixed.map((item) => (
              <Bar
                key={item.id}
                label={
                  <>
                    {nameOf(item)} <span className="text-muted-foreground">→ {nameOf(item.takenFor)}</span>
                  </>
                }
                value={item.share}
                max={mixedMax}
                details={t("backend.mixedSamples", { name: nameOf(item), other: nameOf(item.takenFor), k: item.count, n: item.of })}
              />
            ))}
          </ul>
          <p className="text-muted-foreground mt-auto text-xs">{t("backend.mixedAxis", { pct: percent(mixedMax) })}</p>
        </Panel>
      </div>
    </div>
  );
};

/** The known problems, one card each; the detail and the fix open on click. */
const Problems: FC<{ issues: NonNullable<ModelHealth["known_issues"]>["issues"] }> = ({ issues }) => {
  const { t, language } = useT();
  return (
    <section aria-label={t("backend.issues")}>
      <h2 className="text-muted-foreground mb-2 px-1 font-mono text-[11px] font-medium tracking-wider uppercase">
        {t("backend.issues")}
        {language !== "en" && <span className="tracking-normal normal-case"> · {t("report.detailsInEnglish")}</span>}
      </h2>
      <ul className="grid items-start gap-4 md:grid-cols-3">
        {issues.map((issue) => (
          <li key={issue.id}>
            <details className="group bg-card rounded-xl border">
              <summary className="focus-visible:ring-ring/50 flex cursor-pointer list-none flex-col gap-3 rounded-xl p-4 outline-none focus-visible:ring-2">
                <span className="text-muted-foreground flex items-center justify-between text-xs">
                  <span className="rounded-full border px-2 py-0.5">{t(`issue.${issue.status}`)}</span>
                  <ChevronDownIcon aria-hidden className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </span>
                <span className="text-sm font-medium" lang="en">
                  {issue.title}
                </span>
              </summary>
              <div className="text-muted-foreground flex flex-col gap-2 border-t p-4 text-sm">
                <p lang="en">{issue.detail}</p>
                <p>
                  <span className="text-foreground font-medium">{t("backend.fix")}</span>
                  <span lang="en">{issue.fix}</span>
                </p>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Reliability: how often the classifier is right, what it mixes up, and its known problems. */
export const DataPage: FC = () => {
  const { t } = useT();
  const chatOpen = useChatPanel((s) => s.open);
  const state = useModelHealth();
  const data = state.status === "ready" ? state.data : null;

  return (
    <div className={cn(chatOpen && "lg:pr-[420px]")}>
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">{t("nav.data")}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t("nav.subtitle.data")}</p>
        </div>
        {!data ? (
          <p role="status" className="text-muted-foreground text-sm">
            {t(state.status === "loading" ? "backend.loading" : "backend.unavailable")}
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Figure value={percent(data.reliability.headline.lab_clean_accuracy)} label={t("backend.figure.lab")} />
              <Figure value={percent(data.reliability.headline.lab_stress_accuracy)} label={t("backend.figure.noise")} />
              <Figure value={percent(data.reliability.model.threshold)} label={t("backend.figure.threshold")} />
            </div>
            <p className="text-muted-foreground -mt-2 text-sm">{t("backend.model.current")}</p>
            <Charts data={data} />
            {data.known_issues && <Problems issues={data.known_issues.issues} />}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => download("argus-reliability.csv", "text/csv", reliabilityCsv(data))}>
                <DownloadIcon data-icon="inline-start" />
                {t("backend.csv")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => download("argus-reliability.json", "application/json", JSON.stringify(data, null, 2))}
              >
                <DownloadIcon data-icon="inline-start" />
                {t("backend.json")}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

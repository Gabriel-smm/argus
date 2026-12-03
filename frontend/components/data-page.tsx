"use client";

import { Barlow_Semi_Condensed, IBM_Plex_Sans } from "next/font/google";
import { useEffect, useId, useState, type FC, type ReactNode } from "react";

import { AddedDataView } from "@/components/added-data-view";
import { BackendView } from "@/components/backend-view";
import { BackendViewW5 } from "@/components/backend-view-w5";
import { verdictText } from "@/components/site-report";
import { type SiteReport } from "@/lib/report-types";
import { useCurrentReport } from "@/hooks/use-current-report";
import { siteAnswers, useProfile } from "@/hooks/use-profile";
import {
  COUNT_ORDER,
  formatFrequency,
  formatRange,
  GROUP_TONE,
  normalByKind,
  share,
  VERDICT_TONE,
  WATCH_TONE,
  type Tone,
  type WatchBand,
} from "@/lib/air-view";
import { translateKind, useT } from "@/lib/i18n";
import { DATA_SETS, dataSetFromSearch, searchForDataSet, type DataSet } from "@/lib/view-url";

import styles from "./data-page.module.css";

// Like the app's other fonts (app/layout.tsx), these are bundled at build time and served by
// the app itself, so the page makes no request to Google. The CSS falls back to system fonts.
const barlow = Barlow_Semi_Condensed({ variable: "--font-barlow-semi", subsets: ["latin"], weight: ["500", "600"] });
const plexSans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "500", "600"] });

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

const Chip: FC<{ tone: Tone; children: ReactNode }> = ({ tone, children }) => (
  <span className={cx(styles.chip, styles[tone])}>{children}</span>
);

const Panel: FC<{ title: string; explain?: string; className?: string; children: ReactNode }> = ({
  title,
  explain,
  className,
  children,
}) => (
  <section className={cx(styles.panel, className)} aria-label={title}>
    <h3 className={styles.panelHead}>{title}</h3>
    {explain && <p className={styles.panelExplain}>{explain}</p>}
    {children}
  </section>
);

type BandsState = { status: "loading" } | { status: "failed" } | { status: "ready"; bands: WatchBand[] };

/** Bands to watch at this site, from GET /bands (pipeline/lookup.py bands_to_watch). */
function useBandsToWatch(): BandsState {
  const [state, setState] = useState<BandsState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const { profile, ...answers } = { profile: useProfile.getState().active, ...siteAnswers() };
    const query = new URLSearchParams({ ...(profile ? { profile } : {}), ...answers });
    fetch(`/api/pipeline/bands?${query}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((payload: { bands?: WatchBand[] }) =>
        setState(Array.isArray(payload.bands) ? { status: "ready", bands: payload.bands } : { status: "failed" }),
      )
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      });
    return () => controller.abort();
  }, []);
  return state;
}

/** Air View: the live result, read from the same report the Overview uses. */
const AirView: FC<{ report: SiteReport }> = ({ report }) => {
  const { t, language } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const bands = useBandsToWatch();
  const { headline, explain, explainInEnglish } = verdictText(report, t);
  const verdictTone = VERDICT_TONE[report.verdict];
  const normal = normalByKind(report.signals);
  const normalTotal = normal.reduce((sum, entry) => sum + entry.count, 0);
  const groupLabel = (group: SiteReport["signals"][number]["group"]) => t(`group.${group}`);

  return (
    <>
      <Panel title={t("data.verdict")} className={cx(styles.headline, styles[verdictTone])}>
        <p className={styles.headlineText} role="status">
          {headline}
        </p>
        <p className={styles.headlineExplain} lang={explainInEnglish ? "en" : undefined}>
          {explain}
        </p>
        {explainInEnglish && language !== "en" && <p className={styles.note}>{t("report.detailsInEnglish")}</p>}
      </Panel>

      <div className={styles.grid}>
        <Panel title={t("data.counts")} explain={t("data.countsExplain", { n: report.total })}>
          <ul className={styles.meters}>
            {COUNT_ORDER.map((group) => (
              <li key={group}>
                <div className={styles.meterLabel}>
                  <span>{groupLabel(group)}</span>
                  <span className={styles.num}>{report.counts[group]}</span>
                </div>
                <div className={styles.track} aria-hidden>
                  <div
                    className={cx(styles.fill, styles[GROUP_TONE[group]])}
                    style={{ width: `${share(report.counts[group], report.total)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={t("data.normal")} explain={t("data.normalExplain")}>
          {normal.length === 0 ? (
            <p className={styles.empty}>{t("data.noNormal")}</p>
          ) : (
            <ul className={styles.meters}>
              {normal.map((entry) => (
                <li key={entry.kind}>
                  <div className={styles.meterLabel}>
                    <span>{translateKind(entry.kind, language)}</span>
                    <span className={styles.num}>{entry.count}</span>
                  </div>
                  <div className={styles.track} aria-hidden>
                    <div className={cx(styles.fill, styles.ok)} style={{ width: `${share(entry.count, normalTotal)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={t("data.signals")} explain={t("data.signalsExplain")}>
        {language !== "en" && <p className={styles.note}>{t("report.detailsInEnglish")}</p>}
        <ul className={styles.list}>
          {report.signals.map((signal) => {
            const expanded = open === signal.id;
            const frequency = formatFrequency(signal.frequency_hz);
            const detailsId = `air-signal-${signal.id}`;
            return (
              <li key={signal.id}>
                <button
                  type="button"
                  className={styles.row}
                  aria-expanded={expanded}
                  aria-controls={detailsId}
                  onClick={() => setOpen(expanded ? null : signal.id)}
                >
                  <span className={styles.rowMain}>
                    <span className={styles.rowName}>{translateKind(signal.kind, language)}</span>
                    <span className={styles.rowSub} lang="en">
                      {signal.band ?? t("data.noBand")}
                    </span>
                  </span>
                  {frequency && <span className={styles.freq}>{frequency}</span>}
                  <Chip tone={GROUP_TONE[signal.group]}>{groupLabel(signal.group)}</Chip>
                </button>
                {expanded && (
                  <div id={detailsId} className={styles.details}>
                    <p lang="en">{signal.reason}</p>
                    <p>
                      <strong>{t("report.next")}</strong>
                      <span lang="en">{signal.check_next}</span>
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title={t("data.bands")} explain={t("data.bandsExplain")}>
        {bands.status === "loading" && <p className={styles.empty}>{t("data.bandsLoading")}</p>}
        {bands.status === "failed" && <p className={styles.empty}>{t("data.bandsUnavailable")}</p>}
        {bands.status === "ready" && (
          <ul className={styles.list}>
            {bands.bands.map((band) => (
              <li key={band.id} className={styles.row}>
                <span className={styles.rowMain}>
                  <span className={styles.rowName} lang="en">
                    {band.name}
                  </span>
                  <span className={styles.rowSub} lang="en">
                    {band.why}
                  </span>
                </span>
                <span className={styles.freq}>{formatRange(band.low_hz, band.high_hz)}</span>
                <Chip tone={WATCH_TONE[band.priority]}>{t(`watch.${band.priority}`)}</Chip>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
};

/** The page's data set, kept in the URL (/?view=data&set=w5) so it can be bookmarked and shared. */
function useDataSet(): [DataSet, (next: DataSet) => void] {
  const [set, setSet] = useState<DataSet>("current");
  useEffect(() => {
    const read = () => setSet(dataSetFromSearch(window.location.search));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const choose = (next: DataSet) => {
    setSet(next);
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", `${pathname}${searchForDataSet(next, search)}`);
  };
  return [set, choose];
}

/**
 * Reliability and data: "Which model and data?" at the top, Air View (what is in the air
 * here, live) for every choice, then the chosen set: the current model's reliability, the
 * earlier model's (restored), or what you added.
 */
export const DataPage: FC = () => {
  const { t } = useT();
  const current = useCurrentReport();
  const report = current?.report ?? null;
  const [set, setSet] = useDataSet();
  const pickerId = useId();

  return (
    <div className={cx(styles.page, barlow.variable, plexSans.variable)}>
      <div className={styles.inner}>
        <div>
          <h1 className={styles.pageTitle}>{t("data.title")}</h1>
          <p className={styles.sectionExplain} style={{ margin: "6px 0 0" }}>
            {t("nav.subtitle.data")}
          </p>
        </div>

        <div className={styles.setPicker}>
          <label htmlFor={pickerId} className={styles.panelHead}>
            {t("data.setLabel")}
          </label>
          <select id={pickerId} value={set} onChange={(event) => setSet(event.target.value as DataSet)}>
            {DATA_SETS.map((id) => (
              <option key={id} value={id}>
                {t(`data.set.${id}`)}
              </option>
            ))}
          </select>
        </div>

        <h2 className={styles.sectionTitle}>{t("data.airView")}</h2>
        <p className={styles.sectionExplain}>{t("data.airViewExplain")}</p>
        {report ? (
          <AirView report={report} />
        ) : (
          <Panel title={t("data.airView")}>
            <p className={styles.empty}>{t("data.empty")}</p>
          </Panel>
        )}

        <h2 className={styles.sectionTitle}>{t(set === "added" ? "data.set.added" : "data.backend")}</h2>
        <p className={styles.sectionExplain}>{t(`data.setExplain.${set}`)}</p>
        {set === "current" && <BackendView />}
        {set === "w5" && <BackendViewW5 />}
        {set === "added" && <AddedDataView />}
      </div>
    </div>
  );
};

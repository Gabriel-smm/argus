"use client";

import { ChevronDownIcon, DownloadIcon } from "lucide-react";
import { Fragment, useEffect, useState, type FC, type ReactNode } from "react";

import type { Tone } from "@/lib/air-view";
import {
  ISSUE_TONE,
  modelShort,
  msRange,
  percent,
  RADIO_TONE,
  reliabilityCsv,
  TIER_TONE,
  type ModelHealth,
  type ReliabilityClass,
} from "@/lib/backend-view-w5";
import { translateClass, useT, type Language, type MessageKey } from "@/lib/i18n";

import styles from "./data-page.module.css";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

const Chip: FC<{ tone: Tone; children: ReactNode }> = ({ tone, children }) => (
  <span className={cx(styles.chip, styles[tone])}>{children}</span>
);

const SubPanel: FC<{ title: string; explain?: string; children: ReactNode }> = ({ title, explain, children }) => (
  <section className={styles.subPanel} aria-label={title}>
    <h4 className={styles.panelHead}>{title}</h4>
    {explain && <p className={styles.panelExplain}>{explain}</p>}
    {children}
  </section>
);

type Load = { status: "loading" | "failed" } | { status: "ready"; data: ModelHealth };

/** GET /model-health?set=w5: the wave-5 models' reliability, radios and audit. */
function useModelHealthW5(): Load {
  const [state, setState] = useState<Load>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pipeline/model-health?set=w5", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      // An older service ignores ?set= and sends the current model: refuse it rather than misread it.
      .then((payload: (ModelHealth & { set?: string }) | null) =>
        setState(payload?.set === "w5" && payload.reliability?.classes ? { status: "ready", data: payload } : { status: "failed" }),
      )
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

const radioShortKey = (id: string) => `radioShort.${id}` as MessageKey;

/** One class in the reliability table, with its expandable details and tappable radio chips. */
const ClassRow: FC<{ id: string; entry: ReliabilityClass; data: ModelHealth; language: Language }> = ({
  id,
  entry,
  data,
  language,
}) => {
  const { t } = useT();
  const [expanded, setExpanded] = useState(false);
  const [radio, setRadio] = useState<string | null>(null);
  const checks = data.radios.compatibility[id] ?? {};
  const chosen = radio ? checks[radio] : undefined;
  const detailsId = `backend-w5-class-${id}`;
  const name = translateClass(id, entry.name, language);

  return (
    <>
      <tr>
        <th scope="row">
          <button
            type="button"
            className={styles.cellButton}
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDownIcon aria-hidden size={14} className={cx(styles.chevron, expanded && styles.chevronOpen)} />
            {name}
          </button>
          {entry.licence_warning && <p className={styles.warnLine}>{t("health.licenceWarning")}</p>}
        </th>
        <td>
          <Chip tone={TIER_TONE[entry.tier]}>{t(`tier.${entry.tier}`)}</Chip>
        </td>
        <td className={styles.numCell}>{entry.test_recordings}</td>
        <td className={styles.numCell}>
          {entry.best_recall ? (
            <>
              {percent(entry.best_recall.recall)}
              <span className={styles.cellSub}>{modelShort(entry.best_recall.model)}</span>
            </>
          ) : (
            "–"
          )}
        </td>
        <td>
          {entry.most_confused_with ? (
            <>
              {translateClass(entry.most_confused_with.class, entry.most_confused_with.name, language)}{" "}
              <span className={styles.num}>{percent(entry.most_confused_with.share)}</span>
            </>
          ) : (
            <span className={styles.muted}>{t("backend.none")}</span>
          )}
        </td>
        <td className={styles.numCell}>{msRange(entry.training_rate_hz)}</td>
        <td>
          <span className={styles.chipRow}>
            {data.radios.radios.map((item) => {
              const check = checks[item.id];
              if (!check) return null;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={radio === item.id}
                  aria-label={`${item.name}: ${t(`radio.${check.status}`)}`}
                  className={cx(styles.chip, styles.chipButton, styles[RADIO_TONE[check.status]])}
                  onClick={() => setRadio((current) => (current === item.id ? null : item.id))}
                >
                  {t(radioShortKey(item.id))}
                </button>
              );
            })}
          </span>
        </td>
      </tr>
      {(chosen || expanded) && (
        <tr className={styles.detailRow}>
          <td colSpan={7} id={detailsId}>
            {chosen && radio && (
              <p>
                <strong>{data.radios.radios.find((item) => item.id === radio)?.name}: </strong>
                {t(`radio.${chosen.status}`)}. <span lang="en">{chosen.reason}</span>
              </p>
            )}
            {expanded && (
              <>
                <p lang="en">{entry.note}</p>
                <p>
                  <strong>{t("backend.scores")}: </strong>
                  {Object.entries(entry.recall).map(([model, value], index) => (
                    <Fragment key={model}>
                      {index > 0 && " · "}
                      {modelShort(model)} {value === null ? t("backend.notScored") : percent(value)}
                      {model === entry.routed_model && <em> ({t("backend.routed")})</em>}
                    </Fragment>
                  ))}
                </p>
                <p>
                  <strong>{t("backend.dataKind")}: </strong>
                  {t(`kind.${entry.real_or_simulated}`)} · <strong>{t("backend.trainingWindows")}: </strong>
                  <span className={styles.num}>{entry.training_windows.toLocaleString(language)}</span>
                </p>
                <p>
                  <strong>{t("backend.datasets")}: </strong>
                  {entry.datasets.map((dataset, index) => (
                    <Fragment key={dataset}>
                      {index > 0 && " · "}
                      <span className={styles.num}>{dataset}</span>{" "}
                      <span lang="en">({entry.licences[dataset]})</span>
                    </Fragment>
                  ))}
                </p>
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
};

const BackendBody: FC<{ data: ModelHealth }> = ({ data }) => {
  const { t, language } = useT();
  const [radio, setRadio] = useState(data.radios.radios[0]?.id ?? null);
  const { reliability, radios, known_issues: issues } = data;
  const chosen = radios.radios.find((item) => item.id === radio);
  const date = reliability.headline.created
    ? new Date(reliability.headline.created).toLocaleDateString(language, { year: "numeric", month: "short", day: "numeric" })
    : "–";
  const className = (id: string) => translateClass(id, reliability.classes[id]?.name, language);

  return (
    <div className={styles.backendBody}>
      <div className={cx(styles.subPanel, styles.headline, styles.warn)}>
        <p className={styles.headlineText}>
          {t("backend.headline", { pct: percent(reliability.headline.window_accuracy) })}
        </p>
        <p className={styles.headlineExplain}>{t("backend.overstates")}</p>
      </div>

      <SubPanel title={t("backend.table")} explain={t("backend.tableExplain")}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t("col.signal")}</th>
                <th scope="col">{t("col.reliability")}</th>
                <th scope="col">{t("col.tests")}</th>
                <th scope="col">{t("col.best")}</th>
                <th scope="col">{t("col.confused")}</th>
                <th scope="col">{t("col.trained")}</th>
                <th scope="col">{t("col.works")}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(reliability.classes).map(([id, entry]) => (
                <ClassRow key={id} id={id} entry={entry} data={data} language={language} />
              ))}
            </tbody>
          </table>
        </div>
        {language !== "en" && <p className={styles.note}>{t("report.detailsInEnglish")}</p>}
      </SubPanel>

      <SubPanel title={t("backend.radios")} explain={t("backend.radiosExplain")}>
        <fieldset className={styles.picker}>
          <legend className={styles.srOnly}>{t("health.pickRadio")}</legend>
          {radios.radios.map((item) => (
            <label key={item.id} className={cx(styles.pickerOption, radio === item.id && styles.pickerOn)}>
              <input
                type="radio"
                name="backend-w5-radio"
                value={item.id}
                checked={radio === item.id}
                onChange={() => setRadio(item.id)}
                className={styles.srOnly}
              />
              {item.name} · <span className={styles.num}>{t("health.rate", { rate: item.sample_rate_hz / 1e6 })}</span>
            </label>
          ))}
        </fieldset>
        {chosen && (
          <ul className={styles.list} aria-live="polite">
            {Object.entries(radios.compatibility).map(([id, perRadio]) => {
              const check = perRadio[chosen.id];
              if (!check) return null;
              return (
                <li key={id} className={styles.row}>
                  <span className={styles.rowMain}>
                    <span className={styles.rowName}>{className(id)}</span>
                    <span className={styles.rowSub} lang="en">
                      {check.reason}
                    </span>
                  </span>
                  <span className={styles.freq}>
                    {t("health.width", { width: radios.signal_bandwidth_hz[id]?.text ?? "?" })}
                  </span>
                  <Chip tone={RADIO_TONE[check.status]}>{t(`radio.${check.status}`)}</Chip>
                </li>
              );
            })}
          </ul>
        )}
      </SubPanel>

      <SubPanel title={t("backend.sources")} explain={t("backend.sourcesExplain")}>
        <ul className={styles.list}>
          {Object.entries(reliability.datasets).map(([id, dataset]) => (
            <li key={id} className={styles.row}>
              <span className={styles.rowMain}>
                <span className={cx(styles.rowName, styles.num)}>{id}</span>
                <span className={styles.rowSub}>
                  {t("backend.usedFor", { classes: (dataset.classes ?? []).map(className).join(", ") })}
                </span>
                <span className={styles.rowSub} lang="en">
                  {t("backend.licence")}: {dataset.licence}
                </span>
                {!dataset.open_licence && (
                  <span className={styles.warnLine}>
                    {t("health.licenceWarning")}
                    {dataset.issue && (
                      <>
                        {" "}
                        <a href={dataset.issue} target="_blank" rel="noreferrer" className={styles.link}>
                          {t("backend.licenceIssue")}
                        </a>
                      </>
                    )}
                  </span>
                )}
              </span>
              <Chip tone={dataset.real_or_simulated === "simulated" ? "idle" : "ok"}>
                {t(`kind.${dataset.real_or_simulated}`)}
              </Chip>
            </li>
          ))}
        </ul>
      </SubPanel>

      {issues && (
        <SubPanel title={t("backend.issues")} explain={t("backend.issuesExplain", { source: issues.source })}>
          <ul className={styles.list}>
            {issues.issues.map((issue) => (
              <li key={issue.id} className={cx(styles.row, styles.rowTop)}>
                <span className={styles.rowMain} lang="en">
                  <span className={styles.rowName}>{issue.title}</span>
                  <span className={styles.rowSub}>{issue.detail}</span>
                  <span className={styles.rowSub}>
                    <strong className={styles.fixLabel}>{t("backend.fix")}</strong>
                    {issue.fix}
                  </span>
                </span>
                <Chip tone={ISSUE_TONE[issue.status]}>{t(`issue.${issue.status}`)}</Chip>
              </li>
            ))}
          </ul>
          {language !== "en" && <p className={styles.note}>{t("report.detailsInEnglish")}</p>}
        </SubPanel>
      )}

      <footer className={styles.footer}>
        <span className={styles.muted}>{t("backend.run", { run: reliability.run, date })}</span>
        <span className={styles.footerButtons}>
          <button
            type="button"
            className={styles.back}
            onClick={() => download(`argus-model-reliability-w5-${reliability.run}.csv`, "text/csv", reliabilityCsv(data))}
          >
            <DownloadIcon aria-hidden size={16} />
            {t("backend.csv")}
          </button>
          <button
            type="button"
            className={styles.back}
            onClick={() =>
              download(
                `argus-model-report-w5-${reliability.run}.json`,
                "application/json",
                JSON.stringify(data, null, 2) + "\n",
              )
            }
          >
            <DownloadIcon aria-hidden size={16} />
            {t("backend.json")}
          </button>
        </span>
      </footer>
    </div>
  );
};

/**
 * The earlier model (wave 5, trained on public datasets): per-class table with the score of
 * each model and the routed one, the radio picker, the data sources and licences, Gabriel's
 * known issues, and the downloads. Not the model the app uses now.
 */
export const BackendViewW5: FC = () => {
  const { t } = useT();
  const health = useModelHealthW5();
  if (health.status !== "ready") {
    return <p className={styles.empty}>{t(health.status === "loading" ? "backend.loading" : "backend.unavailable")}</p>;
  }
  return <BackendBody data={health.data} />;
};

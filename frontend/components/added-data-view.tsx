"use client";

import { CheckIcon, CircleHelpIcon, XIcon } from "lucide-react";
import { useEffect, useState, type FC, type ReactNode } from "react";

import { useAddedFiles } from "@/hooks/use-added-files";
import { listChecks, type DataCheck } from "@/lib/added-files";
import { useT, type MessageKey } from "@/lib/i18n";

import styles from "./data-page.module.css";

type ServerCheck = { ok: boolean; text: string };
type Recording = {
  name: string;
  type: "replay";
  size_bytes: number;
  added_at: string;
  entries: number | null;
  frequency_hz: number | null;
  checks: Partial<Record<DataCheck["id"], ServerCheck>>;
};
type Load = { status: "loading" | "failed" } | { status: "ready"; folder: string; recordings: Recording[] };

/** GET /added-data: the saved recordings Replay plays, with the service's checks. */
function useReplayRecordings(): Load {
  const [state, setState] = useState<Load>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pipeline/added-data", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((payload: { folder: string; recordings: Recording[] }) =>
        setState({ status: "ready", folder: payload.folder, recordings: payload.recordings ?? [] }),
      )
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      });
    return () => controller.abort();
  }, []);
  return state;
}

/** "12 KB", "3.4 MB". */
export function sizeText(bytes: number | undefined): string {
  if (bytes === undefined) return "–";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CHECK_ORDER: DataCheck["id"][] = ["format", "privacy", "cellular", "licence"];
const CHECK_LABEL: Record<DataCheck["id"], MessageKey> = {
  format: "data.check.format",
  privacy: "data.check.privacy",
  cellular: "data.check.cellular",
  licence: "data.check.licence",
};

const CheckLine: FC<{ id: DataCheck["id"]; ok: boolean | null; children: ReactNode; english?: boolean }> = ({
  id,
  ok,
  children,
  english,
}) => {
  const { t } = useT();
  const Icon = ok === true ? CheckIcon : ok === false ? XIcon : CircleHelpIcon;
  return (
    <li className={styles.checkLine}>
      <Icon aria-hidden size={14} className={ok === true ? styles.checkOk : ok === false ? styles.checkBad : styles.muted} />
      <span>
        <strong>{t(CHECK_LABEL[id])}: </strong>
        <span lang={english ? "en" : undefined}>{children}</span>
      </span>
    </li>
  );
};

const Table: FC<{ children: ReactNode }> = ({ children }) => {
  const { t } = useT();
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            {(["name", "type", "size", "added", "entries", "checks"] as const).map((column) => (
              <th key={column} scope="col">
                {t(`data.added.col.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
};

/**
 * "Your added data": the known-device lists added with Add data (checked in the browser,
 * lib/added-files.ts) and the saved recordings Replay plays (checked by the service).
 */
export const AddedDataView: FC = () => {
  const { t, language } = useT();
  const files = useAddedFiles((s) => s.files);
  const replay = useReplayRecordings();
  const when = (iso: string | undefined) =>
    iso ? new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" }) : "–";

  return (
    <div className={styles.backendBody}>
      <section className={styles.subPanel} aria-label={t("data.added.lists")}>
        <h4 className={styles.panelHead}>{t("data.added.lists")}</h4>
        <p className={styles.panelExplain}>{t("data.added.listsExplain")}</p>
        {files.length === 0 ? (
          <p className={styles.empty}>{t("data.added.noLists")}</p>
        ) : (
          <Table>
            {files.map((file) => {
              const checks = listChecks(file);
              return (
                <tr key={file.id}>
                  <th scope="row" className={styles.num}>
                    {file.name}
                  </th>
                  <td>{t("data.added.type.list")}</td>
                  <td className={styles.numCell}>{sizeText(file.size)}</td>
                  <td>{when(file.addedAt)}</td>
                  <td className={styles.numCell}>{file.check?.ok ? file.check.count : "–"}</td>
                  <td>
                    <ul className={styles.checkList}>
                      {checks.map((check) => (
                        <CheckLine key={check.id} id={check.id} ok={check.ok}>
                          {t(check.key as MessageKey, check.vars)}
                        </CheckLine>
                      ))}
                    </ul>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>

      <section className={styles.subPanel} aria-label={t("data.added.replay")}>
        <h4 className={styles.panelHead}>{t("data.added.replay")}</h4>
        {replay.status === "loading" && <p className={styles.empty}>{t("backend.loading")}</p>}
        {replay.status === "failed" && <p className={styles.empty}>{t("data.added.unavailable")}</p>}
        {replay.status === "ready" && (
          <>
            <p className={styles.panelExplain}>{t("data.added.replayExplain", { folder: replay.folder })}</p>
            {replay.recordings.length === 0 ? (
              <p className={styles.empty}>{t("data.added.noReplay")}</p>
            ) : (
              <Table>
                {replay.recordings.map((recording) => (
                  <tr key={recording.name}>
                    <th scope="row" className={styles.num}>
                      {recording.name}
                    </th>
                    <td>{t("data.added.type.replay")}</td>
                    <td className={styles.numCell}>{sizeText(recording.size_bytes)}</td>
                    <td>{when(recording.added_at)}</td>
                    <td className={styles.numCell}>
                      {recording.entries === null ? "–" : t("data.added.samples", { n: recording.entries.toLocaleString(language) })}
                    </td>
                    <td>
                      <ul className={styles.checkList}>
                        {CHECK_ORDER.flatMap((id) => {
                          const check = recording.checks[id];
                          return check
                            ? [
                                <CheckLine key={id} id={id} ok={check.ok} english>
                                  {check.text}
                                </CheckLine>,
                              ]
                            : [];
                        })}
                      </ul>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            {language !== "en" && replay.recordings.length > 0 && <p className={styles.note}>{t("report.detailsInEnglish")}</p>}
          </>
        )}
      </section>
    </div>
  );
};

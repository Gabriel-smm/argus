"use client";

import { useRef, useState, type DragEvent, type FC, type ReactNode } from "react";
import { FileIcon, LoaderIcon, UploadIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PacketExport } from "@/components/packet";
import { useAddedFiles } from "@/hooks/use-added-files";
import { useT, type MessageKey } from "@/lib/i18n";
import type { AddedFile, FileCheck } from "@/lib/added-files";
import type { ReportSummary } from "@/lib/report-types";
import { cn } from "@/lib/utils";

const BAD: Record<Extract<FileCheck, { ok: false }>["reason"], MessageKey> = {
  empty: "files.bad.empty",
  invalid: "files.bad.invalid",
  unknown: "files.bad.unknown",
  too_big: "files.bad.too_big",
};

function describe(file: AddedFile, t: (key: MessageKey, vars?: Record<string, string | number>) => string) {
  const check = file.check;
  if (!check) return { text: t("files.checking"), ok: true };
  if (!check.ok) return { text: t(BAD[check.reason]), ok: false };
  return { text: t("files.emitters", { n: check.count }), ok: true };
}

/** Choose or drop files, and the list of files added so far. They stay until removed. */
const FilePicker: FC = () => {
  const { t } = useT();
  const files = useAddedFiles((s) => s.files);
  const addFiles = useAddedFiles((s) => s.addFiles);
  const removeFile = useAddedFiles((s) => s.removeFile);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    addFiles(event.dataTransfer.files);
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-4 text-sm transition-colors motion-reduce:transition-none",
          over ? "border-status-live bg-status-live/10" : "border-foreground/20",
        )}
      >
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <UploadIcon aria-hidden />
          {t("files.choose")}
        </Button>
        <span className="text-muted-foreground">{t("files.drop")}</span>
        <input
          ref={input}
          type="file"
          multiple
          accept=".json,.jsonl,.csv,application/json,text/csv"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {files.map((file) => {
            const { text, ok } = describe(file, t);
            return (
              <li key={file.id} className="bg-muted/40 flex items-center gap-2 rounded-lg px-3 py-2 text-sm">
                {file.check ? (
                  <FileIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                ) : (
                  <LoaderIcon aria-hidden className="text-muted-foreground size-4 shrink-0 animate-spin motion-reduce:animate-none" />
                )}
                <span className="min-w-0 truncate">{file.name}</span>
                <span className={cn("ms-auto shrink-0 text-xs", ok ? "text-muted-foreground" : "text-error-text")}>{text}</span>
                <button
                  type="button"
                  onClick={() => removeFile(file.id)}
                  aria-label={t("files.remove", { name: file.name })}
                  className="text-muted-foreground hover:text-foreground shrink-0 rounded p-0.5"
                >
                  <XIcon aria-hidden className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const Panel: FC<{ id: string; title: string; intro: string; children: ReactNode }> = ({ id, title, intro, children }) => (
  <section id={id} aria-label={title} className="bg-muted/30 flex flex-col gap-3 rounded-2xl border p-4">
    <div>
      <h3 className="text-base font-medium">{title}</h3>
      <p className="text-muted-foreground mt-1 text-sm">{intro}</p>
    </div>
    {children}
  </section>
);

/** Report page: add a list of the site's known emitters; the live report counts them as normal. */
export const AddDataPanel: FC<{ id: string }> = ({ id }) => {
  const { t } = useT();
  return (
    <Panel id={id} title={t("add.title")} intro={t("add.intro")}>
      <FilePicker />
    </Panel>
  );
};

/** "Add data", next to Package for HQ: opens the panel in place. */
export const AddDataButton: FC<{ open: boolean; onToggle: () => void; controls: string }> = ({ open, onToggle, controls }) => {
  const { t } = useT();
  return (
    <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <UploadIcon aria-hidden />
      {t("add.button")}
    </Button>
  );
};

/** The report's last row: Package for HQ and Add data side by side, the panel opening in place. */
export const ReportActions: FC<{ summary: ReportSummary }> = ({ summary }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <PacketExport summary={summary} />
        <AddDataButton open={open} onToggle={() => setOpen((value) => !value)} controls="add-data" />
      </div>
      {open && <AddDataPanel id="add-data" />}
    </div>
  );
};

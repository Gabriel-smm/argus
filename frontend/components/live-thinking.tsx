"use client";

import { useState, type FC } from "react";
import { BrainIcon, ChevronDownIcon } from "lucide-react";

import { PipelineView } from "@/components/pipeline-view";
import { useLive } from "@/hooks/use-live";
import { useLiveThinking } from "@/hooks/use-live-thinking";
import { translate, translateClass, useT, type Language, type MessageKey } from "@/lib/i18n";
import { hzText, type ThinkingLine } from "@/lib/live-thinking";
import { logText } from "@/lib/risk";
import { signalName } from "@/lib/signals";
import { cn } from "@/lib/utils";

function lineText(line: ThinkingLine, language: Language): string {
  if (line.key === "think.newType") {
    const label = String(line.vars.label);
    return translate(language, "think.newType", { ...line.vars, label: translateClass(label, signalName(label), language) });
  }
  if (line.key.startsWith("think.")) return translate(language, line.key as MessageKey, line.vars);
  return logText({ key: line.key, vars: line.vars, signal: 0 }, language);
}

/**
 * "Show how Argus is thinking" on the Overview, under the summary: the seven stages with
 * running counts, the log that only grows, and the signal types heard so far. Closed at first.
 */
export const LiveThinking: FC = () => {
  const { t, language } = useT();
  const [open, setOpen] = useState(false);
  const listening = useLive((s) => s.snapshot.listening);
  const { counts, lines, heard } = useLiveThinking();
  const started = counts[0] > 0;

  return (
    <section aria-labelledby="live-thinking-toggle" className="bg-muted/20 rounded-xl border">
      <button
        id="live-thinking-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="live-thinking-body"
        onClick={() => setOpen((value) => !value)}
        className="hover:bg-muted/40 focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-xl px-4 py-3 text-start text-sm font-medium outline-none focus-visible:ring-2"
      >
        <BrainIcon aria-hidden className="text-muted-foreground size-4" />
        {t(open ? "think.hide" : "think.show")}
        {started && <span className="text-muted-foreground text-xs font-normal tabular-nums">· {t("think.pass", { n: lines.at(-1)?.pass ?? 0 })}</span>}
        <ChevronDownIcon aria-hidden className={cn("ms-auto size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open && (
        <div id="live-thinking-body" className="flex flex-col gap-4 px-4 pb-4">
          <p className="text-muted-foreground text-xs">{t("think.explain")}</p>
          <PipelineView counts={counts} active={listening} />
          {!started ? (
            <p className="text-muted-foreground text-sm">{t(listening ? "think.waiting" : "think.idle")}</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <section aria-label={t("think.thinking")} className="bg-muted/30 rounded-xl border p-4">
                <h3 className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">{t("think.thinking")}</h3>
                {/* Lines are only ever added, so a reader never loses their place. */}
                <ol aria-live="polite" className="flex max-h-72 flex-col gap-1.5 overflow-y-auto text-sm leading-relaxed">
                  {lines.map((line, index) => (
                    <li
                      key={line.id}
                      className={cn("fade-in animate-in duration-700 motion-reduce:animate-none", index < lines.length - 1 && "text-muted-foreground")}
                    >
                      <span className="text-muted-foreground me-2 font-mono text-[11px] tabular-nums">{t("think.pass", { n: line.pass })}</span>
                      {lineText(line, language)}
                    </li>
                  ))}
                </ol>
              </section>
              <section aria-label={t("think.heard")} className="bg-muted/30 rounded-xl border p-4">
                <h3 className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">{t("think.heard")}</h3>
                {heard.length === 0 ? (
                  <p className="text-muted-foreground text-sm">{t("think.noneHeard")}</p>
                ) : (
                  <ul aria-live="polite" className="flex flex-col gap-1">
                    {heard.map((entry) => (
                      <li key={entry.label} className="fade-in slide-in-from-top-1 animate-in flex items-center gap-2 text-sm duration-500 motion-reduce:animate-none">
                        <span className="min-w-0 truncate">{translateClass(entry.label, signalName(entry.label), language)}</span>
                        <span className="text-muted-foreground text-xs tabular-nums">{t("think.times", { n: entry.count })}</span>
                        <span className="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums">{hzText(entry.first_hz)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

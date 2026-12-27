"use client";

import { useEffect, useState, type FC } from "react";
import { Loader2Icon, MessageSquareIcon, PlayIcon, SquareIcon } from "lucide-react";

import { ReportActions } from "@/components/added-files";
import { OpenPacketLink, PacketView, usePacketView } from "@/components/packet";
import { SiteReport } from "@/components/site-report";
import { Button } from "@/components/ui/button";
import { useChatPanel } from "@/hooks/use-chat-panel";
import { useCurrentReport } from "@/hooks/use-current-report";
import { useDirection } from "@/hooks/use-direction";
import { useDevice, useLive, useLiveProblem } from "@/hooks/use-live";
import { useProfile } from "@/hooks/use-profile";
import { useT } from "@/lib/i18n";
import type { ReportSummary, SiteReport as SiteReportData } from "@/lib/report-types";
import { formatDuration, radioMissing } from "@/lib/signals";
import { cn } from "@/lib/utils";

/** A second's tick while listening, for the "listening for" clock. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** One line under the title: where, what area, how, for how long, and how many signals. */
const HeaderLine: FC<{ report: SiteReportData | null }> = ({ report }) => {
  const { t } = useT();
  const fields = useProfile((s) => (s.active ? s.fields[s.active] : undefined)) ?? {};
  const listening = useLive((s) => s.snapshot.listening);
  const startedAt = useLive((s) => s.snapshot.started_at);
  const now = useNow(listening);
  const signals = report?.risk?.signals.length ?? report?.total ?? 0;
  const parts = [
    fields.ship_name || report?.site || t("scan.thisSite"),
    fields.region,
    fields.mode || fields.site_type,
    listening && startedAt ? t("overview.listeningFor", { time: formatDuration(now - Date.parse(startedAt)) }) : t("overview.notListening"),
    t(signals === 1 ? "overview.signals.one" : "overview.signals.other", { n: signals }),
  ].filter(Boolean);
  return (
    <p className="text-muted-foreground mt-1 text-sm" lang="en">
      {parts.join(" · ")}
    </p>
  );
};

/** Listen live: the HackRF, or the saved recordings when Replay was picked on the RF expert page. */
const ListenButton: FC<{ large?: boolean }> = ({ large = false }) => {
  const { t } = useT();
  const starting = useLive((s) => s.starting);
  const start = useLive((s) => s.start);
  return (
    <Button size={large ? "lg" : "sm"} className={cn(large && "h-11 px-8! text-base")} onClick={() => void start()} disabled={starting}>
      {starting ? (
        <Loader2Icon data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />
      ) : (
        <PlayIcon data-icon="inline-start" />
      )}
      {t("overview.listen")}
    </Button>
  );
};

const LiveError: FC = () => {
  const message = useLiveProblem();
  return message ? (
    <p role="alert" className="text-sm text-error-text">
      {message}
    </p>
  ) : null;
};

/** Listen or Stop, and Chat. */
const LiveControls: FC = () => {
  const { t } = useT();
  const listening = useLive((s) => s.snapshot.listening);
  const stop = useLive((s) => s.stop);
  const showChat = useChatPanel((s) => s.show);
  const unread = useChatPanel((s) => s.unread);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {listening ? (
          <Button variant="outline" size="sm" onClick={() => void stop()}>
            <SquareIcon data-icon="inline-start" className="fill-current" />
            {t("overview.stop")}
          </Button>
        ) : (
          <ListenButton />
        )}
        <Button variant="outline" size="sm" onClick={showChat} className="relative">
          <MessageSquareIcon data-icon="inline-start" />
          {t("overview.chat")}
          {unread && <span aria-hidden className="bg-status-live absolute -top-1 -right-1 size-2.5 rounded-full" />}
        </Button>
      </div>
      <LiveError />
    </div>
  );
};

/** Before listening: one message and the Listen button, centred. A packet from the field can be opened too. */
const Idle: FC = () => {
  const { t } = useT();
  const noRadio = radioMissing(useDevice());
  return (
    <div className="flex min-h-[calc(100dvh-14rem)] flex-col items-center justify-center gap-6 text-center">
      <p className="max-w-xl text-2xl font-medium tracking-tight text-balance sm:text-3xl">{t("overview.idle")}</p>
      <ListenButton large />
      {noRadio && <p className="text-muted-foreground text-sm">{t("overview.noRadio")}</p>}
      <LiveError />
      <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-2 text-sm">
        {t("rec.packet")} <OpenPacketLink />
      </div>
    </div>
  );
};

/** The live report as a summary, so Package for HQ works on it. */
function liveSummary(report: SiteReportData, device: string): ReportSummary {
  return { data_name: `Live: ${device}`, observations: report.total, site_report: report };
}

/**
 * The executive view: one line on where and how long, then what needs doing, ordered by risk,
 * from the live radio (the HackRF, or saved recordings when Replay was picked).
 */
export const Overview: FC = () => {
  const { t } = useT();
  const listening = useLive((s) => s.snapshot.listening);
  const device = useLive((s) => s.snapshot.device?.name ?? s.snapshot.describe ?? "the radio");
  const opened = usePacketView((s) => s.opened);
  const closePacket = usePacketView((s) => s.close);
  const chatOpen = useChatPanel((s) => s.open);
  const current = useCurrentReport();
  const direction = useDirection();

  const idle = !opened && !current && !listening;

  let body;
  if (opened) {
    // A packet opened at HQ: shown on its own until closed, never mixed with this computer's result.
    body = <PacketView packet={opened.packet} report={opened.report} onClose={closePacket} />;
  } else if (current) {
    body = (
      <SiteReport
        report={current.report}
        actions={<ReportActions summary={liveSummary(current.report, device)} />}
        reviewable
        direction={direction}
      />
    );
  } else if (listening) {
    body = (
      <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
        <Loader2Icon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        {t("overview.waiting")}
      </p>
    );
  } else {
    body = <Idle />;
  }

  return (
    // With the chat open on a wide screen, the page makes room for it instead of hiding under it.
    <div className={cn(chatOpen && "lg:pr-[420px]")}>
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">{t("nav.overview")}</h1>
          {!idle && <HeaderLine report={current?.report ?? null} />}
        </div>
        {!idle && <LiveControls />}
        {body}
      </main>
    </div>
  );
};

"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { ChevronDownIcon, RadioIcon } from "lucide-react";

import { useDevice, useLive } from "@/hooks/use-live";
import { useProfile } from "@/hooks/use-profile";
import { useT, type MessageKey } from "@/lib/i18n";
import { antennaOf, deviceDetails, sensorBar } from "@/lib/sensor";
import { cn } from "@/lib/utils";

const STATE_DOT = {
  listening: "bg-status-live animate-pulse motion-reduce:animate-none",
  replay: "bg-sky-400",
  idle: "bg-muted-foreground",
} as const;

/**
 * The slim bar under the navigation on Overview and RF expert: the device and its status
 * (GET /live/device), the antenna from setup, and Listening / Idle / Replay. Opens a small
 * panel with the device details.
 */
export const SensorBar: FC = () => {
  const { t } = useT();
  const device = useDevice();
  const listening = useLive((s) => s.snapshot.listening);
  const source = useLive((s) => s.snapshot.source);
  const antenna = useProfile((s) => antennaOf(s.active ? s.fields[s.active] : undefined));
  const editSetup = useProfile((s) => s.editSetup);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const bar = sensorBar({ listening, source }, device);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const antennaText = t(`sensor.antenna.${antenna}`);
  const stateText = t(`sensor.state.${bar.state}`);
  const parts = bar.connected
    ? [bar.name, ...(bar.replay ? [] : [t("sensor.connected")]), ...(bar.rate ? [bar.rate] : [])]
    : [t("sensor.none"), t("sensor.replayAvailable")];
  const text = parts.join(" · ");
  const details = deviceDetails(device);

  return (
    <div className="border-border bg-muted/30 border-b">
      <div ref={root} className="relative mx-auto flex max-w-[1600px] px-4 sm:px-6">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="sensor-details"
          aria-label={t("sensor.open", { text: `${text}, ${antennaText}, ${stateText}` })}
          onClick={() => setOpen((value) => !value)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex min-h-9 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md py-1.5 text-start text-xs outline-none focus-visible:ring-2"
        >
          <span className="flex items-center gap-1.5">
            <RadioIcon aria-hidden className="size-3.5" />
            <span className={cn(bar.connected ? "text-foreground" : "text-muted-foreground")}>{text}</span>
          </span>
          <span aria-hidden>·</span>
          <span>{antennaText}</span>
          <span aria-hidden>·</span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", STATE_DOT[bar.state])} />
            {stateText}
          </span>
          <ChevronDownIcon aria-hidden className={cn("ms-auto size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        {open && (
          <div
            id="sensor-details"
            role="dialog"
            aria-label={t("sensor.details")}
            className="bg-popover absolute top-full left-4 z-30 mt-1 w-[min(26rem,calc(100vw-2rem))] rounded-lg border p-4 text-sm shadow-lg sm:left-6"
          >
            <h2 className="mb-2 font-medium">{t("sensor.details")}</h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-xs">
              {details.map((row) => (
                <div key={row.key} className="contents">
                  <dt className="text-muted-foreground">{t(`sensor.detail.${row.key}` as MessageKey)}</dt>
                  <dd className="break-words" lang="en">
                    {row.value}
                  </dd>
                </div>
              ))}
              <dt className="text-muted-foreground">{t("sensor.detail.antenna")}</dt>
              <dd>{antennaText}</dd>
              <dt className="text-muted-foreground">{t("sensor.detail.state")}</dt>
              <dd>{stateText}</dd>
            </dl>
            {!bar.connected && <p className="text-muted-foreground mt-3 text-xs">{t("sensor.noDevice")}</p>}
            <p className="text-muted-foreground mt-3 text-xs">
              {t("sensor.antennaHint")}{" "}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  editSetup();
                }}
                className="text-sky-300 underline-offset-2 hover:underline"
              >
                {t("sensor.editSetup")}
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

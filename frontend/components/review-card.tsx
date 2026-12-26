"use client";

import { useEffect, useRef, useState, type FC, type ReactNode } from "react";
import { CheckIcon, CopyIcon, LoaderIcon, MailIcon, PhoneIcon } from "lucide-react";

import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLive } from "@/hooks/use-live";
import { walkReading } from "@/lib/direction";
import { currentProfile } from "@/hooks/use-profile";
import { useT, type MessageKey } from "@/lib/i18n";
import { filledFields, hostOf, telHref, type CardField, type Contact, type ReviewCard as Card, type Urgency } from "@/lib/review";
import { cn } from "@/lib/utils";

const URGENCY_STYLE: Record<Urgency, { chip: string; edge: string }> = {
  urgent: { chip: "bg-destructive/20 text-error-text", edge: "border-l-destructive" },
  soon: { chip: "bg-mark-json/20 text-chart-3", edge: "border-l-mark-json" },
  log: { chip: "bg-muted text-muted-foreground", edge: "border-l-muted-foreground" },
};

const HEADINGS: Partial<Record<CardField, MessageKey>> = {
  detected: "review.detected",
  do_now: "review.doNow",
  characteristics: "review.characteristics",
  contacts: "review.contacts",
  report_info: "review.reportInfo",
  dont: "review.dont",
  why_it_matters: "review.why",
  reasons: "review.reasons",
};

/** On a jamming card these only repeat the title and the alert. The copied report keeps them. */
const JAMMING_REPEATS = ["site_check", "judge"];

type CardState = { status: "loading" } | { status: "failed"; message: string } | { status: "ready"; card: Card };

async function requestCard(
  signalId: string,
  polish: boolean,
  signal: AbortSignal,
): Promise<{ card: Card; polishAvailable: boolean }> {
  const profile = currentProfile();
  const res = await fetch("/api/pipeline/review", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      signal_id: signalId,
      profile: { id: profile?.id ?? "", fields: filledFields(profile?.fields) },
      polish,
    }),
    signal,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.card) throw new Error(payload?.error ?? `The Argus service answered ${res.status}.`);
  return { card: payload.card, polishAvailable: payload.polish_available === true };
}

/**
 * The card as the playbook wrote it, then, only where the service has it switched on
 * (ARGUS_POLISH), the chat model's rewording if it arrives in time.
 */
function useReviewCard(signalId: string): CardState {
  const [state, setState] = useState<CardState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    requestCard(signalId, false, controller.signal)
      .then(({ card, polishAvailable }) => {
        setState({ status: "ready", card });
        if (!polishAvailable) return;
        return requestCard(signalId, true, controller.signal).then(({ card: polished }) => {
          if (polished.polished) setState({ status: "ready", card: polished });
        });
      })
      .catch((error: Error) => {
        if (controller.signal.aborted) return;
        // A failed polish leaves the playbook card on screen.
        setState((current) => (current.status === "ready" ? current : { status: "failed", message: error.message }));
      });
    return () => controller.abort();
  }, [signalId]);
  return state;
}

const Section: FC<{ heading?: MessageKey; children: ReactNode }> = ({ heading, children }) => {
  const { t } = useT();
  return (
    <section className="flex flex-col gap-1.5">
      {heading && (
        <h4 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{t(heading)}</h4>
      )}
      {children}
    </section>
  );
};

const ContactRow: FC<{ contact: Contact }> = ({ contact }) => {
  const { t } = useT();
  const phones = [contact.phone, ...(contact.phone_alt ?? [])].filter((phone): phone is string => Boolean(phone));
  return (
    <li className="bg-muted/40 rounded-lg px-3 py-2.5 text-sm">
      <p className="font-medium" lang="en">
        {contact.name}
        {contact.hours && <span className="text-muted-foreground ms-2 text-xs font-normal">{contact.hours}</span>}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {contact.status === "not_set_up" && (
          <span className="text-chart-3">
            <PhoneIcon aria-hidden className="me-1 inline size-3.5" />
            {t("review.notSetUp")}
          </span>
        )}
        {contact.status === "on_board" && <span className="text-muted-foreground">{t("review.onBoard")}</span>}
        {phones.map((phone) => {
          const href = telHref(phone);
          return href ? (
            <a key={phone} href={href} className="text-link underline-offset-2 hover:underline">
              <PhoneIcon aria-hidden className="me-1 inline size-3.5" />
              {phone}
            </a>
          ) : (
            <span key={phone}>{phone}</span>
          );
        })}
        {contact.email && (
          <a href={`mailto:${contact.email}`} className="text-link underline-offset-2 hover:underline">
            <MailIcon aria-hidden className="me-1 inline size-3.5" />
            {contact.email}
          </a>
        )}
        {contact.web && (
          <a href={contact.web} target="_blank" rel="noreferrer" className="text-link underline-offset-2 hover:underline">
            {hostOf(contact.web)}
          </a>
        )}
      </div>
      {contact.for && (
        <p className="text-muted-foreground mt-1 text-xs" lang="en">
          {contact.for}
        </p>
      )}
      {contact.note && (
        <p className="mt-1 text-xs text-chart-3" lang="en">
          {contact.note}
        </p>
      )}
    </li>
  );
};

const CopyReport: FC<{ text: string }> = ({ text }) => {
  const { t } = useT();
  const { isCopied, copyToClipboard } = useCopyToClipboard();
  return (
    <button
      type="button"
      onClick={() => copyToClipboard(text)}
      className="hover:bg-muted/70 focus-visible:ring-ring/50 flex items-center gap-1.5 self-start rounded-lg border px-3 py-1.5 text-sm outline-none focus-visible:ring-2"
    >
      {isCopied ? <CheckIcon aria-hidden className="size-4" /> : <CopyIcon aria-hidden className="size-4" />}
      <span aria-live="polite">{isCopied ? t("review.copied") : t("review.copy")}</span>
    </button>
  );
};

const List: FC<{ items: string[]; numbered?: boolean }> = ({ items, numbered }) => {
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag className={cn("flex flex-col gap-1 ps-5 text-sm", numbered ? "list-decimal" : "list-disc")} lang="en">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </Tag>
  );
};

/** The device's live level (Gabriel's signal_level), matched by label and within 1 MHz; null when not heard. */
function useLiveLevel(signal: NonNullable<Card["walk"]>["signal"]): number | null {
  return useLive((s) => {
    let best: number | null = null;
    for (const stop of s.snapshot.stops) {
      for (const heard of stop.signals) {
        const near = signal.frequency_hz !== null && Math.abs(heard.frequency_hz - signal.frequency_hz) <= 1e6;
        if (near && (!signal.label || heard.class === signal.label) && typeof heard.level_db === "number") {
          best = best === null ? heard.level_db : Math.max(best, heard.level_db);
        }
      }
    }
    return best;
  });
}

/** "Find the device": watch the live level while walking; stronger means closer. */
const GuidedWalk: FC<{ walk: NonNullable<Card["walk"]> }> = ({ walk }) => {
  const { t } = useT();
  const level = useLiveLevel(walk.signal);
  const start = useRef(level ?? walk.signal.level_db);
  const reading = level === null ? null : walkReading(start.current, level);
  // A rough meter: -100 dB (far) to -30 dB (very close).
  const fill = level === null ? 0 : Math.min(100, Math.max(0, ((level + 100) / 70) * 100));
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase" lang="en">
        {walk.title}
      </h4>
      <List items={walk.steps} numbered />
      <div aria-live="polite" className="flex flex-col gap-1">
        <div className="bg-muted h-2 overflow-hidden rounded-full" aria-hidden>
          <div className="h-full rounded-full bg-selection transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${fill}%` }} />
        </div>
        <p className="text-xs">
          {level === null ? (
            <span className="text-muted-foreground">{t("walk.notHeard")}</span>
          ) : (
            <>
              <span className="tabular-nums">{t("walk.level", { db: level.toFixed(1) })}</span>
              {" · "}
              <span className={reading!.verdict === "closer" ? "text-status-live" : reading!.verdict === "farther" ? "text-chart-3" : "text-muted-foreground"}>
                {t(`walk.${reading!.verdict}`, { change: `${reading!.change > 0 ? "+" : ""}${reading!.change}` })}
              </span>
            </>
          )}
        </p>
      </div>
    </section>
  );
};

/** One field of the card, in the playbook's card_order. */
const CardPart: FC<{ field: CardField; card: Card }> = ({ field, card }) => {
  const { t } = useT();
  const heading = HEADINGS[field];
  switch (field) {
    case "title":
      return (
        <p className="text-lg font-medium tracking-tight" lang="en">
          {card.title}
        </p>
      );
    case "urgency":
      return (
        <p>
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide uppercase", URGENCY_STYLE[card.urgency.level].chip)}>
            {t(`review.${card.urgency.level}`)}
          </span>
        </p>
      );
    case "detected":
      return (
        <Section heading={heading}>
          <p className="text-sm" lang="en">
            {card.detected}
          </p>
        </Section>
      );
    case "walk":
      return card.walk ? <GuidedWalk walk={card.walk} /> : null;
    case "do_now":
      return card.do_now.length ? (
        <Section heading={heading}>
          <List items={card.do_now} numbered />
        </Section>
      ) : null;
    case "characteristics": {
      const shown =
        card.review_id === "possible_jamming"
          ? card.characteristics.filter((item) => !JAMMING_REPEATS.includes(item.id))
          : card.characteristics;
      return shown.length ? (
        <Section heading={heading}>
          <ul className="flex flex-wrap gap-1.5">
            {shown.map((item) => (
              <li key={item.id} className="bg-muted rounded-full px-2.5 py-1 text-xs" lang="en">
                <span className="text-muted-foreground">{item.label}: </span>
                {item.value}
              </li>
            ))}
          </ul>
        </Section>
      ) : null;
    }
    case "contacts":
      return card.contacts.length ? (
        <Section heading={heading}>
          <ol className="flex flex-col gap-2">
            {card.contacts.map((contact) => (
              <ContactRow key={contact.id} contact={contact} />
            ))}
          </ol>
        </Section>
      ) : null;
    case "report_info":
      return (
        <Section heading={heading}>
          <List items={card.report_info} />
          <CopyReport text={card.report_text} />
        </Section>
      );
    case "dont":
      return card.dont.length ? (
        <Section heading={heading}>
          <List items={card.dont} />
        </Section>
      ) : null;
    case "why_it_matters":
      return card.why_it_matters ? (
        <Section heading={heading}>
          <p className="text-sm" lang="en">
            {card.why_it_matters}
          </p>
        </Section>
      ) : null;
    case "reasons":
      return card.reasons.length ? (
        <Section heading={heading}>
          <ul className="text-muted-foreground flex flex-col gap-1 text-xs" lang="en">
            {card.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Section>
      ) : null;
    default:
      return null;
  }
};

/** What to do about one flagged signal: steps, contacts and a report to copy. */
export const ReviewCard: FC<{ signalId: string; id?: string; fields?: readonly CardField[] }> = ({
  signalId,
  id,
  fields,
}) => {
  const { t } = useT();
  const state = useReviewCard(signalId);

  if (state.status === "loading") {
    return (
      <p id={id} className="text-muted-foreground flex items-center gap-2 py-2 text-xs">
        <LoaderIcon aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
        {t("review.loading")}
      </p>
    );
  }
  if (state.status === "failed") {
    return (
      <p id={id} role="alert" className="py-2 text-xs text-error-text">
        {t("review.failed")} <span lang="en">{state.message}</span>
      </p>
    );
  }
  return <ReviewCardView card={state.card} id={id} fields={fields} />;
};

/** A review card already in hand. */
export const ReviewCardView: FC<{ card: Card; id?: string; fields?: readonly CardField[] }> = ({
  card,
  id,
  fields,
}) => {
  const { t, language } = useT();
  return (
    <article
      id={id}
      aria-label={t("review.label", { id: card.signal_id })}
      className={cn(
        "bg-background/60 fade-in animate-in flex flex-col gap-4 rounded-xl border border-l-4 p-4 duration-150 motion-reduce:animate-none",
        URGENCY_STYLE[card.urgency.level].edge,
      )}
    >
      {card.card_order.filter((field) => !fields || fields.includes(field)).map((field) => (
        <CardPart key={field} field={field} card={card} />
      ))}
      {(language !== "en" || card.polished) && (
        <footer className="text-muted-foreground flex flex-col gap-1 text-xs italic">
          {language !== "en" && <p>{t("report.detailsInEnglish")}</p>}
          {card.polished && <p>{t("review.polished")}</p>}
        </footer>
      )}
    </article>
  );
};

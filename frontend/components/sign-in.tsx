"use client";

import { useEffect, useId, useState, type FC, type FormEvent } from "react";
import { AnchorIcon, LoaderIcon, PhoneIcon, ShieldIcon } from "lucide-react";

import { LanguageMenu } from "@/components/language-menu";
import { Logo } from "@/components/nav-bar";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT, type MessageKey } from "@/lib/i18n";
import {
  filledFields,
  previewText,
  roleChoices,
  startingAnswers,
  type PreviewContact,
  type Profile,
  type ProfileFields,
  type SetupField,
  type SetupSection,
} from "@/lib/review";
import { cn } from "@/lib/utils";

const ICONS: Record<string, typeof ShieldIcon> = {
  military_site_survey: ShieldIcon,
  commercial_ship: AnchorIcon,
};

/** Section headings in user_profiles.json, translated; any other heading shows as written. */
const SECTION_KEYS: Record<string, MessageKey> = {
  where_working: "setup.section.where_working",
  who_to_call: "setup.section.who_to_call",
  your_ship: "setup.section.your_ship",
  where_you_are: "setup.section.where_you_are",
  your_sensor: "setup.section.your_sensor",
};

const PREVIEW_DELAY_MS = 250;

const inputClass =
  "bg-background focus-visible:ring-ring/50 placeholder:text-muted-foreground/70 h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-2 sm:text-sm";

const Field: FC<{ field: SetupField; value: string; onChange: (value: string) => void }> = ({
  field,
  value,
  onChange,
}) => {
  const { t } = useT();
  const id = useId();
  const hintId = `${id}-hint`;
  const described = field.hint ? hintId : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        <span lang="en">{field.label}</span>{" "}
        <span className="text-muted-foreground font-normal">{t("setup.optional")}</span>
      </label>
      {field.options ? (
        <select id={id} aria-describedby={described} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
          <option value="">{t("signin.choose")}</option>
          {field.options.map((option) => (
            <option key={option} value={option} lang="en">
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          aria-describedby={described}
          type={field.type === "phone" ? "tel" : "text"}
          inputMode={field.type === "phone" ? "tel" : undefined}
          placeholder={field.type === "phone" ? t("setup.phoneExample") : undefined}
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        />
      )}
      {field.hint && (
        <p id={hintId} className="text-muted-foreground text-xs leading-snug" lang="en">
          {field.hint}
        </p>
      )}
    </div>
  );
};

/** Who the cards will call with these answers (POST /contacts), refreshed as they change. */
function usePreview(profile: string, answers: ProfileFields): PreviewContact[] | null {
  const [contacts, setContacts] = useState<PreviewContact[] | null>(null);
  const body = JSON.stringify({ profile, fields: filledFields(answers) });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/pipeline/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
          if (Array.isArray(payload?.contacts)) setContacts(payload.contacts);
        })
        .catch(() => undefined);
    }, PREVIEW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [body]);
  return contacts;
}

/** Step two: a short form for the chosen role. Every answer is optional. */
const Setup: FC<{ profile: Profile; onChange: () => void }> = ({ profile, onChange }) => {
  const { t } = useT();
  const saved = useProfile((s) => s.fields[profile.id]);
  const editing = useProfile((s) => s.editing);
  const choose = useProfile((s) => s.choose);
  const stopEditing = useProfile((s) => s.stopEditing);
  const [answers, setAnswers] = useState<ProfileFields>(() => startingAnswers(profile, saved));
  const preview = usePreview(profile.id, answers);
  const byId = new Map(profile.setup_fields.map((field) => [field.id, field]));
  const sections: SetupSection[] = profile.setup_sections ?? [
    { id: "all", title: "", fields: profile.setup_fields.map((field) => field.id) },
  ];
  const Icon = ICONS[profile.id] ?? ShieldIcon;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) useView.getState().setView(profile.lands_on ?? "overview");
    choose(profile.id, answers);
  };

  // Skip keeps whatever was saved before; while editing it just closes the form.
  const skip = () => {
    if (editing) return stopEditing();
    useView.getState().setView(profile.lands_on ?? "overview");
    choose(profile.id, saved ?? {});
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="bg-muted flex items-center gap-2 rounded-full border px-3 py-1 text-sm">
          <Icon aria-hidden className="text-muted-foreground size-4" />
          <span className="sr-only">{t("setup.role")}: </span>
          <span lang="en">{profile.label}</span>
        </span>
        <button type="button" onClick={onChange} className="text-sm text-sky-300 underline-offset-2 hover:underline">
          {t("setup.change")}
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-medium tracking-tight">{t("setup.title")}</h1>
        <p className="text-muted-foreground mt-2 max-w-xl text-sm">{t("setup.intro")}</p>
      </div>

      {sections.map((section) => (
        <fieldset key={section.id} className="flex flex-col gap-4 rounded-2xl border p-4">
          {section.title && (
            <legend className="px-1 text-sm font-medium">
              {SECTION_KEYS[section.id] ? t(SECTION_KEYS[section.id]) : section.title}
            </legend>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {section.fields.map((fieldId) => {
              const field = byId.get(fieldId);
              return field ? (
                <Field
                  key={field.id}
                  field={field}
                  value={answers[field.id] ?? ""}
                  onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))}
                />
              ) : null;
            })}
          </div>
        </fieldset>
      ))}

      <p aria-live="polite" className="bg-muted/40 flex items-start gap-2 rounded-xl px-4 py-3 text-sm">
        <PhoneIcon aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
        {preview ? (
          <span>{previewText(preview, (key, vars) => t(key, vars))}</span>
        ) : (
          <span className="text-muted-foreground">…</span>
        )}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" className="px-8">
          {t("setup.save")}
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={skip}>
          {t("setup.skip")}
        </Button>
      </div>
    </form>
  );
};

/** The first screen: "Who's using Argus?", then a short setup. A demo sign-in, kept in this browser. */
export const SignIn: FC = () => {
  const { t, language } = useT();
  const profiles = useProfile((s) => s.profiles);
  const loadError = useProfile((s) => s.loadError);
  const load = useProfile((s) => s.load);
  const editing = useProfile((s) => s.editing);
  const active = useProfile((s) => s.active);
  const fields = useProfile((s) => s.fields);
  const choose = useProfile((s) => s.choose);
  // Undefined: not chosen on this screen yet ("Edit setup" opens on the signed-in role).
  const [picked, setPicked] = useState<Profile | null | undefined>(undefined);
  const shown = picked === undefined ? (editing ? (profiles?.find((profile) => profile.id === active) ?? null) : null) : picked;

  useEffect(() => {
    if (!profiles) void load();
  }, [profiles, load]);

  return (
    <div className="relative h-full overflow-y-auto">
      {/* The sign-in page shows the logo only; the pages and the role chip come after. */}
      <div className="absolute inset-x-0 top-0 z-10 flex h-14 items-center justify-between px-4 sm:px-6">
        <Logo />
        <LanguageMenu />
      </div>
      <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-8 px-4 py-16">
        <p className="text-muted-foreground self-start rounded-full border px-3 py-1 text-xs">{t("signin.demo")}</p>

        {shown ? (
          <Setup key={shown.id} profile={shown} onChange={() => setPicked(null)} />
        ) : (
          <div className="flex flex-col gap-6">
            <div>
              <h1 className="text-3xl font-medium tracking-tight">{t("signin.title")}</h1>
              <p className="text-muted-foreground mt-2 max-w-xl">{t("signin.intro")}</p>
            </div>
            {!profiles && !loadError && (
              <p className="text-muted-foreground flex items-center gap-2 text-sm">
                <LoaderIcon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                {t("signin.loading")}
              </p>
            )}
            {loadError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-rose-400">{t("signin.failed")}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  {t("signin.retry")}
                </Button>
              </div>
            )}
            {profiles && (
              <ul className="grid gap-4 sm:grid-cols-2">
                {roleChoices(profiles, { active, fields }).map(({ id, lastUsed, hasSaved }, index) => {
                  const profile = profiles[index];
                  const Icon = ICONS[id] ?? ShieldIcon;
                  // A role with saved answers goes straight in; "Edit" opens its form.
                  const enter = () => {
                    if (!hasSaved) return setPicked(profile);
                    useView.getState().setView(profile.lands_on ?? "overview");
                    choose(id, fields[id]);
                  };
                  return (
                    <li key={id} className="relative">
                      <button
                        type="button"
                        onClick={enter}
                        aria-current={lastUsed ? "true" : undefined}
                        className={cn(
                          "bg-muted/40 hover:bg-muted/70 hover:border-foreground/30 focus-visible:ring-ring/50 flex h-full min-h-44 w-full flex-col gap-3 rounded-2xl border p-6 text-start transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                          lastUsed && "border-sky-400/70 bg-sky-400/10",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon aria-hidden className="text-muted-foreground size-8" strokeWidth={1.5} />
                          {lastUsed && (
                            <span className="rounded-full border border-sky-400/50 px-2 py-0.5 text-xs text-sky-200">{t("signin.lastUsed")}</span>
                          )}
                        </span>
                        <span className="text-xl font-medium tracking-tight" lang="en">
                          {profile.label}
                        </span>
                        <span className="text-muted-foreground text-sm" lang="en">
                          {profile.who}
                        </span>
                        {hasSaved && <span className="text-muted-foreground mt-auto pe-14 text-xs">{t("signin.savedSetup")}</span>}
                      </button>
                      {hasSaved && (
                        <button
                          type="button"
                          onClick={() => setPicked(profile)}
                          aria-label={t("signin.editSavedLabel", { role: profile.label })}
                          className="absolute end-5 bottom-5 rounded px-1 text-sm text-sky-300 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-sky-300/50"
                        >
                          {t("signin.editSaved")}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {profiles && language !== "en" && (
          <p className="text-muted-foreground -mt-4 text-xs italic">{t("report.detailsInEnglish")}</p>
        )}
        <p className="text-muted-foreground text-xs">{t("signin.saved")}</p>
      </div>
    </div>
  );
};

"use client";

import { useEffect, useId, useState, type FC, type FormEvent } from "react";
import { LoaderIcon, PhoneIcon } from "lucide-react";

import { PublicPage } from "@/components/landing";
import { Button } from "@/components/ui/button";
import { SITE_PROFILE, useProfile } from "@/hooks/use-profile";
import { useT, type MessageKey } from "@/lib/i18n";
import {
  filledFields,
  previewText,
  type PreviewContact,
  type Profile,
  type ProfileFields,
  type SetupField,
  type SetupSection,
} from "@/lib/review";

/** Section headings in user_profiles.json, translated; any other heading shows as written. */
const SECTION_KEYS: Record<string, MessageKey> = {
  where_working: "setup.section.where_working",
  who_to_call: "setup.section.who_to_call",
};

const PREVIEW_DELAY_MS = 250;

export const inputClass =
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

/** Where Argus is and who to call. Every answer is optional. */
const SetupForm: FC<{ profile: Profile }> = ({ profile }) => {
  const { t } = useT();
  const saved = useProfile((s) => s.fields[profile.id]);
  const saveSetup = useProfile((s) => s.saveSetup);
  const stopEditing = useProfile((s) => s.stopEditing);
  const [answers, setAnswers] = useState<ProfileFields>(saved ?? {});
  const preview = usePreview(profile.id, answers);
  const byId = new Map(profile.setup_fields.map((field) => [field.id, field]));
  const sections: SetupSection[] = profile.setup_sections ?? [
    { id: "all", title: "", fields: profile.setup_fields.map((field) => field.id) },
  ];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    saveSetup(answers);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-medium tracking-tight">{t("setup.title")}</h1>
        <p className="text-muted-foreground mt-2 max-w-xl text-sm">{t("setup.intro")}</p>
      </div>

      {sections.map((section) => (
        <fieldset key={section.id} className="flex flex-col gap-4 bg-card rounded-xl border p-4">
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
        <Button type="button" variant="outline" size="lg" onClick={stopEditing}>
          {t("setup.cancel")}
        </Button>
      </div>
    </form>
  );
};

/** "Edit setup" in the account menu. The questions come from the Argus service. */
export const Setup: FC = () => {
  const { t, language } = useT();
  const profile = useProfile((s) => s.profiles?.find((entry) => entry.id === SITE_PROFILE));
  const loadError = useProfile((s) => s.loadError);
  const load = useProfile((s) => s.load);
  const stopEditing = useProfile((s) => s.stopEditing);

  useEffect(() => {
    if (!profile) void load();
  }, [profile, load]);

  return (
    <PublicPage className="max-w-3xl">
      {profile ? (
        <SetupForm profile={profile} />
      ) : loadError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-error-text">{t("setup.failed")}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            {t("signin.retry")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={stopEditing}>
            {t("setup.cancel")}
          </Button>
        </div>
      ) : (
        <LoaderIcon aria-label={t("backend.loading")} className="text-muted-foreground size-5 animate-spin motion-reduce:animate-none" />
      )}
      <p className="text-muted-foreground mt-6 text-xs">
        {t("signin.saved")}
        {language !== "en" && ` ${t("report.detailsInEnglish")}.`}
      </p>
    </PublicPage>
  );
};

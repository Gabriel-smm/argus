"use client";

import { useId, type FC, type FormEvent, type InputHTMLAttributes } from "react";

import { PublicPage } from "@/components/landing";
import { inputClass } from "@/components/setup";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT } from "@/lib/i18n";

const Field: FC<{ label: string } & InputHTMLAttributes<HTMLInputElement>> = ({ label, ...input }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input id={id} required className={inputClass} {...input} />
    </div>
  );
};

/** A demo sign-up: only the name is read. The email and password are never stored or sent. */
export const SignUp: FC = () => {
  const { t } = useT();
  const signUp = useProfile((s) => s.signUp);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    useView.getState().setView("overview");
    signUp(String(name ?? "").trim());
  };

  return (
    <PublicPage className="max-w-sm">
      <form onSubmit={submit} className="bg-card flex flex-col gap-5 rounded-xl border p-6">
        <h1 className="text-2xl font-medium tracking-tight">{t("signup.title")}</h1>
        <Field label={t("signup.name")} name="name" autoComplete="name" maxLength={60} pattern=".*\S.*" autoFocus />
        <Field label={t("signup.email")} name="email" type="email" autoComplete="email" />
        <Field label={t("signup.password")} name="password" type="password" autoComplete="new-password" minLength={8} />
        <Button type="submit" size="lg" className="h-11">
          {t("signup.submit")}
        </Button>
        <p className="text-muted-foreground text-center text-xs">{t("signup.demo")}</p>
      </form>
    </PublicPage>
  );
};

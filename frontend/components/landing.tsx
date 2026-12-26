"use client";

import type { FC, ReactNode } from "react";

import eagleIcon from "@/app/eagle_icon.png";
import { LanguageMenu } from "@/components/language-menu";
import { Logo } from "@/components/nav-bar";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The frame of the pages without the navigation bar: logo, language, and centred content. */
export const PublicPage: FC<{ className?: string; children: ReactNode }> = ({ className, children }) => (
  <div className="bg-background text-foreground flex min-h-dvh flex-col">
    <header className="flex h-14 shrink-0 items-center justify-between px-4 sm:px-6">
      <Logo />
      <LanguageMenu />
    </header>
    <main className={cn("mx-auto my-auto w-full px-4 pt-6 pb-20", className)}>{children}</main>
  </div>
);

/** The first page: what Argus is, and one button that opens the Overview. */
export const Landing: FC = () => {
  const { t } = useT();
  const openDemo = () => {
    useView.getState().setView("overview");
    useProfile.getState().openDemo();
  };
  return (
    <PublicPage className="flex max-w-2xl flex-col items-center gap-6 text-center">
      <img src={eagleIcon.src} alt="" className="h-20 w-auto select-none" draggable={false} />
      <h1 className="text-4xl font-medium tracking-tight text-balance sm:text-5xl">{t("landing.title")}</h1>
      <p className="text-muted-foreground max-w-lg text-lg text-balance">{t("landing.text")}</p>
      <Button size="lg" className="h-11 px-8 text-base" onClick={openDemo}>
        {t("landing.open")}
      </Button>
    </PublicPage>
  );
};

"use client";

import { useEffect } from "react";

import { ChatPanel, ChatProvider } from "@/components/chat-panel";
import { DataPage } from "@/components/data-page";
import { DirectionPage } from "@/components/direction-page";
import { LanguageSync } from "@/components/language-menu";
import { LiveSync } from "@/components/live-sync";
import { AutoExplain } from "@/components/monitor/auto-explain";
import { Monitor } from "@/components/monitor/monitor";
import { NavBar } from "@/components/nav-bar";
import { Overview } from "@/components/overview";
import { SensorBar } from "@/components/sensor-bar";
import { SignIn } from "@/components/sign-in";
import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT } from "@/lib/i18n";
import { searchForView, viewFromSearch, wantsFresh } from "@/lib/view-url";

/** The RF expert page: Gabriel's monitor, under a one-line subtitle. */
function RfExpertPage() {
  const { t } = useT();
  return (
    <>
      <div className="mx-auto max-w-[1600px] px-4 pt-4 sm:px-6">
        <h1 className="text-lg font-medium tracking-tight">{t("nav.rf")}</h1>
        <p className="text-muted-foreground text-sm">{t("nav.subtitle.rf")}</p>
      </div>
      <Monitor />
    </>
  );
}

/**
 * The whole app: sign-in first, then the navigation bar and one of three pages (Overview,
 * RF expert, Reliability and data). The chat and live polling are shared by every page.
 */
export function AppShell() {
  const restored = useProfile((s) => s.restored);
  const signedIn = useProfile((s) => s.active !== null);
  const editing = useProfile((s) => s.editing);
  const choosing = useProfile((s) => s.choosing);
  const restoreProfile = useProfile((s) => s.restore);
  const view = useView((s) => s.view);
  const restoreView = useView((s) => s.restore);

  useEffect(() => {
    const { pathname, search } = window.location;
    // /?fresh=1 starts at sign-in with nothing saved; the parameter is then dropped.
    const fresh = wantsFresh(search);
    restoreProfile(fresh);
    if (fresh) window.history.replaceState(null, "", `${pathname}${searchForView(viewFromSearch(search), search)}`);
    restoreView();
    const onBack = () => restoreView();
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [restoreProfile, restoreView]);

  return (
    <ChatProvider>
      <LiveSync />
      <LanguageSync />
      {!restored ? null : !signedIn || editing || choosing ? (
        <SignIn />
      ) : (
        <div className="bg-background text-foreground min-h-dvh">
          <NavBar />
          {/* The radio and antenna Argus listens with, on the live pages. */}
          {(view === "overview" || view === "rf") && <SensorBar />}
          {view === "overview" && <Overview />}
          {view === "rf" && <RfExpertPage />}
          {/* Juan Maddela's simulation, on its own tab: the live pages show live data only. */}
          {view === "direction" && <DirectionPage />}
          {view === "data" && <DataPage />}
          <ChatPanel />
          <AutoExplain />
        </div>
      )}
    </ChatProvider>
  );
}

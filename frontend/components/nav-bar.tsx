"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { MenuIcon, XIcon } from "lucide-react";

import eagleIcon from "@/app/eagle_icon.png";
import { LanguageMenu } from "@/components/language-menu";
import { RoleMenu } from "@/components/role-menu";
import { useLive } from "@/hooks/use-live";
import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT, type MessageKey } from "@/lib/i18n";
import { VIEWS, type View } from "@/lib/view-url";
import { cn } from "@/lib/utils";

const LINKS: Record<View, MessageKey> = {
  overview: "nav.overview",
  rf: "nav.rf",
  direction: "nav.direction",
  data: "nav.data",
};

/** The eagle and the wordmark; on the app it opens "Who's using Argus?" with every answer kept. */
export const Logo: FC<{ onClick?: () => void }> = ({ onClick }) => {
  const { t } = useT();
  const mark = (
    <>
      <img src={eagleIcon.src} alt="" width={28} height={28} className="h-7 w-auto select-none" draggable={false} />
      <span className="text-sm font-semibold tracking-[0.2em]">ARGUS</span>
    </>
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("nav.roles")}
      className="focus-visible:ring-ring/50 flex shrink-0 items-center gap-2 rounded-md outline-none focus-visible:ring-2"
    >
      {mark}
    </button>
  ) : (
    <span className="flex shrink-0 items-center gap-2">{mark}</span>
  );
};

/** "Live · HackRF" while the radio is receiving, "Recording" while replaying a file, else "No sensor". */
const LiveStatus: FC = () => {
  const { t } = useT();
  const listening = useLive((s) => s.snapshot.listening);
  const source = useLive((s) => s.snapshot.source);
  const state = !listening ? "none" : source === "replay" ? "recording" : "live";
  return (
    <span
      role="status"
      className="border-border text-muted-foreground hidden h-8 items-center gap-2 rounded-lg border px-2.5 text-xs md:flex"
    >
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          state === "live" ? "bg-status-live animate-pulse motion-reduce:animate-none" : state === "recording" ? "bg-sky-400" : "bg-muted-foreground",
        )}
      />
      {t(`status.${state}`)}
    </span>
  );
};

/** The bar at the top of every page except sign-in. */
export const NavBar: FC = () => {
  const { t } = useT();
  const view = useView((s) => s.view);
  const setView = useView((s) => s.setView);
  const chooseRole = useProfile((s) => s.chooseRole);
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) {
        setMenu(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const go = (next: View) => {
    setMenu(false);
    setView(next);
  };

  const link = (id: View, wide: boolean) => (
    <button
      key={id}
      type="button"
      aria-current={view === id ? "page" : undefined}
      onClick={() => go(id)}
      className={cn(
        "rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none",
        wide ? "h-8" : "block w-full py-2 text-start",
        view === id ? "bg-secondary text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {t(LINKS[id])}
    </button>
  );

  return (
    <header className="border-border bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
      <div ref={root} className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4 sm:px-6">
        <Logo
          onClick={() => {
            setMenu(false);
            chooseRole();
          }}
        />
        <nav aria-label={t("nav.label")} className="ms-2 hidden items-center gap-1 md:flex">
          {VIEWS.map((id) => link(id, true))}
        </nav>
        <div className="ms-auto flex items-center gap-2">
          <LiveStatus />
          <LanguageMenu />
          <RoleMenu />
          <button
            type="button"
            aria-expanded={menu}
            aria-controls="nav-menu"
            aria-label={t("nav.menu")}
            onClick={() => setMenu((open) => !open)}
            className="hover:bg-muted rounded-md p-1.5 md:hidden"
          >
            {menu ? <XIcon aria-hidden className="size-5" /> : <MenuIcon aria-hidden className="size-5" />}
          </button>
        </div>
        {menu && (
          <nav
            id="nav-menu"
            aria-label={t("nav.label")}
            className="bg-popover absolute inset-x-0 top-14 flex flex-col gap-1 border-b p-3 shadow-lg md:hidden"
          >
            {VIEWS.map((id) => link(id, false))}
          </nav>
        )}
      </div>
    </header>
  );
};

"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { ChevronDownIcon, UserRoundIcon } from "lucide-react";

import { useProfile } from "@/hooks/use-profile";
import { useView } from "@/hooks/use-view";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The account chip at the top right, with Edit setup and Sign out. */
export const AccountMenu: FC = () => {
  const { t } = useT();
  const active = useProfile((s) => s.active);
  const name = useProfile((s) => s.name);
  const editSetup = useProfile((s) => s.editSetup);
  const signOut = useProfile((s) => s.signOut);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const label = name || t("account.default");

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!active) return null;
  const item =
    "hover:bg-muted focus-visible:bg-muted block w-full rounded-md px-3 py-2 text-start text-sm outline-none";

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("account.menu", { name: label })}
        onClick={() => setOpen((value) => !value)}
        className="bg-muted/60 hover:bg-muted flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors motion-reduce:transition-none"
      >
        <UserRoundIcon aria-hidden className="text-muted-foreground size-3.5" />
        <span className="max-w-[12rem] truncate">
          {label}
        </span>
        <ChevronDownIcon aria-hidden className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="bg-popover absolute right-0 z-50 mt-1.5 w-44 rounded-lg border p-1 shadow-lg">
          {(
            [
              ["role.edit", editSetup],
              [
                "role.signOut",
                () => {
                  signOut();
                  useView.getState().openLanding();
                },
              ],
            ] as const
          ).map(([label, action]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                action();
              }}
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

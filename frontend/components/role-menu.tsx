"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { ChevronDownIcon, UserRoundIcon } from "lucide-react";

import { useProfile } from "@/hooks/use-profile";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The signed-in role as a chip at the top right, with Edit setup, Switch role and Sign out. */
export const RoleMenu: FC = () => {
  const { t } = useT();
  const active = useProfile((s) => s.active);
  const profiles = useProfile((s) => s.profiles);
  const load = useProfile((s) => s.load);
  const chooseRole = useProfile((s) => s.chooseRole);
  const editSetup = useProfile((s) => s.editSetup);
  const signOut = useProfile((s) => s.signOut);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const label = profiles?.find((profile) => profile.id === active)?.label ?? active ?? "";

  useEffect(() => {
    if (!profiles) void load();
  }, [profiles, load]);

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
        aria-label={t("role.menu", { role: label })}
        onClick={() => setOpen((value) => !value)}
        className="bg-muted/60 hover:bg-muted flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors motion-reduce:transition-none"
      >
        <UserRoundIcon aria-hidden className="text-muted-foreground size-3.5" />
        <span lang="en" className="max-w-[12rem] truncate">
          {label}
        </span>
        <ChevronDownIcon aria-hidden className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="bg-popover absolute right-0 z-50 mt-1.5 w-44 rounded-lg border p-1 shadow-lg">
          {(
            [
              ["role.edit", editSetup],
              ["role.switch", chooseRole],
              ["role.signOut", signOut],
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

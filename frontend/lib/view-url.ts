/**
 * Which page a URL opens, and the URL for a page. Pure, tested in view-url.test.ts.
 *
 * /            Overview (the executive view)
 * /?view=rf    RF expert: Gabriel's live monitor
 * /?view=data  Reliability and data
 * /?page=signup the sign-up page (before signing up, / is the landing page)
 * ?fresh=1     start at the landing page with nothing saved (for a clean demo)
 */

export const VIEWS = ["overview", "rf", "data"] as const;
export type View = (typeof VIEWS)[number];

export function viewFromSearch(search: string): View {
  const value = new URLSearchParams(search).get("view");
  return (VIEWS as readonly string[]).includes(value ?? "") && value !== "overview" ? (value as View) : "overview";
}

/** The search string for a page, keeping any other parameters. */
export function searchForView(view: View, search = ""): string {
  const params = new URLSearchParams(search);
  params.delete("fresh");
  params.delete("page");
  if (view === "overview") params.delete("view");
  else params.set("view", view);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const wantsFresh = (search: string) => new URLSearchParams(search).get("fresh") === "1";

export const wantsSignUp = (search: string) => new URLSearchParams(search).get("page") === "signup";

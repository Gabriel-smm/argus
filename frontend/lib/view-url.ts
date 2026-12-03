/**
 * Which page a URL opens, and the URL for a page. Pure, tested in view-url.test.ts.
 *
 * /            Overview (the executive view)
 * /?view=rf         RF expert: Gabriel's live monitor
 * /?view=direction  Direction (sim): Juan Maddela's simulation, kept apart from the live pages
 * /?view=data       Reliability and data (set=w5: the earlier model; set=added: your added data)
 * ?fresh=1     start at sign-in with nothing saved (for a clean demo)
 */

/** In the navigation bar's order. */
export const VIEWS = ["overview", "rf", "direction", "data"] as const;
export type View = (typeof VIEWS)[number];

export function viewFromSearch(search: string): View {
  const value = new URLSearchParams(search).get("view");
  return (VIEWS as readonly string[]).includes(value ?? "") && value !== "overview" ? (value as View) : "overview";
}

/** The search string for a page, keeping any other parameters. */
export function searchForView(view: View, search = ""): string {
  const params = new URLSearchParams(search);
  params.delete("fresh");
  // The data set belongs to Reliability and data only.
  if (view !== "data") params.delete("set");
  if (view === "overview") params.delete("view");
  else params.set("view", view);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const wantsFresh = (search: string) => new URLSearchParams(search).get("fresh") === "1";

/** Reliability and data's "Which model and data?": current model, earlier model, your added data. */
export const DATA_SETS = ["current", "w5", "added"] as const;
export type DataSet = (typeof DATA_SETS)[number];

export function dataSetFromSearch(search: string): DataSet {
  const value = new URLSearchParams(search).get("set");
  return (DATA_SETS as readonly string[]).includes(value ?? "") ? (value as DataSet) : "current";
}

/** The search string with this data set ("current" is the default, so it leaves no parameter). */
export function searchForDataSet(set: DataSet, search = ""): string {
  const params = new URLSearchParams(search);
  if (set === "current") params.delete("set");
  else params.set("set", set);
  const text = params.toString();
  return text ? `?${text}` : "";
}

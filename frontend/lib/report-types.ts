/**
 * The shapes the Argus service sends for a result: the site report (pipeline/context.py
 * build_site_report, pipeline/live_risk.py) and the summary around it.
 */

import type { RiskSummary } from "@/lib/risk";

export type SiteGroup = "needs_review" | "unknown" | "expected";

/** The site check as a picture-ready report (pipeline/context.py build_site_report). */
export type SiteReport = {
  site: string;
  verdict: "review" | "unknown" | "normal";
  headline: string;
  explain: string;
  counts: Record<SiteGroup, number>;
  total: number;
  kinds: { kind: string; count: number; worst: SiteGroup }[];
  flagged: {
    id: string;
    group: SiteGroup;
    title: string;
    kind: string;
    reason: string;
    check_next: string;
    protected: boolean;
    /** Where it was heard and the band it matched (pipeline/lookup.py check); absent in older results. */
    frequency_hz?: number | null;
    band?: string | null;
    /** Only on signals the classifier labelled (pipeline/context.py classifier_info). */
    classifier?: ClassifierInfo;
  }[];
  more_flagged: number;
  /** Every signal, worst first, for the category buttons. */
  signals: SiteReport["flagged"];
  questions: string[];
  /** A jamming assessment, when flagged: the verdict is then "Possible jamming". */
  jamming?: JammingAssessment;
  /** The scan as risk levels (pipeline/risk.py): the report's order, counts and scan log. */
  risk?: RiskSummary | null;
};

export type ReliabilityTier = "well_tested" | "limited" | "not_tested";
export type RadioStatus = "supported" | "partial" | "not_supported";

/** How far to trust the classifier's class for one signal (pipeline/reliability.py describe). */
export type ClassifierInfo = {
  signal_class: string;
  name?: string;
  tier: ReliabilityTier | null;
  note: string;
  compatibility?: { sample_rate_hz: number; radio: string | null; status: RadioStatus; reason: string };
  /** "placeholder" for sample classes in demo files; absent for real classifier output. */
  source?: string;
};

export type JammingAssessment = {
  flagged: boolean;
  reason: string;
  noise_rise_db?: number;
  expected_missing?: string[];
};

/** A result the report and packets read: today always the live radio's (pipeline/live_context.py). */
export type ReportSummary = {
  /** Where the signals came from, e.g. "Live: HackRF One". */
  data_name: string;
  observations: number;
  site_report?: SiteReport | null;
  /** Which site, reference files and classifier the result used (pipeline/server.py _provenance). */
  provenance?: {
    site: { name: string; latitude?: number; longitude?: number; radius_km?: number; frequency_list?: string };
    versions: { band_table: string; site_profile: string; model: string };
  } | null;
  /** The role the site check used (user_profiles.json id). */
  profile?: string | null;
  /** The setup answers that picked the site and frequency list (site type, region). */
  setup?: Record<string, string>;
};

"""The judge: a second opinion on each live signal, after the site check.

The site check (`pipeline/lookup.py`) answers "is this band normal here?" from frequency and
width alone; it does not read the classifier's label. The judge reads everything the live
radio already gives and gives each signal a disposition of blue (expected here), white
(not sure) or red (not expected here), with a one-line reason (SRS FR-18). It never makes a
low-confidence signal blue (FR-19, NFR-4), and it turns the live radio's jamming alert into
the report's jamming assessment (FR-20).

    from judge import judge_signal, annotate, jamming_assessments

Plain rules over files the repository already has; no new policy values. See README.md.
"""

from judge.jamming import jamming_assessments
from judge.live import annotate, enabled
from judge.rules import BLUE, RED, WHITE, Verdict, judge_signal

__all__ = ["BLUE", "RED", "WHITE", "Verdict", "annotate", "enabled", "jamming_assessments", "judge_signal"]

"""Reads that are worth naming.

The plate view asks one question on every load -- "how is each well doing?" --
and answering it takes the last two readings from every well. The first is the
number on the cell; the pair is what says whether the well is still growing.
Getting either wrong is the easiest way to show a scientist something untrue.
"""

from itertools import groupby
from operator import attrgetter

from django.db.models import OuterRef, Q, Subquery

from plates.models import Measurement, Well


def _nth_most_recent(offset: int) -> Subquery:
    """The id of a well's (offset + 1)-th most recent reading by observation time.

    This ordering deliberately repeats Measurement.Meta.ordering rather than
    reusing it. Meta.ordering is a display default; this one decides which
    reading is the latest, and a cosmetic change to the former must not
    silently redefine the latter. Ties on `recorded_at` fall back to the
    highest id so the result is deterministic.

    The subquery is correlated to Well rather than to Measurement, so it runs
    once per well instead of once per reading. That is what keeps the cost flat
    as history accumulates: a plate with a year of daily readings costs the
    same as one with a week.
    """
    return Subquery(
        Measurement.objects.filter(well=OuterRef("pk"))
        .order_by("-recorded_at", "-id")
        .values("pk")[offset : offset + 1]
    )


def recent_measurements_for_plate(plate_id: int) -> dict[int, list[Measurement]]:
    """Map well id -> its two most recent Measurements, newest first.

    Latest means the greatest `recorded_at`, not the most recently written row.
    A correction is written after the reading it fixes, and a scientist may
    transcribe yesterday's observation today, so ordering by `created_at` or by
    id would report the wrong value in exactly the cases that matter.

    A well measured once yields a one-element list, and a well never measured
    is simply absent. Callers iterate over the plate's wells and look them up
    here, so an empty well renders as "no data" rather than disappearing from
    the grid.
    """
    wells = Well.objects.filter(plate_id=plate_id).annotate(
        latest_id=_nth_most_recent(0),
        previous_id=_nth_most_recent(1),
    )

    # Both annotations inline as nested subqueries, so this stays one round
    # trip. A well with fewer than two readings annotates NULL, which `IN`
    # drops harmlessly.
    readings = Measurement.objects.filter(
        Q(pk__in=wells.values_list("latest_id", flat=True))
        | Q(pk__in=wells.values_list("previous_id", flat=True))
    ).order_by("well_id", "-recorded_at", "-id")

    # Unlike a lookup that goes straight into a dict, the ordering here is
    # load-bearing rather than cosmetic: it is what groups rows by well and
    # puts the latest first inside each group, which is the contract above.
    return {well_id: list(pair) for well_id, pair in groupby(readings, attrgetter("well_id"))}

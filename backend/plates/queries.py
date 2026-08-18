"""Reads that are worth naming.

The plate view asks one question on every load -- "what is the latest reading in
each well?" -- and getting it wrong is the easiest way to show a scientist a
number that is not the most recent one.
"""

from django.db.models import OuterRef, Subquery

from plates.models import Measurement, Well


def latest_measurements_for_plate(plate_id: int) -> dict[int, Measurement]:
    """Map well id -> that well's most recent Measurement by observation time.

    Latest means the greatest `recorded_at`, not the most recently written row.
    A correction is written after the reading it fixes, and a scientist may
    transcribe yesterday's observation today, so ordering by `created_at` or by
    id would report the wrong value in exactly the cases that matter. Ties on
    `recorded_at` fall back to the highest id so the result is deterministic.

    Wells with no readings are simply absent. Callers iterate over the plate's
    wells and look them up here, so an empty well renders as "no data" rather
    than disappearing from the grid.
    """
    # This ordering deliberately repeats Measurement.Meta.ordering rather than
    # reusing it. Meta.ordering is a display default; this one decides which
    # reading is the latest, and a cosmetic change to the former must not
    # silently redefine the latter.
    most_recent_in_well = Subquery(
        Measurement.objects.filter(well=OuterRef("pk"))
        .order_by("-recorded_at", "-id")
        .values("pk")[:1]
    )

    # The subquery is correlated to Well rather than to Measurement, so it runs
    # once per well instead of once per reading. That is what keeps the cost
    # flat as history accumulates: a plate with a year of daily readings costs
    # the same as one with a week.
    latest_ids = (
        Well.objects.filter(plate_id=plate_id)
        .annotate(latest_id=most_recent_in_well)
        .values_list("latest_id", flat=True)
    )

    # order_by() clears Meta.ordering. These rows go straight into a dict, so
    # sorting them is a Sort node in the plan that nothing reads.
    latest = Measurement.objects.filter(pk__in=latest_ids).order_by()

    return {measurement.well_id: measurement for measurement in latest}

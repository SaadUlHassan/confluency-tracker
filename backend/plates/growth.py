"""Is a well still gaining ground?

A single confluency number cannot tell a well that stalled at 11% from one that
was seeded yesterday and is on its way up. This module answers the other
question a scientist asks of the grid: did this well grow between its last two
observations, and was that recently enough to mean anything?

Unlike the display bands -- a presentation choice the frontend owns and can
change without consulting anyone -- the threshold here is a rule a scientist
stated and acts on. Two clients must not be able to disagree about which wells
are failing, so it is decided here and travels in the payload.

Nothing in this module touches the database. It is handed the readings and
returns a verdict, which is what makes the rule testable without a plate.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

from plates.models import Measurement

# Percentage points, not a ratio. Confluency is already a percentage, so
# 11% -> 14% is three points, and the arithmetic is something a scientist can
# check against the two numbers on the screen. A ratio would call 2% -> 3%
# spectacular growth and 80% -> 83% a stall.
SLOW_GROWTH_THRESHOLD = 5

# A reading older than this cannot describe how a well is growing now.
ASSESSMENT_WINDOW = timedelta(days=2)


class GrowthStatus(StrEnum):
    """Every well lands in exactly one of these, including the ones we cannot judge."""

    NO_DATA = "no_data"  # never measured
    STALE = "stale"  # not measured within the window: not assessable
    INSUFFICIENT = "insufficient"  # one reading, so nothing to compare against
    SLOW = "slow"
    HEALTHY = "healthy"


@dataclass(frozen=True)
class Growth:
    """A verdict, plus the numbers it was reached from.

    The numbers travel with it so the UI can show "11% -> 11% over 24 h"
    instead of asserting "slow" and asking to be believed.
    """

    status: GrowthStatus
    delta: int | None = None
    elapsed_hours: float | None = None
    previous_value: int | None = None
    previous_recorded_at: datetime | None = None


def assess_growth(readings: Sequence[Measurement], *, now: datetime) -> Growth:
    """Classify a well from its most recent readings, newest first.

    The ordering is the caller's promise, and `recent_measurements_for_plate`
    makes it by observation time -- so a backdated correction changes which
    reading counts as the previous one, which is the point of having it.
    """
    if not readings:
        return Growth(GrowthStatus.NO_DATA)

    latest = readings[0]

    # Checked before the comparison, so a well last touched a week ago is never
    # called healthy on the strength of a week-old pair. "We cannot tell" and
    # "growing fine" are different answers, and only one of them is safe to
    # render as an unmarked cell.
    if now - latest.recorded_at > ASSESSMENT_WINDOW:
        return Growth(GrowthStatus.STALE)

    if len(readings) == 1:
        return Growth(GrowthStatus.INSUFFICIENT)

    previous = readings[1]
    delta = latest.value - previous.value

    # A shrinking well is below the threshold too, and it belongs in the same
    # bucket: it needs looking at. The signed delta on the cell says which kind
    # of trouble it is without inventing a sixth status for it.
    status = GrowthStatus.SLOW if delta < SLOW_GROWTH_THRESHOLD else GrowthStatus.HEALTHY

    return Growth(
        status=status,
        delta=delta,
        elapsed_hours=(latest.recorded_at - previous.recorded_at).total_seconds() / 3600,
        previous_value=previous.value,
        previous_recorded_at=previous.recorded_at,
    )

"""What `assess_growth` promises.

The rule is a pure function over readings, so these tests build unsaved
Measurements and never touch the database. That is the point of it being pure:
the boundaries can be pinned exhaustively without a plate, a well, or a
migration in sight.
"""

from datetime import timedelta

import pytest
from django.utils import timezone

from plates.growth import (
    ASSESSMENT_WINDOW,
    SLOW_GROWTH_THRESHOLD,
    GrowthStatus,
    assess_growth,
)
from plates.models import Measurement

NOW = timezone.now()


def reading(value: int, hours_ago: float) -> Measurement:
    """An unsaved Measurement. Only `value` and `recorded_at` are ever read."""
    return Measurement(value=value, recorded_at=NOW - timedelta(hours=hours_ago))


def test_a_well_that_has_never_been_measured_is_not_slow():
    """The empty well is the one most easily mistaken for a healthy one.

    A zero-length list means nothing is known, and "nothing is known" must not
    fall through to the comparison and read as a delta of zero.
    """
    assert assess_growth([], now=NOW).status is GrowthStatus.NO_DATA


def test_a_single_reading_has_nothing_to_compare_against():
    growth = assess_growth([reading(40, hours_ago=1)], now=NOW)

    assert growth.status is GrowthStatus.INSUFFICIENT
    assert growth.delta is None, "no pair, so there is no delta to report"


@pytest.mark.parametrize(
    ("previous", "latest", "expected"),
    [
        (10, 14, GrowthStatus.SLOW),  # +4, just under
        (10, 15, GrowthStatus.HEALTHY),  # +5, exactly at the threshold
        (10, 16, GrowthStatus.HEALTHY),  # +6, clear
        (10, 10, GrowthStatus.SLOW),  # stalled outright
        (10, 6, GrowthStatus.SLOW),  # shrinking is below the threshold too
    ],
    ids=["+4", "+5", "+6", "stalled", "shrinking"],
)
def test_the_threshold_is_exclusive(previous, latest, expected):
    """Five points is growth, four is not.

    The brief says "below 5%", so exactly five is healthy. Both sides are
    pinned because an implementation with `<=` passes half of them.
    """
    readings = [reading(latest, hours_ago=1), reading(previous, hours_ago=25)]

    assert assess_growth(readings, now=NOW).status is expected


def test_the_verdict_carries_the_numbers_it_was_reached_from():
    """The UI shows "11% -> 14% over 24 h" rather than asserting "slow"."""
    readings = [reading(14, hours_ago=2), reading(11, hours_ago=26)]

    growth = assess_growth(readings, now=NOW)

    assert growth.status is GrowthStatus.SLOW
    assert growth.delta == 3
    assert growth.previous_value == 11
    assert growth.elapsed_hours == pytest.approx(24)


def test_elapsed_time_is_measured_between_observations_not_from_now():
    """Both readings are old; the gap between them is still 12 hours."""
    readings = [reading(60, hours_ago=36), reading(20, hours_ago=48)]

    assert assess_growth(readings, now=NOW).elapsed_hours == pytest.approx(12)


@pytest.mark.parametrize(
    ("hours_ago", "expected"),
    [
        (47, GrowthStatus.HEALTHY),
        (48, GrowthStatus.HEALTHY),  # exactly two days old still counts
        (49, GrowthStatus.STALE),
    ],
    ids=["inside", "exactly at the edge", "outside"],
)
def test_the_window_is_measured_from_the_latest_reading(hours_ago, expected):
    readings = [reading(50, hours_ago=hours_ago), reading(20, hours_ago=hours_ago + 24)]

    assert assess_growth(readings, now=NOW).status is expected


def test_a_stale_well_is_never_reported_as_slow():
    """The case that makes `stale` a status rather than a flag.

    This well is stalled -- but it was last looked at five days ago, so the
    honest answer is that nobody knows how it is growing now. Calling it slow
    would send someone to a plate on the strength of week-old data; calling it
    healthy would hide a plate that has been forgotten.
    """
    readings = [reading(11, hours_ago=120), reading(11, hours_ago=144)]

    growth = assess_growth(readings, now=NOW)

    assert growth.status is GrowthStatus.STALE
    assert growth.delta is None


def test_the_constants_are_the_ones_the_brief_states():
    """A guard on the rule itself, not on its implementation.

    These two numbers are the whole feature. If either drifts, the wells a
    scientist is shown change, and that should never happen quietly.
    """
    assert SLOW_GROWTH_THRESHOLD == 5
    assert ASSESSMENT_WINDOW == timedelta(days=2)

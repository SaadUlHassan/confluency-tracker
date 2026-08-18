"""What `latest_measurements_for_plate` promises.

These pin the contract of the query itself. The API-level behaviour that builds
on it is tested separately.
"""

import pytest

from plates.queries import latest_measurements_for_plate


def test_returns_the_most_recent_reading_per_well(make_plate, record):
    plate = make_plate()
    a1, a2 = plate.wells.all()[:2]

    record(a1, 10, days_ago=3)
    newest_a1 = record(a1, 80, days_ago=1)
    newest_a2 = record(a2, 45, days_ago=2)

    latest = latest_measurements_for_plate(plate.id)

    assert latest[a1.id] == newest_a1
    assert latest[a2.id] == newest_a2
    assert latest[a1.id].value == 80


def test_a_backdated_reading_does_not_become_the_latest(make_plate, record):
    """The case that makes `recorded_at` worth having.

    A scientist transcribes an older observation after a newer one has already
    been entered. Ordering by insertion would report 12%; ordering by
    observation time correctly reports 80%.
    """
    plate = make_plate()
    well = plate.wells.first()

    current = record(well, 80, days_ago=1)
    record(well, 12, days_ago=5)  # written last, observed first

    latest = latest_measurements_for_plate(plate.id)

    assert latest[well.id] == current
    assert latest[well.id].value == 80
    assert well.measurements.count() == 2, "the earlier reading is still preserved"


def test_ties_on_observation_time_resolve_to_the_newest_row(make_plate, record):
    """Two readings can share a timestamp; the result still has to be stable."""
    plate = make_plate()
    well = plate.wells.first()

    first = record(well, 40, days_ago=1)
    second = record(well, 55, days_ago=1)
    second.recorded_at = first.recorded_at
    second.save(update_fields=["recorded_at"])

    latest = latest_measurements_for_plate(plate.id)

    assert latest[well.id] == second
    assert latest[well.id].value == 55


def test_wells_without_readings_are_absent(make_plate, record):
    plate = make_plate()
    measured, *unmeasured = list(plate.wells.all())
    record(measured, 30)

    latest = latest_measurements_for_plate(plate.id)

    assert set(latest) == {measured.id}
    assert all(well.id not in latest for well in unmeasured)


def test_only_the_requested_plate_is_considered(make_plate, record):
    plate, other = make_plate(), make_plate()
    record(plate.wells.first(), 30)
    record(other.wells.first(), 90)

    latest = latest_measurements_for_plate(plate.id)

    assert set(latest) == {plate.wells.first().id}


@pytest.mark.parametrize(
    ("rows", "columns", "readings_per_well"),
    [(2, 3, 1), (2, 3, 20), (8, 12, 1), (8, 12, 20)],
    ids=["6-well", "6-well deep history", "96-well", "96-well deep history"],
)
def test_cost_is_constant_in_wells_and_history(
    make_plate, record, django_assert_num_queries, rows, columns, readings_per_well
):
    """One query, whatever the plate size or how much history has accumulated.

    A 96-well plate with 20 readings each is 1,920 rows; naively this is either
    one query per well or a full history load to display one number each.
    """
    plate = make_plate(rows=rows, columns=columns)
    for well in plate.wells.all():
        for day in range(readings_per_well):
            record(well, value=day % 101, days_ago=day)

    with django_assert_num_queries(1):
        latest = latest_measurements_for_plate(plate.id)

    assert len(latest) == rows * columns

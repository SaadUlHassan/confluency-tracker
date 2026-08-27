"""The payload the plate grid is rendered from."""

import pytest


def test_wells_without_readings_are_present_with_a_null_latest(api, make_plate, record):
    """The no-data state is easy to lose: a sparse payload would drop the well
    entirely and the grid would render five cells instead of six."""
    plate = make_plate()
    measured, *empty = list(plate.wells.all())
    record(measured, 30)

    wells = api.get(f"/api/plates/{plate.id}").json()["wells"]

    assert len(wells) == 6
    assert {w["id"] for w in wells} == {w.id for w in plate.wells.all()}
    for well in wells:
        expected = 30 if well["id"] == measured.id else None
        actual = well["latest_measurement"]
        assert (actual["value"] if actual else None) == expected


def test_wells_arrive_in_grid_order_with_their_labels(api, make_plate):
    plate = make_plate()

    wells = api.get(f"/api/plates/{plate.id}").json()["wells"]

    assert [w["label"] for w in wells] == ["A1", "A2", "A3", "B1", "B2", "B3"]
    assert [(w["row_index"], w["column_index"]) for w in wells] == [
        (0, 0),
        (0, 1),
        (0, 2),
        (1, 0),
        (1, 1),
        (1, 2),
    ]


def test_the_payload_carries_the_geometry_the_client_renders(api, make_plate):
    """The client must not infer the grid from which wells happen to exist."""
    plate = make_plate(rows=8, columns=12)

    body = api.get(f"/api/plates/{plate.id}").json()

    assert body["format"]["rows"] == 8
    assert body["format"]["columns"] == 12
    assert len(body["wells"]) == 96
    assert body["wells"][-1]["label"] == "H12"


def test_every_well_carries_a_growth_verdict(api, make_plate, record):
    """Including the ones that cannot be judged.

    A well with no readings still needs an answer in the payload, because the
    client renders "we cannot tell" differently from "growing fine" and must
    not have to infer either from a missing key.
    """
    plate = make_plate()
    stalled, growing, *empty = list(plate.wells.all())

    record(stalled, 11, days_ago=2)
    record(stalled, 11, days_ago=1)
    record(growing, 20, days_ago=2)
    record(growing, 45, days_ago=1)

    wells = {w["label"]: w for w in api.get(f"/api/plates/{plate.id}").json()["wells"]}

    assert wells["A1"]["growth"]["status"] == "slow"
    assert wells["A1"]["growth"]["delta"] == 0
    assert wells["A1"]["growth"]["previous_value"] == 11
    assert wells["A2"]["growth"]["status"] == "healthy"
    assert wells["A3"]["growth"]["status"] == "no_data"
    assert wells["A3"]["growth"]["delta"] is None


def test_several_wells_can_be_below_the_threshold_at_once(api, make_plate, record):
    """The brief's case: highlighting is a plate-wide review, not one cell."""
    plate = make_plate()
    stalled = list(plate.wells.all())[:3]
    for well in stalled:
        record(well, 30, days_ago=2)
        record(well, 32, days_ago=1)

    wells = api.get(f"/api/plates/{plate.id}").json()["wells"]

    slow = {w["label"] for w in wells if w["growth"]["status"] == "slow"}
    assert slow == {"A1", "A2", "A3"}


def test_a_well_not_measured_recently_is_stale_rather_than_healthy(api, make_plate, record):
    """Old readings must not be dressed up as a current verdict."""
    plate = make_plate()
    well = plate.wells.first()
    record(well, 10, days_ago=9)
    record(well, 90, days_ago=8)

    wells = {w["label"]: w for w in api.get(f"/api/plates/{plate.id}").json()["wells"]}

    assert wells["A1"]["growth"]["status"] == "stale"
    assert wells["A1"]["latest_measurement"]["value"] == 90, "the reading is still shown"


def test_unknown_plate_is_a_404(api):
    assert api.get("/api/plates/999999").status_code == 404


def test_the_plate_list_carries_what_a_picker_needs(api, make_plate):
    make_plate()

    body = api.get("/api/plates").json()

    assert body, "seeded plates plus the one just made"
    assert set(body[0]) == {"id", "name", "seeded_at", "format"}


@pytest.mark.parametrize(("rows", "columns"), [(2, 3), (8, 12)], ids=["6-well", "96-well"])
def test_rendering_a_plate_costs_the_same_at_any_size(
    api, make_plate, record, django_assert_num_queries, rows, columns
):
    plate = make_plate(rows=rows, columns=columns)
    for well in plate.wells.all():
        record(well, 50)

    with django_assert_num_queries(3):
        response = api.get(f"/api/plates/{plate.id}")

    assert len(response.json()["wells"]) == rows * columns

"""Where each rule is enforced, and what it returns when broken.

Two layers actually enforce: the request schema, which rejects a malformed body
before anything touches the database, and a database check constraint, which
holds regardless of who is writing. Django field validators are not a layer --
`save()` never runs them.
"""

from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from plates.models import Measurement


@pytest.mark.parametrize(
    ("body", "why"),
    [
        ({"value": -1}, "below the percentage range"),
        ({"value": 101}, "above the percentage range"),
        ({"value": "abc"}, "not a number at all"),
        ({"value": 42.5}, "not a whole percent"),
        ({}, "no value supplied"),
    ],
)
def test_a_malformed_reading_is_rejected_by_the_schema(api, make_plate, body, why):
    plate = make_plate()
    well = plate.wells.first()

    response = api.post(f"/api/wells/{well.id}/measurements", **body)

    assert response.status_code == 422, why
    assert not well.measurements.exists(), "nothing reached the database"


@pytest.mark.parametrize("value", [0, 100], ids=["empty well", "fully confluent"])
def test_the_range_boundaries_are_accepted(api, make_plate, value):
    plate = make_plate()
    well = plate.wells.first()

    assert api.post(f"/api/wells/{well.id}/measurements", value=value).status_code == 201


def test_an_observation_cannot_be_in_the_future(api, make_plate):
    """A domain rule rather than a schema one: it needs the server's clock."""
    plate = make_plate()
    well = plate.wells.first()

    response = api.post(
        f"/api/wells/{well.id}/measurements",
        value=50,
        recorded_at=(timezone.now() + timedelta(days=1)).isoformat(),
    )

    assert response.status_code == 400
    assert "future" in response.json()["detail"]
    assert not well.measurements.exists()


def test_a_slightly_fast_client_clock_is_tolerated(api, make_plate):
    """Browsers send their own time. Rejecting a couple of minutes of drift
    would fail only on machines whose clock runs fast."""
    plate = make_plate()
    well = plate.wells.first()

    response = api.post(
        f"/api/wells/{well.id}/measurements",
        value=50,
        recorded_at=(timezone.now() + timedelta(minutes=2)).isoformat(),
    )

    assert response.status_code == 201


def test_a_timestamp_without_an_offset_is_stored_as_utc(api, make_plate):
    """Otherwise it is stored ambiguously and is unreadable later."""
    plate = make_plate()
    well = plate.wells.first()

    api.post(f"/api/wells/{well.id}/measurements", value=50, recorded_at="2026-08-17T09:00:00")

    stored = well.measurements.get()
    assert timezone.is_aware(stored.recorded_at)
    assert stored.recorded_at.isoformat() == "2026-08-17T09:00:00+00:00"


def test_the_database_rejects_an_out_of_range_value(make_plate):
    """The layer that holds when the API is not the writer.

    A migration, a shell session or a future service can all bypass the schema;
    none of them can bypass this.
    """
    plate = make_plate()
    well = plate.wells.first()

    with pytest.raises(IntegrityError), transaction.atomic():
        Measurement.objects.create(well=well, value=150)


def test_a_well_position_cannot_be_duplicated(make_plate):
    from plates.models import Well

    plate = make_plate()
    existing = plate.wells.first()

    with pytest.raises(IntegrityError), transaction.atomic():
        Well.objects.create(
            plate=plate,
            row_index=existing.row_index,
            column_index=existing.column_index,
        )

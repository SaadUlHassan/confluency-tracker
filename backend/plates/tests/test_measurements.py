"""Recording readings and reading them back."""

from datetime import datetime, timedelta

from django.utils import timezone


def test_a_recorded_reading_can_be_read_back(api, make_plate):
    plate = make_plate()
    well = plate.wells.first()

    created = api.post(f"/api/wells/{well.id}/measurements", value=42, note="bench check")
    assert created.status_code == 201
    assert created.json()["value"] == 42

    history = api.get(f"/api/wells/{well.id}/measurements").json()
    assert [reading["value"] for reading in history] == [42]
    assert history[0]["note"] == "bench check"
    assert history[0]["was_corrected"] is False

    grid = api.get(f"/api/plates/{plate.id}").json()
    shown = next(w for w in grid["wells"] if w["id"] == well.id)
    assert shown["latest_measurement"]["value"] == 42


def test_every_reading_is_kept_and_the_newest_is_reported(api, make_plate, record):
    """The brief's second required guarantee: history survives, latest is right."""
    plate = make_plate()
    well = plate.wells.first()

    record(well, 10, days_ago=3)
    record(well, 40, days_ago=2)
    record(well, 75, days_ago=1)

    history = api.get(f"/api/wells/{well.id}/measurements").json()
    assert [reading["value"] for reading in history] == [75, 40, 10], "newest observation first"

    grid = api.get(f"/api/plates/{plate.id}").json()
    shown = next(w for w in grid["wells"] if w["id"] == well.id)
    assert shown["latest_measurement"]["value"] == 75


def test_a_backdated_reading_is_kept_but_is_not_the_latest(api, make_plate, record):
    """Transcribing an older observation after a newer one is already entered.

    The whole reason `recorded_at` exists separately from `created_at`: this is
    the case where insertion order gives the wrong answer.
    """
    plate = make_plate()
    well = plate.wells.first()
    record(well, 80, days_ago=1)

    backfilled = api.post(
        f"/api/wells/{well.id}/measurements",
        value=12,
        recorded_at=(timezone.now() - timedelta(days=5)).isoformat(),
    )
    assert backfilled.status_code == 201

    history = api.get(f"/api/wells/{well.id}/measurements").json()
    assert sorted(reading["value"] for reading in history) == [12, 80], "both are kept"

    grid = api.get(f"/api/plates/{plate.id}").json()
    shown = next(w for w in grid["wells"] if w["id"] == well.id)
    assert shown["latest_measurement"]["value"] == 80, "the newer observation still wins"


def test_observation_time_defaults_to_now(api, make_plate):
    plate = make_plate()
    well = plate.wells.first()

    body = api.post(f"/api/wells/{well.id}/measurements", value=30).json()

    recorded_at = datetime.fromisoformat(body["recorded_at"].replace("Z", "+00:00"))
    assert abs(recorded_at - timezone.now()) < timedelta(minutes=1)


def test_recording_against_an_unknown_well_is_a_404(api):
    assert api.post("/api/wells/999999/measurements", value=30).status_code == 404


def test_reading_the_history_of_an_unknown_well_is_a_404(api):
    assert api.get("/api/wells/999999/measurements").status_code == 404

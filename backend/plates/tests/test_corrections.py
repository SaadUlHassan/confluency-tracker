"""Correcting a reading that was entered wrong."""

from datetime import timedelta

from django.utils import timezone

from plates.models import MeasurementRevision


def test_a_correction_updates_the_reading_and_keeps_what_it_replaced(api, make_plate, record):
    plate = make_plate()
    well = plate.wells.first()
    reading = record(well, 63)  # digits transposed; should have been 36

    corrected = api.patch(f"/api/measurements/{reading.id}", value=36, reason="transposed digits")

    assert corrected.status_code == 200
    assert corrected.json()["value"] == 36
    assert corrected.json()["was_corrected"] is True

    reading.refresh_from_db()
    assert reading.value == 36

    revision = MeasurementRevision.objects.get(measurement=reading)
    assert revision.previous_value == 63
    assert revision.reason == "transposed digits"


def test_history_marks_only_the_readings_that_were_corrected(api, make_plate, record):
    """Exercises the EXISTS annotation, not the flag the write path sets.

    The PATCH response reports was_corrected because the view just wrote a
    revision. The history endpoint has to derive it from the database, and that
    is what the history panel renders a "corrected" marker from.
    """
    plate = make_plate()
    well = plate.wells.first()
    untouched = record(well, 40, days_ago=2)
    mistyped = record(well, 63, days_ago=1)

    api.patch(f"/api/measurements/{mistyped.id}", value=36)

    history = api.get(f"/api/wells/{well.id}/measurements").json()
    flags = {reading["id"]: reading["was_corrected"] for reading in history}

    assert flags[mistyped.id] is True
    assert flags[untouched.id] is False


def test_a_correction_shows_up_on_the_plate_grid(api, make_plate, record):
    plate = make_plate()
    well = plate.wells.first()
    reading = record(well, 95)

    api.patch(f"/api/measurements/{reading.id}", value=59)

    grid = api.get(f"/api/plates/{plate.id}").json()
    shown = next(w for w in grid["wells"] if w["id"] == well.id)
    assert shown["latest_measurement"]["value"] == 59


def test_resubmitting_the_same_value_is_not_a_correction(api, make_plate, record):
    """Opening an inline editor and saving without editing is ordinary.

    Recording it would put "was 70%, now 70%" in the audit trail and mark the
    reading as corrected for good.
    """
    plate = make_plate()
    reading = record(plate.wells.first(), 70)

    response = api.patch(f"/api/measurements/{reading.id}", value=70)

    assert response.status_code == 200
    assert response.json()["was_corrected"] is False
    assert not MeasurementRevision.objects.filter(measurement=reading).exists()


def test_a_no_op_does_not_erase_an_earlier_correction(api, make_plate, record):
    plate = make_plate()
    reading = record(plate.wells.first(), 70)
    api.patch(f"/api/measurements/{reading.id}", value=75)

    response = api.patch(f"/api/measurements/{reading.id}", value=75)

    assert response.json()["was_corrected"] is True, "the earlier correction still happened"
    assert MeasurementRevision.objects.filter(measurement=reading).count() == 1


def test_correcting_the_observation_time_reorders_the_series(api, make_plate, record):
    """The one path where a correction legitimately changes the latest reading.

    A reading observed on day 5 was typed with day 1's date. Fixing the date has
    to promote it to the latest.
    """
    plate = make_plate()
    well = plate.wells.first()
    record(well, 40, days_ago=2)
    misdated = record(well, 88, days_ago=6)

    grid = api.get(f"/api/plates/{plate.id}").json()
    assert next(w for w in grid["wells"] if w["id"] == well.id)["latest_measurement"]["value"] == 40

    api.patch(
        f"/api/measurements/{misdated.id}",
        value=88,
        recorded_at=(timezone.now() - timedelta(hours=1)).isoformat(),
        reason="dated a week early",
    )

    grid = api.get(f"/api/plates/{plate.id}").json()
    assert next(w for w in grid["wells"] if w["id"] == well.id)["latest_measurement"]["value"] == 88
    assert MeasurementRevision.objects.filter(measurement=misdated).count() == 1


def test_correcting_an_unknown_reading_is_a_404(api):
    assert api.patch("/api/measurements/999999", value=30).status_code == 404

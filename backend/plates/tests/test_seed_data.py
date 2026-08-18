"""The seeded data has to make the app usable the moment it starts.

Structural assertions only. The display bands are a frontend concern, so this
deliberately does not restate their thresholds here -- it checks that the seed
spans a wide enough range of values, and that the states which are easy to
leave untested exist at all.
"""

from plates.models import MeasurementRevision, Plate
from plates.queries import latest_measurements_for_plate


def test_more_than_one_plate_is_seeded(db):
    assert Plate.objects.count() >= 2


def test_a_six_well_plate_has_a_well_with_no_readings(db):
    """Without one, the no-data path is never exercised on first run."""
    plate = Plate.objects.get(name="PLT-001")
    latest = latest_measurements_for_plate(plate.id)

    empty = [well.label for well in plate.wells.all() if well.id not in latest]
    assert empty == ["A3"]


def test_the_seeded_readings_span_a_wide_range(db):
    plate = Plate.objects.get(name="PLT-001")
    values = [m.value for m in latest_measurements_for_plate(plate.id).values()]

    assert min(values) < 20, "a stalled well"
    assert max(values) > 90, "an over-confluent well"


def test_a_corrected_reading_is_seeded(db):
    """So the history panel has a real correction to render immediately."""
    revision = MeasurementRevision.objects.get()

    assert revision.previous_value == 63
    assert revision.measurement.value == 36
    assert revision.measurement.well.label == "B3"


def test_plates_are_seeded_on_different_days(db):
    """The brief notes a lab runs several plates started on different days."""
    seeded = {plate.seeded_at.date() for plate in Plate.objects.all()}

    assert len(seeded) > 1


def test_a_96_well_plate_is_seeded_with_an_unmeasured_control_column(db):
    plate = Plate.objects.get(name="PLT-003")
    latest = latest_measurements_for_plate(plate.id)

    assert (plate.format.rows, plate.format.columns) == (8, 12)
    assert plate.wells.count() == 96

    unmeasured = {well.label for well in plate.wells.all() if well.id not in latest}
    assert unmeasured == {f"{row}12" for row in "ABCDEFGH"}

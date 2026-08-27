"""The seeded data has to make the app usable the moment it starts.

Structural assertions only. The display bands are a frontend concern, so this
deliberately does not restate their thresholds here -- it checks that the seed
spans a wide enough range of values, and that the states which are easy to
leave untested exist at all.
"""

from django.utils import timezone

from plates.growth import GrowthStatus, assess_growth
from plates.models import MeasurementRevision, Plate
from plates.queries import recent_measurements_for_plate


def slow_wells(plate: Plate) -> set[str]:
    recent = recent_measurements_for_plate(plate.id)
    now = timezone.now()

    return {
        well.label
        for well in plate.wells.all()
        if assess_growth(recent.get(well.id, []), now=now).status is GrowthStatus.SLOW
    }


def test_more_than_one_plate_is_seeded(db):
    assert Plate.objects.count() >= 2


def test_a_six_well_plate_has_a_well_with_no_readings(db):
    """Without one, the no-data path is never exercised on first run."""
    plate = Plate.objects.get(name="PLT-001")
    recent = recent_measurements_for_plate(plate.id)

    empty = [well.label for well in plate.wells.all() if well.id not in recent]
    assert empty == ["A3"]


def test_the_seeded_readings_span_a_wide_range(db):
    plate = Plate.objects.get(name="PLT-001")
    values = [pair[0].value for pair in recent_measurements_for_plate(plate.id).values()]

    assert min(values) < 20, "a stalled well"
    assert max(values) > 90, "an over-confluent well"


def test_a_seeded_well_is_growing_too_slowly(db):
    """Without one, the slow-growth highlight has nothing to show on first run.

    B1 is the well the seed describes as "stalled, never took off": it sits at
    11% two days running, which is the state this feature exists to surface.
    """
    assert slow_wells(Plate.objects.get(name="PLT-001")) == {"B1"}


def test_a_seeded_plate_has_more_than_one_slow_well(db):
    """The brief is explicit that a plate can have several below threshold.

    PLT-002 was started four days later and is still creeping along, so it is
    the plate that exercises highlighting more than one cell at a time.
    """
    assert len(slow_wells(Plate.objects.get(name="PLT-002"))) > 1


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
    recent = recent_measurements_for_plate(plate.id)

    assert (plate.format.rows, plate.format.columns) == (8, 12)
    assert plate.wells.count() == 96

    unmeasured = {well.label for well in plate.wells.all() if well.id not in recent}
    assert unmeasured == {f"{row}12" for row in "ABCDEFGH"}

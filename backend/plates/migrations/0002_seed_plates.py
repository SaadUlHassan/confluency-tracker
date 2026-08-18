"""Seed two 6-well plates with measurement history.

The brief specifies that plates are created by migrations, so this is a data
migration rather than a fixture or a management command. A production system
would seed reference data differently -- see the README.

Timestamps are relative to when the migration runs, so a fresh clone always
shows a plate seeded "six days ago" rather than a fixed date that ages badly.
"""

from datetime import timedelta

from django.db import migrations
from django.utils import timezone

SIX_WELL = {"name": "6-well", "rows": 2, "columns": 3}

# Registered now, unused until the 96-well extension, so that supporting it is
# demonstrably a data change rather than a schema change.
NINETY_SIX_WELL = {"name": "96-well", "rows": 8, "columns": 12}

# Daily readings for PLT-001 in whole percent, oldest first. Chosen so a first
# run exercises every display band the frontend has to render.
PLT_001_SERIES = {
    "A1": [4, 9, 18, 34, 58, 76, 88],  # healthy growth, now ready for passage
    "A2": [3, 7, 13, 22, 31, 39, 45],  # slower, still growing
    # A3 has no readings at all: the no-data state must be visible on first run.
    "B1": [4, 6, 8, 9, 10, 11, 11],  # stalled, never took off
    "B2": [5, 12, 26, 48, 72, 89, 97],  # over-confluent, needed passaging sooner
    "B3": [4, 10, 20, 36, 52, 63, 70],  # normal, with one corrected reading
}

# The day-3 reading for B3 was first entered as 63 -- the digits of 36
# transposed, which is how hand transcription actually fails -- and corrected
# once someone noticed the curve dip afterwards.
PLT_001_CORRECTION = {"well": "B3", "day": 3, "previous_value": 63}

# A second plate started four days later, so the two are at different stages.
PLT_002_SERIES = {
    "A1": [2, 5],
    "A2": [3, 6],
    "A3": [1, 4],
    "B1": [4, 8],
    "B2": [2, 7],
    "B3": [3, 5],
}


def position_of(label: str) -> tuple[int, int]:
    """'B3' -> (1, 2).

    Local to this migration rather than imported from plates.models: a migration
    has to keep producing the same data even if the application's labelling
    changes later.
    """
    return ord(label[0]) - ord("A"), int(label[1:]) - 1


def create_plate(Plate, Well, plate_format, name, seeded_at):
    """Create a plate and materialise its wells.

    Deliberately duplicates PlateManager.create_with_wells instead of calling
    it. Historical models do not carry custom managers, and a migration that
    calls application code breaks the moment that code changes.
    """
    plate = Plate.objects.create(format=plate_format, name=name, seeded_at=seeded_at)
    Well.objects.bulk_create(
        Well(plate=plate, row_index=row, column_index=column)
        for row in range(plate_format.rows)
        for column in range(plate_format.columns)
    )
    return plate


def add_readings(Well, Measurement, plate, series, first_reading_at):
    """Record one reading per day per well. Returns {label: [measurements]}."""
    wells = {(well.row_index, well.column_index): well for well in Well.objects.filter(plate=plate)}

    recorded = {}
    for label, values in series.items():
        well = wells[position_of(label)]
        recorded[label] = [
            Measurement.objects.create(
                well=well,
                value=value,
                # recorded_at is backdated while created_at is not, which is
                # precisely the distinction the two fields exist to draw.
                recorded_at=first_reading_at + timedelta(days=day),
            )
            for day, value in enumerate(values)
        ]
    return recorded


def seed(apps, schema_editor):
    PlateFormat = apps.get_model("plates", "PlateFormat")
    Plate = apps.get_model("plates", "Plate")
    Well = apps.get_model("plates", "Well")
    Measurement = apps.get_model("plates", "Measurement")
    MeasurementRevision = apps.get_model("plates", "MeasurementRevision")

    six_well = PlateFormat.objects.create(**SIX_WELL)
    PlateFormat.objects.create(**NINETY_SIX_WELL)

    now = timezone.now()

    # Six days of history, with the most recent reading six hours old so the
    # relative timestamps in the plate view read naturally.
    plate_one_seeded_at = now - timedelta(days=6, hours=6)
    plate_one = create_plate(Plate, Well, six_well, "PLT-001", plate_one_seeded_at)
    readings = add_readings(Well, Measurement, plate_one, PLT_001_SERIES, plate_one_seeded_at)

    corrected = readings[PLT_001_CORRECTION["well"]][PLT_001_CORRECTION["day"]]
    MeasurementRevision.objects.create(
        measurement=corrected,
        previous_value=PLT_001_CORRECTION["previous_value"],
        previous_recorded_at=corrected.recorded_at,
        reason="Transcription error: 63 entered for 36.",
    )

    plate_two_seeded_at = now - timedelta(days=2, hours=3)
    plate_two = create_plate(Plate, Well, six_well, "PLT-002", plate_two_seeded_at)
    add_readings(Well, Measurement, plate_two, PLT_002_SERIES, plate_two_seeded_at)


def unseed(apps, schema_editor):
    Plate = apps.get_model("plates", "Plate")
    PlateFormat = apps.get_model("plates", "PlateFormat")

    # Plates first: PlateFormat is PROTECTed while any plate still references it.
    # Wells, measurements and revisions go with the plate by cascade.
    Plate.objects.filter(name__in=["PLT-001", "PLT-002"]).delete()
    PlateFormat.objects.filter(name__in=[SIX_WELL["name"], NINETY_SIX_WELL["name"]]).delete()


class Migration(migrations.Migration):
    dependencies = [("plates", "0001_initial")]

    operations = [migrations.RunPython(seed, unseed)]

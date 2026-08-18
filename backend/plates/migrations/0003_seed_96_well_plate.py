"""Seed a 96-well plate.

A separate migration rather than an edit to 0002, which has already been
applied. Editing an applied migration leaves every existing database silently
different from a freshly built one.

The 96-well format itself was registered in 0002, so supporting this plate is a
row in a table plus these readings -- no schema change, and no branch anywhere
in the application. That is the whole point of PlateFormat being a table.
"""

from datetime import timedelta

from django.db import migrations
from django.utils import timezone

PLATE_NAME = "PLT-003"

# Column 12 is left unseeded. Real plates keep a column for blanks and
# controls, and it also gives the denser grid a visible no-data state.
SEEDED_COLUMNS = 11

# Four daily readings, as a fraction of where the well ends up.
DAILY_FRACTIONS = (0.12, 0.30, 0.62, 1.0)

# The outer rows sit against the plate wall, evaporate faster and lag behind.
EDGE_ROW_FACTOR = 0.45


def target_confluency(row_index: int, column_index: int, rows: int) -> int:
    """Where a well ends up after four days.

    Cells were seeded across a density gradient, so confluency rises with the
    column, and the edge rows trail the interior.
    """
    target = 15 + column_index * 8
    if row_index in (0, rows - 1):
        target = round(target * EDGE_ROW_FACTOR)
    return target


def seed(apps, schema_editor):
    PlateFormat = apps.get_model("plates", "PlateFormat")
    Plate = apps.get_model("plates", "Plate")
    Well = apps.get_model("plates", "Well")
    Measurement = apps.get_model("plates", "Measurement")

    plate_format = PlateFormat.objects.get(name="96-well")
    seeded_at = timezone.now() - timedelta(days=3, hours=4)

    plate = Plate.objects.create(format=plate_format, name=PLATE_NAME, seeded_at=seeded_at)
    Well.objects.bulk_create(
        Well(plate=plate, row_index=row, column_index=column)
        for row in range(plate_format.rows)
        for column in range(plate_format.columns)
    )

    readings = []
    for well in Well.objects.filter(plate=plate):
        if well.column_index >= SEEDED_COLUMNS:
            continue

        target = target_confluency(well.row_index, well.column_index, plate_format.rows)
        readings.extend(
            Measurement(
                well=well,
                value=round(target * fraction),
                recorded_at=seeded_at + timedelta(days=day),
            )
            for day, fraction in enumerate(DAILY_FRACTIONS)
        )

    Measurement.objects.bulk_create(readings)


def unseed(apps, schema_editor):
    Plate = apps.get_model("plates", "Plate")
    Plate.objects.filter(name=PLATE_NAME).delete()


class Migration(migrations.Migration):
    dependencies = [("plates", "0002_seed_plates")]

    operations = [migrations.RunPython(seed, unseed)]

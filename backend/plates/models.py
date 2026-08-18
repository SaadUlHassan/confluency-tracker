"""Domain model for confluency tracking.

A PlateFormat fixes a grid geometry. A Plate has a format and materialises one
Well per grid position. Each Well accumulates Measurements over time, and a
MeasurementRevision records what a measurement said before it was corrected.
"""

from django.db import models, transaction
from django.utils import timezone


def row_letter(row_index: int) -> str:
    """Spreadsheet-style row label: 0 -> A, 25 -> Z, 26 -> AA.

    A 6-well plate never reaches Z, but a 384-well plate has 16 rows and larger
    formats run past it. Deriving the label from an integer index means adding a
    format is a data change; storing the letter would make it a migration.
    """
    if row_index < 0:
        raise ValueError("row_index must be non-negative")

    letters = ""
    n = row_index
    while n >= 0:
        letters = chr(ord("A") + n % 26) + letters
        n = n // 26 - 1
    return letters


class PlateFormat(models.Model):
    """A plate geometry, e.g. 6-well (2x3) or 96-well (8x12).

    A table rather than two columns on Plate, so supporting a new format is a
    row insert rather than a schema change or a branch in application code.
    """

    name = models.CharField(max_length=32, unique=True)
    rows = models.PositiveSmallIntegerField()
    columns = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["rows", "columns"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rows__gt=0) & models.Q(columns__gt=0),
                name="plateformat_dimensions_gt_zero",
            )
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def well_count(self) -> int:
        return self.rows * self.columns


class PlateManager(models.Manager):
    @transaction.atomic
    def create_with_wells(self, *, plate_format: PlateFormat, name: str, seeded_at) -> "Plate":
        """Create a plate together with every well its format defines.

        Wells are materialised rather than derived at read time. It costs 6 rows
        per plate (96 for a 96-well) and buys a real foreign key for
        measurements to point at, plus somewhere for per-well metadata such as
        cell line or treatment condition to live later.

        A plate without its wells is never a valid state, so the two writes
        share a transaction.
        """
        plate = self.create(format=plate_format, name=name, seeded_at=seeded_at)
        Well.objects.bulk_create(
            Well(plate=plate, row_index=row, column_index=column)
            for row in range(plate_format.rows)
            for column in range(plate_format.columns)
        )
        return plate


class Plate(models.Model):
    format = models.ForeignKey(PlateFormat, on_delete=models.PROTECT, related_name="plates")
    name = models.CharField(max_length=64, unique=True, help_text="Barcode or bench label.")
    seeded_at = models.DateTimeField(help_text="When cells were seeded into this plate.")
    created_at = models.DateTimeField(auto_now_add=True)

    objects = PlateManager()

    class Meta:
        # Newest experiment first: the plate a scientist wants is usually the
        # one they started most recently.
        ordering = ["-seeded_at", "name"]

    def __str__(self) -> str:
        return self.name


class Well(models.Model):
    plate = models.ForeignKey(Plate, on_delete=models.CASCADE, related_name="wells")
    row_index = models.PositiveSmallIntegerField(help_text="0-based; 0 renders as row A.")
    column_index = models.PositiveSmallIntegerField(help_text="0-based; 0 renders as column 1.")

    class Meta:
        ordering = ["row_index", "column_index"]
        constraints = [
            models.UniqueConstraint(
                fields=["plate", "row_index", "column_index"],
                name="unique_well_position_per_plate",
            )
        ]

    def __str__(self) -> str:
        return f"{self.plate.name} {self.label}"

    @property
    def label(self) -> str:
        """A1, B3, H12. Derived, not stored -- there is one source of truth."""
        return f"{row_letter(self.row_index)}{self.column_index + 1}"


class Measurement(models.Model):
    """One confluency observation of one well."""

    well = models.ForeignKey(Well, on_delete=models.CASCADE, related_name="measurements")
    value = models.PositiveSmallIntegerField(help_text="Confluency as a whole percent, 0-100.")

    # The two timestamps are deliberately separate. A scientist observes a well
    # at the bench and may transcribe it hours later, or backfill yesterday's
    # reading today, so ordering by write time would give the wrong "latest".
    recorded_at = models.DateTimeField(
        default=timezone.now,
        help_text="When the observation was made.",
    )
    created_at = models.DateTimeField(auto_now_add=True, help_text="When the row was written.")

    note = models.TextField(blank=True, default="")

    class Meta:
        # Newest observation first. The id tiebreak keeps ordering deterministic
        # when two readings share a timestamp.
        ordering = ["-recorded_at", "-id"]
        constraints = [
            # The enforcing layer. Field validators do not run on save(), so
            # this is what actually protects the invariant against every writer.
            models.CheckConstraint(
                condition=models.Q(value__gte=0) & models.Q(value__lte=100),
                name="measurement_value_percentage",
            )
        ]
        indexes = [
            # Supports "latest measurement per well", which is the read the
            # plate view makes on every load.
            models.Index(fields=["well", "-recorded_at"], name="measurement_latest_idx")
        ]

    def __str__(self) -> str:
        return f"{self.well} {self.value}% at {self.recorded_at:%Y-%m-%d %H:%M}"


class MeasurementRevision(models.Model):
    """What a measurement said before it was corrected.

    Append-only. Corrections update the Measurement in place so that finding the
    latest reading stays a single ordered lookup, and this table carries the
    audit trail that the in-place update would otherwise destroy.
    """

    measurement = models.ForeignKey(Measurement, on_delete=models.CASCADE, related_name="revisions")
    previous_value = models.PositiveSmallIntegerField()
    previous_recorded_at = models.DateTimeField()
    changed_at = models.DateTimeField(auto_now_add=True)
    reason = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-changed_at", "-id"]

    def __str__(self) -> str:
        return f"{self.measurement_id} was {self.previous_value}%"

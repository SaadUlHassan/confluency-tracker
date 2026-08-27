"""Request and response contracts.

Response shapes are deliberately narrow: the plate grid needs a value and a
timestamp per well and nothing else, so the payload that loads on every poll
stays small. Richer per-reading detail lives on the well history endpoint.
"""

from datetime import datetime

from ninja import Schema
from pydantic import Field

from plates.growth import GrowthStatus


class PlateFormatOut(Schema):
    name: str
    rows: int
    columns: int


class LatestMeasurementOut(Schema):
    id: int
    value: int
    recorded_at: datetime


class GrowthOut(Schema):
    """Whether the well is still gaining ground, decided server-side.

    The verdict is computed here rather than left to the client because it is a
    rule a scientist acts on: a second client must not be able to disagree
    about which wells are failing. The numbers behind it come too, so the UI
    can show the comparison instead of asserting the verdict on its own
    authority. They are null whenever the status says there was nothing to
    compare.
    """

    status: GrowthStatus
    delta: int | None
    elapsed_hours: float | None
    previous_value: int | None
    previous_recorded_at: datetime | None


class WellOut(Schema):
    id: int
    label: str
    row_index: int
    column_index: int
    # Null rather than omitted: a well with no readings is a state the grid has
    # to render, not an absence it has to infer.
    latest_measurement: LatestMeasurementOut | None
    # Never null, for the same reason: "we cannot assess this well" is one of
    # the answers, and it is carried by the status rather than by absence.
    growth: GrowthOut


class PlateSummaryOut(Schema):
    """Just enough to choose a plate. Aggregates would be a different feature."""

    id: int
    name: str
    seeded_at: datetime
    format: PlateFormatOut


class PlateDetailOut(Schema):
    id: int
    name: str
    seeded_at: datetime
    format: PlateFormatOut
    wells: list[WellOut]


class MeasurementOut(Schema):
    id: int
    value: int
    recorded_at: datetime
    created_at: datetime
    note: str
    was_corrected: bool


class RecordMeasurementIn(Schema):
    value: int = Field(ge=0, le=100, description="Confluency as a whole percent.")
    recorded_at: datetime | None = Field(
        default=None, description="When the observation was made. Defaults to now."
    )
    note: str = ""


class CorrectMeasurementIn(Schema):
    """`value` is required: a correction that does not state the corrected
    reading is meaningless, so this models one domain action rather than a
    generic partial update."""

    value: int = Field(ge=0, le=100)
    recorded_at: datetime | None = Field(
        default=None, description="Only supply this if the observation time was itself wrong."
    )
    reason: str = ""

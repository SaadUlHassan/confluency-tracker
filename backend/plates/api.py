"""HTTP endpoints.

Measurements are addressed through the well that owns them
(`/wells/{id}/measurements`), which removes a whole class of validation: there
is no way to record a reading against a well that belongs to another plate,
because the well is the route.
"""

from datetime import datetime, timedelta

from django.db import transaction
from django.db.models import Exists, OuterRef
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router, Status
from ninja.errors import HttpError

from plates.growth import assess_growth
from plates.models import Measurement, MeasurementRevision, Plate, Well
from plates.queries import recent_measurements_for_plate
from plates.schemas import (
    CorrectMeasurementIn,
    MeasurementOut,
    PlateDetailOut,
    PlateSummaryOut,
    RecordMeasurementIn,
)

router = Router()

# A browser sends its own clock. Rejecting anything a few seconds ahead of the
# server would fail only on machines whose clock drifts, which is the worst kind
# of bug to debug.
CLOCK_SKEW_ALLOWANCE = timedelta(minutes=5)


def observation_time(supplied: datetime | None, default: datetime) -> datetime:
    """Resolve and validate when an observation was made."""
    recorded_at = supplied if supplied is not None else default

    if timezone.is_naive(recorded_at):
        # An offset-less timestamp means server time. Storing it naive would
        # make it ambiguous forever.
        recorded_at = timezone.make_aware(recorded_at)

    if recorded_at > timezone.now() + CLOCK_SKEW_ALLOWANCE:
        raise HttpError(400, "recorded_at cannot be in the future.")

    return recorded_at


@router.get("/plates", response=list[PlateSummaryOut], tags=["plates"])
def list_plates(request):
    return Plate.objects.select_related("format")


@router.get("/plates/{int:plate_id}", response=PlateDetailOut, tags=["plates"])
def get_plate(request, plate_id: int):
    """The plate grid: every well, in position order, with its latest reading
    and whether it is still growing."""
    plate = get_object_or_404(Plate.objects.select_related("format"), pk=plate_id)
    recent = recent_measurements_for_plate(plate.id)

    # One instant for the whole plate. Reading the clock per well would let two
    # wells be judged against different windows in the same response.
    now = timezone.now()

    # Iterating wells rather than the readings map is what keeps empty wells in
    # the payload. Ordering is server-side so the client renders as it receives.
    wells = list(plate.wells.all())
    for well in wells:
        readings = recent.get(well.id, [])
        well.latest_measurement = readings[0] if readings else None
        well.growth = assess_growth(readings, now=now)

    return {
        "id": plate.id,
        "name": plate.name,
        "seeded_at": plate.seeded_at,
        "format": plate.format,
        "wells": wells,
    }


@router.get("/wells/{int:well_id}/measurements", response=list[MeasurementOut], tags=["wells"])
def list_well_measurements(request, well_id: int):
    """Every reading for a well, newest observation first."""
    well = get_object_or_404(Well, pk=well_id)

    # One EXISTS inside the same query, rather than a .revisions.exists() per row.
    return well.measurements.annotate(
        was_corrected=Exists(MeasurementRevision.objects.filter(measurement=OuterRef("pk")))
    )


@router.post("/wells/{int:well_id}/measurements", response={201: MeasurementOut}, tags=["wells"])
def record_measurement(request, well_id: int, payload: RecordMeasurementIn):
    well = get_object_or_404(Well, pk=well_id)

    measurement = Measurement.objects.create(
        well=well,
        value=payload.value,
        recorded_at=observation_time(payload.recorded_at, default=timezone.now()),
        note=payload.note,
    )
    measurement.was_corrected = False
    return Status(201, measurement)


@router.patch("/measurements/{int:measurement_id}", response=MeasurementOut, tags=["measurements"])
def correct_measurement(request, measurement_id: int, payload: CorrectMeasurementIn):
    """Fix a mistyped reading, keeping what it used to say.

    Supplying `recorded_at` is the one path where a correction can change which
    reading is the latest -- which is right, because fixing a mistyped date
    should reorder the series.
    """
    measurement = get_object_or_404(Measurement, pk=measurement_id)
    recorded_at = observation_time(payload.recorded_at, default=measurement.recorded_at)

    # Resubmitting the same numbers is not a correction. Recording one anyway
    # would put "was 70%, now 70%" in the audit trail and mark the reading as
    # corrected forever -- and opening an inline editor and saving without
    # changing anything is an ordinary thing for a user to do.
    is_a_change = payload.value != measurement.value or recorded_at != measurement.recorded_at

    if is_a_change:
        with transaction.atomic():
            # Written before the update, so the revision records the old values
            # rather than the new ones.
            MeasurementRevision.objects.create(
                measurement=measurement,
                previous_value=measurement.value,
                previous_recorded_at=measurement.recorded_at,
                reason=payload.reason,
            )
            measurement.value = payload.value
            measurement.recorded_at = recorded_at
            measurement.save(update_fields=["value", "recorded_at"])

    measurement.was_corrected = is_a_change or measurement.revisions.exists()
    return measurement

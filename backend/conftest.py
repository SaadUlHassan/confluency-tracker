"""Test factories.

Plain functions rather than factory_boy: three helpers do not justify a
dependency, and being explicit about what each test sets up is worth more here
than terse construction.

Note that the test database runs the seed migration, so PLT-001 and PLT-002
exist in every test. Factories therefore build their own plates and formats
under distinct names, and tests assert about their own objects rather than
about global counts.
"""

import json
from datetime import timedelta
from itertools import count

import pytest
from django.utils import timezone

from plates.models import Measurement, Plate, PlateFormat

_plate_names = count(1)


class ApiClient:
    """Django's test client, minus the JSON boilerplate at every call site."""

    def __init__(self, client):
        self._client = client

    def get(self, path: str):
        return self._client.get(path)

    def post(self, path: str, **body):
        return self._client.post(path, json.dumps(body), content_type="application/json")

    def patch(self, path: str, **body):
        return self._client.patch(path, json.dumps(body), content_type="application/json")


@pytest.fixture
def api(db, client):
    return ApiClient(client)


@pytest.fixture
def make_plate(db):
    """Build a plate with every well its format defines."""

    def _make_plate(rows: int = 2, columns: int = 3, seeded_at=None) -> Plate:
        plate_format, _ = PlateFormat.objects.get_or_create(
            name=f"test-{rows}x{columns}",
            defaults={"rows": rows, "columns": columns},
        )
        return Plate.objects.create_with_wells(
            plate_format=plate_format,
            name=f"TEST-{next(_plate_names):04d}",
            seeded_at=seeded_at or timezone.now() - timedelta(days=1),
        )

    return _make_plate


@pytest.fixture
def record():
    """Record one reading. `days_ago` sets observation time, not write time."""

    def _record(well, value: int, days_ago: float = 0) -> Measurement:
        return Measurement.objects.create(
            well=well,
            value=value,
            recorded_at=timezone.now() - timedelta(days=days_ago),
        )

    return _record

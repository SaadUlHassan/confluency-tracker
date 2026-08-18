"""The schema in the migrations has to match the models.

The test database is built by running migrations, not from the model
definitions, so a model change without a matching migration leaves every other
test passing against a schema that no longer reflects the code. That is
especially true of the check constraint the validation tests rely on: weaken it
in `models.py` alone and the database is unaffected.
"""

import pytest
from django.core.management import call_command


def test_no_migration_is_missing(db):
    # The autodetector consults the connection to decide what the backend can
    # express, so this needs database access even though it writes nothing.
    # `--check` exits non-zero on drift and returns quietly when they agree.
    try:
        call_command("makemigrations", "plates", "--check", "--dry-run", verbosity=0)
    except SystemExit:
        pytest.fail("Models have moved ahead of the migrations. Run makemigrations.")

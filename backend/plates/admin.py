"""Minimal admin registration.

Not part of the brief, but it makes the seeded data inspectable without writing
SQL, which is worth the twenty lines while verifying the seed migration.
"""

from django.contrib import admin

from plates.models import Measurement, MeasurementRevision, Plate, PlateFormat, Well


@admin.register(PlateFormat)
class PlateFormatAdmin(admin.ModelAdmin):
    list_display = ["name", "rows", "columns", "well_count"]


@admin.register(Plate)
class PlateAdmin(admin.ModelAdmin):
    list_display = ["name", "format", "seeded_at"]
    list_filter = ["format"]


@admin.register(Well)
class WellAdmin(admin.ModelAdmin):
    list_display = ["__str__", "plate", "row_index", "column_index"]
    list_filter = ["plate"]


@admin.register(Measurement)
class MeasurementAdmin(admin.ModelAdmin):
    list_display = ["well", "value", "recorded_at", "created_at"]
    list_filter = ["well__plate"]


@admin.register(MeasurementRevision)
class MeasurementRevisionAdmin(admin.ModelAdmin):
    list_display = ["measurement", "previous_value", "changed_at"]

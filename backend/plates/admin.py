"""Admin registration, so seeded data is inspectable without writing SQL.

Not required by the brief. Every list view selects its related rows up front:
`__str__` on Well and Measurement walks up to the plate, which is one query per
row otherwise -- 97 of them on a 96-well plate.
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
    list_select_related = ["format"]


@admin.register(Well)
class WellAdmin(admin.ModelAdmin):
    list_display = ["__str__", "plate", "row_index", "column_index"]
    list_filter = ["plate"]
    list_select_related = ["plate"]


@admin.register(Measurement)
class MeasurementAdmin(admin.ModelAdmin):
    list_display = ["well", "value", "recorded_at", "created_at"]
    list_filter = ["well__plate"]
    list_select_related = ["well__plate"]


@admin.register(MeasurementRevision)
class MeasurementRevisionAdmin(admin.ModelAdmin):
    list_display = ["measurement", "previous_value", "changed_at"]
    list_select_related = ["measurement__well__plate"]

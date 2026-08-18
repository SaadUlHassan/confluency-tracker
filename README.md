# Cell Culture Confluency Tracker

Records and visualises cell confluency measurements on microplates. A scientist
can see the latest reading in every well of a plate, record a new one, and
correct one that was transcribed wrong.

Django + Django Ninja for the API, React + TypeScript for the frontend,
PostgreSQL in the container path.

![The six-well plate view, with a well's history open](docs/shot-6well.png)

---

## Contents

- [Running it](#running-it)
- [Data model](#data-model)
- [How "latest" is determined](#how-latest-is-determined)
- [Where validation lives](#where-validation-lives)
- [API design](#api-design)
- [Frontend structure and data flow](#frontend-structure-and-data-flow)
- [Tooling, and what I skipped](#tooling-and-what-i-skipped)
- [Testing](#testing)
- [Extensions](#extensions)
- [Assumptions, trade-offs and limitations](#assumptions-trade-offs-and-limitations)
- [Time spent](#time-spent)
- [How I used AI tools](#how-i-used-ai-tools)

---

## Running it

Requires Docker. From a clean clone:

```bash
docker compose up --build
```

That starts PostgreSQL, waits for it to report healthy, applies migrations
(which seed the plates), and serves both halves.

| | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| API | http://localhost:8000/api |
| Interactive API docs | http://localhost:8000/api/docs |
| Django admin | http://localhost:8000/admin/ |

PostgreSQL is deliberately **not** published to a host port. The backend reaches
it by service name, so the stack cannot collide with a database you already run
— which it did on my machine the first time. To inspect it:

```bash
docker compose exec db psql -U confluency -d confluency
```

### Checks

```bash
docker compose exec backend pytest                  # 49 tests
docker compose exec backend ruff check .
docker compose exec backend ruff format --check .
docker compose exec frontend npm test               # 26 tests
docker compose exec frontend npm run typecheck
docker compose exec frontend npm run lint
docker compose exec frontend npm run format:check
```

### Editor setup

`node_modules` lives in an anonymous Docker volume so the container uses the
tree built for its own platform. The side effect is that Docker leaves an
**empty** `frontend/node_modules` on the host, and your editor will red-underline
every React file even though `tsc` passes inside the container. If you want
working IntelliSense:

```bash
cd frontend && npm install
```

It is gitignored and the container ignores it.

### Without Docker

The backend falls back to SQLite when `DATABASE_URL` is unset, so the app is not
coupled to one engine:

```bash
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python manage.py migrate && .venv/bin/python manage.py runserver
cd frontend && npm install && npm run dev
```

I develop and test in Docker, so that is the better-exercised path. The SQLite
fallback is verified to migrate, seed and serve, but it is not where I spend my
time.

---

## Data model

Five entities. The first three describe the plate; the last two describe what
was observed.

```
PlateFormat ──< Plate ──< Well ──< Measurement ──< MeasurementRevision
```

**`PlateFormat`** — `name`, `rows`, `columns`.

A table rather than two columns on `Plate`. This is the answer to "how would
this evolve to support other plate formats": adding 96-well support was a row in
this table plus a CSS variable, with no schema change and no branch anywhere in
the API. 384-well would be the same.

**`Plate`** — `format` (FK, `PROTECT`), `name` (unique, the barcode), `seeded_at`,
`created_at`.

`PROTECT` because deleting a format that plates still reference should fail
loudly rather than cascade.

**`Well`** — `plate` (FK, `CASCADE`), `row_index`, `column_index`, unique together.

Two decisions here:

- **Wells are materialised when a plate is created**, not derived at read time.
  It costs 6 rows per plate (96 for a 96-well) and buys a real foreign key for
  measurements to point at, plus somewhere for per-well metadata — cell line,
  treatment condition, seeding density — to live later, which is where a real
  lab app goes next.
- **The label (`A1`, `H12`) is a derived property, not a column.** Row letters
  come from integer indices, so a format with more than 26 rows produces `AA`,
  `AB` and so on without a migration. Storing the letter would have made that a
  schema change.

**`Measurement`** — `well` (FK, `CASCADE`), `value`, `recorded_at`, `created_at`,
`note`.

`recorded_at` and `created_at` are deliberately separate, and this is the single
most important decision in the model — see below.

`value` is a `PositiveSmallIntegerField`, whole percent. Confluency is a visual
estimate read off a microscope ("about 70%"), so sub-percent precision is false
precision. It also serialises as a JSON number rather than the string Pydantic
emits for `Decimal`, which keeps the generated TypeScript type `number` and
removes a parse step at the client boundary. If a lab later wants 12.5%, it is
one field change plus one migration; the API shape, the band function and every
test are unaffected.

**`MeasurementRevision`** — `measurement` (FK, `CASCADE`), `previous_value`,
`previous_recorded_at`, `changed_at`, `reason`.

A correction updates the `Measurement` in place **and** appends a revision, both
in one transaction. That preserves the audit trail while keeping "find the
latest reading" a single ordered lookup.

The alternative I rejected was a fully immutable append-only log, where a
correction is a new row with a `supersedes` pointer and every read resolves the
head of each chain. That is the right design for a regulated GxP system where
the event stream is itself consumed. Here nothing downstream reads it, and it
would make the query that runs on every page load materially more complex.

Worth being explicit: `MeasurementRevision` is the one entity the brief does not
ask for. The brief's "earlier measurements are preserved" refers to the time
series of readings, which the `Measurement` table preserves on its own. The
revision table exists because "correct a reading that was entered incorrectly"
felt hollow without recording what it used to say.

### Migrations

- `0001_initial` — schema.
- `0002_seed_plates` — two 6-well plates, `PLT-001` (six days of history) and
  `PLT-002` (started four days later).
- `0003_seed_96_well_plate` — `PLT-003`, added as a **new** migration rather than
  an edit to `0002`, so an existing database and a freshly built one stay
  identical.

The seed is deliberate rather than arbitrary. On first run, `PLT-001` shows every
display band at once, including **`A3` with no readings at all**, so the no-data
path is visible without doing anything. `B3` carries a reading that was entered
as `63` and corrected to `36` — transposed digits, which is how hand
transcription actually fails — so the history panel has a real correction to
render. `PLT-003` leaves column 12 unseeded the way a real plate keeps blanks and
controls.

Timestamps are relative to when the migration runs, so a fresh clone always
shows a plate seeded "six days ago" rather than a fixed date that ages.

In production I would seed reference data with a management command or a fixture
rather than a migration. It is a migration here because the brief specifies that
plates are created by migrations.

---

## How "latest" is determined

The greatest `recorded_at`, with `-id` as a tiebreak. Not the most recently
written row.

This is the distinction `recorded_at` exists to draw. A correction is written
*after* the reading it fixes, and a scientist may transcribe yesterday's
observation today. Ordering by `created_at` or by id reports the wrong value in
exactly the cases that matter, and it looks correct on data where nobody has
backfilled anything.

The query lives in one named function, [`latest_measurements_for_plate`](backend/plates/queries.py):

```python
most_recent_in_well = Subquery(
    Measurement.objects.filter(well=OuterRef("pk"))
    .order_by("-recorded_at", "-id")
    .values("pk")[:1]
)
latest_ids = (
    Well.objects.filter(plate_id=plate_id)
    .annotate(latest_id=most_recent_in_well)
    .values_list("latest_id", flat=True)
)
return {m.well_id: m for m in Measurement.objects.filter(pk__in=latest_ids).order_by()}
```

The correlation target is the point worth defending. The subquery correlates to
**`Well`**, so it runs one index seek per *well*. The tempting one-liner —
`Measurement.objects.filter(...).filter(pk=Subquery(...))` — correlates to
`Measurement` and runs one per *reading*, which is indistinguishable on seed data
and degrades as history accumulates.

`EXPLAIN (ANALYZE)` against a 96-well plate holding 11,520 readings:

```
Index Scan using measurement_latest_idx on plates_measurement U0
  Index Cond: (well_id = V0.id)      -- V0 is plates_well
  Limit 1  (loops=192)
Execution Time: 0.777 ms
```

One query, and it confirms the `(well, -recorded_at)` index is doing the work
rather than sitting there decoratively.

On PostgreSQL the same result is one `DISTINCT ON` query. I did not use it,
because the portable form keeps the app runnable on SQLite without Docker, and
that is worth more than saving a subquery on six rows. It is a one-line swap
once the deployment target is pinned.

Wells with no readings are simply **absent** from the returned map. Callers
iterate the plate's wells and look up into it, so an empty well renders as "no
data" rather than disappearing from the grid.

---

## Where validation lives

Two layers actually enforce, and I would rather say that plainly than claim
three:

| Layer | What it catches | Response |
| --- | --- | --- |
| Database `CheckConstraint` | anything outside 0–100, from any writer | `IntegrityError` |
| Ninja / Pydantic request schema | malformed bodies, before the database is touched | `422` |
| Domain rule in the view | an observation time in the future | `400` |

Django field validators (`MinValueValidator` and friends) are **not** a layer
here. `Model.save()` does not call `full_clean()`, so they fire for ModelForms
and the admin and nowhere else. Claiming them would be worse than having two
layers, because it takes one shell command to disprove. There is a test that
writes `value=150` directly through the ORM and asserts `IntegrityError`,
precisely to show which layer is load-bearing.

The future-timestamp rule is a domain rule rather than a schema one because it
needs the server's clock. It allows five minutes of tolerance: a browser sends
its own time, and rejecting a couple of minutes of drift produces a bug that
only appears on machines whose clock runs fast.

---

## API design

```
GET    /api/plates                      list, for the plate picker
GET    /api/plates/{id}                 the grid: format + every well + latest reading
GET    /api/wells/{id}/measurements      full history, newest observation first
POST   /api/wells/{id}/measurements      record a reading
PATCH  /api/measurements/{id}            correct a reading
```

**Measurements are addressed through the well that owns them.** Putting the well
in the route rather than the body makes it structurally impossible to record a
reading against a well on another plate — a whole class of validation removed by
the URL shape rather than by a check.

**The plate payload carries every well**, including ones with no readings, with
`latest_measurement: null`:

```json
{
  "id": 1, "name": "PLT-001", "seeded_at": "2026-08-12T12:37:36Z",
  "format": { "name": "6-well", "rows": 2, "columns": 3 },
  "wells": [
    { "id": 1, "label": "A1", "row_index": 0, "column_index": 0,
      "latest_measurement": { "id": 42, "value": 88, "recorded_at": "2026-08-18T12:37:36Z" } },
    { "id": 3, "label": "A3", "row_index": 0, "column_index": 2,
      "latest_measurement": null }
  ]
}
```

The backend owns plate topology. The client never synthesises a grid from a
sparse list, which is what made the denser format a CSS change. Wells are sorted
server-side, so the client renders them in the order it receives.

**`was_corrected` is on the history endpoint only.** Computing it per well for
the grid would be one `revisions.exists()` per well — 96 extra queries on a
96-well plate. Where it is needed it is a single `EXISTS` annotation.

**`GET /api/plates` is deliberately thin** — id, name, seeded_at, format. No
`wells_with_data`, no mean confluency. Those aggregates are the *multiple-plate
overview* extension, and building them here would be that extension under
another name against a two-extension budget.

Rendering a plate costs **three queries whether it has 6 wells or 96**, and
that budget is asserted by a test.

Deliberately out of scope, rather than half-built: plate and well creation
(plates come from migrations, per the brief), measurement deletion, and
pagination on history.

---

## Frontend structure and data flow

```
App                         plate picker, layout, band legend
├── PlateGrid               CSS grid sized from format.rows / format.columns
│   └── WellCell            one <button> per well
└── WellDetailPanel         keyed by well id
    ├── MeasurementForm     record a reading
    └── HistoryRow          one reading, with inline correction
```

Supporting modules: `api/client.ts` (fetch plus error extraction),
`api/types.ts` (the contract), `hooks/usePlates.ts` (queries and mutations),
`hooks/useSelection.ts` (URL state), `lib/confluency.ts` (bands, pure),
`lib/time.ts` (relative/absolute formatting and local↔UTC conversion, pure).

**Server state lives entirely in TanStack Query. There is no client store.**
Query keys are `['plates']`, `['plate', plateId]` and
`['well', wellId, 'measurements']`. Recording or correcting a reading changes
two things the scientist is looking at — the well's history and the grid's
latest value — so `onSuccess` invalidates both keys. That is what refreshes the
grid without a page reload.

**Selection lives in the URL** (`?plate=1&well=3`), not in `useState`. A bench
reload keeps the view, and a link to a specific well can be pasted into a lab
notebook. It uses the well **id** rather than its label, because that is the key
the API accepts, so a pasted link fetches history immediately instead of waiting
for the plate to resolve. This is two query parameters and a `popstate`
listener; it did not justify a router.

**The detail panel is keyed by well id.** Without that key React reuses the
component across selections, and the entry form keeps whatever was typed for the
previous well while the heading names the new one — which files a reading
against the wrong well. There is a regression test for exactly that.

**Display bands are computed client-side.** They are presentation thresholds
rather than domain truth, so the API does not send them. If a LIMS and a mobile
client had to agree on the same boundaries, they would move server-side as
configuration — it is a judgement call, not an oversight.

The boundaries are exactly as specified, including the asymmetry at 90: `90` is
still *ready for passage* and `91` is over-confluent. Both sides of every
boundary are in the test table.

**Accessibility.** Wells are real `<button>`s, so focus and keyboard activation
come for free. Every well states its band **in words** as well as in colour and
border weight, so the grid is readable in greyscale; the accessible name reads
"Well A1, 88 percent, recorded 6 hours ago". Compact cells drop the band text
for want of room and carry it in the `title` instead. Every query has loading,
error and empty states.

---

## Tooling, and what I skipped

| Concern | Choice | Why |
| --- | --- | --- |
| Database | SQLite by default, PostgreSQL in compose | `DATABASE_URL` picks it; a clone runs with no database to set up |
| Python deps | pip, pinned `requirements*.txt` | No packaging metadata for something that is not a distributable |
| Build tooling | Vite 8 | Template default, minimal config |
| Server state | TanStack Query | Cache and invalidation is the entire client-side data problem here |
| Client state | none | Selection lives in the URL |
| Styling | plain CSS with custom properties | One screen; a component library would be more weight than it carries |
| Forms | none | A number, an optional time and an optional note |
| Backend tests | pytest + pytest-django | |
| Frontend tests | Vitest + Testing Library | |
| Lint / format | ruff, oxlint, Prettier | oxlint ships with the current Vite template, so there is no ESLint config to maintain |
| Types | `tsc -b --noEmit`, no `any` in app code | |

**Deliberately not used:** Redux or Zustand (no client state to hold),
react-hook-form and zod (one numeric field), a component library, Django REST
Framework (the brief specifies Ninja), a service or repository layer (model
managers and routers are enough at this size), Celery or Redis, and
authentication.

**`openapi-typescript`, dropped mid-build.** I intended to generate the client
types from Ninja's schema. Its current release pins TypeScript `^5` while the
Vite template ships TypeScript 6, so installing it would have left `npm ci`
unable to reproduce the dependency tree for anyone cloning the repo, and
downgrading TypeScript to suit a codegen tool is the wrong way round. Five
endpoints are mirrored by hand in `api/types.ts` instead, with the reasoning
recorded next to them. A larger API would justify revisiting it.

---

## Testing

**49 backend tests, 26 frontend**, both suites under two seconds.

The brief's two required guarantees have their own cases: a reading can be
recorded and read back, and a well with several readings keeps all of them while
reporting the correct latest one. Beyond those, the suites pin the behaviour
that regresses silently:

- a backdated reading is stored but does **not** become the latest
- a well with no readings still appears in the plate payload with a null latest
- correcting a reading records what it replaced
- resubmitting an unchanged value is **not** recorded as a correction, and does
  not erase an earlier one
- correcting an observation time reorders which reading is latest
- the plate endpoint costs the same number of queries at 6 and 96 wells
- the database rejects an out-of-range value written directly through the ORM
- `makemigrations --check` passes, so the models cannot drift from the schema
  the tests actually run against

The band table covers both sides of every boundary. The datetime tests run under
`TZ=America/New_York` rather than UTC, because in UTC the local-to-UTC conversion
is the identity function and a broken implementation passes — one test asserts
the environment really is offset, so the others cannot quietly become vacuous.

`DeprecationWarning` is promoted to an error. Dependencies are pinned, so a new
one means our own code started using something on its way out.

I checked the suites by breaking things on purpose and confirming the right test
failed — removing the `-id` tiebreak, ordering by `created_at`, excluding 90 from
the optimal band, sending local time as UTC, dropping the `key` that isolates the
entry form. Two blind spots turned up that way: nothing asserted the correction
flag when it should be *true*, and nothing noticed a model change without a
migration. Both are covered now.

The end-to-end flows — record updates the grid without a reload, correction
updates both history and grid, error states, and the responsive behaviour of the
dense grid — I verified with Playwright driving the real stack. Those scripts are
not in the repo; adding Playwright as a project dependency would be
disproportionate to two frontend tests, and the value was in the checking rather
than in keeping them.

---

## Extensions

Two, as allowed.

**96-well support.** The payoff for `PlateFormat` being a table: no schema
change, no branch in the API. `PLT-003` is seeded with a density gradient across
the columns, edge rows that lag because wells against the plate wall evaporate
faster, and an unseeded control column — so one plate shows every band at once.
Cells switch to a compact variant, and past a point the plate scrolls sideways
rather than compressing cells below legibility, which on a 390px screen was the
difference between 20px clipped cells and 48px readable ones.

![The 96-well plate](docs/shot-96well.png)

**Containerised local setup.** `docker compose up` from a clean clone gives a
migrated, seeded, working app. Built in the first phase rather than the last,
which is a trade-off I would make differently: it spent an extension budget
before the core existed.

*What would change for production:* gunicorn or uvicorn instead of `runserver`;
`DEBUG=False` with real `ALLOWED_HOSTS`; migrations as a separate deploy job
rather than on container start, since concurrent replicas would race; secrets
injected at runtime rather than baked into the image; the frontend built to
static assets behind nginx or a CDN rather than the Vite dev server; a non-root
user, pinned base image digests and a multi-stage build; managed PostgreSQL with
backups rather than a container volume; structured logging and healthchecks.

**Not attempted:** growth curves (a chart dependency for one sparkline),
batched entry (the brief calls single-well entry sufficient), and the
multiple-plate overview (the plate picker already covers choosing one, and
building its aggregates would have quietly made it a third extension).

---

## Assumptions, trade-offs and limitations

**The model assumes a well holds one continuous culture.** This is the gap I
would close first. In reality a scientist passages the cells and confluency
resets to ~5%; under this schema that reads as a wildly anomalous measurement
rather than the start of a new culture, and any growth curve drawn from it would
be wrong. The fix is a `Passage` or `WellCulture` entity between `Well` and
`Measurement`: measurements belong to a culture, "latest" is scoped to the
active one, and curves plot per culture. I left it out because nothing in the
brief requires it and it changes the shape of the central query, but it is a
real modelling limitation rather than a missing feature.

**No user attribution.** `recorded_by` is the obvious next field — a lab needs to
know who transcribed a value, and it is most of the point of an audit trail.
Deferred along with authentication.

**No authentication or authorisation.** Any client can write to any well.

**Corrections are last-write-wins.** Two scientists correcting the same reading
concurrently will clobber each other silently. I would add an `updated_at`
precondition (`If-Match`/ETag) or optimistic locking.

**A note cannot be edited after a reading is recorded.** `PATCH` carries
`reason`, which explains the correction, but not `note`.

**`PATCH` requires `value`.** It models one domain action — *correct this
reading* — rather than a generic partial update, so it is not a fully general
PATCH.

**No pagination on measurement history.** Fine at a week of daily readings, not
at continuous imaging.

**No plate lifecycle.** A plate cannot be marked discarded or contaminated.

**The default plate is whichever the API lists first**, which is the most
recently seeded. That is defensible but it means a first load shows `PLT-002`,
which is deliberately unremarkable; `PLT-001` is the plate that demonstrates
every band and is one click away.

**Recording a duplicate reading is allowed.** Two readings for the same well at
the same instant both persist, and the `-id` tiebreak keeps "latest"
deterministic. If a lab wanted one reading per well per day, that is a
uniqueness constraint on `(well, date)` or a rounding window.

**`recorded_at` is not validated against `seeded_at`.** A reading dated before
the plate was seeded is domain-nonsense, but `seeded_at` is itself hand-entered
and approximate, and rejecting on it would block legitimate corrections to a
wrong seed date.

---

## Time spent

Roughly six hours.

| | |
| --- | --- |
| Scaffolding and containerisation | 0:50 |
| Data model and seed migrations | 0:50 |
| Latest-measurement query | 0:15 |
| API | 0:40 |
| Backend tests | 0:35 |
| Frontend | 1:30 |
| Frontend tests | 0:15 |
| 96-well support | 0:25 |
| README | 0:40 |

The largest single overrun was the frontend, which is where most of the
user-facing decisions are. Building the container setup first rather than last
was the main scheduling mistake: it consumed extension budget before the core
existed, and left the schedule with no slack.

---

## How I used AI tools

I used an AI coding agent throughout, and reviewed every diff before it was
committed.

**Delegated.** Project scaffolding — Django settings, app wiring, the Vite
template, Dockerfiles, compose, lint and formatter configuration. The brief says
framework setup is not what is being evaluated and I treated it that way.
Also most of the CSS, and the mechanical parts of the test suites once the cases
were decided.

**Designed or rewritten myself.** The data model and the `recorded_at` /
`created_at` split; the latest-measurement query and specifically the choice to
correlate the subquery to `Well` rather than `Measurement`; the API contracts,
including keeping `was_corrected` off the grid payload and keeping the plate list
thin; the validation story and the decision not to claim field validators as a
layer; the seed data, chosen so first run exercises every state; and the set of
behaviours worth testing.

**How I verified it.** Static checks are the floor, not the evidence — the
interesting failures all passed lint and types. Concretely:

- **Mutation testing.** I broke each guarantee on purpose and confirmed the
  intended test failed. This is what found that nothing asserted the correction
  flag when true, and that a model change without a migration left the suite
  green.
- **`EXPLAIN (ANALYZE)`** on a 96-well plate with 11,520 readings, to confirm the
  index was used and the subquery ran per well rather than per reading.
- **Query counting** on the real endpoints at 6 and 96 wells, which caught an
  N+1 in the admin (13 queries for 12 rows) before it mattered.
- **A real browser** driving the real stack for the flows that only exist when
  the pieces are connected: recording updates the grid without a reload, error
  responses surface inline, and the dense grid on a phone. That last one found
  cells compressed to 20px with clipped text — invisible to every other check.
- **Reading the diffs.** The most consequential bug in the frontend — the entry
  form carrying one well's value to the next — was found by asking what happens
  when the well changes but the component does not, then confirming it in the
  browser before fixing it.

Twice I nearly accepted a plausible wrong explanation: a failing check that
looked like stale seed data was a race in my own test harness, and a "no coverage"
result was actually the test database being built from migrations rather than
models. Both were worth chasing rather than explaining away — the second one
exposed a genuine gap.

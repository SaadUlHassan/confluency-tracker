# Cell Culture Confluency Tracker

Records and visualises cell confluency measurements on microplates.

Django + Django Ninja for the API, React + TypeScript for the frontend, Postgres
in the container path.

> **Status:** scaffolding complete (Phase 0). The data model, API, and plate view
> are still to come; this README grows as they land.

## Running it

Requires Docker. From a clean clone:

```bash
docker compose up --build
```

That starts Postgres, waits for it to become healthy, applies migrations, and
serves both halves:

| | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| API | http://localhost:8000/api |
| Interactive API docs | http://localhost:8000/api/docs |
| Django admin | http://localhost:8000/admin |

Postgres is deliberately **not** published to a host port — the backend reaches
it by service name, so the stack cannot collide with a database you already run.
To inspect it: `docker compose exec db psql -U confluency -d confluency`.

### Without Docker

The backend defaults to SQLite when `DATABASE_URL` is unset, so it also runs
natively:

```bash
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python manage.py migrate && .venv/bin/python manage.py runserver
cd frontend && npm install && npm run dev
```

## Checks

```bash
docker compose exec backend pytest              # backend tests
docker compose exec backend ruff check .        # lint
docker compose exec backend ruff format --check .
docker compose exec frontend npm run lint       # oxlint
docker compose exec frontend npm run typecheck  # tsc --noEmit
docker compose exec frontend npm run format:check
```

## Configuration

All backend configuration comes from the environment; see
[.env.example](.env.example) for the full list. The compose file supplies
development values, which is why it contains credentials — they are local-only
and grant nothing outside the compose network.

## Tooling choices

| Concern | Choice | Why |
| --- | --- | --- |
| Database | SQLite by default, Postgres in compose | `DATABASE_URL` selects it; the app is engine-agnostic, so a clone runs with no database to set up |
| Python deps | pip + `requirements.txt` / `requirements-dev.txt` | Pinned, no packaging metadata for a project that is not a distributable |
| Build tooling | Vite | Template default, minimal config |
| Frontend lint | oxlint | Ships with the current Vite React-TS template; no ESLint config to maintain |
| Formatting | Prettier (TS), ruff format (Python) | One formatter each, both enforced by a `--check` command |
| CORS | none | The Vite dev server proxies `/api` to Django, so the browser sees one origin and no preflight happens |

Deliberately not used, with reasoning to follow in the final README: Redux or
Zustand, a form library, zod, a component library, DRF, and a service/repository
layer.

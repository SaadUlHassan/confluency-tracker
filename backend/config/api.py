"""The single NinjaAPI instance, mounted at /api by config.urls.

Routers for the domain live in the plates app and are registered here.
"""

from ninja import NinjaAPI

from plates.api import router as plates_router

api = NinjaAPI(
    title="Confluency Tracker API",
    version="1.0.0",
    description="Record and retrieve cell confluency measurements on microplates.",
)

api.add_router("", plates_router)


@api.get("/health", tags=["meta"])
def health(request) -> dict[str, str]:
    """Liveness probe. Also what the frontend hits to prove the dev proxy works."""
    return {"status": "ok"}

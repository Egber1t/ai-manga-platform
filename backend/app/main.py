from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import projects, episodes
from app.routers.auth import router as auth_router
from app.routers.admin import router as admin_router
from app.routers.assets import router as assets_router
from app.routers.segments import router as segments_router
from app.routers.tasks import router as tasks_router
from app.routers.gates import router as gates_router
from app.routers.delivery import router as delivery_router
from app.routers.characters import router as characters_router
from app.routers.scenes import router as scenes_router
from app.routers.character_states import router as character_states_router

app = FastAPI(title="AI Manga Platform", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(admin_router, prefix="/api/admin", tags=["admin"])
app.include_router(projects.router, prefix="/api/projects", tags=["projects"])
app.include_router(episodes.router, prefix="/api/episodes", tags=["episodes"])
app.include_router(assets_router, prefix="/api/assets", tags=["assets"])
app.include_router(segments_router, prefix="/api/segments", tags=["segments"])
app.include_router(tasks_router, prefix="/api/tasks", tags=["tasks"])
app.include_router(gates_router, prefix="/api/gates", tags=["gates"])
app.include_router(delivery_router, prefix="/api/delivery", tags=["delivery"])
app.include_router(characters_router, prefix="/api/characters", tags=["characters"])
app.include_router(scenes_router, prefix="/api/scenes", tags=["scenes"])
app.include_router(character_states_router, prefix="/api/character-states", tags=["character-states"])


@app.get("/api/health")
async def health():
    return {"status": "ok"}

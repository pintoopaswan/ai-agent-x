import os
import logging
from typing import Dict, Any, List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.config import (
    LLM_PROVIDER,
    OLLAMA_MODEL,
    OPENAI_MODEL,
    OLLAMA_BASE_URL,
    PORT,
    HOST,
    BASE_DIR
)
from backend.agent import execute_agent_loop
from backend.tools import TOOLS_METADATA

# Configure Logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("voice_agent.main")

app = FastAPI(title="Aura Voice AI Agent API")

# Setup CORS for development and cross-origin access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Request Models
class Message(BaseModel):
    role: str
    content: str

class QueryRequest(BaseModel):
    query: str
    history: Optional[List[Message]] = []

class UpdateConfig(BaseModel):
    provider: str
    model: str
    openai_key: Optional[str] = None
    ollama_url: Optional[str] = None

# --- API ENDPOINTS ---

@app.get("/api/config")
def get_current_config():
    """Returns current active settings."""
    return {
        "provider": os.getenv("LLM_PROVIDER", "ollama"),
        "ollama_model": os.getenv("OLLAMA_MODEL", "llama3"),
        "ollama_url": os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
        "openai_model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        "has_openai_key": bool(os.getenv("OPENAI_API_KEY"))
    }

@app.post("/api/config")
def update_config(cfg: UpdateConfig):
    """Dynamically updates environment configurations."""
    os.environ["LLM_PROVIDER"] = cfg.provider.lower()

    if cfg.provider.lower() == "openai":
        os.environ["OPENAI_MODEL"] = cfg.model
        if cfg.openai_key is not None:
            os.environ["OPENAI_API_KEY"] = cfg.openai_key
    else:
        os.environ["OLLAMA_MODEL"] = cfg.model
        if cfg.ollama_url is not None:
            os.environ["OLLAMA_BASE_URL"] = cfg.ollama_url

    # Reload config variables (or let agent fetch fresh from env)
    import importlib
    import backend.config
    importlib.reload(backend.config)
    importlib.reload(backend.agent)

    return {"status": "success", "message": "Configuration updated successfully."}

@app.get("/api/tools")
def list_available_tools():
    """Lists metadata about all available agent tools."""
    return {"tools": TOOLS_METADATA}

@app.post("/api/query")
def process_user_query(req: QueryRequest):
    """Processes user query voice/text prompt using the agent loop."""
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    # Map pydantic list of Messages to list of Dicts
    history_dicts = []
    if req.history:
        history_dicts = [{"role": msg.role, "content": msg.content} for msg in req.history]

    try:
        logger.info(f"Processing query: {req.query}")
        result, updated_history = execute_agent_loop(req.query, history_dicts)
        return {
            "thought": result.get("thought", ""),
            "tool_calls": result.get("tool_calls"),
            "response": result.get("response", ""),
            "history": updated_history
        }
    except Exception as e:
        logger.error(f"Error executing agent loop: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

# Mount static frontend assets
frontend_path = BASE_DIR / "frontend"
if frontend_path.exists():
    app.mount("/frontend", StaticFiles(directory=str(frontend_path)), name="frontend")

    @app.get("/")
    def serve_frontend():
        """Serves the main SPA index page."""
        return FileResponse(str(frontend_path / "index.html"))

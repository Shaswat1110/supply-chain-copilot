"""Web API and page."""

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from copilot.agent import LLM, LLMError, ask, chat_llm

PAGE = Path(__file__).parent / "static" / "index.html"


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=500)


def create_app(db_path: Path | None = None, llm: LLM = chat_llm) -> FastAPI:
    db_path = db_path or Path(os.environ.get("COPILOT_DB", "data/olist.duckdb"))
    app = FastAPI(title="Supply Chain Analytics Copilot")

    @app.get("/")
    def page():
        return FileResponse(PAGE)

    @app.post("/ask")
    def answer(body: Question):
        if not db_path.is_file():
            raise HTTPException(503, f"Database not built: {db_path}")
        try:
            return ask(body.question, db_path, llm)
        except LLMError as error:
            raise HTTPException(502, str(error)) from error

    return app


app = create_app()

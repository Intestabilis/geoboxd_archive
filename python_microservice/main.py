from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
from typing import Annotated
from fastapi import FastAPI, HTTPException
import numpy as np
import onnxruntime as ort
from pydantic import BaseModel, Field, model_validator
from sentence_transformers import SentenceTransformer
import uvicorn

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("ml_service")

BASE_DIR = Path(__file__).resolve().parent
ONNX_MODEL_PATH = Path(os.getenv("ONNX_MODEL_PATH", str(BASE_DIR / "user_tower.onnx")))
SBERT_MODEL_NAME = os.getenv("SBERT_MODEL_NAME", "paraphrase-multilingual-MiniLM-L12-v2")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.ort_session = None
    app.state.sbert_model = None

    try:
        app.state.ort_session = ort.InferenceSession(str(ONNX_MODEL_PATH))
        logger.info("ONNX-модель '%s' успішно завантажена", ONNX_MODEL_PATH.name)
    except Exception as exc:
        logger.error("Помилка завантаження ONNX-моделі: %s", exc)

    try:
        app.state.sbert_model = SentenceTransformer(SBERT_MODEL_NAME)
        logger.info("Модель Sentence-BERT '%s' успішно завантажена", SBERT_MODEL_NAME)
    except Exception as exc:
        logger.error("Помилка завантаження Sentence-BERT: %s", exc)

    yield


app = FastAPI(title="Geo Letterboxd ML Service", lifespan=lifespan)


class UserContextRequest(BaseModel):
    user_profile_vector: Annotated[list[float], Field(min_length=384, max_length=384)]
    is_traveling: float = Field(default=1.0, ge=0.0, le=1.0)


class BuildProfileRequest(BaseModel):
    texts: list[str] = Field(min_length=1)
    weights: list[float] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_equal_lengths(self) -> "BuildProfileRequest":
        if len(self.texts) != len(self.weights):
            raise ValueError("Списки texts та weights мають бути однакової довжини")
        return self


@app.get("/health")
def health_check() -> dict[str, str | bool]:
    return {
        "status": "ok",
        "onnx_loaded": app.state.ort_session is not None,
        "sbert_loaded": app.state.sbert_model is not None,
    }


@app.post("/api/build_nlp_profile")
def build_nlp_profile(req: BuildProfileRequest) -> dict[str, list[float]]:

    sbert_model: SentenceTransformer | None = app.state.sbert_model
    if sbert_model is None:
        raise HTTPException(status_code=503, detail="Модель Sentence-BERT не ініціалізована")

    embeddings = sbert_model.encode(
        req.texts,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )
    weights_np = np.asarray(req.weights, dtype=np.float32).reshape(-1, 1)
    weight_sum = float(np.sum(np.abs(weights_np))) or 1.0

    weighted_avg = np.sum(embeddings * weights_np, axis=0) / weight_sum
    norm = float(np.linalg.norm(weighted_avg))
    if norm > 1e-8:
        weighted_avg = weighted_avg / norm

    return {"nlp_profile": weighted_avg.astype(np.float32).tolist()}


@app.post("/api/get_user_vector")
def get_user_vector(req: UserContextRequest) -> dict[str, list[float]]:
   
    ort_session: ort.InferenceSession | None = app.state.ort_session
    if ort_session is None:
        raise HTTPException(status_code=503, detail="ONNX-сесія не ініціалізована")

    profile_np = np.asarray([req.user_profile_vector], dtype=np.float32)
    norm = float(np.linalg.norm(profile_np))
    if norm > 1e-8:
        profile_np = profile_np / norm

    context_np = np.asarray([[float(req.is_traveling)]], dtype=np.float32)
    ort_outs = ort_session.run(
        None,
        {"user_profile": profile_np, "context": context_np},
    )
    return {"user_vector": ort_outs[0][0].tolist()}


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)

# uvicorn main:app --host 0.0.0.0 --port 8000
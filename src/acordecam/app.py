"""Servidor local FastAPI: página, API de exportação e WebSocket de quadros."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Callable

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import __version__
from .demo import build_demo
from .music.library import DEFAULT_LIBRARY
from .music.namer import DEFAULT_TUNING_ID, TUNINGS, get_tuning
from .music.tabs import TabEvent, render_ascii
from .vision.calibration import MAX_FRET, Calibration, CalibrationError, FretboardMapper
from .vision.hand_tracker import HandTracker
from .vision.processor import VisionProcessor

logger = logging.getLogger("acordecam")

WEB_DIR = Path(__file__).resolve().parent / "web"
MAX_FRAME_BYTES = 4_000_000
MAX_DECODE_WIDTH = 1280


class CalibrationIn(BaseModel):
    nut_low: tuple[float, float]
    nut_high: tuple[float, float]
    twelfth_low: tuple[float, float]
    twelfth_high: tuple[float, float]


class OverlayRequest(BaseModel):
    calibration: CalibrationIn
    max_fret: int = Field(default=MAX_FRET, ge=1, le=15)


class ExportEventIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=16)
    frets: list[int | None]


class ExportRequest(BaseModel):
    events: list[ExportEventIn] = Field(default_factory=list, max_length=500)
    tuning: str = DEFAULT_TUNING_ID
    per_system: int = Field(default=4, ge=1, le=8)


def _decode_frame(data: bytes) -> Any:
    import cv2
    import numpy as np

    array = np.frombuffer(data, dtype=np.uint8)
    image = cv2.imdecode(array, cv2.IMREAD_COLOR)
    if image is None:
        return None
    height, width = image.shape[:2]
    if width > MAX_DECODE_WIDTH:
        scale = MAX_DECODE_WIDTH / float(width)
        image = cv2.resize(image, (MAX_DECODE_WIDTH, max(1, int(round(height * scale)))), interpolation=cv2.INTER_AREA)
    return image


def _error(code: str, message: str, **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"type": "error", "code": code, "message": message}
    payload.update(extra)
    return payload


def create_app(
    *,
    tracker_factory: Callable[[], Any] | None = None,
    model_path: str | Path | None = None,
) -> FastAPI:
    """Cria a aplicação. ``tracker_factory`` permite injetar um rastreador falso em testes."""

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        if application.state.tracker is None:
            factory = tracker_factory or (lambda: HandTracker(model_path))
            try:
                application.state.tracker = await run_in_threadpool(factory)
                application.state.model_error = None
            except Exception as exc:  # pragma: no cover - depende do ambiente
                logger.exception("Falha ao carregar o Hand Landmarker")
                application.state.tracker = None
                application.state.model_error = str(exc)
        try:
            yield
        finally:
            tracker = application.state.tracker
            close = getattr(tracker, "close", None)
            if callable(close):
                try:
                    await run_in_threadpool(close)
                except Exception:  # pragma: no cover
                    logger.exception("Falha ao fechar o rastreador")

    application = FastAPI(
        title="AcordeCam",
        version=__version__,
        description="Reconhecimento de acordes de violão/guitarra pela câmera, com tablatura.",
        lifespan=lifespan,
    )
    application.state.tracker = None
    application.state.model_error = None

    if WEB_DIR.is_dir():
        application.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")

    @application.get("/", include_in_schema=False)
    async def index() -> FileResponse:
        index_file = WEB_DIR / "index.html"
        if not index_file.is_file():
            raise HTTPException(status_code=500, detail="Interface web não encontrada.")
        return FileResponse(index_file, media_type="text/html; charset=utf-8", headers={"Cache-Control": "no-cache"})

    @application.get("/favicon.svg", include_in_schema=False)
    async def favicon() -> FileResponse:
        return FileResponse(WEB_DIR / "favicon.svg", media_type="image/svg+xml")

    @application.get("/api/health")
    async def health() -> dict[str, Any]:
        tracker = application.state.tracker
        return {
            "status": "ok" if tracker is not None else "degraded",
            "name": "AcordeCam",
            "version": __version__,
            "model_ready": tracker is not None,
            "model_error": application.state.model_error,
        }

    @application.get("/api/tunings")
    async def tunings() -> dict[str, Any]:
        return {"default": DEFAULT_TUNING_ID, "tunings": [tuning.to_dict() for tuning in TUNINGS.values()]}

    @application.get("/api/chords")
    async def chords() -> dict[str, Any]:
        return {
            "tunings": [tuning.to_dict() for tuning in TUNINGS.values()],
            "chords": [shape.to_dict() for shape in DEFAULT_LIBRARY],
        }

    @application.post("/api/calibration/overlay")
    async def calibration_overlay(payload: OverlayRequest) -> dict[str, Any]:
        try:
            calibration = Calibration(
                nut_low=payload.calibration.nut_low,
                nut_high=payload.calibration.nut_high,
                twelfth_low=payload.calibration.twelfth_low,
                twelfth_high=payload.calibration.twelfth_high,
            )
            mapper = FretboardMapper(calibration)
        except CalibrationError as exc:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_calibration", "message": str(exc)},
            ) from exc
        return {"calibration": calibration.to_dict(), "overlay": mapper.overlay(payload.max_fret)}

    @application.get("/api/demo")
    async def demo(tuning: str = DEFAULT_TUNING_ID) -> dict[str, Any]:
        try:
            return build_demo(tuning)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": "invalid_tuning", "message": str(exc)}) from exc

    @application.post("/api/export/ascii", response_class=PlainTextResponse)
    async def export_ascii(payload: ExportRequest) -> PlainTextResponse:
        try:
            get_tuning(payload.tuning)
            events = [TabEvent.from_mapping(event.model_dump()) for event in payload.events]
            text = render_ascii(events, tuning_id=payload.tuning, per_system=payload.per_system)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": "invalid_export", "message": str(exc)}) from exc
        return PlainTextResponse(text)

    @application.websocket("/ws/stream")
    async def stream(websocket: WebSocket) -> None:
        await websocket.accept()
        tracker = application.state.tracker
        processor = VisionProcessor(tracker) if tracker is not None else None
        await websocket.send_json(
            {
                "type": "hello",
                "name": "AcordeCam",
                "version": __version__,
                "model_ready": tracker is not None,
                "error": None if tracker is not None else application.state.model_error,
            }
        )
        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                raw_bytes = message.get("bytes")
                raw_text = message.get("text")
                if raw_bytes is not None:
                    if processor is None:
                        await websocket.send_json(
                            _error("model_unavailable", "O modelo de mãos não está disponível. Reinicie o servidor.")
                        )
                        continue
                    if len(raw_bytes) > MAX_FRAME_BYTES:
                        await websocket.send_json(_error("frame_too_large", "Quadro grande demais."))
                        continue
                    if processor.calibration is None:
                        await websocket.send_json(
                            _error("calibration_required", "Conclua a calibração antes de enviar quadros.")
                        )
                        continue
                    image = await run_in_threadpool(_decode_frame, raw_bytes)
                    if image is None:
                        await websocket.send_json(_error("invalid_frame", "Não foi possível ler o quadro da câmera."))
                        continue
                    result = await run_in_threadpool(processor.process_frame, image)
                    await websocket.send_json(result)
                elif raw_text is not None:
                    await _handle_ws_text(websocket, processor, raw_text)
        except WebSocketDisconnect:
            return
        except (asyncio.CancelledError, RuntimeError):
            return
        except Exception:  # pragma: no cover - proteção contra queda do servidor
            logger.exception("Erro inesperado no WebSocket")
            try:
                await websocket.send_json(_error("internal_error", "Erro interno ao processar a câmera."))
                await websocket.close(code=1011)
            except Exception:
                pass

    async def _handle_ws_text(websocket: WebSocket, processor: VisionProcessor | None, raw_text: str) -> None:
        import json

        try:
            message = json.loads(raw_text)
        except json.JSONDecodeError:
            await websocket.send_json(_error("invalid_json", "Mensagem inválida."))
            return
        if not isinstance(message, dict):
            await websocket.send_json(_error("invalid_message", "Mensagem inválida."))
            return
        kind = message.get("type")
        if kind == "ping":
            await websocket.send_json({"type": "pong"})
            return
        if kind == "configure":
            if processor is None:
                await websocket.send_json(
                    _error("model_unavailable", "O modelo de mãos não está disponível. Reinicie o servidor.")
                )
                return
            calibration = message.get("calibration")
            tuning = message.get("tuning", DEFAULT_TUNING_ID)
            try:
                overlay = processor.configure(calibration, tuning)
            except (CalibrationError, ValueError) as exc:
                await websocket.send_json(_error("invalid_configuration", str(exc), field="configuration"))
                return
            await websocket.send_json(
                {
                    "type": "configured",
                    "ok": True,
                    "tuning": processor.tuning_id,
                    "overlay": overlay,
                }
            )
            return
        await websocket.send_json(_error("unknown_message", f"Tipo de mensagem desconhecido: {kind!r}"))

    return application


app = create_app()


__all__ = ["app", "create_app"]

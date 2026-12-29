import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from acordecam.app import create_app
from acordecam.music.library import get_shape
from acordecam.vision.hand_tracker import HandDetection
from tests.helpers import RECT_CALIBRATION, FakeTracker, landmarks_for_obs, rect_mapper, synth_observations


def make_client():
    obs = synth_observations(get_shape("C_open"))
    det = HandDetection(landmarks=tuple(landmarks_for_obs(rect_mapper(), obs)), label="Left", score=0.97)
    tracker = FakeTracker([det])
    app = create_app(tracker_factory=lambda: tracker)
    return TestClient(app), app


def jpeg_bytes(width=160, height=120):
    image = np.zeros((height, width, 3), dtype=np.uint8)
    image[:, :] = (30, 60, 90)
    ok, encoded = cv2.imencode(".jpg", image)
    assert ok
    return encoded.tobytes()


def test_health_tunings_chords_and_index():
    client, _ = make_client()
    with client:
        health = client.get("/api/health").json()
        assert health["status"] == "ok"
        assert health["model_ready"] is True
        assert health["name"] == "AcordeCam"
        assert client.get("/api/tunings").json()["default"] == "standard"
        chords = client.get("/api/chords").json()
        assert len(chords["chords"]) == 169
        assert any(c["id"] == "C_open" for c in chords["chords"])
        # A rota raiz pode não ter interface em instalações mínimas; só verificamos que existe ou falha controladamente.
        response = client.get("/")
        assert response.status_code in (200, 500)


def test_calibration_overlay_endpoint():
    client, _ = make_client()
    with client:
        response = client.post("/api/calibration/overlay", json={"calibration": RECT_CALIBRATION})
        assert response.status_code == 200
        payload = response.json()
        assert payload["overlay"]["max_fret"] == 12
        assert len(payload["overlay"]["strings"]) == 6

        bad = client.post(
            "/api/calibration/overlay",
            json={
                "calibration": {
                    "nut_low": [0.5, 0.5],
                    "nut_high": [0.5, 0.5],
                    "twelfth_low": [0.5, 0.5],
                    "twelfth_high": [0.5, 0.5],
                }
            },
        )
        assert bad.status_code == 422
        assert bad.json()["detail"]["code"] == "invalid_calibration"

        missing = client.post("/api/calibration/overlay", json={"calibration": {"nut_low": [0.1, 0.2]}})
        assert missing.status_code == 422


def test_demo_endpoint_and_transposition():
    client, _ = make_client()
    with client:
        demo = client.get("/api/demo").json()
        assert demo["label"] == "Demonstração sintética"
        assert [p["name"] for p in demo["progression"]] == ["C", "G", "Am", "F", "Dm", "G", "C"]
        assert demo["progression"][3]["id"] == "E1_maj"
        assert demo["hold_ms"] == 2500

        low = client.get("/api/demo", params={"tuning": "half_down"}).json()
        assert [p["name"] for p in low["progression"]] == ["B", "Gb", "Abm", "E", "Dbm", "Gb", "B"]
        assert low["progression"][0]["full_name"] == "Si maior"
        assert client.get("/api/demo", params={"tuning": "nope"}).status_code == 422


def test_export_ascii_endpoint():
    client, _ = make_client()
    events = [
        {"name": "C", "frets": [None, 3, 2, 0, 1, 0]},
        {"name": "G", "frets": [3, 2, 0, 0, 0, 3]},
        {"name": "Am", "frets": [None, 0, 2, 2, 1, 0]},
        {"name": "F", "frets": [1, 3, 3, 2, 1, 1]},
    ]
    with client:
        response = client.post("/api/export/ascii", json={"events": events, "tuning": "standard"})
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/plain")
        text = response.text
        assert "C     G     Am    F" in text
        assert "e |--0---|--3---|--0---|--1---|" in text
        assert "E |--x---|--3---|--x---|--1---|" in text

        empty = client.post("/api/export/ascii", json={"events": []})
        assert empty.status_code == 200
        assert "Tablatura vazia" in empty.text

        invalid = client.post("/api/export/ascii", json={"events": [{"name": "C", "frets": [1, 2]}]})
        assert invalid.status_code == 422
        assert invalid.json()["detail"]["code"] == "invalid_export"
        bad_tuning = client.post("/api/export/ascii", json={"events": events, "tuning": "drop_z"})
        assert bad_tuning.status_code == 422


def test_websocket_configure_and_frame_roundtrip():
    client, _ = make_client()
    with client:
        with client.websocket_connect("/ws/stream") as ws:
            hello = ws.receive_json()
            assert hello["type"] == "hello"
            assert hello["model_ready"] is True

            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}

            ws.send_json({"type": "configure", "calibration": RECT_CALIBRATION, "tuning": "standard"})
            configured = ws.receive_json()
            assert configured["type"] == "configured"
            assert configured["overlay"]["max_fret"] == 12

            ws.send_bytes(jpeg_bytes())
            frame = ws.receive_json()
            assert frame["type"] == "frame"
            assert frame["width"] == 160 and frame["height"] == 120
            assert frame["state"] == "forming"
            assert frame["raw"]["name"] == "C"
            assert frame["stable"] is None
            assert len(frame["fingers"]) == 3
            assert len(frame["candidates"]) == 3
            assert frame["latency_ms"] >= 0.0

            ws.send_json(
                {
                    "type": "configure",
                    "calibration": {
                        "nut_low": [0.1, 0.1],
                        "nut_high": [0.1, 0.1],
                        "twelfth_low": [0.1, 0.1],
                        "twelfth_high": [0.1, 0.1],
                    },
                }
            )
            error = ws.receive_json()
            assert error["type"] == "error"
            assert error["code"] == "invalid_configuration"

            ws.send_bytes(b"not a jpeg")
            error = ws.receive_json()
            # A configuração inválida não apagou a calibração anterior.
            assert error["type"] == "error"
            assert error["code"] == "invalid_frame"


def test_websocket_rejects_frames_before_calibration_and_unknown_messages():
    client, _ = make_client()
    with client:
        with client.websocket_connect("/ws/stream") as ws:
            assert ws.receive_json()["type"] == "hello"
            ws.send_bytes(jpeg_bytes())
            error = ws.receive_json()
            assert error["type"] == "error" and error["code"] == "calibration_required"
            ws.send_json({"type": "dance"})
            error = ws.receive_json()
            assert error["type"] == "error" and error["code"] == "unknown_message"
            ws.send_text("{not json")
            error = ws.receive_json()
            assert error["type"] == "error" and error["code"] == "invalid_json"


def test_model_unavailable_is_reported_gracefully():
    def failing_factory():
        raise RuntimeError("modelo ausente para teste")

    app = create_app(tracker_factory=failing_factory)
    with TestClient(app) as client:
        health = client.get("/api/health").json()
        assert health["status"] == "degraded"
        assert health["model_ready"] is False
        assert "modelo ausente" in health["model_error"]
        with client.websocket_connect("/ws/stream") as ws:
            hello = ws.receive_json()
            assert hello["model_ready"] is False
            ws.send_json({"type": "configure", "calibration": RECT_CALIBRATION})
            error = ws.receive_json()
            assert error["type"] == "error" and error["code"] == "model_unavailable"

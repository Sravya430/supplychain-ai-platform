import asyncio
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from app.api.health import forecast_readiness
from app.main import app


def _asgi_request(method, path, headers=None):
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": headers or [],
        "client": ("127.0.0.1", 12345),
        "server": ("127.0.0.1", 8001),
    }
    messages = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        messages.append(message)

    asyncio.run(app(scope, receive, send))
    start = next(message for message in messages if message["type"] == "http.response.start")
    body = b"".join(message.get("body", b"") for message in messages if message["type"] == "http.response.body")
    return start["status"], {k.lower(): v for k, v in start["headers"]}, body


class BrowserSecurityBoundaryTests(unittest.TestCase):
    def test_frontend_origin_cannot_call_fastapi_cross_origin(self):
        _, headers, _ = _asgi_request(
            "OPTIONS",
            "/api/forecast/demand",
            headers=[
                (b"origin", b"http://localhost:5173"),
                (b"access-control-request-method", b"GET"),
            ],
        )
        self.assertNotIn(b"access-control-allow-origin", headers)

    def test_data_summary_does_not_leak_internal_exception_details(self):
        with patch("app.api.data.get_data_summary", side_effect=RuntimeError("secret-db-password-leak")):
            status, _, body = _asgi_request("GET", "/api/data/summary")
        self.assertEqual(status, 500)
        payload = json.loads(body.decode("utf-8"))
        self.assertNotIn("secret-db-password-leak", payload["detail"])
        self.assertEqual(
            payload["detail"],
            "Unable to generate data summary due to an internal service error.",
        )

    def test_readiness_reports_missing_artifact_checksum_as_null(self):
        with patch("app.api.health.MODEL_PATH", Path("nonexistent-artifact.joblib")):
            with patch("app.api.health.get_demand_history_origin_counts", return_value=[]):
                readiness = forecast_readiness()
        self.assertFalse(readiness["modelArtifactAvailable"])
        self.assertIsNone(readiness["modelArtifactSha256"])
        self.assertFalse(readiness["actualForecastOperational"])


if __name__ == "__main__":
    unittest.main()

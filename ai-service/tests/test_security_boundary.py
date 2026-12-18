import asyncio
import unittest

from app.main import app


class BrowserSecurityBoundaryTests(unittest.TestCase):
    def test_frontend_origin_cannot_call_fastapi_cross_origin(self):
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "OPTIONS",
            "scheme": "http",
            "path": "/api/forecast/demand",
            "raw_path": b"/api/forecast/demand",
            "query_string": b"",
            "root_path": "",
            "headers": [
                (b"origin", b"http://localhost:5173"),
                (b"access-control-request-method", b"GET"),
            ],
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 8001),
        }
        messages = []

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            messages.append(message)

        asyncio.run(app(scope, receive, send))
        response = next(message for message in messages if message["type"] == "http.response.start")
        headers = {key.lower(): value for key, value in response["headers"]}
        self.assertNotIn(b"access-control-allow-origin", headers)


if __name__ == "__main__":
    unittest.main()

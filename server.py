#!/usr/bin/env python3
import base64
import json
import mimetypes
import os
import pathlib
import subprocess
import tempfile
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


ROOT = pathlib.Path(__file__).resolve().parent
DEFAULT_MODEL = "gemini-3.1-flash-image"


class BarberVisionHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:4173")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        if self.path == "/api/convert-image":
            try:
                payload = self.read_json_body()
                self.send_json(convert_image(payload))
            except ClientError as error:
                self.send_json({"error": str(error)}, status=400)
            except Exception as error:
                self.send_json({"error": "Local image conversion failed", "detail": str(error)}, status=500)
            return

        if self.path != "/api/generate-hairstyle":
            self.send_json({"error": "Unknown endpoint"}, status=404)
            return

        try:
            payload = self.read_json_body()
            result = generate_hairstyle(payload)
            self.send_json(result)
        except ClientError as error:
            self.send_json({"error": str(error)}, status=400)
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")
            self.send_json(
                {
                    "error": "Gemini API request failed",
                    "status": error.code,
                    "detail": detail,
                },
                status=502,
            )
        except urllib.error.URLError as error:
            self.send_json({"error": "Cannot reach Gemini API", "detail": str(error)}, status=502)
        except Exception as error:
            self.send_json({"error": "Local generation server error", "detail": str(error)}, status=500)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            raise ClientError("Missing request body")
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            raise ClientError("Request body must be JSON")

    def send_json(self, payload, status=200):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class ClientError(Exception):
    pass


def convert_image(payload):
    image = payload.get("image") or {}
    image_data = image.get("data")
    mime_type = image.get("mimeType") or image.get("mime_type") or "application/octet-stream"
    filename = image.get("filename") or "upload.heic"
    if not image_data:
        raise ClientError("Missing image data")

    try:
        raw = base64.b64decode(image_data, validate=True)
    except Exception:
        raise ClientError("Image data is not valid base64")

    suffix = pathlib.Path(filename).suffix.lower()
    if suffix not in {".heic", ".heif"} and mime_type.lower() not in {"image/heic", "image/heif"}:
        raise ClientError("Only HEIC/HEIF conversion is supported")

    with tempfile.TemporaryDirectory() as directory:
        source_path = pathlib.Path(directory) / f"source{suffix or '.heic'}"
        output_path = pathlib.Path(directory) / "converted.jpg"
        source_path.write_bytes(raw)

        command = ["/usr/bin/sips", "-s", "format", "jpeg", str(source_path), "--out", str(output_path)]
        completed = subprocess.run(command, capture_output=True, text=True, timeout=60)
        if completed.returncode != 0 or not output_path.exists():
            detail = (completed.stderr or completed.stdout or "sips conversion failed").strip()
            raise ClientError(detail)

        converted = output_path.read_bytes()

    return {
        "image": {
            "data": base64.b64encode(converted).decode("ascii"),
            "mimeType": "image/jpeg",
            "filename": f"{pathlib.Path(filename).stem or 'upload'}.jpg",
        }
    }


def generate_hairstyle(payload):
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise ClientError("Missing GEMINI_API_KEY. Start with: GEMINI_API_KEY=你的key python3 server.py")

    image = payload.get("image") or {}
    image_data = image.get("data")
    mime_type = image.get("mimeType") or image.get("mime_type") or "image/png"
    if not image_data:
        raise ClientError("Missing uploaded image data")

    # Validate that the browser sent base64 image content before forwarding it.
    try:
        base64.b64decode(image_data, validate=True)
    except Exception:
        raise ClientError("Uploaded image data is not valid base64")

    prompt = payload.get("prompt") or build_prompt(payload)
    model = os.environ.get("GEMINI_MODEL", DEFAULT_MODEL)
    api_base = os.environ.get("GEMINI_API_BASE", "https://generativelanguage.googleapis.com/v1")
    url = f"{api_base}/models/{model}:generateContent"

    request_payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime_type, "data": image_data}},
                ]
            }
        ]
    }

    request = urllib.request.Request(
        url,
        data=json.dumps(request_payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=180) as response:
        response_payload = json.loads(response.read().decode("utf-8"))

    image_part = find_image_part(response_payload)
    if not image_part:
        text = collect_text_parts(response_payload)
        raise ClientError(f"Gemini did not return an image. Text response: {text or 'empty'}")

    return {
        "image": image_part,
        "text": collect_text_parts(response_payload),
        "model": model,
    }


def build_prompt(payload):
    params = payload.get("params") or {}
    style = payload.get("style") or "适合客户的自然男士发型"
    tags = payload.get("tags") or "自然、真实、适合日常打理"
    notes = params.get("notes") or "无额外要求"

    return "\n".join(
        [
            "Edit the uploaded customer portrait into a realistic barbershop hairstyle preview.",
            f"Target hairstyle: {style}.",
            f"Hairstyle traits: {tags}.",
            (
                "Customer hair parameters: "
                f"density={params.get('density', 'unknown')}; "
                f"texture={params.get('texture', 'unknown')}; "
                f"face shape={params.get('face', 'unknown')}; "
                f"daily styling time={params.get('care', 'unknown')}."
            ),
            f"Additional customer request: {notes}.",
            "Keep the same person, face, skin tone, expression, head pose, camera angle, lighting, and background.",
            "Only change the hair: length, shape, fringe, texture, volume, sideburns, fade, hairline edge, and styling direction.",
            "The result must look like a natural real photo taken in the same scene.",
            "Do not change facial features, do not add text, logos, watermarks, hats, glasses, or extra people.",
        ]
    )


def find_image_part(response_payload):
    for part in iter_parts(response_payload):
        inline_data = part.get("inlineData") or part.get("inline_data")
        if not inline_data:
            continue
        data = inline_data.get("data")
        mime_type = inline_data.get("mimeType") or inline_data.get("mime_type") or "image/png"
        if data:
            return {"data": data, "mimeType": mime_type}
    return None


def collect_text_parts(response_payload):
    texts = []
    for part in iter_parts(response_payload):
        text = part.get("text")
        if text:
            texts.append(text)
    return "\n".join(texts).strip()


def iter_parts(response_payload):
    for candidate in response_payload.get("candidates", []):
        content = candidate.get("content") or {}
        for part in content.get("parts", []):
            yield part
    for part in response_payload.get("parts", []):
        yield part


def main():
    port = int(os.environ.get("PORT", "4173"))
    mimetypes.add_type("text/javascript", ".js")
    server = ThreadingHTTPServer(("127.0.0.1", port), BarberVisionHandler)
    print(f"BarberVision local demo: http://127.0.0.1:{port}/")
    print("Press Ctrl+C to stop.")
    server.serve_forever()


if __name__ == "__main__":
    main()

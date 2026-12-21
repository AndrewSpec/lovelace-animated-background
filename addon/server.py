#!/usr/bin/env python3
"""Ingress installer for Animated Background Extended.

The add-on owns the Home Assistant configuration mount and the Supervisor API
token, so the user does not paste a command or a long-lived token anywhere.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import settings

APP = Path(os.environ.get("AB_APP_DIR", Path(__file__).resolve().parent))
ASSETS = APP / "assets"
CONFIG = Path(os.environ.get("AB_CONFIG_DIR", "/homeassistant"))
OPTIONS_FILE = Path(os.environ.get("AB_OPTIONS_FILE", "/data/options.json"))
API_BASE = os.environ.get("AB_API_BASE", "http://supervisor/core/api").rstrip("/")
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
WS_URL = os.environ.get("AB_WS_URL", "ws://supervisor/core/websocket")
BACKUP_DIR = Path(os.environ.get("AB_BACKUP_DIR", "/data/backups"))
PORT = int(os.environ.get("AB_PORT", "8099"))
HOST = os.environ.get("AB_HOST", "0.0.0.0")
AUTOMATION_ID = "animated_background_refresh_videos"
WEB = APP / "web"
MAX_SETTINGS_BODY = 2 * 1024 * 1024

DEFAULTS = {
    "auto_setup": True,
    "download_videos": True,
    "create_automation": True,
    "install_frontend": False,
}


def load_options() -> dict:
    options = dict(DEFAULTS)
    try:
        options.update(json.loads(OPTIONS_FILE.read_text()))
    except (OSError, ValueError):
        pass
    return options


OPTIONS = load_options()
LOCK = threading.Lock()
LOG: deque[str] = deque(maxlen=400)
STATE = {"phase": "starting", "message": "Waiting for the first run", "videos_running": False}


def log(message: str) -> None:
    line = time.strftime("%H:%M:%S ") + message.rstrip()
    with LOCK:
        LOG.append(line)
    print(line, flush=True)


def set_state(phase: str, message: str) -> None:
    with LOCK:
        STATE["phase"] = phase
        STATE["message"] = message


def run_stream(command: list[str], cwd: Path | None = None) -> int:
    log("$ " + " ".join(command))
    try:
        process = subprocess.Popen(
            command,
            cwd=str(cwd) if cwd else None,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
    except OSError as error:
        log(f"Cannot start: {error}")
        return 127
    assert process.stdout is not None
    for line in process.stdout:
        log(line.rstrip())
    return process.wait()


def api(method: str, path: str, payload: dict | None = None) -> tuple[int, str]:
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(
        API_BASE + path,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read().decode(errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(errors="replace")
    except OSError as error:
        return 0, str(error)


FLIXEL_BASE = "https://cdn.flixel.com/flixel"
VIDEO_ID = re.compile(r"[a-z0-9]{20}")


def sources_path() -> Path:
    source = CONFIG / "animated-background-haos" / "sources.json"
    if not source.exists():
        source = ASSETS / "haos" / "sources.json"
    return source


def video_ids() -> list[str]:
    text = sources_path().read_text()
    return sorted(set(re.findall(r'"([a-z0-9]{20})"', text)))


def _video_url(video_id: str) -> str:
    return f"{FLIXEL_BASE}/{video_id}.hd.mp4"


def video_defaults() -> dict:
    """Default video configuration, built from sources.json.

    The URLs point at the Flixel CDN. The frontend swaps them for local files
    when the downloader has stored the matching video.
    """
    data = json.loads(sources_path().read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("sources.json must be a mapping")
    default = data.get("default")
    if not isinstance(default, str) or not VIDEO_ID.fullmatch(default):
        raise ValueError("sources.json has no valid default video id")
    states = data.get("states")
    if not isinstance(states, dict):
        raise ValueError("sources.json has no states mapping")
    state_url: dict[str, list[str]] = {}
    for state, ids in states.items():
        if not isinstance(state, str) or not state or not isinstance(ids, list):
            continue
        urls = [_video_url(item) for item in ids if isinstance(item, str) and VIDEO_ID.fullmatch(item)]
        if urls:
            state_url[state] = urls
    return {"default_url": _video_url(default), "state_url": state_url}


def weather_states() -> list[str]:
    """Fixed list of Home Assistant weather states available to the editor."""
    data = json.loads((ASSETS / "weather-states.json").read_text(encoding="utf-8"))
    items = data.get("states") if isinstance(data, dict) else data
    if not isinstance(items, list):
        raise ValueError("weather-states.json must contain a list of states")
    result: list[str] = []
    for item in items:
        if not isinstance(item, str) or not item.strip():
            continue
        state = item.strip()
        if state not in result:
            result.append(state)
    for state in video_defaults().get("state_url", {}):
        if state not in result:
            result.append(state)
    if not result:
        raise ValueError("weather-states.json has no states")
    return result


def automation_payload() -> dict:
    return {
        "id": AUTOMATION_ID,
        "alias": "Animated Background - refresh videos",
        "description": "Weekly check of the local background videos. Failed downloads keep the previous file.",
        "triggers": [{"trigger": "time", "at": "04:15:00"}],
        "conditions": [{"condition": "time", "weekday": ["sun"]}],
        "actions": [
            {
                "repeat": {
                    "for_each": video_ids(),
                    "sequence": [
                        {
                            "action": "shell_command.animated_background_update_video",
                            "data": {"video_id": "{{ repeat.item }}"},
                            "response_variable": "result",
                        },
                        {
                            "if": [
                                {
                                    "condition": "template",
                                    "value_template": "{{ result.returncode != 0 }}",
                                }
                            ],
                            "then": [
                                {
                                    "action": "system_log.write",
                                    "data": {
                                        "level": "error",
                                        "logger": "animated_background.download",
                                        "message": "Failed to refresh {{ repeat.item }}: {{ result.stderr | default('no details') }}",
                                    },
                                }
                            ],
                        },
                    ],
                }
            }
        ],
        "mode": "single",
    }


def create_automation() -> None:
    status, body = api("POST", "/services/shell_command/reload", {})
    if status not in (200, 201):
        log(f"shell_command.reload returned {status}: {body[:200]}")
    status, body = api(
        "POST",
        f"/config/automation/config/{AUTOMATION_ID}",
        automation_payload(),
    )
    if status not in (200, 201):
        log(f"Automation API returned {status}: {body[:300]}")
        log("Import /config/animated-background-haos/automation.yaml manually instead.")
        return
    log("Automation saved")
    status, body = api("POST", "/services/automation/reload", {})
    if status not in (200, 201):
        log(f"automation.reload returned {status}: {body[:200]}")


def video_thread() -> None:
    with LOCK:
        if STATE["videos_running"]:
            return
        STATE["videos_running"] = True
    try:
        log("Downloading the local videos (first run can take a few minutes)")
        code = run_stream(["sh", str(CONFIG / "animated-background-haos" / "update_videos.sh"), "all"])
        log("Video download finished" if code == 0 else f"Video download exited with {code}")
    finally:
        with LOCK:
            STATE["videos_running"] = False


def start_videos() -> None:
    threading.Thread(target=video_thread, daemon=True).start()


def setup() -> None:
    set_state("setup", "Installing files and configuration")
    if not (CONFIG / "configuration.yaml").exists():
        set_state("error", f"{CONFIG}/configuration.yaml not found")
        log(f"{CONFIG}/configuration.yaml not found")
        return

    command = [
        "bash",
        str(ASSETS / "haos" / "install.sh"),
        "--config",
        str(CONFIG),
        "--no-rest",
        "--no-videos",
        "--skip-ha-check",
        "-y",
    ]
    if not OPTIONS["install_frontend"]:
        command.append("--no-js")

    if run_stream(command) != 0:
        set_state("error", "Installer failed; see the log below")
        return

    if OPTIONS["create_automation"]:
        create_automation()
    else:
        log("Skipping automation creation (create_automation is off)")

    set_state("done", "Setup finished")
    if OPTIONS["download_videos"]:
        start_videos()
    else:
        log("Skipping video download (download_videos is off)")


def setup_thread() -> None:
    try:
        setup()
    except Exception as error:  # keep the ingress UI useful even on a bug
        log(f"Setup crashed: {error}")
        set_state("error", str(error))


def status() -> dict:
    with LOCK:
        return {
            "phase": STATE["phase"],
            "message": STATE["message"],
            "videos_running": STATE["videos_running"],
            "log": list(LOG),
            "options": OPTIONS,
        }


def ha_client() -> settings.HaClient:
    return settings.HaClient(WS_URL, TOKEN)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        pass

    def send(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send(code, body, "application/json; charset=utf-8")

    def send_settings_error(self, error: settings.SettingsError) -> None:
        self.send_json(error.status, {"error": error.message, "code": error.code, **error.details})

    def send_ha_error(self, error: settings.HaError) -> None:
        code = error.code or "ha_error"
        if code in ("not_admin", "unauthorized"):
            self.send_json(403, {"error": "Administrator privileges are required for dashboard settings", "code": code})
        elif code == "auth_invalid":
            self.send_json(502, {"error": "Home Assistant rejected the add-on token", "code": code})
        elif code == "not_found":
            self.send_json(404, {"error": "Dashboard not found", "code": code})
        else:
            self.send_json(502, {"error": error.message, "code": code})

    def read_json(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise settings.SettingsError("Invalid Content-Length", "invalid_request", 400) from error
        if length <= 0:
            raise settings.SettingsError("Request body is required", "invalid_request", 400)
        if length > MAX_SETTINGS_BODY:
            # Drain a body that is only slightly over the limit so the client
            # receives the 413 cleanly instead of racing a reset on write.
            if length <= MAX_SETTINGS_BODY + 65536:
                remaining = length
                while remaining > 0:
                    chunk = self.rfile.read(min(65536, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
            else:
                self.close_connection = True
            raise settings.SettingsError("Request body is too large", "too_large", 413)
        try:
            payload = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeDecodeError) as error:
            raise settings.SettingsError("Request body must be valid JSON", "invalid_json", 400) from error
        if not isinstance(payload, dict):
            raise settings.SettingsError("Request body must be a JSON object", "invalid_request", 400)
        return payload

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        if path == "/api/status":
            self.send_json(200, status())
        elif path == "/api/log":
            with LOCK:
                body = "\n".join(LOG).encode()
            self.send(200, body, "text/plain; charset=utf-8")
        elif path == "/api/settings/defaults":
            try:
                self.send_json(200, video_defaults())
            except Exception as error:
                log(f"Video defaults failed: {error}")
                self.send_json(
                    500,
                    {
                        "error": "Could not read the default video configuration",
                        "code": "internal_error",
                    },
                )
        elif path == "/api/settings/weather":
            try:
                states = weather_states()
            except Exception as error:
                log(f"Weather states failed: {error}")
                self.send_json(
                    500,
                    {
                        "error": "Could not read the weather state list",
                        "code": "internal_error",
                    },
                )
                return
            entities: list[dict] = []
            entities_error = ""
            try:
                with ha_client() as client:
                    entities = settings.list_weather_entities(client)
            except settings.HaError as error:
                entities_error = error.message or "Could not list weather entities"
                log(f"Weather entities failed: {entities_error}")
            except Exception as error:
                entities_error = "Could not list weather entities"
                log(f"Weather entities failed: {error}")
            self.send_json(
                200,
                {
                    "states": states,
                    "entities": entities,
                    "entities_error": entities_error,
                },
            )
        elif path == "/api/settings/devices":
            try:
                with ha_client() as client:
                    payload = settings.list_profile_targets(client)
                self.send_json(200, payload)
            except settings.SettingsError as error:
                log(f"Profile devices failed: {error}")
                self.send_json(200, {"browsers": [], "groups": [], "error": error.message})
            except settings.HaError as error:
                log(f"Profile devices failed: {error.message}")
                self.send_json(200, {
                    "browsers": [],
                    "groups": [],
                    "error": error.message or "Could not list devices",
                })
            except Exception as error:
                log(f"Profile devices failed: {error}")
                self.send_json(200, {
                    "browsers": [],
                    "groups": [],
                    "error": "Could not list devices",
                })
        elif path == "/api/settings/dashboards":
            try:
                with ha_client() as client:
                    dashboards = settings.list_dashboards(client)
                self.send_json(200, {"dashboards": dashboards})
            except settings.SettingsError as error:
                self.send_settings_error(error)
            except settings.HaError as error:
                self.send_ha_error(error)
            except Exception as error:  # never leak tokens or tracebacks to the browser
                log(f"Dashboard list failed: {error}")
                self.send_json(500, {"error": "Could not list dashboards", "code": "internal_error"})
        elif path == "/api/settings/dashboard":
            query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
            url_path = query.get("url_path", [None])[0] or None
            try:
                with ha_client() as client:
                    payload = settings.get_dashboard(client, url_path)
                self.send_json(200, payload)
            except settings.SettingsError as error:
                self.send_settings_error(error)
            except settings.HaError as error:
                self.send_ha_error(error)
            except Exception as error:
                log(f"Dashboard load failed: {error}")
                self.send_json(500, {"error": "Could not load the dashboard", "code": "internal_error"})
        elif path in ("/", "/index.html"):
            self.send_static("index.html", "text/html; charset=utf-8")
        elif path == "/style.css":
            self.send_static("style.css", "text/css; charset=utf-8")
        elif path in ("/settings.js", "/app.js"):
            self.send_static("settings.js", "text/javascript; charset=utf-8")
        else:
            self.send(404, b"not found", "text/plain; charset=utf-8")

    def send_static(self, name: str, content_type: str) -> None:
        try:
            body = (WEB / name).read_bytes()
        except OSError:
            self.send(404, b"not found", "text/plain; charset=utf-8")
            return
        self.send(200, body, content_type)

    def do_POST(self) -> None:
        path = urllib.parse.urlsplit(self.path).path
        if path == "/api/setup":
            threading.Thread(target=setup_thread, daemon=True).start()
            self.send(202, b'{"started":true}', "application/json")
        elif path == "/api/videos":
            start_videos()
            self.send(202, b'{"started":true}', "application/json")
        elif path == "/api/settings/dashboard":
            try:
                payload = self.read_json()
                url_path = payload.get("url_path")
                if url_path is not None and not isinstance(url_path, str):
                    raise settings.SettingsError("url_path must be text or null")
                if url_path == "":
                    url_path = None
                if "config" not in payload:
                    raise settings.SettingsError("config is required")
                expected_hash = payload.get("expected_hash")
                if expected_hash is not None and not isinstance(expected_hash, str):
                    raise settings.SettingsError("expected_hash must be text")
                with ha_client() as client:
                    result = settings.save_dashboard(
                        client, url_path, payload["config"], expected_hash, BACKUP_DIR
                    )
                log(f"Dashboard settings saved: {url_path or 'Default dashboard'}")
                self.send_json(200, result)
            except settings.SettingsError as error:
                self.send_settings_error(error)
            except settings.HaError as error:
                self.send_ha_error(error)
            except Exception as error:
                log(f"Dashboard save failed: {error}")
                self.send_json(500, {"error": "Could not save the dashboard", "code": "internal_error"})
        else:
            self.send(404, b"not found", "text/plain; charset=utf-8")


def main() -> None:
    set_state("idle", "Ready")
    log(f"Configuration directory: {CONFIG}")
    log(f"API: {API_BASE}")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    if OPTIONS["auto_setup"] and not os.environ.get("AB_SKIP_AUTO"):
        threading.Thread(target=setup_thread, daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    main()

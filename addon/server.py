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
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP = Path(os.environ.get("AB_APP_DIR", Path(__file__).resolve().parent))
ASSETS = APP / "assets"
CONFIG = Path(os.environ.get("AB_CONFIG_DIR", "/homeassistant"))
OPTIONS_FILE = Path(os.environ.get("AB_OPTIONS_FILE", "/data/options.json"))
API_BASE = os.environ.get("AB_API_BASE", "http://supervisor/core/api").rstrip("/")
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
PORT = int(os.environ.get("AB_PORT", "8099"))
AUTOMATION_ID = "animated_background_refresh_videos"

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


def video_ids() -> list[str]:
    source = CONFIG / "animated-background-haos" / "sources.json"
    if not source.exists():
        source = ASSETS / "haos" / "sources.json"
    text = source.read_text()
    return sorted(set(re.findall(r'"([a-z0-9]{20})"', text)))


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


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Animated Background Extended</title>
<style>
:root{color-scheme:dark}body{margin:0;background:#111318;color:#e8eaf0;font:15px/1.5 system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 20px 64px}h1{font-size:26px;margin:0 0 6px}
p.lead{color:#aab1c2;margin:0 0 24px}.card{background:#1b1e26;border:1px solid #2b3040;border-radius:14px;padding:18px;margin:16px 0}
button{background:#2f6fed;color:#fff;border:0;border-radius:9px;padding:10px 16px;font-weight:600;margin:4px 8px 4px 0;cursor:pointer}
button.secondary{background:#2b3040}button:disabled{opacity:.45;cursor:wait}
pre{background:#0d0f14;border:1px solid #252a36;border-radius:10px;padding:14px;max-height:340px;overflow:auto;font-size:12px;white-space:pre-wrap}
.badge{display:inline-block;padding:3px 9px;border-radius:99px;background:#2b3040;font-size:12px}.ok{background:#14532d;color:#bbf7d0}.err{background:#7f1d1d;color:#fecaca}
small{color:#8b93a7}
</style></head><body><main>
<h1>Animated Background Extended</h1>
<p class="lead">Local videos, first-frame posters and the weekly refresh automation. No terminal, no long-lived token.</p>
<div class="card"><span id="badge" class="badge">starting</span> <span id="message">Loading…</span></div>
<div class="card">
<button id="setup">Run setup / repair</button>
<button id="videos" class="secondary">Download videos</button>
<small>Idempotent: existing files and YAML entries are kept; configuration.yaml is backed up before any edit.</small>
</div>
<div class="card"><strong>Log</strong><pre id="log">Loading…</pre></div>
<p><small>After setup: install the frontend from Marketplace/HACS (or enable <code>install_frontend</code>), then add the dashboard block from <code>/config/animated-background-haos/lovelace.yaml</code>.</small></p>
</main><script>
const $=id=>document.getElementById(id);
async function post(path){const r=await fetch(path,{method:'POST'});if(!r.ok)alert('HTTP '+r.status);}
$('setup').onclick=()=>post('/api/setup');$('videos').onclick=()=>post('/api/videos');
async function refresh(){
  try{
    const s=await (await fetch('/api/status')).json();
    $('badge').textContent=s.phase;$('badge').className='badge '+(s.phase==='done'?'ok':s.phase==='error'?'err':'');
    $('message').textContent=s.videos_running?'Downloading videos…':s.message;
    $('log').textContent=s.log.join('\\n')||'No output yet';
    $('setup').disabled=s.phase==='setup';$('videos').disabled=s.videos_running;
  }catch(e){}
}
refresh();setInterval(refresh,2000);
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        pass

    def send(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/api/status":
            self.send(200, json.dumps(status()).encode(), "application/json")
        elif self.path == "/api/log":
            with LOCK:
                body = "\n".join(LOG).encode()
            self.send(200, body, "text/plain; charset=utf-8")
        else:
            self.send(200, PAGE.encode(), "text/html; charset=utf-8")

    def do_POST(self) -> None:
        if self.path == "/api/setup":
            threading.Thread(target=setup_thread, daemon=True).start()
            self.send(202, b'{"started":true}', "application/json")
        elif self.path == "/api/videos":
            start_videos()
            self.send(202, b'{"started":true}', "application/json")
        else:
            self.send(404, b"not found", "text/plain")


def main() -> None:
    set_state("idle", "Ready")
    log(f"Configuration directory: {CONFIG}")
    log(f"API: {API_BASE}")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    if OPTIONS["auto_setup"] and not os.environ.get("AB_SKIP_AUTO"):
        threading.Thread(target=setup_thread, daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    main()

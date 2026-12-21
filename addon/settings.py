"""Read and edit top-level dashboard configuration through Home Assistant.

The add-on already owns a Supervisor token, so the settings UI talks to the
Home Assistant WebSocket API directly instead of asking the user to copy
tokens or edit YAML by hand.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path

MAX_BACKUPS_PER_DASHBOARD = 20


class HaError(Exception):
    """An error returned by Home Assistant or its WebSocket connection."""

    def __init__(self, message: str, code: str | None = None):
        super().__init__(message)
        self.message = message
        self.code = code


class SettingsError(Exception):
    """An error that the HTTP layer can return to the settings UI."""

    def __init__(
        self,
        message: str,
        code: str = "invalid_request",
        status: int = 400,
        details: dict | None = None,
    ):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status
        self.details = details or {}


def _connect(url: str):
    # Imported lazily so unit tests can exercise the settings logic without
    # the optional runtime dependency installed on a developer machine.
    from websockets.sync.client import connect

    return connect(url, open_timeout=20, close_timeout=3, max_size=None)


class HaClient:
    """Small synchronous Home Assistant WebSocket RPC client."""

    def __init__(self, url: str, token: str, timeout: float = 20, connect_fn=None):
        self.url = url
        self.token = token
        self.timeout = timeout
        self._connect = connect_fn or _connect
        self._ws = None
        self._next_id = 0

    def __enter__(self) -> "HaClient":
        self.open()
        return self

    def __exit__(self, *_args) -> None:
        self.close()

    def open(self) -> None:
        try:
            self._ws = self._connect(self.url)
        except Exception as error:
            raise HaError("Cannot connect to Home Assistant WebSocket API") from error
        try:
            first = self._recv()
            if first.get("type") == "auth_required":
                self._ws.send(
                    json.dumps({"type": "auth", "access_token": self.token})
                )
                first = self._recv()
            if first.get("type") != "auth_ok":
                if first.get("type") == "auth_invalid":
                    raise HaError("Home Assistant rejected the add-on token", "auth_invalid")
                raise HaError("Unexpected Home Assistant WebSocket handshake")
        except Exception:
            self.close()
            raise

    def close(self) -> None:
        ws, self._ws = self._ws, None
        if ws is not None:
            try:
                ws.close()
            except Exception:
                pass

    def _recv(self) -> dict:
        ws = self._ws
        if ws is None:
            raise HaError("Home Assistant WebSocket is not connected")
        try:
            raw = ws.recv(timeout=self.timeout)
            message = json.loads(raw)
        except Exception as error:
            raise HaError("Home Assistant WebSocket request failed") from error
        if not isinstance(message, dict):
            raise HaError("Unexpected Home Assistant WebSocket response")
        return message

    def call(self, message_type: str, **payload):
        if self._ws is None:
            self.open()
        self._next_id += 1
        message_id = self._next_id
        self._ws.send(json.dumps({"id": message_id, "type": message_type, **payload}))
        while True:
            message = self._recv()
            if message.get("id") != message_id:
                continue
            if message.get("type") != "result":
                continue
            if message.get("success"):
                return message.get("result")
            error = message.get("error") or {}
            code = error.get("code")
            text = error.get("message") or code or "Home Assistant request failed"
            raise HaError(str(text), code)


def _request(client, message_type: str, url_path: str | None = None, **payload):
    # Home Assistant rejects an explicit null url_path on save, so the default
    # dashboard is requested by omitting the field entirely.
    if url_path is not None:
        payload["url_path"] = url_path
    return client.call(message_type, **payload)


def _mode(item: dict) -> str:
    mode = item.get("mode")
    if mode:
        return str(mode)
    return "yaml" if item.get("filename") else "storage"


def list_dashboards(client) -> list[dict]:
    items = client.call("lovelace/dashboards/list")
    if not isinstance(items, list):
        raise SettingsError(
            "Home Assistant returned an invalid dashboard list", "ha_invalid_response", 502
        )

    entries: list[dict] = []
    has_default = False
    for item in items:
        if not isinstance(item, dict):
            continue
        url_path = item.get("url_path")
        if url_path in ("lovelace", None):
            # Home Assistant uses "lovelace" for the built-in dashboard, while
            # the WebSocket config API addresses it by omitting url_path.
            url_path = None
            has_default = True
        mode = _mode(item)
        title = item.get("title") or url_path or "Default dashboard"
        entries.append(
            {
                "url_path": url_path,
                "title": str(title),
                "mode": mode,
                "editable": mode == "storage",
            }
        )

    if not has_default:
        entries.insert(
            0,
            {
                "url_path": None,
                "title": "Default dashboard",
                "mode": "unknown",
                "editable": None,
            },
        )
    return entries


def list_weather_entities(client) -> list[dict]:
    """Return weather.* entities available in Home Assistant, sorted by name."""
    states = client.call("get_states")
    if not isinstance(states, list):
        raise SettingsError(
            "Home Assistant returned an invalid state list", "ha_invalid_response", 502
        )

    entities: dict[str, dict] = {}
    for item in states:
        if not isinstance(item, dict):
            continue
        entity_id = item.get("entity_id")
        if not isinstance(entity_id, str) or not entity_id.startswith("weather."):
            continue
        attributes = item.get("attributes")
        if not isinstance(attributes, dict):
            attributes = {}
        name = attributes.get("friendly_name")
        if not isinstance(name, str) or not name.strip():
            name = entity_id
        state = item.get("state")
        entities[entity_id] = {
            "entity_id": entity_id,
            "name": name.strip(),
            "state": state if isinstance(state, str) else "",
        }
    return sorted(
        entities.values(),
        key=lambda entity: (entity["name"].casefold(), entity["entity_id"]),
    )


ENTITY_ID_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")


def list_profile_targets(client) -> dict:
    """Return Browser Mod browser entities and HA groups usable as profile targets."""
    states = client.call("get_states")
    if not isinstance(states, list):
        raise SettingsError(
            "Home Assistant returned an invalid state list", "ha_invalid_response", 502
        )

    names: dict[str, str] = {}
    groups: list[dict] = []
    for item in states:
        if not isinstance(item, dict):
            continue
        entity_id = item.get("entity_id")
        if not isinstance(entity_id, str) or not ENTITY_ID_RE.match(entity_id):
            continue
        attributes = item.get("attributes")
        if not isinstance(attributes, dict):
            attributes = {}
        name = attributes.get("friendly_name")
        if not isinstance(name, str) or not name.strip():
            name = entity_id
        names[entity_id] = name.strip()
        if entity_id.startswith("group."):
            groups.append({"entity_id": entity_id, "name": name.strip()})

    registry_error = ""
    try:
        registry = client.call("config/entity_registry/list")
        if not isinstance(registry, list):
            raise SettingsError(
                "Home Assistant returned an invalid entity registry", "ha_invalid_response", 502
            )
    except HaError as error:
        registry = []
        registry_error = error.message or "Could not list Browser Mod browsers"

    device_names: dict[str, str] = {}
    try:
        devices = client.call("config/device_registry/list")
        if isinstance(devices, list):
            for device in devices:
                if not isinstance(device, dict) or not isinstance(device.get("id"), str):
                    continue
                name = device.get("name_by_user") or device.get("name")
                if isinstance(name, str) and name.strip():
                    device_names[device["id"]] = name.strip()
    except HaError:
        device_names = {}

    by_device: dict[str, list[dict]] = {}
    for entry in registry:
        if not isinstance(entry, dict) or entry.get("platform") != "browser_mod":
            continue
        if not isinstance(entry.get("entity_id"), str):
            continue
        device = entry.get("device_id") or entry["entity_id"]
        by_device.setdefault(str(device), []).append(entry)

    browsers: list[dict] = []
    for entries in by_device.values():
        activity = next(
            (
                entry for entry in entries
                if isinstance(entry.get("unique_id"), str)
                and entry["unique_id"].endswith("-activity")
            ),
            entries[0],
        )
        entity_id = activity.get("entity_id")
        if not isinstance(entity_id, str):
            continue
        device = activity.get("device_id")
        name = (
            (device_names.get(str(device)) if device else None)
            or names.get(entity_id)
            or activity.get("original_name")
            or activity.get("name")
        )
        if not isinstance(name, str) or not name.strip():
            name = entity_id
        browsers.append({"entity_id": entity_id, "name": name.strip()})

    key = lambda target: (target["name"].casefold(), target["entity_id"])
    return {
        "browsers": sorted(browsers, key=key),
        "groups": sorted(groups, key=key),
        "error": registry_error,
    }


def _read_dashboard(client, url_path: str | None):
    entries = list_dashboards(client)
    entry = next((item for item in entries if item["url_path"] == url_path), None)
    if entry is None:
        raise SettingsError("Dashboard not found", "not_found", 404)

    info = dict(entry)
    try:
        raw = _request(client, "lovelace/config", url_path, force=True)
    except HaError as error:
        if error.code == "config_not_found" and url_path is None:
            info.update({"mode": "auto-gen", "editable": False})
            reason = (
                "This dashboard is generated automatically by Home Assistant. "
                "Create a storage dashboard, or edit a YAML dashboard directly, to use the editor."
            )
            return info, None, {}, config_hash({}), reason
        if error.code == "config_not_found" and info["mode"] == "storage":
            # A freshly created storage dashboard has no persisted config yet.
            # Keep an empty view list so the first save produces a valid
            # Lovelace dashboard instead of a views-less config.
            raw = {"views": []}
            info.update({"editable": True})
            return info, raw, {}, config_hash(raw), None
        if error.code == "config_not_found" and info["mode"] == "yaml":
            info["editable"] = False
            reason = "This dashboard uses YAML mode. Edit its YAML file directly; the block below can be copied."
            return info, {}, {}, config_hash({}), reason
        if error.code == "not_found":
            raise SettingsError("Dashboard not found", "not_found", 404) from error
        raise

    if not isinstance(raw, dict):
        raise SettingsError(
            "Home Assistant returned an invalid dashboard configuration",
            "ha_invalid_response",
            502,
        )

    if info["mode"] == "unknown":
        # The synthetic default entry is a storage dashboard once it has
        # persisted configuration.
        info.update({"mode": "storage", "editable": True})
    if info["mode"] == "storage":
        info["editable"] = True
    elif info["mode"] == "yaml":
        info["editable"] = False
    else:
        info["editable"] = False

    root = raw.get("animated_background")
    if root is None:
        root = {}
    if not isinstance(root, dict):
        raise SettingsError(
            "The top-level animated_background value must be a mapping",
            "invalid_config",
            500,
        )

    reason = None
    if info["mode"] == "yaml":
        reason = "This dashboard uses YAML mode. Edit its YAML file directly; the block below can be copied."
    elif info["mode"] != "storage":
        reason = "This dashboard is read-only in the add-on editor."

    return info, raw, root, config_hash(raw), reason


def get_dashboard(client, url_path: str | None) -> dict:
    info, _raw, root, digest, reason = _read_dashboard(client, url_path)
    payload = {"dashboard": info, "config": root, "hash": digest, "editable": info["editable"]}
    if reason:
        payload["reason"] = reason
    return payload


def config_hash(config: dict) -> str:
    canonical = json.dumps(
        config, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def _number(value, name: str, minimum: float | None = None, maximum: float | None = None):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise SettingsError(f"{name} must be a number")
    if minimum is not None and value < minimum:
        raise SettingsError(f"{name} must be at least {minimum}")
    if maximum is not None and value > maximum:
        raise SettingsError(f"{name} must be at most {maximum}")


def _boolean(value, name: str):
    if not isinstance(value, bool):
        raise SettingsError(f"{name} must be true or false")


def _string(value, name: str):
    if not isinstance(value, str):
        raise SettingsError(f"{name} must be text")


def _string_list(value, name: str):
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise SettingsError(f"{name} must be a list of text values")


DEVICE_PROFILE_FORBIDDEN = {
    "default_url",
    "state_url",
    "views",
    "groups",
    "device_profiles",
    "included_users",
    "excluded_users",
    "included_devices",
    "excluded_devices",
}


def _validate_settings_fields(value) -> dict:
    """Validate settings written by the editor while preserving unknown keys."""

    if not isinstance(value, dict):
        raise SettingsError("config must be a mapping")
    config = json.loads(json.dumps(value))

    for key in (
        "enabled",
        "transparent_panel",
        "animations",
        "parallax",
        "refresh_on_update",
    ):
        if key in config:
            _boolean(config[key], key)

    for key in ("entity", "default_url", "background"):
        if key in config:
            _string(config[key], key)

    if "renderer" in config:
        _string(config["renderer"], "renderer")
        if config["renderer"] not in ("video", "cielo"):
            raise SettingsError("renderer must be video or cielo")

    if "quality" in config:
        _string(config["quality"], "quality")
        if config["quality"] not in ("auto", "lite", "low", "medium", "high", "cinema"):
            raise SettingsError("quality must be auto, lite, low, medium, high or cinema")

    if "scenery" in config:
        _string(config["scenery"], "scenery")
        if config["scenery"] not in (
            "mountains",
            "hills",
            "none",
            "lake",
            "coast",
            "dunes",
            "forest",
            "city",
            "arctic",
            "canyon",
            "savanna",
        ):
            raise SettingsError(
                "scenery must be mountains, hills, none, lake, coast, dunes, forest, city, arctic, canyon or savanna"
            )

    for key in ("rain_intensity", "snow_intensity", "hail_intensity"):
        if key in config:
            _string(config[key], key)
            if config[key] not in ("auto", "off", "light", "medium", "heavy"):
                raise SettingsError(f"{key} must be auto, off, light, medium or heavy")

    for key in ("aurora", "puddles", "mist"):
        if key in config:
            _string(config[key], key)
            if config[key] not in ("auto", "off", "light", "medium", "heavy"):
                raise SettingsError(f"{key} must be auto, off, light, medium or heavy")

    for key in (
        "meteors",
        "rainbow",
        "halo",
        "birds",
        "window_drops",
        "wind_effects",
        "snow_cover",
        "heat_shimmer",
    ):
        if key in config:
            _string(config[key], key)
            if config[key] not in ("auto", "off"):
                raise SettingsError(f"{key} must be auto or off")

    if "season" in config:
        _string(config["season"], "season")
        if config["season"] not in ("auto", "off", "spring", "summer", "autumn", "winter"):
            raise SettingsError("season must be auto, off, spring, summer, autumn or winter")

    if "max_fps" in config:
        if isinstance(config["max_fps"], bool) or not isinstance(config["max_fps"], int):
            raise SettingsError("max_fps must be a whole number")
        if config["max_fps"] < 1 or config["max_fps"] > 60:
            raise SettingsError("max_fps must be between 1 and 60")

    if "opacity" in config:
        _number(config["opacity"], "opacity", 0, 100)
    if "refresh_interval" in config:
        _number(config["refresh_interval"], "refresh_interval", 0)

    if "state_url" in config:
        state_url = config["state_url"]
        if not isinstance(state_url, dict):
            raise SettingsError("state_url must be a mapping")
        for state, urls in state_url.items():
            if not isinstance(state, str) or not state:
                raise SettingsError("state_url keys must be non-empty text")
            if isinstance(urls, list):
                _string_list(urls, f"state_url.{state}")
            elif not isinstance(urls, str):
                raise SettingsError(f"state_url.{state} must be text or a list of text values")

    if "video_cache" in config:
        cache = config["video_cache"]
        if not isinstance(cache, dict):
            raise SettingsError("video_cache must be a mapping")
        if "enabled" in cache:
            _boolean(cache["enabled"], "video_cache.enabled")
        if "refresh_hours" in cache:
            _number(cache["refresh_hours"], "video_cache.refresh_hours", 0)
            if cache["refresh_hours"] <= 0:
                raise SettingsError("video_cache.refresh_hours must be greater than 0")
        if "max_entries" in cache:
            if isinstance(cache["max_entries"], bool) or not isinstance(cache["max_entries"], int):
                raise SettingsError("video_cache.max_entries must be a whole number")
            if cache["max_entries"] <= 0:
                raise SettingsError("video_cache.max_entries must be greater than 0")

    for key in ("included_users", "excluded_users", "included_devices", "excluded_devices"):
        if key in config:
            _string_list(config[key], key)

    return config


def validate_config(value) -> dict:
    """Validate the dashboard config, including per-device named profiles."""

    config = _validate_settings_fields(value)
    if "device_profiles" not in config:
        return config
    profiles = config["device_profiles"]
    if not isinstance(profiles, list):
        raise SettingsError("device_profiles must be a list")
    names = set()
    cleaned = []
    for index, profile in enumerate(profiles):
        label = f"device_profiles[{index}]"
        if not isinstance(profile, dict):
            raise SettingsError(f"{label} must be a mapping")
        extra = sorted(set(profile) - {"name", "match", "device", "settings"})
        if extra:
            raise SettingsError(f"{label} has unsupported keys: {', '.join(extra)}")
        name = profile.get("name")
        if not isinstance(name, str) or not name.strip():
            raise SettingsError(f"{label}.name must be non-empty text")
        name = name.strip()
        key = name.casefold()
        if key in names:
            raise SettingsError(f"device_profiles names must be unique: {name}")
        names.add(key)
        match = profile.get("match", "")
        if not isinstance(match, str):
            raise SettingsError(f"{label}.match must be text")
        match = match.strip()
        device = profile.get("device", "")
        if not isinstance(device, str):
            raise SettingsError(f"{label}.device must be text")
        device = device.strip().lower()
        if device and not ENTITY_ID_RE.match(device):
            raise SettingsError(f"{label}.device must be a Home Assistant entity ID")
        if not match and not device:
            raise SettingsError(f"{label} needs a match or a device entity")
        settings_value = profile.get("settings")
        if not isinstance(settings_value, dict):
            raise SettingsError(f"{label}.settings must be a mapping")
        forbidden = sorted(set(settings_value) & DEVICE_PROFILE_FORBIDDEN)
        if forbidden:
            raise SettingsError(
                f"{label}.settings cannot override shared or structural keys: {', '.join(forbidden)}"
            )
        cleaned_profile = {
            "name": name,
            "settings": _validate_settings_fields(settings_value),
        }
        if match:
            cleaned_profile["match"] = match
        if device:
            cleaned_profile["device"] = device
        cleaned.append(cleaned_profile)
    config["device_profiles"] = cleaned
    return config


def _slug(url_path: str | None) -> str:
    slug = re.sub(r"[^A-Za-z0-9_.-]+", "-", url_path or "default").strip(".-")[:60]
    return slug or "dashboard"


def backup_config(directory: Path, url_path: str | None, config: dict) -> Path:
    directory = Path(directory)
    slug = _slug(url_path)
    try:
        directory.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
        path = directory / f"{slug}-{stamp}.json"
        path.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
        backups = sorted(directory.glob(f"{slug}-*.json"), reverse=True)
        for old in backups[MAX_BACKUPS_PER_DASHBOARD:]:
            old.unlink(missing_ok=True)
    except OSError as error:
        raise SettingsError("Could not back up the dashboard configuration", "backup_failed", 500) from error
    return path


def save_dashboard(
    client,
    url_path: str | None,
    config,
    expected_hash: str | None,
    backup_dir: Path,
) -> dict:
    validated = validate_config(config)
    info, raw, _root, current_hash, reason = _read_dashboard(client, url_path)

    if not info["editable"] or raw is None:
        raise SettingsError(reason or "This dashboard is read-only in the add-on editor.", "read_only", 409)

    if expected_hash and expected_hash != current_hash:
        raise SettingsError(
            "The dashboard changed since it was loaded. Reload the page and try again.",
            "conflict",
            409,
            {"current_hash": current_hash},
        )

    backup = backup_config(backup_dir, url_path, raw)
    updated = json.loads(json.dumps(raw))
    updated["animated_background"] = validated
    try:
        _request(client, "lovelace/config/save", url_path, config=updated)
    except HaError as error:
        if error.code in ("not_admin", "unauthorized"):
            raise
        if error.code == "not_found":
            raise SettingsError("Dashboard not found", "not_found", 404) from error
        text = error.message.lower()
        if "not supported" in text or error.code in ("not_supported", "read_only"):
            raise SettingsError("This dashboard is read-only in Home Assistant.", "read_only", 409) from error
        raise

    return {
        "saved": True,
        "hash": config_hash(updated),
        "config": validated,
        "backup": backup.name,
    }

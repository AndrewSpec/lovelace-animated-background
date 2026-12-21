import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import settings  # noqa: E402


class FakeClient:
    def __init__(self, dashboards, configs=None, save_error=None):
        self.dashboards = dashboards
        self.configs = copy.deepcopy(configs or {})
        self.save_error = save_error
        self.calls = []
        self.saves = []

    def call(self, message_type, **payload):
        self.calls.append((message_type, payload))
        if message_type == "lovelace/dashboards/list":
            return copy.deepcopy(self.dashboards)
        url_path = payload.get("url_path")
        if message_type == "lovelace/config":
            if url_path not in self.configs or self.configs[url_path] is None:
                raise settings.HaError("Config not found", "config_not_found")
            return copy.deepcopy(self.configs[url_path])
        if message_type == "lovelace/config/save":
            if self.save_error:
                raise self.save_error
            self.saves.append((url_path, copy.deepcopy(payload["config"])))
            self.configs[url_path] = copy.deepcopy(payload["config"])
            return None
        raise AssertionError(f"unexpected call {message_type}")


class SettingsTests(unittest.TestCase):
    def test_list_adds_default_entry_and_marks_modes(self):
        client = FakeClient([
            {"url_path": "dashboard-a", "title": "Main", "mode": "storage"},
            {"url_path": "dashboard-b", "title": "YAML", "mode": "yaml"},
        ])
        entries = settings.list_dashboards(client)
        self.assertEqual(entries[0]["url_path"], None)
        self.assertEqual(entries[0]["title"], "Default dashboard")
        self.assertEqual(entries[1]["editable"], True)
        self.assertEqual(entries[2]["editable"], False)

    def test_list_weather_entities_filters_and_sorts(self):
        class Client:
            def call(self, message_type, **payload):
                self.assert_type = message_type
                return [
                    {"entity_id": "weather.office", "state": "cloudy", "attributes": {"friendly_name": "Office"}},
                    {"entity_id": "sensor.temp", "state": "20", "attributes": {"friendly_name": "Temp"}},
                    {"entity_id": "weather.home", "state": "sunny", "attributes": {"friendly_name": "Home"}},
                    {"entity_id": "weather.unnamed", "state": "rainy"},
                ]

        client = Client()
        entities = settings.list_weather_entities(client)
        self.assertEqual(client.assert_type, "get_states")
        self.assertEqual([item["entity_id"] for item in entities], ["weather.home", "weather.office", "weather.unnamed"])
        self.assertEqual(entities[0]["name"], "Home")
        self.assertEqual(entities[0]["state"], "sunny")
        self.assertEqual(entities[2]["name"], "weather.unnamed")

    def test_list_weather_entities_rejects_invalid_response(self):
        class Client:
            def call(self, message_type, **payload):
                return {"not": "a list"}

        with self.assertRaises(settings.SettingsError) as ctx:
            settings.list_weather_entities(Client())
        self.assertEqual(ctx.exception.code, "ha_invalid_response")

    def test_list_does_not_duplicate_lovelace_default(self):
        client = FakeClient([
            {"url_path": "lovelace", "title": "Home", "mode": "storage"},
        ])
        entries = settings.list_dashboards(client)
        self.assertEqual(len(entries), 1)
        self.assertIsNone(entries[0]["url_path"])
        self.assertEqual(entries[0]["title"], "Home")
        self.assertEqual(entries[0]["editable"], True)

    def test_get_storage_returns_editable_config_and_hash(self):
        raw = {"views": [{"title": "Home"}], "animated_background": {"entity": "weather.home"}}
        client = FakeClient(
            [{"url_path": "home", "title": "Home", "mode": "storage"}],
            {"home": raw},
        )
        payload = settings.get_dashboard(client, "home")
        self.assertTrue(payload["editable"])
        self.assertEqual(payload["config"], {"entity": "weather.home"})
        self.assertEqual(payload["hash"], settings.config_hash(raw))
        self.assertNotIn("reason", payload)

    def test_get_yaml_returns_values_read_only(self):
        raw = {"animated_background": {"entity": "weather.home"}}
        client = FakeClient(
            [{"url_path": "yaml", "title": "YAML", "mode": "yaml"}],
            {"yaml": raw},
        )
        payload = settings.get_dashboard(client, "yaml")
        self.assertFalse(payload["editable"])
        self.assertEqual(payload["config"], {"entity": "weather.home"})
        self.assertIn("YAML", payload["reason"])

    def test_get_auto_generated_default_is_read_only(self):
        client = FakeClient([], {})
        payload = settings.get_dashboard(client, None)
        self.assertFalse(payload["editable"])
        self.assertEqual(payload["dashboard"]["mode"], "auto-gen")
        self.assertEqual(payload["config"], {})
        self.assertIn("automatically", payload["reason"])

    def test_get_empty_storage_dashboard_is_editable(self):
        client = FakeClient(
            [{"url_path": "new", "title": "New", "mode": "storage"}],
            {"new": None},
        )
        payload = settings.get_dashboard(client, "new")
        self.assertTrue(payload["editable"])
        self.assertEqual(payload["config"], {})
        self.assertEqual(payload["hash"], settings.config_hash({"views": []}))

    def test_save_empty_storage_dashboard_includes_views(self):
        client = FakeClient(
            [{"url_path": "new", "title": "New", "mode": "storage"}],
            {"new": None},
        )
        payload = settings.get_dashboard(client, "new")
        with tempfile.TemporaryDirectory() as tmp:
            saved = settings.save_dashboard(
                client,
                "new",
                {"renderer": "cielo", "animations": True},
                payload["hash"],
                Path(tmp),
            )
        self.assertTrue(saved["saved"])
        _, written = client.saves[0]
        self.assertEqual(written["views"], [])
        self.assertEqual(written["animated_background"], {"renderer": "cielo", "animations": True})

    def test_default_request_omits_url_path(self):
        client = FakeClient([], {})
        settings.get_dashboard(client, None)
        self.assertEqual([call[0] for call in client.calls], [
            "lovelace/dashboards/list",
            "lovelace/config",
        ])
        self.assertNotIn("url_path", client.calls[-1][1])

    def test_save_preserves_unrelated_keys_and_creates_backup(self):
        raw = {
            "title": "Home",
            "views": [{"title": "Home"}],
            "animated_background": {"entity": "weather.old", "custom_key": {"keep": True}},
        }
        client = FakeClient(
            [{"url_path": "home", "title": "Home", "mode": "storage"}],
            {"home": raw},
        )
        with tempfile.TemporaryDirectory() as tmp:
            result = settings.save_dashboard(
                client,
                "home",
                {"renderer": "cielo", "entity": "weather.home", "quality": "high", "animations": True},
                settings.config_hash(raw),
                Path(tmp),
            )
            self.assertTrue(result["saved"])
            self.assertTrue(result["backup"].endswith(".json"))
            self.assertEqual(len(list(Path(tmp).glob("*.json"))), 1)

        saved_path, saved = client.saves[0]
        self.assertEqual(saved_path, "home")
        self.assertEqual(saved["title"], "Home")
        self.assertEqual(saved["views"], [{"title": "Home"}])
        self.assertEqual(saved["animated_background"], {
            "renderer": "cielo",
            "entity": "weather.home",
            "quality": "high",
            "animations": True,
        })
        self.assertEqual(result["hash"], settings.config_hash(saved))

    def test_default_save_omits_url_path(self):
        raw = {"title": "Default", "animated_background": {}}
        client = FakeClient([], {None: raw})
        with tempfile.TemporaryDirectory() as tmp:
            settings.save_dashboard(client, None, {"renderer": "video"}, settings.config_hash(raw), Path(tmp))
        save_call = [call for call in client.calls if call[0] == "lovelace/config/save"][0]
        self.assertNotIn("url_path", save_call[1])

    def test_save_conflict_does_not_write_or_backup(self):
        raw = {"animated_background": {"entity": "weather.home"}}
        client = FakeClient(
            [{"url_path": "home", "title": "Home", "mode": "storage"}],
            {"home": raw},
        )
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(settings.SettingsError) as raised:
                settings.save_dashboard(client, "home", {}, "stale-hash", Path(tmp))
            self.assertEqual(raised.exception.status, 409)
            self.assertEqual(raised.exception.code, "conflict")
            self.assertEqual(client.saves, [])
            self.assertEqual(list(Path(tmp).glob("*.json")), [])

    def test_save_read_only_does_not_write(self):
        client = FakeClient(
            [{"url_path": "yaml", "title": "YAML", "mode": "yaml"}],
            {"yaml": {"animated_background": {}}},
        )
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(settings.SettingsError) as raised:
                settings.save_dashboard(client, "yaml", {}, None, Path(tmp))
            self.assertEqual(raised.exception.code, "read_only")
            self.assertEqual(client.saves, [])

    def test_validate_config_rejects_bad_values_and_keeps_unknown_keys(self):
        with self.assertRaises(settings.SettingsError):
            settings.validate_config(["not", "a", "mapping"])
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"renderer": "unknown"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"quality": "ultra"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"rain_intensity": "storm"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"scenery": "desert"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"aurora": "storm"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"season": "monsoon"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"meteors": "heavy"})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"window_drops": True})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"snow_intensity": 3})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"max_fps": True})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"max_fps": 1.5})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"max_fps": 0})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"max_fps": 61})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"opacity": 101})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"video_cache": {"max_entries": 1.5}})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"state_url": {"sunny": 123}})
        with self.assertRaises(settings.SettingsError):
            settings.validate_config({"included_users": ["ok", 4]})

        config = settings.validate_config({
            "renderer": "video",
            "entity": "weather.home",
            "state_url": {"sunny": ["/a.mp4", "/b.mp4"], "rainy": "/c.mp4"},
            "video_cache": {"enabled": True, "refresh_hours": 12, "max_entries": 8, "future": "keep"},
            "views": [{"path": "x"}],
            "unknown": {"keep": True},
        })
        self.assertEqual(config["video_cache"]["future"], "keep")
        self.assertEqual(config["unknown"], {"keep": True})
        self.assertEqual(config["state_url"]["sunny"], ["/a.mp4", "/b.mp4"])

        cielo = settings.validate_config({
            "renderer": "cielo",
            "quality": "lite",
            "rain_intensity": "off",
            "snow_intensity": "light",
            "hail_intensity": "medium",
            "max_fps": 12,
        })
        self.assertEqual(cielo["rain_intensity"], "off")
        self.assertEqual(cielo["snow_intensity"], "light")
        self.assertEqual(cielo["hail_intensity"], "medium")
        self.assertEqual(cielo["max_fps"], 12)

        extended = settings.validate_config({
            "renderer": "cielo",
            "scenery": "canyon",
            "aurora": "heavy",
            "meteors": "off",
            "rainbow": "auto",
            "halo": "off",
            "birds": "auto",
            "puddles": "medium",
            "window_drops": "auto",
            "mist": "heavy",
            "season": "winter",
            "wind_effects": "off",
            "snow_cover": "auto",
            "heat_shimmer": "off",
        })
        self.assertEqual(extended["scenery"], "canyon")
        self.assertEqual(extended["aurora"], "heavy")
        self.assertEqual(extended["season"], "winter")
        self.assertEqual(extended["heat_shimmer"], "off")

    def test_device_profiles_validate_and_keep_settings(self):
        config = settings.validate_config({
            "renderer": "cielo",
            "quality": "high",
            "device_profiles": [
                {
                    "name": " Tablet ",
                    "match": " iPad ",
                    "settings": {
                        "renderer": "cielo",
                        "quality": "lite",
                        "max_fps": 24,
                        "video_cache": {"enabled": False},
                        "future_setting": "keep",
                    },
                },
                {"name": "Galaxy", "match": "SM-S928B", "settings": {"renderer": "cielo"}},
            ],
        })
        profiles = config["device_profiles"]
        self.assertEqual(profiles[0]["name"], "Tablet")
        self.assertEqual(profiles[0]["match"], "iPad")
        self.assertEqual(profiles[0]["settings"]["quality"], "lite")
        self.assertEqual(profiles[0]["settings"]["future_setting"], "keep")
        self.assertEqual(profiles[1]["name"], "Galaxy")

        device_config = settings.validate_config({
            "device_profiles": [
                {"name": "Tablet entity", "device": " binary_sensor.tablet_browser ", "settings": {}},
                {"name": "With both", "match": "iPad", "device": "group.tablets", "settings": {}},
            ],
        })
        device_profiles = device_config["device_profiles"]
        self.assertEqual(device_profiles[0]["device"], "binary_sensor.tablet_browser")
        self.assertNotIn("match", device_profiles[0])
        self.assertEqual(device_profiles[1]["device"], "group.tablets")
        self.assertEqual(device_profiles[1]["match"], "iPad")

    def test_device_profiles_reject_invalid_entries_and_shared_keys(self):
        bad_configs = [
            {"device_profiles": {"name": "not a list"}},
            {"device_profiles": ["not a mapping"]},
            {"device_profiles": [{"name": "", "match": "iPad", "settings": {}}]},
            {"device_profiles": [{"name": "Tablet", "match": "", "settings": {}}]},
            {"device_profiles": [{"name": "Tablet", "device": "not an entity", "settings": {}}]},
            {"device_profiles": [{"name": "Tablet", "device": 42, "settings": {}}]},
            {"device_profiles": [{"name": "Tablet", "match": "iPad", "settings": []}]},
            {"device_profiles": [{"name": "Tablet", "match": "iPad", "settings": {}, "extra": True}]},
            {"device_profiles": [
                {"name": "Tablet", "match": "iPad", "settings": {}},
                {"name": " tablet ", "match": "SM-S928B", "settings": {}},
            ]},
            {"device_profiles": [
                {"name": "Tablet", "match": "iPad", "settings": {"default_url": "/local/a.mp4"}},
            ]},
            {"device_profiles": [
                {"name": "Tablet", "match": "iPad", "settings": {"state_url": {"sunny": "/a.mp4"}}},
            ]},
            {"device_profiles": [
                {"name": "Tablet", "match": "iPad", "settings": {"views": []}},
            ]},
            {"device_profiles": [
                {"name": "Tablet", "match": "iPad", "settings": {"included_users": ["a"]}},
            ]},
        ]
        for config in bad_configs:
            with self.subTest(config=config):
                with self.assertRaises(settings.SettingsError):
                    settings.validate_config(config)

    def test_backup_filename_cannot_escape_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            path = settings.backup_config(directory, "../../outside", {"a": 1})
            self.assertEqual(path.parent, directory)
            self.assertTrue(path.name.startswith("outside-"))

    def test_backups_are_pruned_per_dashboard(self):
        with tempfile.TemporaryDirectory() as tmp:
            for _ in range(settings.MAX_BACKUPS_PER_DASHBOARD + 3):
                settings.backup_config(Path(tmp), "home", {"a": 1})
            self.assertEqual(len(list(Path(tmp).glob("home-*.json"))), settings.MAX_BACKUPS_PER_DASHBOARD)


class HaClientTests(unittest.TestCase):
    class FakeWebSocket:
        def __init__(self, incoming):
            self.incoming = list(incoming)
            self.sent = []
            self.closed = False

        def send(self, raw):
            self.sent.append(raw)

        def recv(self, timeout=None):
            return self.incoming.pop(0)

        def close(self):
            self.closed = True

    def test_auth_handshake_and_rpc(self):
        ws = self.FakeWebSocket([
            '{"type":"auth_required"}',
            '{"type":"auth_ok"}',
            '{"id":1,"type":"result","success":true,"result":[{"url_path":"home"}]}',
            '{"id":2,"type":"result","success":false,"error":{"code":"not_found","message":"Missing"}}',
        ])
        client = settings.HaClient("ws://example", "secret", connect_fn=lambda _url: ws)
        with client as active:
            self.assertEqual(active.call("lovelace/dashboards/list"), [{"url_path": "home"}])
            with self.assertRaises(settings.HaError) as raised:
                active.call("lovelace/config")
            self.assertEqual(raised.exception.code, "not_found")
        first = __import__("json").loads(ws.sent[0])
        self.assertEqual(first, {"type": "auth", "access_token": "secret"})
        self.assertTrue(ws.closed)

    def test_auth_failure_is_reported(self):
        ws = self.FakeWebSocket([
            '{"type":"auth_required"}',
            '{"type":"auth_invalid","message":"Bad token"}',
        ])
        client = settings.HaClient("ws://example", "bad", connect_fn=lambda _url: ws)
        with self.assertRaises(settings.HaError) as raised:
            client.open()
        self.assertEqual(raised.exception.code, "auth_invalid")
        self.assertTrue(ws.closed)


if __name__ == "__main__":
    unittest.main()

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server  # noqa: E402


class AddonServerTests(unittest.TestCase):
    def test_example_video_ids_are_deterministic(self):
        ids = server.video_ids()
        self.assertEqual(len(ids), 23)
        self.assertEqual(ids, sorted(set(ids)))
        self.assertIn("ypy8bw9fgw1zv2b4htp2", ids)

    def test_automation_payload_matches_installer_contract(self):
        payload = server.automation_payload()
        self.assertEqual(payload["id"], "animated_background_refresh_videos")
        self.assertEqual(payload["triggers"], [{"trigger": "time", "at": "04:15:00"}])
        self.assertEqual(payload["conditions"], [{"condition": "time", "weekday": ["sun"]}])
        repeat = payload["actions"][0]["repeat"]
        self.assertEqual(len(repeat["for_each"]), 23)
        step = repeat["sequence"][0]
        self.assertEqual(step["action"], "shell_command.animated_background_update_video")
        self.assertEqual(step["data"], {"video_id": "{{ repeat.item }}"})


if __name__ == "__main__":
    unittest.main()


import copy
import http.client
import json
import tempfile
import threading
from http.server import ThreadingHTTPServer

import settings


class _FakeClient:
    def __init__(self):
        self.dashboards = [{"url_path": "home", "title": "Home", "mode": "storage"}]
        self.configs = {"home": {"title": "Home", "views": [{"title": "Home"}], "animated_background": {"entity": "weather.old"}}}
        self.error = None
        self.registry_error = None
        self.calls = []
        self.saves = []
        self.states = [
            {"entity_id": "weather.office", "state": "cloudy", "attributes": {"friendly_name": "Office"}},
            {"entity_id": "sensor.temp", "state": "20", "attributes": {"friendly_name": "Temp"}},
            {"entity_id": "weather.home", "state": "sunny", "attributes": {"friendly_name": "Home"}},
            {"entity_id": "binary_sensor.tablet_browser", "state": "on", "attributes": {"friendly_name": "Tablet browser"}},
            {"entity_id": "group.tablets", "state": "on", "attributes": {"friendly_name": "Tablets", "entity_id": ["binary_sensor.tablet_browser"]}},
        ]
        self.registry = [
            {"entity_id": "binary_sensor.tablet_browser", "platform": "browser_mod", "device_id": "tab", "unique_id": "Tablet-activity", "disabled_by": "integration"},
            {"entity_id": "sensor.tablet_browser_useragent", "platform": "browser_mod", "device_id": "tab", "unique_id": "Tablet-userAgent"},
        ]
        self.devices = [
            {"id": "tab", "name": "Lenovo Tablet", "name_by_user": None},
        ]

    def call(self, message_type, **payload):
        self.calls.append((message_type, payload))
        if self.error is not None:
            raise self.error
        if message_type == "get_states":
            return copy.deepcopy(self.states)
        if message_type == "config/entity_registry/list":
            if self.registry_error is not None:
                raise self.registry_error
            return copy.deepcopy(self.registry)
        if message_type == "config/device_registry/list":
            return copy.deepcopy(self.devices)
        if message_type == "lovelace/dashboards/list":
            return copy.deepcopy(self.dashboards)
        url_path = payload.get("url_path")
        if message_type == "lovelace/config":
            if url_path not in self.configs:
                raise settings.HaError("Config not found", "config_not_found")
            return copy.deepcopy(self.configs[url_path])
        if message_type == "lovelace/config/save":
            self.saves.append((url_path, copy.deepcopy(payload["config"])))
            self.configs[url_path] = copy.deepcopy(payload["config"])
            return None
        raise AssertionError(message_type)


class _FakeContext:
    def __init__(self, client):
        self.client = client

    def __enter__(self):
        return self.client

    def __exit__(self, *args):
        return False


class SettingsEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)

    def setUp(self):
        self.fake = _FakeClient()
        self.tmp = tempfile.TemporaryDirectory()
        self._orig_ha_client = server.ha_client
        self._orig_backup_dir = server.BACKUP_DIR
        server.ha_client = lambda: _FakeContext(self.fake)
        server.BACKUP_DIR = Path(self.tmp.name)

    def tearDown(self):
        server.ha_client = self._orig_ha_client
        server.BACKUP_DIR = self._orig_backup_dir
        self.tmp.cleanup()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        payload = body
        if isinstance(body, dict):
            payload = json.dumps(body).encode("utf-8")
            headers = {"Content-Type": "application/json", **(headers or {})}
        connection.request(method, path, body=payload, headers=headers or {})
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response.status, response.getheader("Content-Type"), data

    def json_request(self, method, path, body=None):
        status, content_type, data = self.request(method, path, body)
        self.assertTrue(content_type.startswith("application/json"), content_type)
        return status, json.loads(data)

    def test_index_and_settings_javascript_are_served(self):
        status, content_type, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", content_type)
        self.assertIn(b"Dashboard settings", body)
        self.assertIn(b"settings.js", body)

        status, content_type, body = self.request("GET", "/settings.js")
        self.assertEqual(status, 200)
        self.assertIn("javascript", content_type)
        self.assertIn(b"loadDashboards", body)

        status, content_type, body = self.request("GET", "/style.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", content_type)
        self.assertIn(b".hero", body)

    def test_configurator_uses_selects_for_entity_and_weather_state(self):
        status, _, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b'<select id="entity"></select>', body)
        self.assertIn(b"entity-hint", body)
        self.assertIn(b'id="profile-device"', body)
        status, _, body = self.request("GET", "/settings.js")
        self.assertEqual(status, 200)
        self.assertIn(b"api/settings/weather", body)
        self.assertIn(b"weatherStateChoices", body)
        self.assertIn(b"api/settings/devices", body)

    def test_unknown_static_path_is_404(self):
        status, _, body = self.request("GET", "/../server.py")
        self.assertEqual(status, 404)
        self.assertEqual(body, b"not found")

    def test_weather_endpoint_lists_states_and_weather_entities(self):
        status, payload = self.json_request("GET", "/api/settings/weather")
        self.assertEqual(status, 200)
        self.assertIn("clear-night", payload["states"])
        self.assertIn("mostlycloudy", payload["states"])
        self.assertEqual([item["entity_id"] for item in payload["entities"]], ["weather.home", "weather.office"])
        self.assertEqual(payload["entities"][0]["name"], "Home")
        self.assertEqual(payload["entities_error"], "")

    def test_weather_endpoint_keeps_states_when_ha_listing_fails(self):
        self.fake.error = settings.HaError("Rejected token", "unauthorized")
        status, payload = self.json_request("GET", "/api/settings/weather")
        self.assertEqual(status, 200)
        self.assertIn("sunny", payload["states"])
        self.assertEqual(payload["entities"], [])
        self.assertIn("Rejected token", payload["entities_error"])

    def test_devices_endpoint_lists_browser_mod_browsers_and_groups(self):
        status, payload = self.json_request("GET", "/api/settings/devices")
        self.assertEqual(status, 200)
        self.assertEqual(
            payload["browsers"],
            [{"entity_id": "binary_sensor.tablet_browser", "name": "Lenovo Tablet"}],
        )
        self.assertEqual(
            payload["groups"],
            [{"entity_id": "group.tablets", "name": "Tablets"}],
        )
        self.assertEqual(payload["error"], "")

    def test_devices_endpoint_keeps_groups_when_registry_fails(self):
        self.fake.registry_error = settings.HaError("Registry denied", "unauthorized")
        status, payload = self.json_request("GET", "/api/settings/devices")
        self.assertEqual(status, 200)
        self.assertEqual(payload["browsers"], [])
        self.assertEqual([item["entity_id"] for item in payload["groups"]], ["group.tablets"])
        self.assertIn("Registry denied", payload["error"])

    def test_list_and_get_dashboard_endpoints(self):
        status, payload = self.json_request("GET", "/api/settings/dashboards")
        self.assertEqual(status, 200)
        home = next(item for item in payload["dashboards"] if item["url_path"] == "home")
        self.assertEqual(home["editable"], True)

        status, payload = self.json_request("GET", "/api/settings/dashboard?url_path=home")
        self.assertEqual(status, 200)
        self.assertTrue(payload["editable"])
        self.assertEqual(payload["config"], {"entity": "weather.old"})
        self.assertTrue(payload["hash"])

    def test_post_saves_dashboard_and_returns_new_hash(self):
        _, loaded = self.json_request("GET", "/api/settings/dashboard?url_path=home")
        status, saved = self.json_request("POST", "/api/settings/dashboard", {
            "url_path": "home",
            "config": {"renderer": "cielo", "entity": "weather.home"},
            "expected_hash": loaded["hash"],
        })
        self.assertEqual(status, 200)
        self.assertTrue(saved["saved"])
        self.assertNotEqual(saved["hash"], loaded["hash"])
        self.assertEqual(len(self.fake.saves), 1)
        saved_path, saved_config = self.fake.saves[0]
        self.assertEqual(saved_path, "home")
        self.assertEqual(saved_config["title"], "Home")
        self.assertEqual(saved_config["views"], [{"title": "Home"}])
        self.assertEqual(saved_config["animated_background"], {"renderer": "cielo", "entity": "weather.home"})
        self.assertEqual(len(list(Path(self.tmp.name).glob("*.json"))), 1)

        status, loaded_again = self.json_request("GET", "/api/settings/dashboard?url_path=home")
        self.assertEqual(status, 200)
        self.assertEqual(loaded_again["hash"], saved["hash"])

    def test_post_conflict_is_409(self):
        status, payload = self.json_request("POST", "/api/settings/dashboard", {
            "url_path": "home",
            "config": {"renderer": "cielo"},
            "expected_hash": "stale",
        })
        self.assertEqual(status, 409)
        self.assertEqual(payload["code"], "conflict")
        self.assertEqual(self.fake.saves, [])

    def test_post_read_only_is_409(self):
        self.fake.dashboards = [{"url_path": "yaml", "title": "YAML", "mode": "yaml"}]
        self.fake.configs["yaml"] = {"animated_background": {}}
        status, payload = self.json_request("POST", "/api/settings/dashboard", {
            "url_path": "yaml",
            "config": {},
        })
        self.assertEqual(status, 409)
        self.assertEqual(payload["code"], "read_only")
        self.assertEqual(self.fake.saves, [])

    def test_post_invalid_json_and_oversized_body(self):
        status, _, data = self.request("POST", "/api/settings/dashboard", b"{bad", {"Content-Type": "application/json"})
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(data)["code"], "invalid_json")

        oversized = json.dumps({"config": "x" * (server.MAX_SETTINGS_BODY + 1)}).encode()
        status, _, data = self.request("POST", "/api/settings/dashboard", oversized, {"Content-Type": "application/json"})
        self.assertEqual(status, 413)
        self.assertEqual(json.loads(data)["code"], "too_large")
        self.assertEqual(self.fake.saves, [])

    def test_ha_errors_map_to_http_statuses(self):
        self.fake.error = settings.HaError("Not admin", "not_admin")
        status, payload = self.json_request("GET", "/api/settings/dashboards")
        self.assertEqual(status, 403)
        self.assertEqual(payload["code"], "not_admin")

        self.fake.error = settings.HaError("Bad token", "auth_invalid")
        status, payload = self.json_request("GET", "/api/settings/dashboard?url_path=home")
        self.assertEqual(status, 502)
        self.assertEqual(payload["code"], "auth_invalid")

        self.fake.error = settings.HaError("Missing", "not_found")
        status, payload = self.json_request("GET", "/api/settings/dashboard?url_path=nope")
        self.assertEqual(status, 404)
        self.assertEqual(payload["code"], "not_found")

    def test_default_dashboard_request_and_save_omit_url_path(self):
        self.fake.configs[None] = {"title": "Default", "animated_background": {}}
        status, loaded = self.json_request("GET", "/api/settings/dashboard")
        self.assertEqual(status, 200)
        self.assertTrue(loaded["editable"])
        self.assertNotIn("url_path", [c[1].get("url_path") for c in self.fake.calls if c[0] == "lovelace/config"])

        status, saved = self.json_request("POST", "/api/settings/dashboard", {
            "url_path": None,
            "config": {"renderer": "video"},
            "expected_hash": loaded["hash"],
        })
        self.assertEqual(status, 200)
        self.assertTrue(saved["saved"])
        save_payload = [c[1] for c in self.fake.calls if c[0] == "lovelace/config/save"][0]
        self.assertNotIn("url_path", save_payload)


class VideoDefaultsTests(unittest.TestCase):
    def test_defaults_cover_every_weather_state(self):
        defaults = server.video_defaults()
        self.assertEqual(
            defaults["default_url"],
            "https://cdn.flixel.com/flixel/ypy8bw9fgw1zv2b4htp2.hd.mp4",
        )
        self.assertEqual(len(defaults["state_url"]), 10)
        self.assertIn("cloudy", defaults["state_url"])
        self.assertEqual(
            defaults["state_url"]["cloudy"],
            [
                "https://cdn.flixel.com/flixel/13e0s6coh6ayapvdyqnv.hd.mp4",
                "https://cdn.flixel.com/flixel/aorl3skmssy7udwopk22.hd.mp4",
                "https://cdn.flixel.com/flixel/qed6wvf2igukiioykg3r.hd.mp4",
                "https://cdn.flixel.com/flixel/3rd72eezaj6d23ahlo7y.hd.mp4",
                "https://cdn.flixel.com/flixel/9m11gd43m6qn3y93ntzp.hd.mp4",
                "https://cdn.flixel.com/flixel/hrkw2m8eofib9sk7t1v2.hd.mp4",
            ],
        )
        for urls in defaults["state_url"].values():
            self.assertGreater(len(urls), 0)
            for url in urls:
                self.assertRegex(url, r"^https://cdn\.flixel\.com/flixel/[a-z0-9]{20}\.hd\.mp4$")


class WeatherStatesTests(unittest.TestCase):
    def test_fixed_weather_states_json_covers_sources(self):
        states = server.weather_states()
        for expected in ("clear-night", "cloudy", "fog", "partlycloudy", "rainy", "snowy", "sunny", "mostlycloudy"):
            self.assertIn(expected, states)
        self.assertEqual(len(states), len(set(states)))
        for state in server.video_defaults()["state_url"]:
            self.assertIn(state, states)


class DefaultsEndpointTests(unittest.TestCase):
    def test_defaults_endpoint_exposes_video_defaults(self):
        import http.client
        import json
        import threading
        from http.server import ThreadingHTTPServer

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=10)
            conn.request("GET", "/api/settings/defaults")
            response = conn.getresponse()
            body = response.read()
            conn.close()
            self.assertEqual(response.status, 200)
            payload = json.loads(body)
            self.assertEqual(
                payload["default_url"],
                "https://cdn.flixel.com/flixel/ypy8bw9fgw1zv2b4htp2.hd.mp4",
            )
            self.assertEqual(len(payload["state_url"]), 10)
            self.assertIn("clear-night", payload["state_url"])
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=5)

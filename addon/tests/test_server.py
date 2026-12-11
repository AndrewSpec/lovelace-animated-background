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

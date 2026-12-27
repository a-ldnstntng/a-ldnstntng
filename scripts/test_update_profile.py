import json
from datetime import datetime, timezone
from unittest import TestCase, mock

import update_profile as profile


class ProfileStatsTest(TestCase):
    @mock.patch("update_profile.urllib.request.urlopen")
    def test_owner_only_and_current_year(self, request):
        request.return_value.__enter__.return_value.read.return_value = json.dumps({
            "data": {"user": {
                "repositories": {"totalCount": 7},
                "contributionsCollection": {"contributionCalendar": {"totalContributions": 317}},
            }}
        }).encode()
        for year, month, day in [(2026, 12, 31), (2027, 1, 1), (2028, 2, 29)]:
            now = datetime(year, month, day, 12, tzinfo=timezone.utc)
            with mock.patch("datetime.datetime") as clock:
                clock.now.return_value = now
                self.assertEqual(profile.fetch_github_stats("sample", "test"), (7, 317))
            payload = json.loads(request.call_args.args[0].data)
            self.assertIn("privacy: PUBLIC", payload["query"])
            self.assertIn("ownerAffiliations: [OWNER]", payload["query"])
            self.assertNotIn("isFork:", payload["query"])
            self.assertIn("contributionsCollection(from: $start, to: $end)", payload["query"])
            self.assertEqual(payload["variables"]["start"], f"{year}-01-01T00:00:00Z")
            self.assertEqual(payload["variables"]["end"], now.strftime("%Y-%m-%dT%H:%M:%SZ"))

"""Guard the explicit Main Worker GET route inventory against silent omissions.

This deliberately tests the literal route guards used by the current router. Dynamic
regex routes and delegated subrouters remain separately enumerated in the inventory
and require follow-up registration-level coverage before the inventory is certified
complete.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = ROOT / "worker" / "index.ts"
INVENTORY = ROOT / "docs" / "FUSION_GET_HEAD_CACHE_POLICY_INVENTORY.md"

ROUTE_ROW = re.compile(
    r"^\|\s*`(?P<route>[^\`]+)`\s*\|\s*(?P<method>GET(?:, HEAD)?)\s*\|\s*"
    r"(?P<policy>Shared-cacheable|Conditionally cacheable|Private / no-store)",
    re.MULTILINE,
)


class GetHeadCachePolicyInventoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = WORKER.read_text(encoding="utf-8")
        cls.inventory = INVENTORY.read_text(encoding="utf-8")
        cls.rows = ROUTE_ROW.findall(cls.inventory)
        cls.documented_routes = {route for route, _, _ in cls.rows}

    def test_every_literal_get_guard_is_classified(self):
        guarded_routes = set(
            re.findall(r'\bp\s*===\s*"([^"]+)"', self.worker)
        )
        missing = sorted(guarded_routes - self.documented_routes)
        self.assertFalse(
            missing,
            "GET route guards missing from cache-policy inventory: " + ", ".join(missing),
        )

    def test_every_inventory_row_has_an_explicit_policy(self):
        self.assertTrue(self.rows, "cache-policy inventory contains no route rows")
        for route, method, policy in self.rows:
            with self.subTest(route=route, method=method):
                self.assertIn(method, {"GET", "GET, HEAD"})
                self.assertIn(
                    policy,
                    {"Shared-cacheable", "Conditionally cacheable", "Private / no-store"},
                )

    def test_dynamic_story_and_media_routes_are_explicitly_classified(self):
        required = {
            "/api/stories/{id}",
            "/api/stories/{id}/viewers",
            "/media/{assetId}",
            "/media/proxy?url=...",
        }
        self.assertTrue(
            required.issubset(self.documented_routes),
            "dynamic GET/HEAD routes missing: "
            + ", ".join(sorted(required - self.documented_routes)),
        )

    def test_no_route_is_promoted_by_name_alone(self):
        # This inventory is a conservative policy register, not an authorization
        # to cache. Promotion requires a reviewed response-level safety proof.
        self.assertNotIn("Shared-cacheable", {policy for _, _, policy in self.rows})


if __name__ == "__main__":
    unittest.main()

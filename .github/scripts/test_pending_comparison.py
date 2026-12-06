"""Regression checks for the pending release Lychee configuration."""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

# Loading the script by path must not litter the checkout with __pycache__.
sys.dont_write_bytecode = True

SCRIPT = Path(__file__).with_name("pending-comparison.py")
spec = importlib.util.spec_from_file_location("pending_comparison", SCRIPT)
pending_comparison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pending_comparison)

COMPARE = "^https://github\\.com/OWASP/DecodeBox/compare/v0\\.3\\.5\\.\\.\\.v0\\.4\\.0$ "
ARCHIVE = "^https://decodebox\\.owasp\\.org/sdk/v1/0\\.4\\.0/"
ARCHIVE_URL = "https://decodebox.owasp.org/sdk/v1/0.4.0/"
ASSETS = [ARCHIVE_URL + asset for asset in pending_comparison.ARCHIVE_ASSETS]
MANIFEST = ASSETS[-1]


def unprobed(archive):
    raise AssertionError("Probed the archive of an untagged release: " + archive)


class Response:
    def __init__(self, status):
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *exception):
        return False


class PendingComparisonTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        previous = os.getcwd()
        self.addCleanup(os.chdir, previous)
        os.chdir(directory.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "test@example.org")
        self.git("config", "user.name", "test")
        self.base = self.release("0.3.5", "v0.3.5")

    def git(self, *arguments):
        return subprocess.run(["git", *arguments], check=True, capture_output=True, text=True).stdout

    def manifest(self, version):
        Path(".release-please-manifest.json").write_text(json.dumps({".": version}), encoding="utf-8")

    def release(self, version, tag):
        self.manifest(version)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", version)
        self.git("tag", tag)
        return self.git("rev-parse", "HEAD").strip()

    def config(self, version, published=unprobed):
        self.manifest(version)
        return pending_comparison.pending_config(self.base, "OWASP/DecodeBox", published)

    def tagged(self, published):
        self.manifest("0.4.0")
        self.git("tag", "v0.4.0")
        return pending_comparison.pending_config(self.base, "OWASP/DecodeBox", published)

    def test_pending_milestone_excludes_only_its_own_unpublished_archive(self):
        config = self.config("0.4.0")
        self.assertEqual(config["remap"], [COMPARE + self.compare_base()])
        self.assertEqual(config["exclude"], [ARCHIVE])
        self.assertIsNone(re.search(ARCHIVE, "https://decodebox.owasp.org/sdk/v1/0.3.5/decodebox.js"))

    def test_pending_patch_release_gets_no_archive_exclusion(self):
        config = self.config("0.4.1")
        self.assertIn("remap", config)
        self.assertNotIn("exclude", config)

    def test_tag_created_while_the_archive_publishes_stays_excluded(self):
        probed = []

        def publishing(archive):
            probed.append(archive)
            return False

        # The tag resolves the comparison, so only the archive that is still uploading is excluded.
        self.assertEqual(self.tagged(publishing), {"exclude": [ARCHIVE]})
        self.assertEqual(probed, [ARCHIVE_URL])

    def test_published_archive_resumes_the_ordinary_check(self):
        probed = []

        def published(archive):
            probed.append(archive)
            return True

        self.assertEqual(self.tagged(published), {})
        self.assertEqual(probed, [ARCHIVE_URL])

    def compare_base(self):
        return "https://github.com/OWASP/DecodeBox/compare/v0.3.5..." + self.base


class ArchivePublicationTest(unittest.TestCase):
    def probe(self, statuses):
        """Run the real publication check against mocked HEAD responses."""
        requests = []

        def urlopen(request, timeout):
            requests.append(request)
            status = statuses.get(request.full_url, 200)
            if isinstance(status, Exception):
                raise status
            return Response(status)

        with mock.patch.object(pending_comparison.urllib.request, "urlopen", urlopen):
            published = pending_comparison.archive_is_published(ARCHIVE_URL)
        return published, requests

    def test_every_required_asset_is_checked_and_must_be_served(self):
        published, requests = self.probe({})
        self.assertTrue(published)
        self.assertEqual([request.full_url for request in requests], ASSETS)
        self.assertTrue(all(request.get_method() == "HEAD" for request in requests))

    def test_manifest_served_before_one_sdk_file_keeps_the_exclusion(self):
        # The archive can publish SHA256SUMS first; the missing bundle must still fail.
        published, requests = self.probe({ASSETS[1]: 404, MANIFEST: 200})
        self.assertFalse(published)
        self.assertEqual(requests[1].full_url, ASSETS[1])

    def test_one_asset_timing_out_keeps_the_exclusion(self):
        published, requests = self.probe({ASSETS[2]: urllib.error.URLError("timed out")})
        self.assertFalse(published)
        self.assertEqual([request.full_url for request in requests], ASSETS[:3])

    def test_unexpected_status_keeps_the_exclusion(self):
        published, _ = self.probe({MANIFEST: 503})
        self.assertFalse(published)


if __name__ == "__main__":
    unittest.main()

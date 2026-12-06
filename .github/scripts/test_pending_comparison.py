"""Regression checks for the pending release Lychee configuration.

The workflow runs the CLI and feeds its TOML to Lychee, so the tests exercise the
same boundary: mocked HTTP for the archive probe and the real CLI output for Lychee.
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import tomllib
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

REPOSITORY = "OWASP/DecodeBox"
PENDING = "0.4.0"
PREVIOUS = "0.3.5"
# The archive published for the previous milestone release.
PREVIOUS_ARCHIVE_URL = "https://decodebox.owasp.org/sdk/v1/0.3.0/"
COMPARE = r"^https://github\.com/OWASP/DecodeBox/compare/v0\.3\.5\.\.\.v0\.4\.0$ "
ARCHIVE = r"^https://decodebox\.owasp\.org/sdk/v1/0\.4\.0/"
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


def head_responses(statuses):
    """Mock urlopen for archive HEAD probes; assets missing from statuses are served."""
    requests = []

    def urlopen(request, timeout):
        requests.append(request)
        status = statuses.get(request.full_url, 200)
        if isinstance(status, Exception):
            raise status
        return Response(status)

    return requests, urlopen


class ReleaseRepository:
    """A scratch repository with the two commits a release PR compares."""

    def __init__(self, test):
        directory = tempfile.TemporaryDirectory()
        test.addCleanup(directory.cleanup)
        previous = os.getcwd()
        test.addCleanup(os.chdir, previous)
        os.chdir(directory.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "test@example.org")
        self.git("config", "user.name", "test")
        self.base = self.release(PREVIOUS, "v" + PREVIOUS)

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

    def tag_pending(self):
        self.manifest(PENDING)
        self.git("tag", "v" + PENDING)

    def config(self, version, published=unprobed):
        self.manifest(version)
        return pending_comparison.pending_config(self.base, REPOSITORY, published)

    def comparison(self, tag):
        return f"https://github.com/{REPOSITORY}/compare/v{PREVIOUS}...{tag}"

    def compare_remap(self, version):
        return f"^{re.escape(self.comparison('v' + version))}$ {self.comparison('')}{self.base}"

    def cli(self, version):
        self.manifest(version)
        result = subprocess.run(
            [sys.executable, str(SCRIPT), self.base],
            check=True, capture_output=True, text=True,
            env={**os.environ, "GITHUB_REPOSITORY": REPOSITORY},
        )
        return result.stdout


class PendingComparisonTest(unittest.TestCase):
    def setUp(self):
        self.repo = ReleaseRepository(self)

    def test_pending_milestone_excludes_only_its_own_unpublished_archive(self):
        config = self.repo.config(PENDING)
        self.assertEqual(config["remap"], [COMPARE + self.repo.comparison("") + self.repo.base])
        self.assertEqual(config["exclude"], [ARCHIVE])
        # Every file of the pending archive is covered, including the manifest.
        self.assertEqual(len(pending_comparison.ARCHIVE_ASSETS), 4)
        for asset in pending_comparison.ARCHIVE_ASSETS:
            self.assertIsNotNone(re.search(ARCHIVE, ARCHIVE_URL + asset))
        # The previous milestone archive is a published release and keeps its link check.
        self.assertIsNone(re.search(ARCHIVE, PREVIOUS_ARCHIVE_URL + "decodebox.js"))
        self.assertIsNone(re.search(ARCHIVE, PREVIOUS_ARCHIVE_URL + "SHA256SUMS"))

    def test_pending_patch_release_gets_no_archive_exclusion(self):
        config = self.repo.config("0.4.1")
        self.assertEqual(config["remap"], [self.repo.compare_remap("0.4.1")])
        self.assertNotIn("exclude", config)

    def test_tag_created_while_the_archive_publishes_stays_excluded(self):
        probed = []

        def publishing(archive):
            probed.append(archive)
            return False

        # The tag resolves the comparison, so only the archive that is still uploading is excluded.
        self.repo.tag_pending()
        self.assertEqual(self.repo.config(PENDING, publishing), {"exclude": [ARCHIVE]})
        self.assertEqual(probed, [ARCHIVE_URL])

    def test_published_archive_resumes_the_ordinary_check(self):
        probed = []

        def published(archive):
            probed.append(archive)
            return True

        self.repo.tag_pending()
        self.assertEqual(self.repo.config(PENDING, published), {})
        self.assertEqual(probed, [ARCHIVE_URL])

    def test_tagged_milestone_resumes_the_check_when_every_asset_is_served(self):
        # Drive the real probe so the four assets decide the exclusion, not a stub.
        self.repo.tag_pending()
        requests, urlopen = head_responses({})
        with mock.patch.object(pending_comparison.urllib.request, "urlopen", urlopen):
            config = pending_comparison.pending_config(
                self.repo.base, REPOSITORY, pending_comparison.archive_is_published)
        self.assertEqual(config, {})
        self.assertEqual([request.full_url for request in requests], ASSETS)


class ArchivePublicationTest(unittest.TestCase):
    def probe(self, statuses):
        """Run the real publication check against mocked HEAD responses."""
        requests, urlopen = head_responses(statuses)
        with mock.patch.object(pending_comparison.urllib.request, "urlopen", urlopen):
            published = pending_comparison.archive_is_published(ARCHIVE_URL)
        return published, requests

    def test_every_required_asset_is_checked_and_must_be_served(self):
        published, requests = self.probe({})
        self.assertTrue(published)
        self.assertEqual([request.full_url for request in requests], ASSETS)
        self.assertTrue(all(request.get_method() == "HEAD" for request in requests))

    def test_first_unserved_asset_stops_the_check_with_the_exclusion(self):
        # Assets are probed in archive order and all() short-circuits, so later files
        # (including SHA256SUMS) are not requested once one is missing.
        published, requests = self.probe({ASSETS[1]: 404})
        self.assertFalse(published)
        self.assertEqual([request.full_url for request in requests], ASSETS[:2])

    def test_one_asset_timing_out_keeps_the_exclusion(self):
        published, requests = self.probe({ASSETS[2]: urllib.error.URLError("timed out")})
        self.assertFalse(published)
        self.assertEqual([request.full_url for request in requests], ASSETS[:3])

    def test_unexpected_status_keeps_the_exclusion(self):
        published, requests = self.probe({MANIFEST: 503})
        self.assertFalse(published)
        self.assertEqual([request.full_url for request in requests], ASSETS)


class PendingComparisonCliTest(unittest.TestCase):
    """The workflow writes the CLI output to Lychee's TOML config file."""

    def setUp(self):
        self.repo = ReleaseRepository(self)

    def test_pending_milestone_writes_remap_and_version_scoped_exclusion(self):
        config = tomllib.loads(self.repo.cli(PENDING))
        self.assertEqual(config["remap"], [COMPARE + self.repo.comparison("") + self.repo.base])
        self.assertEqual(config["exclude"], [ARCHIVE])
        self.assertIsNone(re.search(config["exclude"][0], PREVIOUS_ARCHIVE_URL + "decodebox.js"))

    def test_pending_patch_release_writes_no_archive_exclusion(self):
        config = tomllib.loads(self.repo.cli("0.4.1"))
        self.assertEqual(list(config), ["remap"])
        self.assertEqual(config["remap"], [self.repo.compare_remap("0.4.1")])

    def test_unchanged_manifest_writes_a_valid_empty_configuration(self):
        config = tomllib.loads(self.repo.cli(PREVIOUS))
        self.assertEqual(config, {})


if __name__ == "__main__":
    unittest.main()

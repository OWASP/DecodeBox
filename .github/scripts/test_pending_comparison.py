"""Regression checks for the pending release Lychee configuration."""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

# Loading the script by path must not litter the checkout with __pycache__.
sys.dont_write_bytecode = True

SCRIPT = Path(__file__).with_name("pending-comparison.py")
spec = importlib.util.spec_from_file_location("pending_comparison", SCRIPT)
pending_comparison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pending_comparison)

COMPARE = "^https://github\\.com/OWASP/DecodeBox/compare/v0\\.3\\.5\\.\\.\\.v0\\.4\\.0$ "
ARCHIVE = "^https://decodebox\\.owasp\\.org/sdk/v1/0\\.4\\.0/"
MANIFEST = "https://decodebox.owasp.org/sdk/v1/0.4.0/SHA256SUMS"


def unprobed(url):
    raise AssertionError("Probed the archive of an untagged release: " + url)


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

        def publishing(url):
            probed.append(url)
            return False

        # The tag resolves the comparison, so only the archive that is still uploading is excluded.
        self.assertEqual(self.tagged(publishing), {"exclude": [ARCHIVE]})
        self.assertEqual(probed, [MANIFEST])

    def test_published_archive_resumes_the_ordinary_check(self):
        self.assertEqual(self.tagged(lambda url: True), {})

    def compare_base(self):
        return "https://github.com/OWASP/DecodeBox/compare/v0.3.5..." + self.base


if __name__ == "__main__":
    unittest.main()

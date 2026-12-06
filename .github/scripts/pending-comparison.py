"""Lychee config for a Release Please PR whose new release is not fully published."""
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

# Mirrors the SDK Distribution links in release-notes.cjs.
ARCHIVE_ORIGIN = "https://decodebox.owasp.org"
# Every file the archive publishes; the directory is only complete when all are served.
ARCHIVE_ASSETS = ("decodebox.js", "decodebox.mjs", "decodebox.d.mts", "SHA256SUMS")


def manifest_tag(content):
    version = json.loads(content)["."]
    if not re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version):
        raise ValueError("Expected a stable release version in the root manifest")
    return f"v{version}"


def is_milestone(tag):
    # Matches isArchiveReleaseVersion in scripts/sdk-paths.mjs: only PATCH === 0 is archived.
    return tag.rsplit(".", 1)[-1] == "0"


def asset_is_published(url):
    request = urllib.request.Request(url, method="HEAD")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status == 200
    except (urllib.error.URLError, OSError, ValueError):
        # Unreachable is not published: a later run checks the links once it is served.
        return False


def archive_is_published(archive):
    # Release Please creates the tag, then sdk-archive publishes the archive, so a tag
    # alone does not mean the archive is served yet. A single asset is not enough: the
    # upload can expose SHA256SUMS before every SDK file is there, so all must be served.
    return all(asset_is_published(archive + asset) for asset in ARCHIVE_ASSETS)


def pending_config(base, repository, published=archive_is_published):
    if not re.fullmatch(r"[a-f0-9]{40}", base):
        raise ValueError("Expected the release PR base commit SHA")
    manifest = ".release-please-manifest.json"
    previous = manifest_tag(subprocess.check_output(["git", "show", f"{base}:{manifest}"]))
    pending = manifest_tag(Path(manifest).read_text(encoding="utf-8"))
    # Published comparisons always get their ordinary check (including scheduled runs).
    if pending == previous:
        return {}
    tagged = subprocess.run(
        ["git", "show-ref", "--verify", "--quiet", f"refs/tags/{pending}"]
    ).returncode == 0
    config = {}
    if not tagged:
        subprocess.run(["git", "rev-parse", "--verify", f"refs/tags/{previous}^{{commit}}"],
                       check=True, stdout=subprocess.DEVNULL)
        compare = f"https://github.com/{repository}/compare/{previous}..."
        config["remap"] = [f"^{re.escape(compare + pending)}$ {compare}{base}"]
    # Exclude only this milestone's archive, and only until it is actually served. Patch
    # releases never get an archive directory, and published archives keep their check.
    archive = f"{ARCHIVE_ORIGIN}/sdk/v1/{pending.removeprefix('v')}/"
    if is_milestone(pending) and not (tagged and published(archive)):
        config["exclude"] = [f"^{re.escape(archive)}"]
    return config


if __name__ == "__main__":
    for key, value in pending_config(sys.argv[1], os.environ["GITHUB_REPOSITORY"]).items():
        print(f"{key} = {json.dumps(value)}")

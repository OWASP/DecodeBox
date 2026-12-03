const { githubApi, validateRelease, standaloneAsset, hashGitHubAsset } = require('./publish-release-notes.cjs');

async function verifyArchiveRelease(tag, sha, repository, api = githubApi(repository), download = hashGitHubAsset) {
  const { isArchiveReleaseVersion } = await import('../../scripts/sdk-paths.mjs');
  if (!tag?.startsWith('v') || !isArchiveReleaseVersion(tag) || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Expected a stable milestone tag and commit SHA.');
  }
  const lookup = async () => {
    const release = await api('GET', 'releases/tags/' + tag);
    validateRelease(release, tag);
    if (release.prerelease !== false || release.target_commitish !== sha) {
      throw new Error('Release Please release does not match the stable tag commit.');
    }
    return { releaseId: release.id, asset: standaloneAsset(release) };
  };
  const { releaseId, asset } = await lookup();
  if (await download(repository, asset) !== asset.digest) throw new Error('Standalone download digest mismatch.');
  const latest = await lookup();
  if (latest.releaseId !== releaseId || latest.asset.id !== asset.id ||
      latest.asset.size !== asset.size || latest.asset.digest !== asset.digest) {
    throw new Error('Release or standalone asset changed during verification.');
  }
}

module.exports = { verifyArchiveRelease };
if (require.main === module) {
  verifyArchiveRelease(process.env.RELEASE_TAG, process.env.TAG_SHA, process.env.GITHUB_REPOSITORY)
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

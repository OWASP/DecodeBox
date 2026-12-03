import project from '../package.json' with { type: 'json' };

export const projectVersion = project.version;
export const stagingDir = 'build/sdk';

export const aliases = {
  'decodebox.js': ['/api', '/api.js', '/sdk/v1/decodebox.js', '/sdk/decodebox.js'],
  'decodebox.mjs': ['/sdk/v1/decodebox.esm.js', '/sdk/decodebox.mjs'],
  'decodebox.d.mts': ['/sdk/decodebox.d.mts'],
};

/**
 * Legacy pre-policy patch directories to remove once from gh-pages.
 * Milestone archives 0.2.0 and 0.3.0 remain preserved byte-for-byte.
 */
export const OBSOLETE_ARCHIVE_DIRS = Object.freeze([
  'sdk/v1/0.3.1',
  'sdk/v1/0.3.2',
  'sdk/v1/0.3.3',
]);

// Release Please tags use vX.Y.Z. Only stable minor and major milestones get a directory.
export function isArchiveReleaseVersion(tag) {
  return typeof tag === 'string' && /^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.0$/.test(tag);
}

export function archivePathFor(tag) {
  if (!isArchiveReleaseVersion(tag)) {
    throw new Error('An official SDK archive requires a stable release with PATCH === 0: ' + tag);
  }
  return '/sdk/v1/' + tag.replace(/^v/, '');
}

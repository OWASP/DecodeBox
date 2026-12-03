import project from '../package.json' with { type: 'json' };

export const projectVersion = project.version;
export const stagingDir = 'build/sdk';

export const aliases = {
  'decodebox.js': ['/api', '/api.js', '/sdk/v1/decodebox.js', '/sdk/decodebox.js'],
  'decodebox.mjs': ['/sdk/v1/decodebox.esm.js', '/sdk/decodebox.mjs'],
  'decodebox.d.mts': ['/sdk/decodebox.d.mts'],
};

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

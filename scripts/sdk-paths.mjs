import project from '../package.json' with { type: 'json' };

const STABLE_SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const projectVersion = project.version;
export const stagingDir = 'build/sdk';
export const apiSeries = 'v1';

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

/** Parses a stable X.Y.Z version (with optional leading `v`). Returns null if invalid. */
export function tryParseStableVersion(tagOrVersion) {
  if (typeof tagOrVersion !== 'string') return null;
  const match = STABLE_SEMVER.exec(tagOrVersion.trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  return {
    version: `${match[1]}.${match[2]}.${match[3]}`,
    major,
    minor,
    patch,
  };
}

/** Parses a stable X.Y.Z version or throws on invalid/prerelease inputs. */
export function parseStableVersion(tagOrVersion) {
  const parsed = tryParseStableVersion(tagOrVersion);
  if (!parsed) {
    throw new Error(`Expected stable semantic version vX.Y.Z or X.Y.Z, got: ${tagOrVersion}`);
  }
  return parsed;
}

/** Returns true only for stable milestone releases whose PATCH component is zero. */
export function isArchiveReleaseVersion(tagOrVersion) {
  const parsed = tryParseStableVersion(tagOrVersion);
  return parsed !== null && parsed.patch === 0;
}

/** Validates that a release version qualifies under the PATCH === 0 archive policy. */
export function assertArchiveReleaseVersion(tagOrVersion) {
  const parsed = parseStableVersion(tagOrVersion);
  if (parsed.patch !== 0) {
    throw new Error(
      `Only milestone releases with PATCH === 0 qualify for an official SDK archive (got ${parsed.version}).`,
    );
  }
  return parsed;
}

/** Returns the immutable archive URL path (e.g. `/sdk/v1/0.4.0`) for a qualifying release. */
export function archivePathFor(tagOrVersion) {
  const { version } = assertArchiveReleaseVersion(tagOrVersion);
  return `/sdk/${apiSeries}/${version}`;
}

import { IPV6_CANDIDATE, isIPv6 } from '../core/ip';
import type { Indicator, IndicatorKind } from './types';


interface Rule {
  kind: IndicatorKind;
  pattern: RegExp;
  reject?: (value: string) => boolean;
}

const URL_PATTERN = /\b(?:https?|ftps?|smb|ldaps?|file):\/\/[^\s<>"'`\\)\]}]{4,}/gi;

const RULES: Rule[] = [
  {
    kind: 'url',
    pattern: URL_PATTERN,
  },
  {
    kind: 'email',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    kind: 'ipv4',
    pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    reject: (value) => /^0\.|^255\.255\.255\.255$/.test(value),
  },
  {
    kind: 'ipv6',
    pattern: IPV6_CANDIDATE,
    reject: (value) => !isIPv6(value),
  },
  {
    kind: 'domain',
    pattern:
      /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|ru|cn|info|xyz|top|biz|online|site|shop|club|live|icu|cc|tk|ml|ga|cf|gq|pw|su|onion|dev|app|co|uk|de|fr|nl|br|in|ir|pl|it|es|ca|au|jp|kr)\b/gi,
  },
  {
    kind: 'hash',
    pattern: /\b[0-9a-f]{32}\b|\b[0-9a-f]{40}\b|\b[0-9a-f]{64}\b/gi,
  },
  {
    kind: 'path',
    pattern:
      /\b[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*[^\\/:*?"<>|\r\n]*|(?:\/(?:etc|var|tmp|usr|home|opt|root|proc)\/)[^\s"'<>|;]{2,}/g,
  },
  {
    kind: 'registry',
    pattern: /\b(?:HKLM|HKCU|HKCR|HKU|HKEY_[A-Z_]+)\\[^\s"'<>|;]{4,}/gi,
  },
  {
    kind: 'mac',
    pattern: /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g,
  },
  {
    kind: 'cve',
    pattern: /\bCVE-\d{4}-\d{4,7}\b/gi,
  },
  {
    kind: 'wallet',
    pattern:
      /\b(?:[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[a-z0-9]{25,62}|0x[a-fA-F0-9]{40}|(?:nano|xrb)_[13][13-9a-km-uw-z]{59})\b/g,
  },
  {
    kind: 'crypto-key',
    pattern:
      /-----BEGIN [A-Z ]*(?:PRIVATE KEY|CERTIFICATE|PUBLIC KEY)-----|\bAKIA[0-9A-Z]{16}\b|\bASIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{16,}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}\b|\bsk-[A-Za-z0-9]{20,}\b/g,
  },
  {
    kind: 'command',
    pattern:
      /\b(?:powershell(?:\.exe)?|cmd(?:\.exe)?|wscript|cscript|rundll32|regsvr32|mshta|certutil|bitsadmin|curl|wget|nc|ncat|bash\s+-i|sh\s+-c)\b[^\n\r]{0,120}/gi,
  },
];

export function defang(value: string, kind?: IndicatorKind): string {
  if (kind === 'ipv6') return value.replace(/:/g, '[:]');
  return value
    .replace(/\bhttp(s?)(?=:\/\/)/gi, 'hxxp$1')
    .replace(/:\/\//g, '[://]')
    .replace(/\./g, '[.]')
    .replace(/@/g, '[at]');
}

export function defangUrls(text: string): { text: string; defanged: boolean } {
  let defanged = false;
  const out = text.replace(URL_PATTERN, (url) => {
    const safe = defang(url, 'url');
    if (safe !== url) defanged = true;
    return safe;
  });
  return { text: out, defanged };
}

const NEEDS_DEFANG = new Set<IndicatorKind>(['url', 'domain', 'ipv4', 'ipv6', 'email', 'command']);

const MAX_PER_KIND = 40;

const MAX_VALUE = 110;

export const INDICATOR_SCAN_LIMIT = 256 * 1024;

function clip(value: string): string {
  return value.length <= MAX_VALUE ? value : `${value.slice(0, MAX_VALUE)}…`;
}

// Shared by the cap and the merge, so both agree on what counts as distinct.
export function indicatorKey({ kind, value }: Pick<Indicator, 'kind' | 'value'>): string {
  return `${kind}:${value.toLowerCase()}`;
}

/** Keys dropped by the per-kind cap. Each kind stops growing once it holds `limit + 1`. */
export interface Omitted {
  limit: number;
  keys: Map<Indicator['kind'], Set<string>>;
}

/** The most distinct indicators of one kind that `layers` layers can list. */
export function omittedTracker(layers: number): Omitted {
  return { limit: MAX_PER_KIND * layers, keys: new Map() };
}

function recordOmitted({ limit, keys }: Omitted, kind: Indicator['kind'], key: string): void {
  const dropped = keys.get(kind) ?? new Set<string>();
  if (dropped.size <= limit) keys.set(kind, dropped.add(key));
}

/** True when at least one dropped indicator is missing from `listed`. */
export function hasUnlisted({ limit, keys }: Omitted, listed: Indicator[]): boolean {
  const listedKeys = new Set(listed.map(indicatorKey));
  for (const dropped of keys.values()) {
    // More than every layer together can list, so one is certainly missing.
    if (dropped.size > limit) return true;
    for (const key of dropped) if (!listedKeys.has(key)) return true;
  }
  return false;
}

export function extractIndicators(
  text: string,
  depth: number,
  path: string,
  omitted?: Omitted,
): Indicator[] {
  if (text.length === 0) return [];
  const sample =
    text.length > INDICATOR_SCAN_LIMIT ? text.slice(0, INDICATOR_SCAN_LIMIT) : text;
  const found: Indicator[] = [];

  for (const rule of RULES) {
    const seen = new Set<string>();
    let count = 0;
    // Check for a defanged separator or the character after an ellipsis at the cutoff.
    const source = rule.kind === 'ipv6' ? text.slice(0, sample.length + 4) : sample;
    for (const match of source.matchAll(rule.pattern)) {
      if (match.index + match[0].length > sample.length) break;
      const value = clip(match[0].trim());
      if (value.length === 0) continue;
      if (rule.reject?.(value)) continue;

      const key = indicatorKey({ kind: rule.kind, value });
      if (!seen.has(key)) {
        if (seen.size >= MAX_PER_KIND) {
          if (omitted) recordOmitted(omitted, rule.kind, key);
          continue;
        }
        seen.add(key);
      } else if (count >= MAX_PER_KIND) {
        continue;
      }
      count++;

      found.push({
        kind: rule.kind,
        value,
        defanged: NEEDS_DEFANG.has(rule.kind) ? defang(value, rule.kind) : value,
        depth,
        path,
      });
    }
  }

  return found;
}

export function mergeIndicators(all: Indicator[]): Indicator[] {
  const byValue = new Map<string, Indicator>();

  for (const indicator of all) {
    const key = indicatorKey(indicator);
    const existing = byValue.get(key);
    if (!existing || indicator.depth < existing.depth) byValue.set(key, indicator);
  }

  const order: IndicatorKind[] = [
    'crypto-key',
    'command',
    'url',
    'domain',
    'ipv4',
    'ipv6',
    'email',
    'path',
    'registry',
    'wallet',
    'cve',
    'hash',
    'mac',
  ];

  return [...byValue.values()].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.value.localeCompare(b.value),
  );
}

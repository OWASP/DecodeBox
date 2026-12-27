import type { Analysis, AnalysisNode } from './types';
import type { FoundFlag } from '../ctf/types';
import { defangUrls } from './indicators';


export function flatten(node: AnalysisNode): AnalysisNode[] {
  return [node, ...node.children.flatMap(flatten)];
}

function codeSpan(text: string): string {
  const normalized = text.replace(/[\r\n]+/g, ' ');
  const maxTicks = Math.max(0, ...(normalized.match(/`+/g) ?? []).map((m) => m.length));
  const fence = '`'.repeat(maxTicks + 1);
  const pad =
    normalized.startsWith('`') ||
    normalized.endsWith('`') ||
    (normalized.startsWith(' ') && normalized.endsWith(' ') && normalized.trim().length > 0)
      ? ' '
      : '';
  return `${fence}${pad}${normalized}${pad}${fence}`;
}

function codeSpanWithTablePipes(text: string): string {
  if (text.length === 0) return codeSpan(text);

  return text
    .split('|')
    .map((part) => (part.length > 0 ? codeSpan(part) : ''))
    .join('&#124;');
}

export function toMarkdown(analysis: Analysis, flags?: FoundFlag[]): string {
  const lines: string[] = ['# DecodeBox analysis', ''];

  const chain = flatten(analysis.root)
    .filter((node) => node.depth > 0)
    .map((node) => node.format);

  lines.push(
    `- **Structure:** ${chain.length > 0 ? [...new Set(chain)].join(', ') : 'plain text, no encoding detected'}`,
    `- **Layers explored:** ${analysis.nodes} (max depth ${analysis.maxDepth})`,
    `- **Findings:** ${analysis.findings.length}`,
    `- **Indicators:** ${analysis.indicators.length}`,
    '',
  );

  if (analysis.truncated) {
    lines.push(
      '> **Warning:** Analysis reached a limit; findings and indicators may be incomplete.',
      '',
    );
  }

  if (flags && flags.length > 0) {
    lines.push('## Flags', '');
    for (const flag of flags) {
      const { text: safeText, defanged } = defangUrls(flag.text);
      const path = flag.depth === 0 ? 'in the input' : flag.path.replace(/[\r\n]+/g, ' ');
      lines.push(`- ${codeSpan(safeText)}${defanged ? ' *(defanged)*' : ''} — ${path}`);
    }
    lines.push('');
  }

  if (analysis.findings.length > 0) {
    lines.push('## Findings', '');
    for (const finding of analysis.findings) {
      lines.push(
        `### ${finding.severity.toUpperCase()} — ${finding.title}`,
        '',
        finding.detail,
        '',
        `- Found at: \`${finding.path}\``,
        `- Evidence: \`${finding.evidence.replace(/`/g, "'").slice(0, 160)}\``,
        ...(finding.reference ? [`- Reference: ${finding.reference}`] : []),
        '',
      );
    }
  }

  if (analysis.indicators.length > 0) {
    lines.push('## Indicators', '', '| Type | Value (defanged) | Found at |', '| --- | --- | --- |');
    for (const indicator of analysis.indicators) {
      const value = indicator.defanged.slice(0, 120);
      lines.push(`| ${indicator.kind} | ${codeSpanWithTablePipes(value)} | ${indicator.path} |`);
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    `Produced by OWASP DecodeBox. Everything above was computed in the browser; nothing was uploaded.`,
  );

  return lines.join('\n');
}

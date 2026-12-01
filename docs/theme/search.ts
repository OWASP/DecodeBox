import type { OnSearch } from '@rspress/core/theme';

// Rspress's search index stores extensionless paths even with cleanUrls off.
// Match the actual static HTML paths so search results also work after refresh.
export const onSearch: OnSearch = (_query, groups) => groups.map((group) => ({
  ...group,
  result: group.result.map((item) => ({
    ...item,
    link: item.link.replace(/^\/(?!\/)[^?#]*/, (path) =>
      path.endsWith('/') || path.endsWith('.html') ? path : `${path}.html`,
    ),
  })),
}));

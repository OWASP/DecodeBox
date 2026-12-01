import type { OnSearch } from '@rspress/core/theme';

// Rspress's search index stores extensionless paths even with cleanUrls off.
// Match the actual static HTML paths so search results also work after refresh.
export const onSearch: OnSearch = (_query, groups) => {
  for (const group of groups) {
    for (const item of group.result) {
      item.link = item.link.replace(/^\/(?!\/)[^?#]*/, (path) =>
        path.endsWith('/') || path.endsWith('.html') ? path : `${path}.html`,
      );
    }
  }
};

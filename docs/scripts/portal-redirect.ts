import type { IncomingMessage, ServerResponse } from 'node:http';

export function redirectPortal(request: IncomingMessage, response: ServerResponse, next: () => void) {
  const url = request.url ?? '';
  if (url === '/docs' || url.startsWith('/docs?')) {
    response.writeHead(308, { Location: '/docs/' + url.slice('/docs'.length) });
    response.end();
    return;
  }
  next();
}

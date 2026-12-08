import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const server = createServer(async (request, response) => {
  if (new URL(request.url, 'http://127.0.0.1').pathname !== '/' &&
      new URL(request.url, 'http://127.0.0.1').pathname !== '/index.html') {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const html = await readFile(join(root, 'index.html'));
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  } catch (error) {
    console.error('Unable to serve the game page.', error);
    response.writeHead(500).end('Unable to serve the game page');
  }
});

server.listen(4173, '127.0.0.1');

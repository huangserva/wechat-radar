import http from 'node:http';
import { relaySourceRequest } from './source-relay';
const server = http.createServer(async (req, res) => {
  const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const url = 'http://' + req.headers.host + req.url;
  const headers = new Headers(); for (const [k,v] of Object.entries(req.headers)) if (v) headers.set(k, String(v));
  const request = new Request(url, { method: req.method, headers,
    ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}) });
  const parts = new URL(url).pathname.replace('/api/source/', '').split('/');
  const result = await relaySourceRequest(request, parts, req.method === 'POST');
  res.writeHead(result.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(result.body));
});
server.listen(0, '127.0.0.1', () => process.stdout.write(JSON.stringify(server.address())+'\n'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));

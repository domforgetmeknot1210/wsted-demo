// A stand-in for Supabase photo storage on this computer, so a test can make it fail or answer late.
import { createServer, type Server } from 'node:http';

export class FakeStorage {
  files = new Map<string, Buffer>();
  /** How many uploads fail before one works. */
  failNext = 0;
  /** How long an upload takes. */
  delayMs = 0;
  uploads = 0;
  private server: Server | null = null;

  start(port: number) {
    this.server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks);
      const url = new URL(req.url!, 'http://x');
      const json = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); res.end(JSON.stringify(data)); };
      const path = decodeURIComponent(url.pathname).replace('/storage/v1', '');
      if (req.method === 'OPTIONS') return json(200, {});
      if (path.startsWith('/bucket')) return json(200, { id: 'b', name: 'b' });
      if (path.startsWith('/object/sign/')) {
        const key = path.slice('/object/sign/'.length);
        if (req.method === 'POST') return this.files.has(key) ? json(200, { signedURL: `/object/sign/${key}?token=t` }) : json(400, { message: 'Object not found' });
        const file = this.files.get(key);
        if (!file) return json(404, { message: 'gone' });
        res.writeHead(200, { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' });
        return res.end(file);
      }
      if (path.startsWith('/object/') && (req.method === 'POST' || req.method === 'PUT')) {
        this.uploads++;
        if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
        if (this.failNext > 0) { this.failNext--; return json(500, { message: 'storage is down' }); }
        const at = req.headers['content-type']?.startsWith('multipart') ? body.indexOf(Buffer.from([0xff, 0xd8, 0xff])) : 0;
        this.files.set(path.slice('/object/'.length), body.subarray(Math.max(0, at)));
        return json(200, { Key: path, Id: 'x' });
      }
      if (path.startsWith('/object/') && req.method === 'DELETE') {
        for (const p of (JSON.parse(body.toString() || '{}').prefixes ?? []) as string[]) this.files.delete(`${path.slice('/object/'.length)}/${p}`);
        return json(200, []);
      }
      json(404, {});
    }).listen(port, '127.0.0.1');
  }
  stop() { this.server?.closeAllConnections(); this.server?.close(); }
}

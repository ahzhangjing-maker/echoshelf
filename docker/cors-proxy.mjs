import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';

const PORT = Number(process.env.ECHOSHELF_PROXY_PORT || 8787);
const ALLOW_LOCAL = process.env.ECHOSHELF_PROXY_ALLOW_LOCAL === '1';
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 30_000;
const MAX_BYTES = Number(process.env.ECHOSHELF_PROXY_MAX_BYTES || 250 * 1024 * 1024); // 250 MB streaming cap

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIp(ip) {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (version === 4) return isPrivateIpv4(clean);
  if (version === 6) {
    if (clean === '::1' || clean === '::') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(clean)) return true; // ULA fc00::/7
    if (/^fe[89ab][0-9a-f]:/.test(clean)) return true; // link-local fe80::/10
    const mapped = clean.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIpv4(mapped[1]);
    return false;
  }
  return true;
}

function isBlockedHostname(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

async function assertSafeTarget(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  if (!ALLOW_LOCAL) {
    if (isBlockedHostname(parsed.hostname)) {
      throw new Error('Local/internal hostnames are blocked');
    }
    const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(cleanHost)) {
      if (isPrivateIp(cleanHost)) {
        throw new Error('Private or loopback IP addresses are blocked');
      }
    } else {
      const records = await dns.lookup(cleanHost, { all: true });
      if (!records.length || records.some((r) => isPrivateIp(r.address))) {
        throw new Error('Target resolves to a private or loopback IP address');
      }
    }
  }
  return parsed;
}

async function fetchWithSafeRedirects(targetUrl, init) {
  let currentUrl = targetUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = await assertSafeTarget(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const upstream = await fetch(parsed.toString(), {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) return upstream;
        currentUrl = new URL(location, parsed).toString();
        continue;
      }
      return upstream;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects');
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (reqUrl.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Accept, Content-Type, Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      'Access-Control-Max-Age': '600',
    });
    res.end();
    return;
  }

  if (reqUrl.pathname !== '/__proxy') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const target = reqUrl.searchParams.get('url') || '';
  if (!target) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Missing url parameter');
    return;
  }

  try {
    const method = (req.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'POST'].includes(method)) {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }

    const forwardHeaders = {
      'User-Agent': 'EchoShelf-Proxy/2.15',
    };
    for (const key of ['authorization', 'accept', 'content-type', 'range']) {
      const val = req.headers[key];
      if (typeof val === 'string' && val) forwardHeaders[key] = val;
    }

    let body;
    if (method === 'POST') {
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > 10 * 1024 * 1024) {
          res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Request body too large');
          return;
        }
        chunks.push(buf);
      }
      if (chunks.length > 0) body = Buffer.concat(chunks);
    }

    const upstream = await fetchWithSafeRedirects(target, {
      method,
      headers: forwardHeaders,
      body,
    });

    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
      'X-EchoShelf-Proxy': '1',
    };
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const val = upstream.headers.get(name);
      if (val) headers[name] = val;
    }

    if (method === 'HEAD') {
      res.writeHead(upstream.status, headers);
      res.end();
      return;
    }

    const declaredLength = Number(upstream.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) {
      res.writeHead(413, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end('Upstream response too large');
      return;
    }

    res.writeHead(upstream.status, headers);
    if (!upstream.body) {
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    const onClientClose = () => {
      if (!res.writableEnded) {
        void reader.cancel().catch(() => {});
      }
    };
    res.once('close', onClientClose);
    let streamed = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        streamed += value.byteLength;
        if (streamed > MAX_BYTES) {
          await reader.cancel();
          res.destroy();
          return;
        }
        if (!res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength))) {
          await new Promise((resolve) => res.once('drain', resolve));
        }
      }
      res.end();
    } catch {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      if (!res.writableEnded) res.destroy();
    } finally {
      res.off('close', onClientClose);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /blocked|invalid|only http|credentials/i.test(message) ? 403 : 502;
    res.writeHead(status, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[echoshelf-proxy] listening on 127.0.0.1:${PORT} (allowLocal=${ALLOW_LOCAL})`);
});

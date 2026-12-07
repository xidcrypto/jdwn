import net from 'net';
import tls from 'tls';
import zlib from 'zlib';
import { Readable, PassThrough } from 'stream';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const BASE_HEADERS: Record<string, string> = {
  'User-Agent': UA,
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'sec-ch-ua': '"Chromium";v="126", "Google Chrome";v="126", "Not-A.Brand";v="99"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};

export interface FetchOpts {
  maxAttempts?: number;
  connectTimeoutMs?: number;
  tlsTimeoutMs?: number;
}

export interface FetchResult {
  status: number;
  headers: { get(key: string): string | null };
  body: string;
}

// ---------- util ----------

function decodeHtmlEntities(s: string): string {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'");
}

function absolutize(u: string, base: string): string {
  try {
    return new URL(decodeHtmlEntities(u), base).toString();
  } catch {
    return decodeHtmlEntities(u);
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const tryPart = (part: string): Record<string, unknown> | null => {
    try {
      const json = Buffer.from(
        String(part).replace(/-/g, '+').replace(/_/g, '/'),
        'base64',
      ).toString('utf8');
      const o = JSON.parse(json);
      if (o && typeof o === 'object' && (o.id || o.ti || o.exp)) return o;
    } catch {
      /* bukan JSON */
    }
    return null;
  };
  try {
    const parts = String(token).split('.');
    return tryPart(parts[0]) || tryPart(parts[1]) || null;
  } catch {
    return null;
  }
}

export function parseProxy(str?: string | null): URL | null {
  if (!str) return null;
  let s = String(str).trim();
  if (!s || s.startsWith('#')) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

export function maskProxy(url: string): string {
  try {
    const u = new URL(url);
    const auth = u.username ? `${decodeURIComponent(u.username)}:***@` : '';
    return `${u.protocol}//${auth}${u.host}`;
  } catch {
    return String(url);
  }
}

// ---------- HTTP via proxy (CONNECT -> TLS -> HTTP/1.1 manual) ----------

function connectViaSocks5(
  target: URL,
  proxyUrl: URL,
  opts: FetchOpts = {},
): Promise<net.Socket> {
  const connectTimeoutMs = opts.connectTimeoutMs || 20000;
  return new Promise((resolve, reject) => {
    const sock = net.connect(parseInt(proxyUrl.port, 10) || 1080, proxyUrl.hostname);
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error(`Proxy SOCKS5 timeout (${Math.round(connectTimeoutMs / 1000)} dtk)`));
    }, connectTimeoutMs);
    const fail = (msg: string) => {
      clearTimeout(timer);
      sock.destroy();
      reject(new Error(msg));
    };
    const hasAuth = !!proxyUrl.username;
    const methods = hasAuth ? [0x00, 0x02] : [0x00];
    let step = 0;
    let buf = Buffer.alloc(0);
    const sendConnect = () => {
      const host = Buffer.from(target.hostname);
      const port = parseInt(target.port, 10) || 443;
      const req = Buffer.concat([
        Buffer.from([0x05, 0x01, 0x00, 0x03, host.length]),
        host,
        Buffer.from([(port >> 8) & 0xff, port & 0xff]),
      ]);
      sock.write(req);
    };
    sock.on('connect', () => {
      sock.write(Buffer.from([0x05, methods.length, ...methods]));
    });
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      try {
        if (step === 0) {
          if (buf.length < 2) return;
          if (buf[0] !== 0x05) return fail('Respons SOCKS5 tak valid');
          const method = buf[1];
          buf = buf.slice(2);
          if (method === 0x02) {
            const u = Buffer.from(decodeURIComponent(proxyUrl.username));
            const p = Buffer.from(decodeURIComponent(proxyUrl.password));
            if (u.length > 255 || p.length > 255) return fail('Kredensial SOCKS5 terlalu panjang');
            sock.write(Buffer.concat([Buffer.from([0x01, u.length]), u, Buffer.from([p.length]), p]));
            step = 1;
          } else if (method === 0x00) {
            step = 2;
            sendConnect();
          } else {
            return fail('Proxy SOCKS5 menolak metode auth');
          }
        } else if (step === 1) {
          if (buf.length < 2) return;
          if (buf[0] !== 0x01 || buf[1] !== 0x00) return fail('Auth SOCKS5 gagal');
          buf = buf.slice(2);
          step = 2;
          sendConnect();
        } else if (step === 2) {
          if (buf.length < 4) return;
          if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(`SOCKS5 CONNECT gagal (kode ${buf[1]})`);
          const atyp = buf[3];
          const addrLen = atyp === 0x01 ? 4 : atyp === 0x03 ? buf[4] : atyp === 0x04 ? 16 : 0;
          if (buf.length < 6 + addrLen) return;
          clearTimeout(timer);
          sock.removeAllListeners('data');
          resolve(sock);
        }
      } catch (e) {
        fail((e as Error).message);
      }
    });
    sock.on('error', (e) => fail('Koneksi ke proxy gagal: ' + e.message));
  });
}

function connectViaProxy(target: URL, proxyUrl: URL, opts: FetchOpts = {}): Promise<net.Socket> {
  const connectTimeoutMs = opts.connectTimeoutMs || 20000;
  return new Promise((resolve, reject) => {
    const sock = net.connect(parseInt(proxyUrl.port, 10) || 80, proxyUrl.hostname);
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error(`Proxy CONNECT timeout (${Math.round(connectTimeoutMs / 1000)} dtk)`));
    }, connectTimeoutMs);
    sock.on('connect', () => {
      const tHost = target.hostname + ':' + (target.port || 443);
      let head = `CONNECT ${tHost} HTTP/1.1\r\nHost: ${tHost}\r\n`;
      if (proxyUrl.username) {
        const auth = Buffer.from(
          decodeURIComponent(proxyUrl.username) + ':' + decodeURIComponent(proxyUrl.password),
        ).toString('base64');
        head += `Proxy-Authorization: Basic ${auth}\r\n`;
      }
      head += 'Proxy-Connection: Keep-Alive\r\n\r\n';
      sock.write(head);
    });
    let buf = '';
    const onData = (chunk: Buffer) => {
      buf += chunk.toString('latin1');
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const status = parseInt(buf.slice(0, buf.indexOf('\r\n')).split(' ')[1], 10);
      sock.removeListener('data', onData);
      clearTimeout(timer);
      if (status >= 200 && status < 300) resolve(sock);
      else {
        sock.destroy();
        reject(new Error(`Proxy menolak CONNECT (HTTP ${status})`));
      }
    };
    sock.on('data', onData);
    sock.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error('Koneksi ke proxy gagal: ' + e.message));
    });
  });
}

async function createTunnel(target: URL, proxyUrl: URL, opts: FetchOpts = {}): Promise<tls.TLSSocket> {
  const plainSock = proxyUrl.protocol.startsWith('socks')
    ? await connectViaSocks5(target, proxyUrl, opts)
    : await connectViaProxy(target, proxyUrl, opts);
  const tlsTimeoutMs = opts.tlsTimeoutMs || 20000;
  const tlsSock = await new Promise<tls.TLSSocket>((resolve, reject) => {
    const s = tls.connect({ socket: plainSock, servername: target.hostname }, () => resolve(s));
    s.on('error', (e: Error) => reject(new Error('TLS handshake gagal: ' + e.message)));
    s.setTimeout(tlsTimeoutMs, () => {
      s.destroy();
      reject(new Error(`TLS handshake timeout (${Math.round(tlsTimeoutMs / 1000)} dtk)`));
    });
  });
  tlsSock.setTimeout(0);
  return tlsSock;
}

function dechunk(buf: Buffer): Buffer {
  const out: Buffer[] = [];
  let i = 0;
  for (;;) {
    const j = buf.indexOf('\r\n', i);
    if (j === -1) throw new Error('Respons chunked tak lengkap');
    const size = parseInt(buf.slice(i, j).toString('latin1').split(';')[0].trim(), 16);
    if (Number.isNaN(size)) throw new Error('Ukuran chunk tak valid');
    i = j + 2;
    if (size === 0) break;
    out.push(buf.slice(i, i + size));
    i += size + 2;
  }
  return Buffer.concat(out);
}

function makeDechunker(onData: (d: Buffer) => void) {
  let buf = Buffer.alloc(0);
  let state: 'size' | 'data' | 'crlf' = 'size';
  let need = 0;
  let done = false;
  return {
    push(chunk: Buffer) {
      if (done) return;
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (state === 'size') {
          const j = buf.indexOf('\r\n');
          if (j === -1) return;
          const size = parseInt(buf.slice(0, j).toString('latin1').split(';')[0].trim(), 16);
          if (Number.isNaN(size)) throw new Error('Chunk tak valid');
          buf = buf.slice(j + 2);
          if (size === 0) {
            done = true;
            return;
          }
          need = size;
          state = 'data';
        } else if (state === 'data') {
          if (buf.length < need) return;
          onData(buf.slice(0, need));
          buf = buf.slice(need);
          state = 'crlf';
        } else {
          if (buf.length < 2) return;
          buf = buf.slice(2);
          state = 'size';
        }
      }
    },
    end() {
      if (!done) throw new Error('Stream terpotong');
    },
  };
}

async function fetchTextViaProxy(
  url: string,
  headers: Record<string, string>,
  proxyUrl: URL,
  opts: FetchOpts = {},
): Promise<FetchResult> {
  const maxAttempts = opts.maxAttempts || 6;
  const target = new URL(url);
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let tlsSock: tls.TLSSocket | null = null;
    try {
      tlsSock = await createTunnel(target, proxyUrl, opts);
      return await httpOverTls(tlsSock, target, headers);
    } catch (e) {
      lastErr = e as Error;
      try {
        if (tlsSock) tlsSock.destroy();
      } catch {
        /* abaikan */
      }
      if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  throw lastErr ?? new Error('Proxy gagal');
}

function httpOverTls(
  tlsSock: tls.TLSSocket,
  target: URL,
  headers: Record<string, string>,
): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const path = target.pathname + target.search;
    let head = `GET ${path} HTTP/1.1\r\nHost: ${target.hostname}\r\n`;
    for (const [k, v] of Object.entries(headers)) head += `${k}: ${v}\r\n`;
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'accept-encoding')) {
      head += 'Accept-Encoding: gzip, deflate\r\n';
    }
    head += 'Connection: close\r\n\r\n';

    const timer = setTimeout(() => {
      tlsSock.destroy();
      reject(new Error('Request timeout (30 dtk)'));
    }, 30000);
    const chunks: Buffer[] = [];
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        const raw = Buffer.concat(chunks);
        const hEnd = raw.indexOf('\r\n\r\n');
        if (hEnd === -1) throw new Error('Header respons tak lengkap');
        const hLines = raw.slice(0, hEnd).toString('latin1').split('\r\n');
        const status = parseInt(hLines[0].split(' ')[1], 10);
        const h: Record<string, string> = {};
        for (const ln of hLines.slice(1)) {
          const ci = ln.indexOf(':');
          if (ci > 0) h[ln.slice(0, ci).trim().toLowerCase()] = ln.slice(ci + 1).trim();
        }
        let body: Buffer = raw.slice(hEnd + 4);
        if ((h['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
          body = dechunk(body);
        } else if (h['content-length'] && body.length < parseInt(h['content-length'], 10)) {
          throw new Error(`Body terpotong (${body.length}/${h['content-length']} bytes)`);
        }
        if (body.length === 0 && status === 200) throw new Error('Body kosong');
        const enc = (h['content-encoding'] || '').toLowerCase();
        try {
          if (enc.includes('gzip')) body = zlib.gunzipSync(body);
          else if (enc.includes('deflate')) body = zlib.inflateSync(body);
          else if (enc.includes('br')) body = zlib.brotliDecompressSync(body);
        } catch {
          /* pakai body mentah */
        }
        resolve({
          status,
          headers: { get: (k: string) => h[String(k).toLowerCase()] ?? null },
          body: body.toString('utf8'),
        });
      } catch (e) {
        reject(e);
      }
    };
    tlsSock.on('data', (c) => chunks.push(c));
    tlsSock.on('end', done);
    tlsSock.on('close', done);
    tlsSock.on('error', (e) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        reject(e);
      }
    });
    tlsSock.write(head);
  });
}

async function fetchTextDirect(url: string, headers: Record<string, string>): Promise<FetchResult> {
  const res = await fetch(url, { headers, redirect: 'manual' });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

export async function fetchText(
  url: string,
  headers: Record<string, string> = {},
  proxyUrl?: string | null,
  opts: FetchOpts = {},
): Promise<FetchResult> {
  const merged = { ...BASE_HEADERS, ...headers };
  const pu = proxyUrl ? parseProxy(proxyUrl) : null;
  const r = pu
    ? await fetchTextViaProxy(url, merged, pu, opts)
    : await fetchTextDirect(url, merged);
  const srv = r.headers.get('server') || '?';
  if ([401, 403, 429].includes(r.status)) {
    const snippet = r.body
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    const e = new Error(`HTTP ${r.status} dari ${srv}: "${snippet}"`) as Error & { status?: number };
    e.status = r.status;
    throw e;
  }
  return r;
}

// ---------- probe & cache manifest ----------

const VIDEO_EXT_RE = /\.(mp4|m3u8|webm|mov|mpd)(\?|#|$)/i;
const DIRECT_EXT_RE = /\.(mp4|m3u8|webm|mov)(\?|#|$)/i;

export type ResolveSource =
  | 'jwplyr'
  | 'direct'
  | 'acemgi'
  | 'slicedrivp'
  | 'videy-floki'
  | 'slicedrive'
  | 'aceimp'
  | 'generic-html'
  | 'unknown';

export interface ProbeResult {
  ok: boolean;
  status: number;
  contentType: string;
  sizeBytes: number | null;
  acceptRanges: boolean;
  isHtml: boolean;
  isVideo: boolean;
  isHls: boolean;
}

const MANIFEST_TTL_MS = 4 * 60 * 60 * 1000; // 4 jam (sesuai Cache-Control: max-age=14400)
const manifestCache = new Map<string, { exp: number; byId: Map<string, string> }>();

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function parseSizeFromHeaders(
  status: number,
  contentRange: string | null,
  contentLength: string | null,
): number | null {
  if (contentRange) {
    const m = /\/(\d+)$/.exec(contentRange.trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }
  if (status === 200 && contentLength) {
    const n = parseInt(contentLength.trim(), 10);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

function isMediaContentType(ct: string, url: string): { isVideo: boolean; isHls: boolean; isHtml: boolean } {
  const lower = ct.toLowerCase().split(';')[0].trim();
  const isHtml = lower === 'text/html' || lower === 'application/xhtml+xml';
  if (isHtml) return { isVideo: false, isHls: false, isHtml: true };
  const isM3u8Url = /\.m3u8(\?|#|$)/i.test(url);
  const isHls =
    lower === 'application/vnd.apple.mpegurl' ||
    lower === 'application/x-mpegurl' ||
    isM3u8Url;
  const isVideo =
    lower.startsWith('video/') ||
    (isHls && lower !== 'application/json') ||
    (lower === 'application/octet-stream' && VIDEO_EXT_RE.test(url));
  return { isVideo, isHls, isHtml };
}

/**
 * Verifikasi URL media dengan GET Range: bytes=0-0 (bukan HEAD, karena beberapa
 * host seperti aceimp/slicedrivp mengembalikan 404/403 pada HEAD).
 */
export async function probeVideo(
  videoUrl: string,
  referer?: string | null,
  proxyUrl?: string | null,
): Promise<ProbeResult> {
  const host = (() => {
    try {
      return new URL(videoUrl).hostname.toLowerCase();
    } catch {
      return '';
    }
  })();
  const isAceimg = /aceimg+\.com$|aaceimg\.com$/.test(host);
  const maxAttempts = isAceimg ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const pu = proxyUrl ? parseProxy(proxyUrl) : null;
    const reqHeaders: Record<string, string> = {
      'User-Agent': UA,
      Range: 'bytes=0-0',
      ...(referer ? { Referer: referer } : {}),
    };

    try {
      if (!pu) {
        const res = await fetch(videoUrl, {
          headers: reqHeaders,
          redirect: 'follow',
          signal: AbortSignal.timeout(20000),
        });
        try {
          await res.body?.cancel();
        } catch {
          /* abaikan */
        }
        const ct = res.headers.get('content-type') || '';
        const { isVideo, isHls, isHtml } = isMediaContentType(ct, videoUrl);
        const ok = (res.status === 200 || res.status === 206) && isVideo;
        if (!ok && res.status === 403 && attempt < maxAttempts) {
          await sleep(2500);
          continue;
        }
        return {
          ok,
          status: res.status,
          contentType: ct.split(';')[0].trim() || (isHls ? 'application/vnd.apple.mpegurl' : ''),
          sizeBytes: ok
            ? parseSizeFromHeaders(
                res.status,
                res.headers.get('content-range'),
                res.headers.get('content-length'),
              )
            : null,
          acceptRanges:
            res.status === 206 ||
            (res.headers.get('accept-ranges') || '').toLowerCase() === 'bytes',
          isHtml,
          isVideo,
          isHls,
        };
      }

      // Via proxy: buka stream sebentar untuk cek status & header lalu tutup.
      const streamRes = await openVideoStream(videoUrl, {
        referer: referer || undefined,
        range: 'bytes=0-0',
        proxyUrl,
      });
      try {
        streamRes.stream.destroy();
      } catch {
        /* abaikan */
      }
      const ct = streamRes.headers['content-type'] || '';
      const { isVideo, isHls, isHtml } = isMediaContentType(ct, videoUrl);
      const ok = (streamRes.status === 200 || streamRes.status === 206) && isVideo;
      return {
        ok,
        status: streamRes.status,
        contentType: ct.split(';')[0].trim(),
        sizeBytes: ok
          ? parseSizeFromHeaders(
              streamRes.status,
              streamRes.headers['content-range'] || null,
              streamRes.headers['content-length'] || null,
            )
          : null,
        acceptRanges:
          streamRes.status === 206 ||
          (streamRes.headers['accept-ranges'] || '').toLowerCase() === 'bytes',
        isHtml,
        isVideo,
        isHls,
      };
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 403 && attempt < maxAttempts) {
        await sleep(2500);
        continue;
      }
      return {
        ok: false,
        status: err.status || 0,
        contentType: '',
        sizeBytes: null,
        acceptRanges: false,
        isHtml: false,
        isVideo: false,
        isHls: false,
      };
    }
  }

  return {
    ok: false,
    status: 0,
    contentType: '',
    sizeBytes: null,
    acceptRanges: false,
    isHtml: false,
    isVideo: false,
    isHls: false,
  };
}

// ---------- ekstraksi utama ----------

function parseExpiresAt(videoUrl: string): string | null {
  const m = /\/(\d{10})(?:\/|$)/.exec(videoUrl);
  if (!m) return null;
  const d = new Date(parseInt(m[1], 10) * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface ExtractResult {
  videoId: string;
  title: string;
  videoUrl: string;
  expiresAt: string | null;
  thumb: string | null;
  source?: ResolveSource;
  contentType?: string | null;
  sizeBytes?: number | null;
  acceptRanges?: boolean;
  method?: string;
  warnings?: string[];
}

async function extractJwplyr(
  embedUrl: string,
  proxyUrl: string | null = null,
  opts: FetchOpts = {},
): Promise<ExtractResult> {
  const origin = new URL(embedUrl).origin;
  const videoId = new URL(embedUrl).pathname.split('/').filter(Boolean).pop() || '';

  let r = await fetchText(embedUrl, {}, proxyUrl, opts);
  if (r.status !== 200) throw new Error(`Halaman embed HTTP ${r.status}`);
  let m =
    r.body.match(/var\s+SRC\s*=\s*['"](\/ip129jk\?id=[^'"]+)['"]/) ||
    r.body.match(/['"](\/ip129jk\?id=[A-Za-z0-9]+&t=[A-Za-z0-9\-_.]+)['"]/) ||
    r.body.match(/(\/ip129jk\?[^'"<>\s]+)/);
  if (!m) throw new Error('Tidak menemukan URL /ip129jk (struktur halaman berubah?)');
  const innerUrl = absolutize(m[1], origin);

  r = await fetchText(innerUrl, { Referer: embedUrl }, proxyUrl, opts);
  if (r.status !== 200) throw new Error(`Inner player HTTP ${r.status}`);
  m =
    r.body.match(/<link[^>]+rel=["']prefetch["'][^>]+href=["']([^"']*stream\.php[^"']*)["']/i) ||
    r.body.match(/href=["']([^"']*stream\.php[^"']*)["']/i) ||
    r.body.match(
      /(?:playerPath|streamUrl|streamURL|videoUrl)\s*[:=]\s*["']([^"']*stream\.php[^"']*)["']/i,
    ) ||
    r.body.match(/(stream\.php\?[^'"<>\s]+)/);
  if (!m) throw new Error('Tidak menemukan URL stream.php (struktur halaman berubah?)');
  const streamUrl = absolutize(m[1], origin);
  const info = decodeJwtPayload(new URL(streamUrl).searchParams.get('t') || '');

  r = await fetchText(
    streamUrl,
    {
      Referer: innerUrl,
      'Sec-Fetch-Dest': 'iframe',
      'Sec-Fetch-Mode': 'nested-navigate',
      'Sec-Fetch-Site': 'same-origin',
    },
    proxyUrl,
    opts,
  );
  if (r.status >= 300 && r.status < 400) {
    throw new Error('stream.php me-redirect (token kedaluwarsa?)');
  }
  if (r.status !== 200) throw new Error(`stream.php HTTP ${r.status}`);
  const clean = r.body.replace(/\\"/g, '"').replace(/\\'/g, "'");

  const found: string[] = [];
  const pushAny = (u?: string) => {
    if (!u) return;
    const abs = absolutize(u.trim(), origin);
    if (/^https?:\/\//i.test(abs) && !found.includes(abs)) found.push(abs);
  };
  const pushExt = (u?: string) => {
    if (!u) return;
    const abs = absolutize(u.trim(), origin);
    if (/\.(mp4|m3u8|webm|mpd)(\?|#|$)/i.test(abs) && !found.includes(abs)) found.push(abs);
  };
  for (const src of [clean, r.body]) {
    for (const mm of src.matchAll(/<video[^>]+src=["']([^"']+)["']/gi)) pushAny(mm[1]);
    for (const mm of src.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)) pushAny(mm[1]);
    for (const mm of src.matchAll(/data-(?:src|file|video)=["']([^"']+)["']/gi)) pushAny(mm[1]);
    for (const mm of src.matchAll(/["'](https?:[^"'\s<>]+\.(?:mp4|m3u8|webm|mpd)[^"'\s<>]*)["']/gi))
      pushExt(mm[1]);
    for (const mm of src.matchAll(
      /(?:file|src|source|videoUrl|streamUrl)\s*[:=]\s*["']([^"']+\.(?:mp4|m3u8|webm|mpd)[^"']*)["']/gi,
    ))
      pushExt(mm[1]);
  }
  if (!found.length) throw new Error('URL video tidak ditemukan di HTML player');

  const videoUrl = found[0];
  return {
    videoId,
    title: (info && (info.ti as string)) || videoId,
    videoUrl,
    expiresAt: parseExpiresAt(videoUrl),
    thumb: info && info.im ? `https://i.jwplyr.com/image/${info.im}` : null,
    source: 'jwplyr',
    method: 'jwplyr /ip129jk -> stream.php',
  };
}

async function lookupManifest(
  origin: string,
  manifestPath: string,
  id: string,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<string | null> {
  const cacheKey = `${origin}${manifestPath}`;
  const now = Date.now();
  const cached = manifestCache.get(cacheKey);
  if (cached && cached.exp > now) {
    return cached.byId.get(id) ?? null;
  }

  const manifestUrl = `${origin}${manifestPath}?t=${now}`;
  const r = await fetchText(
    manifestUrl,
    { Accept: 'application/json', Referer: `${origin}/` },
    proxyUrl,
    opts,
  );
  if (r.status !== 200) return null;

  let data: { videos?: Array<{ id?: unknown; cdn?: unknown }> };
  try {
    data = JSON.parse(r.body);
  } catch {
    return null;
  }
  if (!Array.isArray(data?.videos)) return null;

  const byId = new Map<string, string>();
  for (const v of data.videos) {
    if (v && v.id != null && typeof v.cdn === 'string' && v.cdn) {
      byId.set(String(v.id), v.cdn);
    }
  }
  manifestCache.set(cacheKey, { exp: now + MANIFEST_TTL_MS, byId });
  return byId.get(id) ?? null;
}

async function resolveVideyFloki(
  input: URL,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<ExtractResult | null> {
  const id = input.pathname.split('/').filter(Boolean).pop() || '';
  if (!id) return null;

  for (const manifestPath of ['/floki.json', '/videos.json']) {
    try {
      const cdn = await lookupManifest(input.origin, manifestPath, id, proxyUrl, opts);
      if (!cdn) continue;
      const probe = await probeVideo(cdn, input.toString(), proxyUrl);
      if (!probe.ok) continue;
      return {
        videoId: id,
        title: id.replace(/\.[^.]+$/, '') || id,
        videoUrl: cdn,
        expiresAt: parseExpiresAt(cdn),
        thumb: null,
        source: manifestPath === '/floki.json' ? 'videy-floki' : 'slicedrive',
        contentType: probe.contentType || 'video/mp4',
        sizeBytes: probe.sizeBytes,
        acceptRanges: probe.acceptRanges,
        method: `${manifestPath.slice(1)} lookup on same origin, id == filename`,
        warnings: ['Tombol Download di halaman adalah iklan, diabaikan'],
      };
    } catch {
      /* coba manifest berikutnya */
    }
  }
  return null;
}

async function resolveAcemgi(
  input: URL,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<ExtractResult | null> {
  const parts = input.pathname.split('/').filter(Boolean);
  const id = parts.pop() || '';
  if (!id) return null;

  const candidate = `https://cdn.aceimg.com/${id}.mp4`;
  const probe = await probeVideo(candidate, input.toString(), proxyUrl);
  if (probe.ok) {
    return {
      videoId: id,
      title: id,
      videoUrl: candidate,
      expiresAt: null,
      thumb: null,
      source: 'acemgi',
      contentType: probe.contentType || 'video/mp4',
      sizeBytes: probe.sizeBytes,
      acceptRanges: probe.acceptRanges,
      method: 'acemgi /v/<id> -> cdn.aceimg.com/<id>.mp4',
      warnings: ['Tombol Download di halaman mengarah ke iklan, diabaikan'],
    };
  }

  // Fallback: baca <source> di halaman HTML
  const r = await fetchText(input.toString(), { Referer: input.toString() }, proxyUrl, opts);
  if (r.status === 200) {
    const m = r.body.match(/<source[^>]+src=["']([^"']+\.(?:mp4|m3u8|webm)[^"']*)["']/i);
    if (m) {
      const abs = absolutize(m[1], input.toString());
      const p2 = await probeVideo(abs, input.toString(), proxyUrl);
      if (p2.ok) {
        return {
          videoId: id,
          title: id,
          videoUrl: abs,
          expiresAt: null,
          thumb: null,
          source: 'acemgi',
          contentType: p2.contentType || 'video/mp4',
          sizeBytes: p2.sizeBytes,
          acceptRanges: p2.acceptRanges,
          method: 'acemgi HTML <source>',
          warnings: ['Tombol Download di halaman mengarah ke iklan, diabaikan'],
        };
      }
    }
  }
  return null;
}

async function resolveSlicedrivp(
  input: URL,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<ExtractResult> {
  const inputStr = input.toString();
  const id = input.pathname.split('/').filter(Boolean).pop() || 'video';

  // Coba dengan Referer URL itu sendiri; jika 403, coba Referer https://slicedrive.com/
  let r: FetchResult | null = null;
  for (const ref of [inputStr, 'https://slicedrive.com/']) {
    try {
      r = await fetchText(inputStr, { Referer: ref }, proxyUrl, opts);
      if (r.status === 200) break;
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 403 && ref === inputStr) continue;
      if (err.status === 403) {
        throw new Error('captcha_required: Halaman meminta verifikasi reCAPTCHA (403)');
      }
      throw e;
    }
  }
  if (!r || r.status !== 200) {
    throw new Error(`Halaman player HTTP ${r?.status ?? 403}`);
  }
  if (/lsrecap|recaptcha/i.test(r.body) && !/<source[^>]+src=/i.test(r.body)) {
    throw new Error('captcha_required: Halaman meminta verifikasi reCAPTCHA');
  }

  const m =
    r.body.match(/<source[^>]+src=["']([^"']+\.(?:mp4|m3u8|webm)[^"']*)["']/i) ||
    r.body.match(/<video[^>]+src=["']([^"']+\.(?:mp4|m3u8|webm)[^"']*)["']/i);
  if (!m) {
    throw new Error('URL video tidak ditemukan di halaman player slicedrivp');
  }
  const videoUrl = absolutize(m[1], inputStr);
  const probe = await probeVideo(videoUrl, inputStr, proxyUrl);
  if (!probe.ok) {
    throw new Error(`Video slicedrivp tidak valid (HTTP ${probe.status})`);
  }

  return {
    videoId: id.replace(/\.[^.]+$/, '') || id,
    title: id.replace(/\.[^.]+$/, '') || id,
    videoUrl,
    expiresAt: parseExpiresAt(videoUrl),
    thumb: null,
    source: 'slicedrivp',
    contentType: probe.contentType || 'video/mp4',
    sizeBytes: probe.sizeBytes,
    acceptRanges: probe.acceptRanges,
    method: 'slicedrivp HTML <source> dengan Referer wajib',
  };
}

async function resolveAceimp(
  input: URL,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<ExtractResult> {
  const fParam = input.searchParams.get('f') || '';
  const pathLast = input.pathname.split('/').filter(Boolean).pop() || '';
  const rawId = (fParam || pathLast).replace(/\.[^.]+$/, '');
  const inputStr = input.toString();

  // Cek langsung bila URL adalah file MP4 langsung (bukan halaman ?f=)
  if (!fParam && DIRECT_EXT_RE.test(input.pathname)) {
    const directProbe = await probeVideo(inputStr, inputStr, proxyUrl);
    if (directProbe.ok) {
      return {
        videoId: rawId,
        title: rawId,
        videoUrl: inputStr,
        expiresAt: null,
        thumb: null,
        source: 'aceimp',
        contentType: directProbe.contentType || 'video/mp4',
        sizeBytes: directProbe.sizeBytes,
        acceptRanges: directProbe.acceptRanges,
        method: 'aceimp direct',
      };
    }
  }

  // Ambil HTML; jebakan aceimp: GET 200 bisa mengembalikan <source> video pengganti generik
  // yang nama filenya berbeda dari ID yang diminta.
  const r = await fetchText(inputStr, { Referer: inputStr }, proxyUrl, opts);
  if (r.status === 404) {
    throw new Error('not_found: File dihapus atau kedaluwarsa (CDN HTTP 404)');
  }
  if (r.status >= 300 && r.status < 400) {
    throw new Error('not_found: File dihapus atau kedaluwarsa (redirect ke iklan)');
  }
  if (r.status === 200) {
    const m = r.body.match(/<source[^>]+src=["']([^"']+\.mp4[^"']*)["']/i);
    if (m) {
      const candidate = absolutize(m[1], inputStr);
      const candFile = new URL(candidate).pathname.split('/').pop() || '';
      const candBase = candFile.replace(/\.[^.]+$/, '');
      if (rawId && candBase !== rawId) {
        throw new Error(
          `not_found: File ${rawId} sudah dihapus/kedaluwarsa (host mengembalikan video pengganti ${candFile})`,
        );
      }
      const probe = await probeVideo(candidate, inputStr, proxyUrl);
      if (probe.ok) {
        return {
          videoId: rawId || candBase,
          title: rawId || candBase,
          videoUrl: candidate,
          expiresAt: null,
          thumb: null,
          source: 'aceimp',
          contentType: probe.contentType || 'video/mp4',
          sizeBytes: probe.sizeBytes,
          acceptRanges: probe.acceptRanges,
          method: 'aceimp HTML <source> terverifikasi ID',
        };
      }
    }
  }
  throw new Error('not_found: File dihapus atau tidak ditemukan (404)');
}

async function extractGenericHtml(
  input: URL,
  proxyUrl: string | null,
  opts: FetchOpts,
): Promise<ExtractResult> {
  const inputStr = input.toString();
  const r = await fetchText(inputStr, { Referer: inputStr }, proxyUrl, opts);
  if (r.status === 404) throw new Error('not_found: Halaman tidak ditemukan (HTTP 404)');
  if (r.status !== 200) throw new Error(`Halaman mengembalikan HTTP ${r.status}`);

  // Jika ternyata halaman embed jwplyr
  if (/\/ip129jk\?id=/.test(r.body)) {
    return extractJwplyr(inputStr, proxyUrl, opts);
  }

  const candidates: string[] = [];
  const push = (u?: string) => {
    if (!u) return;
    const unescaped = u.trim().replace(/\\\//g, '/').replace(/\\u002F/gi, '/');
    const abs = absolutize(unescaped, inputStr);
    if (/^https?:\/\//i.test(abs) && !candidates.includes(abs)) candidates.push(abs);
  };

  const normalizedBody = r.body
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\//g, '/');

  for (const src of [r.body, normalizedBody]) {
    for (const mm of src.matchAll(/<video[^>]+src=["']([^"']+)["']/gi)) push(mm[1]);
    for (const mm of src.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)) push(mm[1]);
    for (const mm of src.matchAll(
      /<meta[^>]+(?:property|name)=["'](?:og:video(?::url|:secure_url)?|twitter:player:stream)["'][^>]+content=["']([^"']+)["']/gi,
    ))
      push(mm[1]);
    for (const mm of src.matchAll(/data-(?:src|file|video|url)=["']([^"']+)["']/gi)) push(mm[1]);
    for (const mm of src.matchAll(
      /(?:"contentUrl"|file|src|source|videoUrl|streamUrl|hls|mp4)\s*[:=]\s*["']([^"']+\.(?:mp4|m3u8|webm|mov)[^"']*)["']/gi,
    ))
      push(mm[1]);
    for (const mm of src.matchAll(/["'](https?:[^"'\s<>]+\.(?:mp4|m3u8|webm|mov)[^"'\s<>]*)["']/gi))
      push(mm[1]);
  }

  const titleMatch = r.body.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';
  const id = input.pathname.split('/').filter(Boolean).pop() || 'video';

  for (const cand of candidates) {
    const probe = await probeVideo(cand, inputStr, proxyUrl);
    if (probe.ok) {
      return {
        videoId: id.replace(/\.[^.]+$/, '') || id,
        title: rawTitle || id.replace(/\.[^.]+$/, '') || id,
        videoUrl: cand,
        expiresAt: parseExpiresAt(cand),
        thumb: null,
        source: 'generic-html',
        contentType: probe.contentType || 'video/mp4',
        sizeBytes: probe.sizeBytes,
        acceptRanges: probe.acceptRanges,
        method: 'generic HTML parser + Range probe',
      };
    }
  }

  throw new Error('URL video tidak ditemukan atau tidak valid di halaman');
}

export async function resolveVideoUrl(
  embedUrl: string,
  proxyUrl: string | null = null,
  opts: FetchOpts = {},
): Promise<ExtractResult> {
  const input = new URL(embedUrl);
  const host = input.hostname.toLowerCase();

  // 1. jwplyr (parser khusus /ip129jk -> stream.php)
  if (host === 'jwplyr.com' || host.endsWith('.jwplyr.com')) {
    return extractJwplyr(embedUrl, proxyUrl, opts);
  }

  // 2. aceimp (cek jebakan video pengganti generik / 404)
  if (host === 'aceimp.com' || host.endsWith('.aceimp.com')) {
    return resolveAceimp(input, proxyUrl, opts);
  }

  // 3. acemgi (/v/<id> -> cdn.aceimg.com/<id>.mp4)
  if (host.includes('acemgi') && input.pathname.includes('/v/')) {
    const res = await resolveAcemgi(input, proxyUrl, opts);
    if (res) return res;
  }

  // 4. slicedrivp / slicedrive (wajib Referer + cek manifest jika ada)
  if (host.includes('slicedrivp') || host.includes('slicedrive') || host.includes('slicedrivi')) {
    if (host.includes('slicedrive.') || input.hash.startsWith('#/')) {
      const fromManifest = await resolveVideyFloki(input, proxyUrl, opts);
      if (fromManifest) return fromManifest;
    }
    return resolveSlicedrivp(input, proxyUrl, opts);
  }

  // 5. videy / videy-clone (manifest /floki.json per host)
  if (/videy/i.test(host)) {
    const fromManifest = await resolveVideyFloki(input, proxyUrl, opts);
    if (fromManifest) return fromManifest;
  }

  // 6. URL berakhiran .mp4/.m3u8/.webm/.mov -> uji langsung dengan GET Range: bytes=0-0
  //    Jika ternyata text/html, lanjutkan ke manifest/HTML parser!
  if (DIRECT_EXT_RE.test(input.pathname)) {
    const probe = await probeVideo(embedUrl, embedUrl, proxyUrl);
    if (probe.ok) {
      const id = input.pathname.split('/').filter(Boolean).pop() || 'video';
      return {
        videoId: id.replace(/\.[^.]+$/, '') || id,
        title: id.replace(/\.[^.]+$/, '') || id,
        videoUrl: embedUrl,
        expiresAt: parseExpiresAt(embedUrl),
        thumb: null,
        source: 'direct',
        contentType: probe.contentType || 'video/mp4',
        sizeBytes: probe.sizeBytes,
        acceptRanges: probe.acceptRanges,
        method: 'direct Range probe',
      };
    }
    if (probe.status === 404) {
      throw new Error('not_found: File video tidak ditemukan (HTTP 404)');
    }
    // Jika text/html, coba /floki.json dulu sebelum fallback HTML
    if (probe.isHtml) {
      const fromManifest = await resolveVideyFloki(input, proxyUrl, opts);
      if (fromManifest) return fromManifest;
    }
  }

  // 7. Fallback generik HTML
  return extractGenericHtml(input, proxyUrl, opts);
}

export async function extractVideoUrl(
  embedUrl: string,
  proxyUrl: string | null = null,
  opts: FetchOpts = {},
): Promise<ExtractResult> {
  return resolveVideoUrl(embedUrl, proxyUrl, opts);
}

// ---------- streaming video (untuk /api/download) ----------

export interface VideoStream {
  status: number;
  headers: Record<string, string | undefined>;
  stream: Readable;
}

function headersToRecord(h: Headers): Record<string, string | undefined> {
  return {
    'content-type': h.get('content-type') || 'video/mp4',
    'content-length': h.get('content-length') || undefined,
    'content-range': h.get('content-range') || undefined,
    'accept-ranges': h.get('accept-ranges') || 'bytes',
  };
}

export async function openVideoStream(
  videoUrl: string,
  {
    referer,
    range,
    proxyUrl,
    headers,
  }: {
    referer?: string;
    range?: string | null;
    proxyUrl?: string | null;
    headers?: Record<string, string>;
  } = {},
): Promise<VideoStream> {
  const target = new URL(videoUrl);
  const reqHeaders: Record<string, string> = {
    'User-Agent': UA,
    Referer: referer || 'https://jwplyr.com/',
    'Accept-Encoding': 'identity',
    ...(headers || {}),
    ...(range ? { Range: range } : {}),
  };
  const pu = proxyUrl ? parseProxy(proxyUrl) : null;

  if (!pu) {
    const res = await fetch(videoUrl, { headers: reqHeaders, redirect: 'follow' });
    if (res.status !== 200 && res.status !== 206) {
      const e = new Error(`Video HTTP ${res.status}`) as Error & { status?: number };
      e.status = res.status;
      throw e;
    }
    return {
      status: res.status,
      headers: headersToRecord(res.headers),
      stream: Readable.fromWeb(res.body as never),
    };
  }

  const tlsSock = await createTunnel(target, pu);
  return await new Promise<VideoStream>((resolve, reject) => {
    let head = `GET ${target.pathname + target.search} HTTP/1.1\r\nHost: ${target.hostname}\r\n`;
    for (const [k, v] of Object.entries(reqHeaders)) head += `${k}: ${v}\r\n`;
    head += 'Connection: close\r\n\r\n';

    const timer = setTimeout(() => {
      tlsSock.destroy();
      reject(new Error('Timeout buka stream video'));
    }, 30000);
    const out = new PassThrough();
    let headerBuf: Buffer | null = Buffer.alloc(0);
    let headerDone = false;
    let dechunker: ReturnType<typeof makeDechunker> | null = null;
    let settled = false;
    const settle = (fn: () => void) => {
      if (!settled) {
        settled = true;
        fn();
      }
    };

    tlsSock.on('data', (chunk) => {
      try {
        let c = chunk;
        if (!headerDone) {
          headerBuf = Buffer.concat([headerBuf as Buffer, c]);
          const hEnd = headerBuf.indexOf('\r\n\r\n');
          if (hEnd === -1) return;
          headerDone = true;
          clearTimeout(timer);
          const hLines = headerBuf.slice(0, hEnd).toString('latin1').split('\r\n');
          const status = parseInt(hLines[0].split(' ')[1], 10);
          const rh: Record<string, string> = {};
          for (const ln of hLines.slice(1)) {
            const ci = ln.indexOf(':');
            if (ci > 0) rh[ln.slice(0, ci).trim().toLowerCase()] = ln.slice(ci + 1).trim();
          }
          if (status !== 200 && status !== 206) {
            const e = new Error(`Video HTTP ${status}`) as Error & { status?: number };
            e.status = status;
            tlsSock.destroy();
            reject(e);
            return;
          }
          if ((rh['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
            dechunker = makeDechunker((d) => out.write(d));
          }
          settle(() =>
            resolve({
              status,
              headers: {
                'content-type': rh['content-type'] || 'video/mp4',
                'content-length': rh['content-length'],
                'content-range': rh['content-range'],
                'accept-ranges': rh['accept-ranges'] || 'bytes',
              },
              stream: out,
            }),
          );
          c = headerBuf.slice(hEnd + 4);
          headerBuf = null;
          if (c.length === 0) return;
        }
        if (dechunker) dechunker.push(c);
        else out.write(c);
      } catch (e) {
        out.destroy(e as Error);
      }
    });
    const endOut = () => {
      try {
        if (dechunker) dechunker.end();
      } catch {
        /* abaikan */
      }
      out.end();
    };
    tlsSock.on('end', endOut);
    tlsSock.on('close', endOut);
    tlsSock.on('error', (e) => out.destroy(e));
    tlsSock.write(head);
  });
}

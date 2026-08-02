/**
 * Local dev server for 投资一览表
 * - Serves static files from the project root
 * - /api/quote?symbols=AAPL,MSFT  →  proxies Yahoo Finance v8 (no CORS, no API key)
 */

const http   = require('http');
const https  = require('https');
const net    = require('net');
const tls    = require('tls');
const fs     = require('fs');
const path   = require('path');
const { execSync } = require('child_process');
const disclosureHandler = require('../api/disclosures.js');
const disclosureSummaryHandler = require('../api/disclosure-summary.js');
const { createMarketHandlers, YAHOO_HEADERS } = require('../api/_market.js');

// ── Detect system proxy ────────────────────────────────────────────────────
function detectSystemProxy() {
    // 1. Honour env vars if already set
    const fromEnv = process.env.HTTPS_PROXY || process.env.HTTP_PROXY
                 || process.env.https_proxy || process.env.http_proxy;
    if (fromEnv) {
        const u = new URL(fromEnv);
        return { host: u.hostname, port: parseInt(u.port) || 8080 };
    }
    // 2. Read macOS system proxy via scutil
    try {
        const raw  = execSync('scutil --proxy 2>/dev/null', { encoding: 'utf8' });
        const host = (raw.match(/HTTPSProxy\s*:\s*(\S+)/) || raw.match(/HTTPProxy\s*:\s*(\S+)/))?.[1];
        const port = parseInt((raw.match(/HTTPSPort\s*:\s*(\d+)/) || raw.match(/HTTPPort\s*:\s*(\d+)/))?.[1]);
        if (host && port) return { host, port };
    } catch {}
    return null;
}

const PROXY = detectSystemProxy();
if (PROXY) console.log(`[proxy] ${PROXY.host}:${PROXY.port}`);
else       console.log('[proxy] none — connecting directly');

// ── Decode HTTP chunked transfer encoding ─────────────────────────────────
function decodeChunked(raw) {
    let result = '';
    let pos = 0;
    while (pos < raw.length) {
        const nl = raw.indexOf('\r\n', pos);
        if (nl === -1) break;
        const size = parseInt(raw.slice(pos, nl), 16);
        if (isNaN(size) || size === 0) break;
        pos = nl + 2;
        result += raw.slice(pos, pos + size);
        pos += size + 2; // skip trailing \r\n after chunk data
    }
    return result;
}

// ── HTTPS via HTTP CONNECT tunnel (respects macOS system proxy) ────────────
function httpsGet(targetHost, targetPort, reqPath, headers, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
        function onSocket(socket) {
            const tlsSock = tls.connect({ socket, servername: targetHost }, () => {
                const reqLine = [
                    `GET ${reqPath} HTTP/1.1`,
                    `Host: ${targetHost}`,
                    ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
                    'Connection: close', '', ''
                ].join('\r\n');
                tlsSock.write(reqLine);
            });

            let buf = '';
            tlsSock.on('data',  d => buf += d.toString());
            tlsSock.on('error', reject);
            tlsSock.setTimeout(timeoutMs, () => {
                tlsSock.destroy();
                reject(new Error('upstream timeout'));
            });
            tlsSock.on('end', () => {
                const bodyIdx = buf.indexOf('\r\n\r\n');
                if (bodyIdx === -1) return reject(new Error('Bad HTTP response'));
                const headerSection = buf.slice(0, bodyIdx);
                const status = Number((headerSection.match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/) || [])[1]);
                if (!Number.isFinite(status) || status < 200 || status >= 300) {
                    return reject(new Error(`Upstream request failed (${status || 'unknown'})`));
                }
                let body = buf.slice(bodyIdx + 4);
                if (/transfer-encoding:\s*chunked/i.test(headerSection)) {
                    body = decodeChunked(body);
                }
                resolve(body);
            });
            socket.on('error', reject);
        }

        if (PROXY) {
            // Tunnel via HTTP CONNECT
            const tunnel = net.connect(PROXY.port, PROXY.host, () => {
                tunnel.write(`CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n\r\n`);
            });
            let head = '';
            tunnel.on('data', chunk => {
                head += chunk.toString();
                if (!head.includes('\r\n\r\n')) return;
                tunnel.removeAllListeners('data');
                if (!head.startsWith('HTTP/1.1 200') && !head.startsWith('HTTP/1.0 200'))
                    return reject(new Error('CONNECT failed: ' + head.slice(0, 80)));
                onSocket(tunnel);
            });
            tunnel.on('error', reject);
            tunnel.setTimeout(timeoutMs, () => { tunnel.destroy(); reject(new Error('proxy timeout')); });
        } else {
            // Direct connection
            onSocket(net.connect(targetPort, targetHost));
        }
    });
}

const PORT    = parseInt(process.env.PORT) || 8080;
const HOST    = '127.0.0.1';
const ROOT    = path.resolve(__dirname, '..');
const MIME    = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.ico':'image/x-icon' };
const STATIC_FILES = new Set(['index.html', 'assets/accessibility.js']);

function resolveStaticFile(pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); }
    catch { return null; }
    if (decoded.includes('\0')) return null;
    const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    if (!STATIC_FILES.has(relative)) return null;
    const filePath = path.resolve(ROOT, relative);
    return filePath.startsWith(`${ROOT}${path.sep}`) ? filePath : null;
}

async function localFetchJson(rawUrl, timeoutMs) {
    const target = new URL(rawUrl);
    const body = await httpsGet(
        target.hostname,
        Number(target.port) || 443,
        `${target.pathname}${target.search}`,
        { ...YAHOO_HEADERS, 'Accept-Encoding': 'identity' },
        timeoutMs,
    );
    return JSON.parse(body);
}

const marketHandlers = createMarketHandlers({ fetchJson: localFetchJson });
const apiHandlers = {
    '/api/quote': marketHandlers.quote,
    '/api/history': marketHandlers.history,
    '/api/ohlc': marketHandlers.ohlc,
    '/api/sector': marketHandlers.sector,
    '/api/disclosures': disclosureHandler,
    '/api/disclosure-summary': disclosureSummaryHandler,
};

function prepareApiResponse(req, res, url) {
    req.query = Object.fromEntries(url.searchParams.entries());
    res.status = code => {
        res.statusCode = code;
        return res;
    };
    res.json = payload => {
        if (!res.getHeader('Content-Type')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify(payload));
    };
}

// ── HTTP server ─────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
    const url     = new URL(req.url, `http://localhost:${PORT}`);
    const pathname = url.pathname;

    const apiHandler = apiHandlers[pathname];
    if (apiHandler) {
        prepareApiResponse(req, res, url);
        try {
            return await apiHandler(req, res);
        } catch (error) {
            console.error(`[api] ${pathname}:`, error.message);
            if (!res.headersSent) res.statusCode = 500;
            if (!res.writableEnded) {
                return res.json({ error: 'Internal server error' });
            }
            return;
        }
    }

    // ── Static file server ────────────────────────────────────────────────
    const filePath = resolveStaticFile(pathname);
    if (!filePath) {
        res.writeHead(404); return res.end('Not found');
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(err.code === 'ENOENT' ? 404 : 500);
            return res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        res.end(content);
    });
});

if (require.main === module) {
    server.listen(PORT, HOST, () => {
        console.log(`Server running at http://${HOST}:${PORT}`);
        console.log(`API proxy:    http://${HOST}:${PORT}/api/quote?symbols=AAPL,MSFT`);
    });
}

module.exports = { HOST, resolveStaticFile };

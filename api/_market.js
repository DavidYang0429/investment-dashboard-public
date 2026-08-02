'use strict';

const YAHOO_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    'Accept': 'application/json',
    'Referer': 'https://finance.yahoo.com/',
};

const SYMBOL_RE = /^[A-Z0-9.^=_-]{1,20}$/;
const HISTORY_SYMBOL_LIMIT = 24;
const SYMBOL_LIMIT = 32;
const REQUEST_TIMEOUT_MS = 8_000;
const HISTORY_INTERVALS = new Set(['1d', '1wk']);
const ALLOWED_INTERVALS = new Set(['5m', '15m', '60m', '1d', '1wk', '1mo']);
const RANGE_BY_INTERVAL = {
    '5m': '5d',
    '15m': '1mo',
    '60m': '6mo',
    '1d': '1y',
    '1wk': '2y',
    '1mo': '5y',
};

async function defaultFetchJson(url, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, {
            headers: YAHOO_HEADERS,
            signal: controller.signal,
        });
        if (!response.ok) {
            throw new Error(`Yahoo request failed (${response.status})`);
        }
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

function firstQueryValue(value) {
    return Array.isArray(value) ? value[0] : value;
}

function parseSymbols(raw, limit = SYMBOL_LIMIT) {
    const values = String(firstQueryValue(raw) || '')
        .split(',')
        .map(symbol => symbol.trim().toUpperCase())
        .filter(Boolean);
    const symbols = [...new Set(values)];
    if (!symbols.length) return { error: 'symbols param required' };
    if (symbols.length > limit) return { error: `symbols supports at most ${limit} values` };
    if (symbols.some(symbol => !SYMBOL_RE.test(symbol))) {
        return { error: 'symbols contains an invalid value' };
    }
    return { symbols };
}

function parseSymbol(raw) {
    const symbol = String(firstQueryValue(raw) || '').trim().toUpperCase();
    if (!symbol) return { error: 'symbol required' };
    if (!SYMBOL_RE.test(symbol)) return { error: 'symbol is invalid' };
    return { symbol };
}

function yahooSymbol(symbol) {
    return symbol.replace(/\./g, '-');
}

function setCommonHeaders(res, cacheControl) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('Vary', 'Accept-Encoding');
}

function requireGet(req, res) {
    if (req.method === 'GET' || !req.method) return true;
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return false;
}

function upstreamFailure(res, message) {
    return res.status(502).json({ error: message });
}

async function mapWithConcurrency(items, worker, limit = 4) {
    const results = new Array(items.length);
    let cursor = 0;
    async function run() {
        while (cursor < items.length) {
            const index = cursor++;
            try {
                results[index] = { status: 'fulfilled', value: await worker(items[index]) };
            } catch (reason) {
                results[index] = { status: 'rejected', reason };
            }
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
}

function markPartialResponse(res, successCount, totalCount) {
    if (successCount > 0 && successCount < totalCount) {
        res.setHeader('X-Partial-Data', 'true');
    }
}

function createMarketHandlers(options = {}) {
    const fetchJson = options.fetchJson || defaultFetchJson;

    async function fetchQuote(symbol) {
        const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?interval=1d&range=1d`;
        const json = await fetchJson(url, REQUEST_TIMEOUT_MS);
        const result = json?.chart?.result?.[0];
        const meta = result?.meta;
        const price = Number(meta?.regularMarketPrice);
        if (!result || !Number.isFinite(price)) throw new Error('Quote unavailable');
        const previous = Number(meta.chartPreviousClose ?? meta.previousClose ?? price);
        const previousPrice = Number.isFinite(previous) ? previous : price;
        const change = +(price - previousPrice).toFixed(4);
        return {
            symbol,
            price,
            change,
            changePct: previousPrice ? +(change / previousPrice * 100).toFixed(4) : 0,
            name: meta.longName || meta.shortName || symbol,
        };
    }

    async function quote(req, res) {
        setCommonHeaders(res, 'public, s-maxage=15, stale-while-revalidate=60');
        if (!requireGet(req, res)) return;
        const parsed = parseSymbols(req.query?.symbols);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const results = await mapWithConcurrency(parsed.symbols, fetchQuote);
        const data = {};
        for (const result of results) {
            if (result.status === 'fulfilled') data[result.value.symbol] = result.value;
        }
        const count = Object.keys(data).length;
        markPartialResponse(res, count, parsed.symbols.length);
        if (!count) return upstreamFailure(res, 'Market quotes unavailable');
        return res.json(data);
    }

    async function fetchHistory(symbol, period1, period2, interval = '1d') {
        const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?interval=${interval}&period1=${period1}&period2=${period2}`;
        const json = await fetchJson(url, REQUEST_TIMEOUT_MS);
        const result = json?.chart?.result?.[0];
        if (!result) throw new Error('History unavailable');
        const timestamps = result.timestamp || [];
        const closes = result.indicators?.quote?.[0]?.close || [];
        const adjusted = result.indicators?.adjclose?.[0]?.adjclose || [];
        const rows = [];
        for (let index = 0; index < timestamps.length; index++) {
            const close = Number(closes[index]);
            if (!Number.isFinite(close)) continue;
            const adjustedValue = Number(adjusted[index]);
            const adjClose = Number.isFinite(adjustedValue) ? adjustedValue : close;
            rows.push({
                date: new Date(timestamps[index] * 1000).toISOString().slice(0, 10),
                close: +close.toFixed(4),
                adjClose: +adjClose.toFixed(4),
            });
        }
        if (!rows.length) throw new Error('History unavailable');
        return { symbol, rows };
    }

    async function history(req, res) {
        setCommonHeaders(res, 'public, s-maxage=3600, stale-while-revalidate=86400');
        if (!requireGet(req, res)) return;
        const parsed = parseSymbols(req.query?.symbols, HISTORY_SYMBOL_LIMIT);
        const from = String(firstQueryValue(req.query?.from) || '');
        const interval = String(firstQueryValue(req.query?.interval) || '1d');
        if (parsed.error || !from) {
            return res.status(400).json({ error: parsed.error || 'symbols and from params required' });
        }
        if (!HISTORY_INTERVALS.has(interval)) {
            return res.status(400).json({ error: 'interval is invalid' });
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
            return res.status(400).json({ error: 'from must use YYYY-MM-DD' });
        }
        const fromDate = new Date(`${from}T00:00:00Z`);
        const period1 = Math.floor(fromDate.getTime() / 1000);
        const period2 = Math.floor(Date.now() / 1000);
        if (!Number.isFinite(period1)
            || fromDate.toISOString().slice(0, 10) !== from
            || period1 < 0
            || period1 >= period2) {
            return res.status(400).json({ error: 'from date is out of range' });
        }

        const results = await mapWithConcurrency(
            parsed.symbols,
            symbol => fetchHistory(symbol, period1, period2, interval),
        );
        const data = {};
        for (const result of results) {
            if (result.status === 'fulfilled') data[result.value.symbol] = result.value.rows;
        }
        const count = Object.keys(data).length;
        markPartialResponse(res, count, parsed.symbols.length);
        if (!count) return upstreamFailure(res, 'Historical market data unavailable');
        return res.json(data);
    }

    async function ohlc(req, res) {
        setCommonHeaders(res, 'public, s-maxage=30, stale-while-revalidate=300');
        if (!requireGet(req, res)) return;
        const parsed = parseSymbol(req.query?.symbol);
        if (parsed.error) return res.status(400).json({ error: parsed.error });
        const interval = String(firstQueryValue(req.query?.interval) || '1d');
        if (!ALLOWED_INTERVALS.has(interval)) {
            return res.status(400).json({ error: 'interval is invalid' });
        }
        const range = RANGE_BY_INTERVAL[interval];
        const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(parsed.symbol))}?interval=${interval}&range=${range}`;
        try {
            const json = await fetchJson(url, REQUEST_TIMEOUT_MS);
            const result = json?.chart?.result?.[0];
            if (!result) return upstreamFailure(res, 'OHLC market data unavailable');
            const timestamps = result.timestamp || [];
            const quoteData = result.indicators?.quote?.[0] || {};
            const bars = [];
            for (let index = 0; index < timestamps.length; index++) {
                const open = Number(quoteData.open?.[index]);
                const high = Number(quoteData.high?.[index]);
                const low = Number(quoteData.low?.[index]);
                const close = Number(quoteData.close?.[index]);
                if (![open, high, low, close].every(Number.isFinite)) continue;
                bars.push({
                    time: timestamps[index],
                    open: +open.toFixed(4),
                    high: +high.toFixed(4),
                    low: +low.toFixed(4),
                    close: +close.toFixed(4),
                });
            }
            if (!bars.length) return upstreamFailure(res, 'OHLC market data unavailable');
            return res.json({ bars });
        } catch {
            return upstreamFailure(res, 'OHLC market data unavailable');
        }
    }

    async function fetchSector(symbol) {
        const normalizedYahooSymbol = yahooSymbol(symbol);
        const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(normalizedYahooSymbol)}&quotesCount=6&newsCount=0`;
        const json = await fetchJson(url, REQUEST_TIMEOUT_MS);
        const match = (json?.quotes || []).find(item =>
            String(item?.symbol || '').toUpperCase() === normalizedYahooSymbol,
        );
        if (!match) throw new Error('Sector unavailable');
        return { symbol, sector: match.sector || match.sectorDisp || 'Other' };
    }

    async function sector(req, res) {
        setCommonHeaders(res, 'public, s-maxage=86400, stale-while-revalidate=604800');
        if (!requireGet(req, res)) return;
        const parsed = parseSymbols(req.query?.symbols);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const results = await mapWithConcurrency(parsed.symbols, fetchSector);
        const data = {};
        for (const result of results) {
            if (result.status === 'fulfilled') data[result.value.symbol] = result.value.sector;
        }
        const count = Object.keys(data).length;
        markPartialResponse(res, count, parsed.symbols.length);
        if (!count) return upstreamFailure(res, 'Sector data unavailable');
        return res.json(data);
    }

    return { quote, history, ohlc, sector };
}

const handlers = createMarketHandlers();

module.exports = {
    ...handlers,
    createMarketHandlers,
    YAHOO_HEADERS,
};

/**
 * Vercel serverless function: /api/disclosures?symbols=AAPL,MSFT
 * Returns recent material SEC filings for current stock holdings.
 */

function secHeaders() {
    return {
        'User-Agent': process.env.SEC_USER_AGENT
            || 'investment-dashboard/1.0 (https://github.com/DavidYang0429/investment-dashboard)',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
    };
}

const RELEVANT_FORMS = new Set([
    '8-K', '8-K/A', '10-Q', '10-Q/A', '10-K', '10-K/A',
    '6-K', '6-K/A', '20-F', '20-F/A', '40-F', '40-F/A',
]);

const HIGH_SEVERITY_ITEMS = new Set([
    '1.02', '1.03', '2.04', '2.05', '2.06', '3.01', '4.02', '5.01', '5.02',
]);

const MEDIUM_SEVERITY_ITEMS = new Set([
    '1.01', '2.01', '2.02', '2.03', '3.02', '5.07', '7.01', '8.01',
]);

let tickerMapCache = null;
let tickerMapCachedAt = 0;

function normalizeTicker(symbol) {
    return String(symbol || '').trim().toUpperCase().replace('.', '-');
}

function filingSeverity(form, items) {
    if (items.some(item => HIGH_SEVERITY_ITEMS.has(item))) return 'high';
    if (items.some(item => MEDIUM_SEVERITY_ITEMS.has(item))) return 'medium';
    const normalized = String(form || '').replace('/A', '');
    return normalized === '8-K' ? 'medium' : 'standard';
}

async function loadTickerMap() {
    if (tickerMapCache && Date.now() - tickerMapCachedAt < 24 * 60 * 60 * 1000) return tickerMapCache;
    const response = await fetch('https://www.sec.gov/files/company_tickers_exchange.json', { headers: secHeaders() });
    if (!response.ok) throw new Error(`SEC ticker map request failed (${response.status})`);
    const payload = await response.json();
    const fields = Array.isArray(payload.fields) ? payload.fields : [];
    const cikIndex = fields.indexOf('cik');
    const nameIndex = fields.indexOf('name');
    const tickerIndex = fields.indexOf('ticker');
    const exchangeIndex = fields.indexOf('exchange');
    const map = new Map();
    for (const row of payload.data || []) {
        const ticker = normalizeTicker(row[tickerIndex]);
        const cik = Number(row[cikIndex]);
        if (!ticker || !Number.isFinite(cik)) continue;
        map.set(ticker, {
            cik,
            name: row[nameIndex] || ticker,
            exchange: row[exchangeIndex] || '',
        });
    }
    tickerMapCache = map;
    tickerMapCachedAt = Date.now();
    return map;
}

async function fetchCompanyFilings(symbol, company) {
    const cikPadded = String(company.cik).padStart(10, '0');
    const response = await fetch(`https://data.sec.gov/submissions/CIK${cikPadded}.json`, { headers: secHeaders() });
    if (!response.ok) throw new Error(`SEC submissions request failed for ${symbol} (${response.status})`);
    const payload = await response.json();
    const recent = payload?.filings?.recent || {};
    const forms = recent.form || [];
    const items = [];
    for (let index = 0; index < forms.length && items.length < 10; index++) {
        const form = forms[index];
        if (!RELEVANT_FORMS.has(form)) continue;
        const accessionNumber = recent.accessionNumber?.[index] || '';
        const primaryDocument = recent.primaryDocument?.[index] || '';
        if (!accessionNumber || !primaryDocument) continue;
        const itemCodes = String(recent.items?.[index] || '')
            .split(',').map(item => item.trim()).filter(Boolean);
        const accessionPath = accessionNumber.replace(/-/g, '');
        items.push({
            symbol,
            companyName: payload.name || company.name || symbol,
            cik: company.cik,
            exchange: company.exchange,
            form,
            items: itemCodes,
            severity: filingSeverity(form, itemCodes),
            accessionNumber,
            filingDate: recent.filingDate?.[index] || '',
            reportDate: recent.reportDate?.[index] || '',
            acceptanceDateTime: recent.acceptanceDateTime?.[index] || '',
            primaryDocument,
            primaryDescription: recent.primaryDocDescription?.[index] || '',
            url: `https://www.sec.gov/Archives/edgar/data/${company.cik}/${accessionPath}/${encodeURIComponent(primaryDocument)}`,
        });
    }
    return items;
}

async function mapWithConcurrency(values, concurrency, mapper) {
    const results = new Array(values.length);
    let cursor = 0;
    async function worker() {
        while (cursor < values.length) {
            const index = cursor++;
            try { results[index] = { status: 'fulfilled', value: await mapper(values[index]) }; }
            catch (error) { results[index] = { status: 'rejected', reason: error }; }
        }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, worker));
    return results;
}

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');

    if (req.method && req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const symbols = [...new Set(String(req.query.symbols || '')
        .split(',').map(symbol => symbol.trim().toUpperCase()).filter(Boolean))];
    if (!symbols.length) return res.status(400).json({ error: 'symbols param required' });
    if (symbols.length > 16) return res.status(400).json({ error: 'maximum 16 symbols per request' });
    if (symbols.some(symbol => !/^[A-Z0-9.-]{1,12}$/.test(symbol))) {
        return res.status(400).json({ error: 'invalid symbol' });
    }

    try {
        const tickerMap = await loadTickerMap();
        const resolved = [];
        const unsupported = [];
        for (const symbol of symbols) {
            const company = tickerMap.get(normalizeTicker(symbol));
            if (company) resolved.push({ symbol, company });
            else unsupported.push(symbol);
        }

        const settled = await mapWithConcurrency(resolved, 3, item => fetchCompanyFilings(item.symbol, item.company));
        const items = [];
        const errors = [];
        settled.forEach((result, index) => {
            if (result.status === 'fulfilled') items.push(...result.value);
            else errors.push({ symbol: resolved[index].symbol, message: result.reason?.message || 'SEC request failed' });
        });
        items.sort((a, b) => String(b.acceptanceDateTime || b.filingDate).localeCompare(String(a.acceptanceDateTime || a.filingDate)));

        return res.json({ items, unsupported, errors, fetchedAt: new Date().toISOString() });
    } catch (error) {
        console.error('SEC disclosure fetch failed:', error.message);
        return res.status(502).json({ error: 'SEC disclosure data unavailable' });
    }
};

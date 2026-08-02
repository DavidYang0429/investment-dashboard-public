'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function functionSource(name, nextName) {
    const functionStart = target => {
        const plainStart = html.indexOf(`function ${target}`);
        const asyncStart = plainStart >= 6 && html.slice(plainStart - 6, plainStart) === 'async '
            ? plainStart - 6
            : plainStart;
        return asyncStart;
    };
    const start = functionStart(name);
    const end = functionStart(nextName);
    assert.notEqual(start, -1, `${name} should exist`);
    assert.notEqual(end, -1, `${nextName} should follow ${name}`);
    return html.slice(start, end);
}

function createBetaRuntime() {
    const start = html.indexOf('const BETA_LOOKBACK_YEARS');
    const end = html.indexOf('function setStockBetaState', start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const context = {};
    vm.createContext(context);
    vm.runInContext(
        `${html.slice(start, end)}
        this.calculateStockPortfolioBeta = calculateStockPortfolioBeta;`,
        context,
    );
    return context;
}

function createWeeklyRows(beta, missingIndexes = []) {
    const missing = new Set(missingIndexes);
    const start = Date.UTC(2025, 6, 7);
    let marketPrice = 100;
    let stockPrice = 100;
    const market = [];
    const stock = [];
    for (let index = 0; index < 56; index++) {
        if (index > 0) {
            const marketReturn = ((index % 5) - 2) * 0.006;
            marketPrice *= 1 + marketReturn;
            stockPrice *= 1 + beta * marketReturn;
        }
        const date = new Date(start + index * 7 * 86400000).toISOString().slice(0, 10);
        market.push({ date, close: marketPrice, adjClose: marketPrice });
        if (!missing.has(index)) stock.push({ date, close: stockPrice, adjClose: stockPrice });
    }
    return { market, stock };
}

test('Beta history uses only active symbols plus SPY and weekly data', () => {
    const source = functionSource('refreshStockBetaHistory', 'renderCharts');

    assert.match(source, /new Set\(\[\.\.\.symbols, 'SPY'\]\)/);
    assert.doesNotMatch(source, /QQQ/);
    assert.match(source, /cutoff = betaCutoffDate\(\)/);
    assert.match(source, /from: cutoff/);
    assert.match(source, /interval: '1wk'/);
});

test('Beta history starts before the heavier timeline request', () => {
    const source = functionSource('refreshCharts', 'toggleHide');
    const betaStart = source.indexOf('const betaPromise = refreshStockBetaHistory');
    const timelineFetch = source.indexOf('await fetchPortfolioHistoryWithRetries');

    assert.ok(betaStart >= 0);
    assert.ok(timelineFetch > betaStart);
    assert.match(source, /await betaPromise/);
});

test('portfolio history batches requests below the API symbol limit', async () => {
    const batchSource = functionSource('fetchPortfolioHistoryBatch', 'fetchPortfolioHistoryWithRetries');
    const retrySource = functionSource('fetchPortfolioHistoryWithRetries', 'refreshCharts');
    const calls = [];
    const rows = [{ date: '2026-07-27', close: 100, adjClose: 100 }];
    const context = {
        URLSearchParams,
        AbortSignal: { timeout: () => undefined },
        fetch: async url => {
            const symbols = new URL(url, 'http://localhost').searchParams.get('symbols').split(',');
            calls.push(symbols);
            return {
                ok: true,
                status: 200,
                json: async () => Object.fromEntries(symbols.map(symbol => [symbol, rows])),
            };
        },
    };
    vm.createContext(context);
    vm.runInContext(
        `const PORTFOLIO_HISTORY_BATCH_SIZE = 20;
        const PORTFOLIO_HISTORY_RETRIES = 1;
        ${batchSource}
        ${retrySource}
        this.run = fetchPortfolioHistoryWithRetries;`,
        context,
    );

    const symbols = Array.from({ length: 25 }, (_, index) => `SYM${index + 1}`);
    const result = await context.run(symbols, '2024-07-29');

    assert.deepEqual(calls.map(batch => batch.length), [20, 5]);
    assert.equal(Object.keys(result.history).length, 25);
    assert.deepEqual(Array.from(result.missingSymbols), []);
});

test('portfolio history retries only symbols missing from partial responses', async () => {
    const batchSource = functionSource('fetchPortfolioHistoryBatch', 'fetchPortfolioHistoryWithRetries');
    const retrySource = functionSource('fetchPortfolioHistoryWithRetries', 'refreshCharts');
    const calls = [];
    const rows = [{ date: '2026-07-27', close: 100, adjClose: 100 }];
    const context = {
        URLSearchParams,
        AbortSignal: { timeout: () => undefined },
        fetch: async url => {
            const symbols = new URL(url, 'http://localhost').searchParams.get('symbols').split(',');
            calls.push(symbols);
            const body = calls.length === 1
                ? { AAPL: rows, SPY: rows, QQQ: rows }
                : { MSFT: rows };
            return { ok: true, status: 200, json: async () => body };
        },
    };
    vm.createContext(context);
    vm.runInContext(
        `const PORTFOLIO_HISTORY_BATCH_SIZE = 20;
        const PORTFOLIO_HISTORY_RETRIES = 1;
        ${batchSource}
        ${retrySource}
        this.run = fetchPortfolioHistoryWithRetries;`,
        context,
    );

    const result = await context.run(['AAPL', 'MSFT', 'SPY', 'QQQ'], '2024-07-29');

    assert.deepEqual(calls, [['AAPL', 'MSFT', 'SPY', 'QQQ'], ['MSFT']]);
    assert.deepEqual(Object.keys(result.history).sort(), ['AAPL', 'MSFT', 'QQQ', 'SPY']);
    assert.deepEqual(Array.from(result.missingSymbols), []);
});

test('Beta renders with the histories that remain after retries', () => {
    const source = functionSource('refreshStockBetaHistory', 'fetchBetaHistoryBatch');

    assert.match(source, /renderStockBeta\(active, prices, _lastBetaHist, _lastBetaSpyRows\)/);
    assert.doesNotMatch(source, /setStockBetaState\('partial'/);
});

test('Beta retries only symbols missing from a partial history response', async () => {
    const batchSource = functionSource('fetchBetaHistoryBatch', 'fetchBetaHistoryWithRetries');
    const retrySource = functionSource('fetchBetaHistoryWithRetries', 'renderCharts');
    const calls = [];
    const rows = [{ date: '2026-07-27', close: 100, adjClose: 100 }];
    const context = {
        URLSearchParams,
        AbortSignal: { timeout: () => undefined },
        fetch: async url => {
            const symbols = new URL(url, 'http://localhost').searchParams.get('symbols').split(',');
            calls.push(symbols);
            const body = calls.length === 1
                ? { AAPL: rows, SPY: rows }
                : { MSFT: rows };
            return { ok: true, json: async () => body };
        },
    };
    vm.createContext(context);
    vm.runInContext(
        `const BETA_HISTORY_RETRIES = 2;
        const BETA_HISTORY_BATCH_SIZE = 20;
        function betaCutoffDate() { return '2024-07-29'; }
        ${batchSource}
        ${retrySource}
        this.run = fetchBetaHistoryWithRetries;`,
        context,
    );

    const result = await context.run(['AAPL', 'MSFT', 'SPY']);

    assert.deepEqual(calls, [['AAPL', 'MSFT', 'SPY'], ['MSFT']]);
    assert.deepEqual(Object.keys(result.history).sort(), ['AAPL', 'MSFT', 'SPY']);
    assert.deepEqual(Array.from(result.missingSymbols), []);
});

test('Beta history batches large portfolios below the API symbol limit', async () => {
    const batchSource = functionSource('fetchBetaHistoryBatch', 'fetchBetaHistoryWithRetries');
    const retrySource = functionSource('fetchBetaHistoryWithRetries', 'renderCharts');
    const calls = [];
    const rows = [{ date: '2026-07-27', close: 100, adjClose: 100 }];
    const context = {
        URLSearchParams,
        AbortSignal: { timeout: () => undefined },
        fetch: async url => {
            const symbols = new URL(url, 'http://localhost').searchParams.get('symbols').split(',');
            calls.push(symbols);
            return {
                ok: true,
                status: 200,
                json: async () => Object.fromEntries(symbols.map(symbol => [symbol, rows])),
            };
        },
    };
    vm.createContext(context);
    vm.runInContext(
        `const BETA_HISTORY_RETRIES = 2;
        const BETA_HISTORY_BATCH_SIZE = 20;
        function betaCutoffDate() { return '2024-07-29'; }
        ${batchSource}
        ${retrySource}
        this.run = fetchBetaHistoryWithRetries;`,
        context,
    );

    const symbols = [...Array.from({ length: 25 }, (_, index) => `SYM${index + 1}`), 'SPY'];
    const result = await context.run(symbols);

    assert.deepEqual(calls.map(batch => batch.length), [20, 6]);
    assert.equal(Object.keys(result.history).length, 26);
    assert.deepEqual(Array.from(result.missingSymbols), []);
});

test('Beta remains calculable when different holdings miss different weeks', () => {
    const { calculateStockPortfolioBeta } = createBetaRuntime();
    const aapl = createWeeklyRows(1.5, [15]);
    const msft = createWeeklyRows(0.5, [30]);
    const active = [
        { symbol: 'AAPL', qty: 1 },
        { symbol: 'MSFT', qty: 1 },
    ];
    const prices = {
        AAPL: { price: 100 },
        MSFT: { price: 100 },
    };

    const result = calculateStockPortfolioBeta(
        active,
        prices,
        { AAPL: aapl.stock, MSFT: msft.stock },
        aapl.market,
    );

    assert.equal(result.status, 'ready');
    assert.equal(result.observations, 53);
    assert.ok(Math.abs(result.beta - 1) < 1e-9);
    assert.equal(result.coverage, 1);
});

test('Beta excludes a material holding with short history and reports it', () => {
    const { calculateStockPortfolioBeta } = createBetaRuntime();
    const aapl = createWeeklyRows(1.2);
    const recent = createWeeklyRows(0.8);
    const result = calculateStockPortfolioBeta(
        [{ symbol: 'AAPL', qty: 1 }, { symbol: 'NEW', qty: 1 }],
        { AAPL: { price: 100 }, NEW: { price: 100 } },
        { AAPL: aapl.stock, NEW: recent.stock.slice(-30) },
        aapl.market,
    );

    assert.equal(result.status, 'ready');
    assert.ok(Math.abs(result.beta - 1.2) < 1e-9);
    assert.equal(result.coverage, 0.5);
    assert.equal(result.contributions.length, 1);
    assert.equal(result.contributions[0].symbol, 'AAPL');
    assert.equal(result.contributions[0].weight, 1);
    assert.deepEqual(Array.from(result.missingSymbols), ['NEW']);
});

test('Ready Beta metadata names holdings excluded for missing data', () => {
    const source = functionSource('setStockBetaState', 'renderStockBeta');
    const elements = Object.fromEntries(
        ['stockBetaCard', 'stockBetaValue', 'stockBetaReading', 'stockBetaMeta', 'stockBetaContrib']
            .map(id => [id, { style: {}, textContent: '' }]),
    );
    const labels = {
        beta_negative: '与市场反向波动',
        beta_low: '波动低于市场',
        beta_near: '波动接近市场',
        beta_high: '波动高于市场',
        beta_weekly: '2 年周频',
        beta_samples: '样本',
        beta_coverage: '覆盖',
        beta_missing: '缺少',
        beta_contrib: '主要贡献',
    };
    const context = {
        document: { getElementById: id => elements[id] },
        t: key => labels[key] || key,
        currentLang: 'zh',
    };
    vm.createContext(context);
    vm.runInContext(
        `let _stockBetaState, _stockBetaStateDetail, _lastStockBetaResult;
        ${source}
        this.run = setStockBetaState;`,
        context,
    );

    context.run('ready', {
        beta: 1.2,
        r2: 0.75,
        observations: 104,
        coverage: 0.5,
        contributions: [{ symbol: 'AAPL', contribution: 1.2 }],
        missingSymbols: ['NEW'],
    });

    assert.equal(elements.stockBetaValue.textContent, '1.20');
    assert.match(elements.stockBetaMeta.textContent, /覆盖 50%/);
    assert.match(elements.stockBetaMeta.textContent, /缺少 NEW/);
});

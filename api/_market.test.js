'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMarketHandlers } = require('./_market.js');

function createResponse() {
    return {
        headers: {},
        statusCode: 200,
        body: null,
        setHeader(name, value) {
            this.headers[name] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

function yahooHistoryPayload() {
    return {
        chart: {
            result: [{
                timestamp: [1_700_000_000, 1_700_604_800],
                indicators: {
                    quote: [{ close: [100, 102] }],
                    adjclose: [{ adjclose: [99.5, 101.5] }],
                },
            }],
        },
    };
}

test('history keeps daily data as the default interval', async () => {
    const urls = [];
    const handlers = createMarketHandlers({
        fetchJson: async url => {
            urls.push(url);
            return yahooHistoryPayload();
        },
    });
    const res = createResponse();

    await handlers.history({
        method: 'GET',
        query: { symbols: 'AAPL', from: '2024-01-01' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /interval=1d/);
    assert.equal(res.body.AAPL[0].close, 100);
    assert.equal(res.body.AAPL[0].adjClose, 99.5);
});

test('history forwards the weekly interval for lightweight Beta requests', async () => {
    const urls = [];
    const handlers = createMarketHandlers({
        fetchJson: async url => {
            urls.push(url);
            return yahooHistoryPayload();
        },
    });
    const res = createResponse();

    await handlers.history({
        method: 'GET',
        query: { symbols: 'AAPL,SPY', from: '2024-01-01', interval: '1wk' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(urls.length, 2);
    assert.ok(urls.every(url => url.includes('interval=1wk')));
    assert.deepEqual(Object.keys(res.body).sort(), ['AAPL', 'SPY']);
});

test('history rejects unsupported intervals before contacting Yahoo', async () => {
    let requestCount = 0;
    const handlers = createMarketHandlers({
        fetchJson: async () => {
            requestCount++;
            return yahooHistoryPayload();
        },
    });
    const res = createResponse();

    await handlers.history({
        method: 'GET',
        query: { symbols: 'AAPL', from: '2024-01-01', interval: '5m' },
    }, res);

    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { error: 'interval is invalid' });
    assert.equal(requestCount, 0);
});

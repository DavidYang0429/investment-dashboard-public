'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function functionSource(name, nextName) {
    const start = html.indexOf(`function ${name}`);
    const end = html.indexOf(`function ${nextName}`, start + 1);
    assert.notEqual(start, -1, `${name} should exist`);
    assert.notEqual(end, -1, `${nextName} should follow ${name}`);
    return html.slice(start, end);
}

function createCandidateRuntime() {
    const context = {
        getFxRates: data => data.fxRates,
        getFundingAccounts: data => data.savings.filter(item => !item.productKind || item.valuationMode === 'interest'),
        getWealthItems: data => data.savings.filter(item => item.type === 'wealth'),
        computeSaving: item => ({ value: item.testValue, interest: item.testInterest }),
        computeWealthValuation: item => item.testValuation,
        toUSD: (value, currency, rates) => currency === 'USD' ? value : value / rates[currency],
    };
    vm.createContext(context);
    vm.runInContext(
        `${functionSource('buildCashPositionCandidates', 'openCashSelector')}
        this.buildCashPositionCandidates = buildCashPositionCandidates;`,
        context,
    );
    return context;
}

test('cash candidates include savings and steady-wealth products without duplicates', () => {
    const { buildCashPositionCandidates } = createCandidateRuntime();
    const data = {
        fxRates: { CNY: 7 },
        savings: [
            { id: 'saving-1', type: 'demand', currency: 'USD', bank: 'Bank', testValue: 1000, testInterest: 10 },
            {
                id: 'wealth-listed', type: 'wealth', productKind: 'ticker', symbol: 'SGOV',
                currency: 'USD', testValuation: {
                    kind: 'ticker', valueLocal: 500, valueUSD: 500, pnlUSD: 12,
                    currentPrice: 100,
                },
            },
            {
                id: 'wealth-manual', type: 'wealth', productKind: 'fund', name: '短债基金',
                currency: 'CNY', testValuation: {
                    kind: 'fund', valueLocal: 7000, valueUSD: 1000, pnlUSD: 20,
                    currentPrice: null,
                },
            },
            {
                id: 'wealth-legacy', type: 'wealth', name: '旧理财', currency: 'USD',
                testValue: 300, testInterest: 5,
                testValuation: {
                    kind: 'fund', valueLocal: 300, valueUSD: 300, pnlUSD: 5,
                    currentPrice: null,
                },
            },
        ],
    };

    const candidates = buildCashPositionCandidates(data);

    assert.deepEqual(Array.from(candidates, item => item.id), [
        'saving-1', 'wealth-listed', 'wealth-manual', 'wealth-legacy',
    ]);
    assert.equal(candidates[0].source, 'savings');
    assert.equal(candidates[1].source, 'wealth');
    assert.equal(candidates[1].managePage, 'wealth');
    assert.equal(candidates[2].valueUSD, 1000);
    assert.equal(candidates[3].gainUSD, 5);
});

test('listed wealth without a refreshed quote is visible but unavailable', () => {
    const { buildCashPositionCandidates } = createCandidateRuntime();
    const candidates = buildCashPositionCandidates({
        fxRates: {},
        savings: [{
            id: 'wealth-no-quote', type: 'wealth', productKind: 'ticker', symbol: 'BIL',
            currency: 'USD', testValuation: {
                kind: 'ticker', valueLocal: null, valueUSD: null, pnlUSD: null,
                currentPrice: null,
            },
        }],
    });

    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].available, false);
});

test('cash selector groups savings and wealth and disables unavailable values', () => {
    const source = functionSource('openCashSelector', 'closeCashSelector');

    assert.match(source, /renderGroup\('savings', 'cash_group_savings'\)/);
    assert.match(source, /renderGroup\('wealth', 'cash_group_wealth'\)/);
    assert.match(source, /item\.available\?'':'disabled'/);
});

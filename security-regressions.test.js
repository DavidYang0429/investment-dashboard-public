'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = __dirname;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function functionSource(name, nextName) {
    const start = html.indexOf(`function ${name}`);
    const end = html.indexOf(`function ${nextName}`, start + 1);
    assert.notEqual(start, -1, `${name} should exist`);
    assert.notEqual(end, -1, `${nextName} should follow ${name}`);
    return html.slice(start, end);
}

function exactFunctionSource(name) {
    const start = html.indexOf(`function ${name}`);
    const end = html.indexOf('\nfunction ', start + 1);
    assert.notEqual(start, -1, `${name} should exist`);
    return html.slice(start, end === -1 ? html.length : end);
}

function decodeHtmlAttribute(value) {
    return value
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

test('HTML and inline-handler encoders preserve data without executing it', () => {
    const source = `${functionSource('escapeHTML', 'cashflowAccountDelta')}
        this.escapeHTML = escapeHTML;
        this.inlineHandlerArg = inlineHandlerArg;`;
    const context = {};
    vm.createContext(context);
    vm.runInContext(source, context);

    const payload = `');globalThis.compromised=true;//<img src=x onerror=1>`;
    assert.equal(context.escapeHTML(payload).includes('<img'), false);

    const encodedArgument = context.inlineHandlerArg(payload);
    const handlerSource = `capture(${decodeHtmlAttribute(encodedArgument)})`;
    const handlerContext = {
        compromised: false,
        capture: value => { handlerContext.received = value; },
    };
    vm.createContext(handlerContext);
    vm.runInContext(handlerSource, handlerContext);
    assert.equal(handlerContext.received, payload);
    assert.equal(handlerContext.compromised, false);
});

test('stock transaction rendering encodes imported text and handler arguments', () => {
    const elements = {
        txBody: { innerHTML: '' },
        txCountBadge: { textContent: '' },
    };
    const context = {
        document: { getElementById: id => elements[id] },
        txSearchText: '',
        txTypeFilter: 'all',
        currentLang: 'en',
        t: key => key,
        'fmt$': value => String(value),
    };
    vm.createContext(context);
    vm.runInContext(
        `${functionSource('escapeHTML', 'cashflowAccountDelta')}
        ${functionSource('renderTxs', 'betaCutoffDate')}
        this.renderTxs = renderTxs;`,
        context,
    );

    const payload = `</strong><img src=x onerror=globalThis.compromised=true>`;
    const id = `');globalThis.compromised=true;//`;
    context.renderTxs([{ id, type: 'buy', symbol: payload, name: payload, qty: 1, price: 2, fee: 0, date: payload }]);

    assert.equal(elements.txBody.innerHTML.includes('<img'), false);
    assert.match(elements.txBody.innerHTML, /&lt;img/);
    const handlers = [...elements.txBody.innerHTML.matchAll(/onclick="([^"]+)"/g)].map(match => decodeHtmlAttribute(match[1]));
    assert.equal(handlers.length, 2);
    for (const handler of handlers) {
        const handlerContext = {
            compromised: false,
            openEditTxModal: value => { handlerContext.received = value; },
            deleteTx: value => { handlerContext.received = value; },
        };
        vm.createContext(handlerContext);
        vm.runInContext(handler, handlerContext);
        assert.equal(handlerContext.received, id);
        assert.equal(handlerContext.compromised, false);
    }
});

test('every validated imported-data renderer uses context-specific encoding', () => {
    const expectations = {
        renderHoldings: ['escapeHTML', 'inlineHandlerArg'],
        renderClosedPositions: ['escapeHTML', 'inlineHandlerArg'],
        renderDividends: ['escapeHTML', 'inlineHandlerArg'],
        renderPlans: ['escapeHTML', 'inlineHandlerArg'],
        renderOptions: ['escapeHTML', 'inlineHandlerArg'],
        renderTxs: ['escapeHTML', 'inlineHandlerArg'],
        toggleKline: ['escapeHTML', 'inlineHandlerArg'],
        updateFXDisplay: ['escapeHTML'],
        renderCryptoHoldings: ['escapeHTML', 'inlineHandlerArg'],
        renderCryptoTxs: ['escapeHTML', 'inlineHandlerArg'],
        renderWealthTransactions: ['escapeHTML', 'inlineHandlerArg'],
        renderWealth: ['escapeHTML', 'inlineHandlerArg'],
        renderSavings: ['escapeHTML', 'inlineHandlerArg'],
        initTools: ['textContent'],
    };
    const names = Object.keys(expectations);
    const directImportedField = /\$\{(?:pos|tx|d|p|o|item|s)\.(?:symbol|name|id|note|date|bank|currency|startDate|maturityDate|expiry|openDate|closeDate|accountName|productName)\s*\}/;
    const directHandlerArgument = /onclick="[^"]*\$\{(?:pos|tx|d|p|o|item|s)\./;
    for (const name of names) {
        const source = exactFunctionSource(name);
        for (const helper of expectations[name]) {
            assert.match(source, new RegExp(`\\b${helper}\\b`), `${name} should use ${helper}`);
        }
        assert.doesNotMatch(source, directImportedField, `${name} should not directly interpolate imported text`);
        assert.doesNotMatch(source, directHandlerArgument, `${name} should not directly interpolate handler arguments`);
    }
});

test('normalization and settings never retain a legacy API key in portfolio data', () => {
    const start = html.indexOf('const DATA_SCHEMA_VERSION');
    const end = html.indexOf('function _lsAvail', start);
    const settings = functionSource('getApiKey', 'calcValuation');
    assert.ok(start >= 0 && end > start);
    const context = { console };
    vm.createContext(context);
    vm.runInContext(`${html.slice(start, end)}; this.normalizeData = normalizeData;`, context);
    const keyName = ['api', 'Key'].join('');
    const normalized = context.normalizeData({ [keyName]: '<redacted>', txs: [] });
    assert.equal(Object.hasOwn(normalized, keyName), false);
    assert.doesNotMatch(settings, /data\.apiKey/);
});

test('CSV export neutralizes spreadsheet formula prefixes', () => {
    const context = {};
    vm.createContext(context);
    vm.runInContext(`${functionSource('csvEscape', 'datasetCSVText')}; this.csvEscape = csvEscape;`, context);
    for (const prefix of ['=', '+', '-', '@', '\t', '\r']) {
        const output = context.csvEscape(`${prefix}SUM(1,1)`);
        const unquoted = output.startsWith('"') ? output.slice(1, -1).replace(/""/g, '"') : output;
        assert.equal(unquoted.startsWith(`'${prefix}`), true, `prefix ${JSON.stringify(prefix)} should be neutralized`);
    }
    assert.equal(context.csvEscape('AAPL'), 'AAPL');
});

test('local server is loopback-only and rejects non-public repository files', () => {
    const serverPath = path.join(root, '.claude', 'server.js');
    const source = fs.readFileSync(serverPath, 'utf8');
    assert.match(source, /require\.main === module/);
    assert.match(source, /server\.listen\(PORT, HOST/);
    const { resolveStaticFile, HOST } = require(serverPath);
    assert.equal(HOST, '127.0.0.1');
    assert.equal(resolveStaticFile('/'), path.join(root, 'index.html'));
    assert.equal(resolveStaticFile('/assets/accessibility.js'), path.join(root, 'assets', 'accessibility.js'));
    assert.equal(resolveStaticFile('/.env.local'), null);
    assert.equal(resolveStaticFile('/.git/config'), null);
    assert.equal(resolveStaticFile('/%2e%2e/.env.local'), null);
});

test('tracked repository text contains no personal absolute home path', () => {
    const tracked = childProcess.execFileSync('git', ['ls-files', '-z'], { cwd: root })
        .toString().split('\0').filter(Boolean);
    const privateHomePattern = new RegExp(['', 'Users', '[^/\\s]+'].join('/') + '/');
    const violations = [];
    for (const file of tracked) {
        const fullPath = path.join(root, file);
        let content;
        try { content = fs.readFileSync(fullPath, 'utf8'); } catch { continue; }
        if (privateHomePattern.test(content)) violations.push(file);
    }
    assert.deepEqual(violations, []);
});

test('repository security guard detects secrets without printing their values', () => {
    const { scanContent } = require('./scripts/check-secrets.js');
    const syntheticToken = ['gh', 'p_', 'A'.repeat(36)].join('');
    const tokenFindings = scanContent('fixture.txt', `value=${syntheticToken}`);
    assert.deepEqual(tokenFindings.map(finding => finding.rule), ['github-token']);
    assert.equal(JSON.stringify(tokenFindings).includes(syntheticToken), false);

    const privatePath = ['', 'Users', 'sample-user', 'project'].join('/');
    assert.deepEqual(scanContent('notes.md', privatePath).map(finding => finding.rule), ['personal-home-path']);
    assert.deepEqual(scanContent('.env.local', '').map(finding => finding.rule), ['sensitive-file']);

    const publishable = ['sb', '_publishable_', 'A'.repeat(32)].join('');
    assert.deepEqual(scanContent('client.js', `const SUPABASE_KEY = '${publishable}';`), []);
});

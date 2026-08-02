'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const SENSITIVE_PATHS = [
    /(^|\/)\.env(?:\.|$)/i,
    /(^|\/)\.claude\/settings\.local(?:\.|$)/i,
    /(^|\/)(?:id_rsa|id_ed25519)$/i,
    /\.(?:pem|key|p12|pfx|keystore)$/i,
    /(^|\/)credentials[^/]*\.json$/i,
];
const CONTENT_RULES = [
    ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
    ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g],
    ['aws-access-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
    ['openai-secret-key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g],
    ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g],
    ['google-api-key', /\bAIza[A-Za-z0-9_-]{35}\b/g],
    ['stripe-secret-key', /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/g],
    ['supabase-secret-key', /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g],
    ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
    ['personal-home-path', /\/Users\/[^/\s]+\/|\/home\/[^/\s]+\/|[A-Z]:\\Users\\[^\\\s]+\\/gi],
];
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@([A-Z0-9.-]+\.[A-Z]{2,})/gi;
const GENERIC_ASSIGNMENT = /(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password)\s*[:=]\s*(['"])([^'"\n]{12,})\1/gi;

function lineNumber(content, index) {
    return content.slice(0, index).split('\n').length;
}

function pushMatches(findings, file, content, rule, expression, allow = () => false) {
    expression.lastIndex = 0;
    for (const match of content.matchAll(expression)) {
        if (allow(match)) continue;
        findings.push({ rule, file, line: lineNumber(content, match.index) });
    }
}

function scanContent(file, content) {
    const findings = [];
    if (SENSITIVE_PATHS.some(pattern => pattern.test(file)) && file !== '.env.example') {
        findings.push({ rule: 'sensitive-file', file, line: 1 });
    }
    if (content.includes('\0')) return findings;
    for (const [rule, expression] of CONTENT_RULES) {
        pushMatches(findings, file, content, rule, expression);
    }
    pushMatches(findings, file, content, 'personal-email', EMAIL_PATTERN, match => {
        const domain = match[1].toLowerCase();
        return domain === 'example.com' || domain === 'example.org' || domain === 'example.net'
            || domain === 'users.noreply.github.com';
    });
    pushMatches(findings, file, content, 'generic-secret-assignment', GENERIC_ASSIGNMENT, match => {
        const value = match[2];
        return /(?:process\.env|import\.meta\.env|\$\{|redacted|placeholder|example)/i.test(value)
            || value.startsWith('sb_publishable_');
    });
    return findings;
}

function git(args, options = {}) {
    return childProcess.execFileSync('git', args, { cwd: ROOT, ...options });
}

function listFiles(mode) {
    const args = mode === 'staged'
        ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
        : ['ls-files', '-z'];
    return git(args).toString().split('\0').filter(Boolean);
}

function readFile(mode, file) {
    if (mode === 'staged') {
        try { return git(['show', `:${file}`]); } catch { return null; }
    }
    try { return fs.readFileSync(path.join(ROOT, file)); } catch { return null; }
}

function scanRepository(mode = 'staged') {
    const findings = [];
    for (const file of listFiles(mode)) {
        const buffer = readFile(mode, file);
        if (!buffer || buffer.length > MAX_FILE_BYTES) continue;
        findings.push(...scanContent(file, buffer.toString('utf8')));
    }
    if (mode === 'staged') {
        let email = '';
        try { email = git(['config', '--get', 'user.email'], { encoding: 'utf8' }).trim(); } catch {}
        if (email && !email.toLowerCase().endsWith('@users.noreply.github.com')) {
            findings.push({ rule: 'personal-author-email', file: '.git/config', line: 1 });
        }
    }
    return findings;
}

if (require.main === module) {
    const mode = process.argv.includes('--tracked') ? 'tracked' : 'staged';
    const findings = scanRepository(mode);
    if (findings.length) {
        console.error('Security guard blocked the operation. Review these redacted locations:');
        for (const finding of findings) {
            console.error(`- ${finding.rule} ${finding.file}:${finding.line}`);
        }
        process.exitCode = 1;
    } else {
        console.log(`Security guard passed (${mode} files).`);
    }
}

module.exports = { scanContent, scanRepository };

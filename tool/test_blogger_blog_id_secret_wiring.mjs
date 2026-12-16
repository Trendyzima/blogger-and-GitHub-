import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const workflows = [
  '.github/workflows/deploy-worker.yml',
  '.github/workflows/publish-to-blogger.yml',
  '.github/workflows/scheduled-editorial.yml',
];

test('every Blogger destination workflow reads BLOGGER_BLOG_ID from repository Secrets', () => {
  for (const path of workflows) {
    const source = read(path);
    assert.ok(source.includes('${{ secrets.BLOGGER_BLOG_ID }}'), path + ' must read the configured repository Secret');
    assert.ok(!source.includes('${{ vars.BLOGGER_BLOG_ID }}'), path + ' must not read a repository Variable');
    assert.ok(source.includes('scripts/resolve_blogger_blog_id.py'), path + ' must normalize the Blogger destination using the shared resolver');
    assert.ok(source.includes('test -n "$BLOGGER_BLOG_ID_INPUT"'), path + ' must reject a missing Blogger ID rather than silently using a fallback');
  }
});

test('Worker deployment rejects a missing Blogger blog ID instead of silently using the legacy fallback', () => {
  const source = read('.github/workflows/deploy-worker.yml');
  const required = source.indexOf('test -n "$BLOGGER_BLOG_ID_INPUT"');
  const resolve = source.indexOf('python3 scripts/resolve_blogger_blog_id.py "$BLOGGER_BLOG_ID_INPUT"');
  assert.ok(required >= 0 && resolve > required, 'the supplied Blogger ID secret must be required before the resolver can apply any legacy default');
});

test('the static frontend build never receives the Blogger blog ID or OAuth credentials', () => {
  const source = read('.github/workflows/deploy.yml');
  assert.ok(!source.includes('secrets.BLOGGER_BLOG_ID'), 'Blogger identity must remain in the Worker deployment path');
  assert.ok(!source.includes('VITE_BLOGGER_BLOG_ID'), 'Blogger configuration must not be injected into browser build variables');
  assert.ok(!source.includes('BLOGGER_CLIENT_SECRET'), 'OAuth client secrets must never enter the frontend build');
});

test('credentialed production Worker and editorial workflows are restricted to authoritative main', () => {
  for (const path of ['.github/workflows/deploy-worker.yml', '.github/workflows/publish-to-blogger.yml', '.github/workflows/scheduled-editorial.yml']) {
    const source = read(path);
    assert.ok(source.includes("if: github.ref == 'refs/heads/main'"), path + ' must not deploy or publish from a feature branch');
  }
});

test('Cloudflare release validates the supplied account ID against the Testagram zone', () => {
  const source = read('.github/workflows/deploy-worker.yml');
  assert.ok(source.includes('CLOUDFLARE_ACCOUNT_ID_SECRET: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}'));
  assert.ok(source.includes('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}'));
  assert.ok(source.includes('[[ "$CLOUDFLARE_ACCOUNT_ID_SECRET" =~ ^[a-fA-F0-9]{32}$ ]]'));
  assert.ok(source.includes('[[ "$CLOUDFLARE_ACCOUNT_ID_SECRET" == "$ACCOUNT_FROM_ZONE" ]]'));
});

test('Blogger OAuth is mandatory while Gemini and VAPID remain optional Worker credentials', () => {
  const source = read('.github/workflows/deploy-worker.yml');
  assert.ok(source.includes('if: ${{ !inputs.audit_only }}'), 'audit-only mode must not mutate Worker secrets');
  for (const name of ['BLOGGER_CLIENT_ID', 'BLOGGER_CLIENT_SECRET']) {
    assert.ok(source.includes(name + ': ${{ secrets.' + name + ' }}'), name + ' must be read from GitHub Secrets');
    assert.ok(source.includes(name + ': process.env.' + name), name + ' must map to the mandatory Worker binding');
  }
  assert.ok(source.includes('GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}'), 'Gemini can be supplied when configured');
  assert.ok(source.includes('if (process.env.GEMINI_API_KEY?.trim()) secrets.GEMINI_API_KEY'), 'Gemini must only be staged when configured');
  assert.ok(source.includes('TESTAGRAM_VAPID_PUBLIC_KEY: ${{ secrets.TESTAGRAM_VAPID_PUBLIC_KEY }}'), 'optional VAPID public key can be supplied');
  assert.ok(source.includes('TESTAGRAM_VAPID_PRIVATE_KEY: ${{ secrets.TESTAGRAM_VAPID_PRIVATE_KEY }}'), 'optional VAPID private key can be supplied');
  assert.ok(source.includes('if (process.env.TESTAGRAM_VAPID_PUBLIC_KEY?.trim())'), 'VAPID keys must only be staged as a complete optional pair');
  assert.ok(source.includes('validateVapidKeyPair'), 'a configured VAPID key pair must be cryptographically validated');
  assert.ok(source.includes('Google rejected BLOGGER_CLIENT_ID/BLOGGER_CLIENT_SECRET (invalid_client). Deployment stopped'), 'invalid Google OAuth credentials must block release');
  assert.ok(source.indexOf('Google rejected BLOGGER_CLIENT_ID/BLOGGER_CLIENT_SECRET (invalid_client). Deployment stopped') < source.indexOf('Validate and stage approved Worker secrets'), 'OAuth client validation must happen before staging or deployment');
  assert.ok(source.includes('--secrets-file /tmp/testagram-worker-secrets.json'), 'code and configured secrets must deploy in one version');
  assert.ok(!source.includes('npx wrangler secret put '), 'individual secret puts would deploy partial intermediate versions');
  const deployAt = source.indexOf('npx wrangler deploy --secrets-file /tmp/testagram-worker-secrets.json');
  const verifyAt = source.indexOf('Verify all required Worker runtime secrets after atomic deployment');
  assert.ok(deployAt >= 0 && verifyAt > deployAt, 'required runtime secret names must be verified after deployment, not before');
  assert.ok(source.includes('APP_CRYPTO_SECRET'), 'the existing encryption root must remain independently required');
  const worker = read('worker/index.ts');
  assert.ok(worker.includes('GEMINI_API_KEY?:string'), 'Gemini is optional in the Worker runtime contract');
  assert.ok(worker.includes('VAPID_PUBLIC_KEY?:string') && worker.includes('VAPID_PRIVATE_KEY?:string'), 'VAPID push keys are optional in the Worker runtime contract');
});

test('Wrangler supplies the documented default VAPID subject without adding another required repository Secret', () => {
  const source = read('wrangler.toml');
  assert.ok(source.includes('VAPID_SUBJECT = "mailto:admin@testagram.site"'));
});

test('README documents exactly the approved eight-secret release contract and the separate editorial refresh token', () => {
  const source = read('README.md');
  for (const name of [
    'BLOGGER_BLOG_ID',
    'BLOGGER_CLIENT_ID',
    'BLOGGER_CLIENT_SECRET',
    'CLOUDFLARE_ACCOUNT_ID',
    'CLOUDFLARE_API_TOKEN',
    'GEMINI_API_KEY',
    'TESTAGRAM_VAPID_PRIVATE_KEY',
    'TESTAGRAM_VAPID_PUBLIC_KEY',
  ]) assert.ok(source.includes('`' + name + '`'), name + ' must be documented');
  assert.ok(source.includes('BLOGGER_REFRESH_TOKEN'), 'the separate editorial-only credential must be disclosed');
});

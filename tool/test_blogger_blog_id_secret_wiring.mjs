import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const editorialWorkflows = [
  '.github/workflows/publish-to-blogger.yml',
  '.github/workflows/scheduled-editorial.yml',
];

test('optional platform editorial workflows read BLOGGER_BLOG_ID from repository Secrets', () => {
  for (const path of editorialWorkflows) {
    const source = read(path);
    assert.ok(source.includes('${{ secrets.BLOGGER_BLOG_ID }}'), path + ' must read the configured repository Secret');
    assert.ok(!source.includes('${{ vars.BLOGGER_BLOG_ID }}'), path + ' must not read a repository Variable');
    assert.ok(source.includes('scripts/resolve_blogger_blog_id.py'), path + ' must normalize the Blogger destination using the shared resolver');
    assert.ok(source.includes('test -n "$BLOGGER_BLOG_ID_INPUT"'), path + ' must reject a missing Blogger ID rather than silently using a fallback');
  }
});

test('Worker deployment and the public feed do not require a single central Blogger account', () => {
  const deploy = read('.github/workflows/deploy-worker.yml');
  assert.ok(deploy.includes('BLOGGER_BLOG_ID_ARGS=()'), 'the platform Blogger destination must default to no configured account');
  assert.ok(deploy.includes('if [[ -n "$BLOGGER_BLOG_ID_INPUT" ]]'), 'a platform editorial destination may be supplied explicitly');
  assert.ok(!deploy.includes('test -n "$BLOGGER_BLOG_ID_INPUT"'), 'core Worker deployment must not require a central Blogger account');
  const worker = read('worker/index.ts');
  assert.ok(worker.includes('String(e.BLOGGER_BLOG_ID||"").trim()'), 'platform blog exclusion must be opt-in');
  assert.ok(!worker.includes('1886380885620318522'), 'the Worker must not contain a hard-coded central Blogger ID');
  const resolver = read('scripts/resolve_blogger_blog_id.py');
  assert.ok(!resolver.includes('1886380885620318522'), 'the Blogger ID resolver must not contain a canonical account fallback');
  const frontend = read('src/blogger.ts');
  assert.ok(frontend.includes('/api/public/posts?maxResults='), 'the frontend must load the shared backend index');
  assert.ok(!frontend.includes('script.src=BLOG_URL'), 'the frontend must not fall back to a single Blogger account');
  assert.ok(!frontend.includes('/api/public/feed?maxResults='), 'the frontend must not use the legacy single-blog feed endpoint');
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
  assert.ok(source.includes('if: ${{ !inputs.audit_only && inputs.sync_worker_secrets }}'), 'audit-only mode must not mutate Worker secrets and automatic releases must not sync them');
  for (const name of ['BLOGGER_CLIENT_ID', 'BLOGGER_CLIENT_SECRET']) {
    assert.ok(source.includes(name + ': ${{ secrets.' + name + ' }}'), name + ' must be read from GitHub Secrets');
  }
  assert.ok(source.includes('scripts/prepare_worker_secrets.mjs'), 'all new Worker secrets must pass through inventory-aware staging');
  const staging = read('scripts/prepare_worker_secrets.mjs');
  for (const name of ['BLOGGER_CLIENT_ID', 'BLOGGER_CLIENT_SECRET']) {
    assert.ok(staging.includes('secrets.' + name + ' ='), name + ' must be staged only when missing from the existing Worker inventory');
  }
  assert.ok(source.includes('GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}'), 'Gemini can be supplied when configured');
  const staging = read('scripts/prepare_worker_secrets.mjs');
  assert.ok(staging.includes('if (!names.has("GEMINI_API_KEY") && clean(source.GEMINI_API_KEY))'), 'Gemini must only be staged when configured and absent from the existing Worker inventory');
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
  assert.ok(source.includes('VAPID_SUBJECT = "mailto:admin@blueski.top"'));
});

test('README documents optional platform editorial Blogger configuration separately from member publishing', () => {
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
  assert.ok(source.includes('BLOGGER_BLOG_ID') && source.includes('optional'), 'the platform editorial Blogger destination must be documented as optional');
  assert.ok(source.includes('BLOGGER_REFRESH_TOKEN'), 'the separate editorial-only credential must be disclosed');
  assert.ok(source.includes("Member publishing uses each member's own connected Blogger blog"), 'member publishing must remain decentralized');
});

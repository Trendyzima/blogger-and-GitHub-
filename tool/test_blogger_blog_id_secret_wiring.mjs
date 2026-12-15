import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflows = ['deploy.yml','deploy-worker.yml','publish-to-blogger.yml','scheduled-editorial.yml'];

test('all production and editorial Blogger workflows consume the configured repository secret', () => {
  for (const workflow of workflows) {
    const source = readFileSync(new URL('../.github/workflows/' + workflow, import.meta.url), 'utf8');
    assert.ok(source.includes('${{ secrets.BLOGGER_BLOG_ID }}'), workflow + ' must read the configured Blogger blog ID secret');
    assert.ok(!source.includes('${{ vars.BLOGGER_BLOG_ID }}'), workflow + ' must not silently read an unset repository variable');
  }
});

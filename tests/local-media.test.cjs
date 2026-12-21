const { test } = require('node:test');
const assert = require('node:assert/strict');

const ID = 'abcdefghij0123456789';
const OTHER = 'ypy8bw9fgw1zv2b4htp2';

test('manifest parsing accepts only full 20-char ids', async () => {
  const { createLocalVideos } = await import('../src/local-media.mjs');
  const calls = [];
  const local = createLocalVideos({
    url: '/manifest',
    fetchImpl: (url, options) => {
      calls.push([url, options]);
      return Promise.resolve({ ok: true, text: async () => `${ID}\n${OTHER}\r\n junk\n${ID}  \nabc\n` });
    },
  });
  await local.ready;
  assert.equal(local.has(ID), true);
  assert.equal(local.has(OTHER), true);
  assert.equal(local.has('abc'), false);
  assert.equal(local.has('ABCDEFGHIJ0123456789'), false);
  assert.equal(local.has(''), false);
  assert.deepEqual(calls[0], ['/manifest', { cache: 'no-store' }]);
});

test('manifest failures become an empty list and never reject', async () => {
  const { createLocalVideos } = await import('../src/local-media.mjs');
  for (const fetchImpl of [
    () => Promise.resolve({ ok: false, status: 404, text: async () => ID }),
    () => Promise.reject(new Error('offline')),
    () => { throw new Error('boom'); },
    () => Promise.resolve({ ok: true, text: async () => 'not-an-id' }),
  ]) {
    const local = createLocalVideos({ url: '/missing', fetchImpl });
    await local.ready;
    assert.equal(local.has(ID), false);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkStorage } from '../src/lib/chunk-storage';

test('長いセッションを小さなKeychain値に分割し、再起動後に復元して削除できる', async () => {
  const map = new Map<string, string>();
  let fail = false;
  const backing = {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (fail && key.endsWith('.1.1')) throw new Error('Keychain write failed');
      assert.ok(Buffer.byteLength(value) < 2048); map.set(key, value);
    },
    removeItem: async (key: string) => { map.delete(key); },
  };
  const storage = chunkStorage(backing);
  const value = JSON.stringify({ refresh_token: '例😀'.repeat(2200), access_token: 'a'.repeat(3000) });
  await storage.setItem('session', value);
  assert.equal(await chunkStorage(backing).getItem('session'), value);
  fail = true;
  await assert.rejects(storage.setItem('session', value + 'next'));
  assert.equal(await storage.getItem('session'), value);
  fail = false;
  await storage.setItem('session', value + 'next');
  assert.equal(await storage.getItem('session'), value + 'next');
  await storage.removeItem('session');
  assert.equal(await storage.getItem('session'), null);
  assert.equal(map.size, 0);
});

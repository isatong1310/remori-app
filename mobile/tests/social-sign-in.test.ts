import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import ts from 'typescript';
import * as redirect from '../src/lib/auth-redirect';
import { AndroidNavigationGuard } from '../src/lib/android-navigation';

// ネイティブ部品とSupabaseだけを差し替え、実際のログイン処理の受け渡しを確かめる。
async function social({ platform = 'ios', cancel = false, token = 'mock-id-token', callback = `${redirect.AUTH_REDIRECT}?code=mock-code`, androidClient = '', playServices = true, exchangeFails = false, nativeError = '', missingSession = false, tokenFails = false }: { platform?: string; cancel?: boolean; token?: string | null; callback?: string; androidClient?: string; playServices?: boolean; exchangeFails?: boolean; nativeError?: string; missingSession?: boolean; tokenFails?: boolean } = {}) {
  const calls: { kind: string; value: unknown }[] = [];
  const navigation = new AndroidNavigationGuard();
  const record = (kind: string, value: unknown) => calls.push({ kind, value: JSON.parse(JSON.stringify(value)) });
  const mocks: Record<string, unknown> = {
    'react-native': { Platform: { OS: platform } },
    'expo-crypto': { randomUUID, CryptoDigestAlgorithm: { SHA256: 'sha256' }, digestStringAsync: async (algorithm: string, value: string) => createHash(algorithm).update(value).digest('hex') },
    'expo-apple-authentication': { AppleAuthenticationScope: { EMAIL: 'email', FULL_NAME: 'name' }, isAvailableAsync: async () => true, signInAsync: async (value: unknown) => {
      record('apple', value);
      if (cancel) throw { code: 'ERR_REQUEST_CANCELED' };
      return { identityToken: token };
    } },
    'expo-web-browser': { openAuthSessionAsync: async (url: string, back: string) => { record('browser', { url, back }); if (platform === 'android') assert.equal(navigation.authenticating, true); return cancel ? { type: 'cancel' } : { type: 'success', url: callback }; } },
    '@react-native-google-signin/google-signin': { GoogleSignin: {
      configure: (value: unknown) => record('configure', value),
      hasPlayServices: async () => { record('play-services', {}); if (!playServices) throw Error('missing'); return true; },
      signIn: async () => { record('google', {}); if (platform === 'android') assert.equal(navigation.authenticating, true); if (nativeError) throw { code: nativeError }; return { type: cancel ? 'cancelled' : 'success', data: { idToken: token } }; },
    }, isErrorWithCode: (error: { code?: string }) => typeof error.code === 'string', isSuccessResponse: (value: { type: string }) => value.type === 'success', statusCodes: { SIGN_IN_CANCELLED: 'cancel', IN_PROGRESS: 'progress' } },
    './supabase': { supabase: { auth: {
      signInWithIdToken: async (value: unknown) => { record('token', value); return { data: { session: missingSession ? null : { access_token: 'pending-session' } }, error: tokenFails ? 'failed' : null }; },
      signInWithOAuth: async (value: unknown) => { record('oauth', value); return { data: { url: 'https://auth.example.test' }, error: null }; },
      exchangeCodeForSession: async (value: unknown) => { record('exchange', value); if (platform === 'android') assert.equal(navigation.authenticating, true); return { error: exchangeFails ? 'failed' : null }; },
    } } },
    './auth-redirect': redirect,
    './android-navigation': { androidNavigation: navigation },
  };
  const source = await readFile(new URL('../src/lib/social-sign-in.ts', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Script(output).runInNewContext({ exports, process: { env: { EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: androidClient } }, require: (name: string) => { assert.ok(name in mocks, name); return mocks[name]; } });
  return { api: exports as typeof import('../src/lib/social-sign-in'), calls, navigation };
}

test('iPhoneのGoogleはネイティブ認証のIDトークンを渡し、ブラウザを開かない', async () => {
  const h = await social();
  assert.equal(await h.api.signInWithGoogle(), 'done');
  assert.equal(await h.api.signInWithGoogle(), 'done');
  assert.equal(h.calls.filter(c => c.kind === 'configure').length, 1);
  assert.deepEqual(h.calls.filter(c => c.kind === 'token').map(c => c.value), [{ provider: 'google', token: 'mock-id-token' }, { provider: 'google', token: 'mock-id-token' }]);
  assert.equal(h.calls.some(c => c.kind === 'browser' || c.kind === 'oauth'), false);
});

test('AppleにはSHA256のnonce、Supabaseには同じnonceの原文を渡す。毎回変える', async () => {
  const h = await social();
  assert.equal(await h.api.appleAvailable(), true);
  await h.api.signInWithApple();
  await h.api.signInWithApple();
  const native = h.calls.filter(c => c.kind === 'apple').map(c => c.value as { nonce: string });
  const tokens = h.calls.filter(c => c.kind === 'token').map(c => c.value as { nonce: string; provider: string; token: string });
  assert.notEqual(tokens[0].nonce, tokens[1].nonce);
  for (let i = 0; i < 2; i++) {
    assert.equal(native[i].nonce, createHash('sha256').update(tokens[i].nonce).digest('hex'));
    assert.equal(tokens[i].provider, 'apple');
    assert.equal(tokens[i].token, 'mock-id-token');
  }
});

test('Apple・Googleの取消とIDトークンなしではSupabaseへ送らない', async () => {
  for (const provider of ['signInWithApple', 'signInWithGoogle'] as const) {
    const cancelled = await social({ cancel: true });
    assert.equal(await cancelled.api[provider](), 'cancel');
    assert.equal(cancelled.calls.some(c => c.kind === 'token'), false);
    const missing = await social({ token: null });
    await assert.rejects(missing.api[provider]());
    assert.equal(missing.calls.some(c => c.kind === 'token'), false);
  }
});

test('Webのブラウザ経路は指定の戻り先からのcodeだけを交換する', async () => {
  const h = await social({ platform: 'web' });
  assert.equal(await h.api.appleAvailable(), false);
  assert.equal(await h.api.signInWithGoogle(), 'done');
  assert.deepEqual(h.calls.find(c => c.kind === 'oauth')?.value, { provider: 'google', options: { redirectTo: redirect.AUTH_REDIRECT, skipBrowserRedirect: true } });
  assert.equal(h.calls.find(c => c.kind === 'exchange')?.value, 'mock-code');
  assert.equal(h.calls.some(c => c.kind === 'google'), false);
  const wrong = await social({ platform: 'web', callback: `${redirect.AUTH_REDIRECT}extra?state=x&code=bad` });
  await assert.rejects(wrong.api.signInWithGoogle());
  assert.equal(wrong.calls.some(c => c.kind === 'exchange'), false);
});

test('Androidは環境変数に関係なくネイティブ認証。ブラウザ・callback・コード交換に依存しない', async () => {
  for (const androidClient of ['', '未設定', '123-example.apps.googleusercontent.com']) {
    const h = await social({ platform: 'android', androidClient, callback: '', exchangeFails: true });
    assert.equal(await h.api.signInWithGoogle(), 'done');
    assert.equal(h.calls.some(c => c.kind === 'play-services'), true);
    assert.equal(h.calls.some(c => ['browser', 'oauth', 'exchange'].includes(c.kind)), false);
    assert.deepEqual(h.calls.find(c => c.kind === 'configure')?.value, {
      iosClientId: '928697952121-6fn8n8dgfucvf8v12g9a2ssnu1ofb5rn.apps.googleusercontent.com',
      webClientId: '928697952121-0beg1ul5s3173stlokknq2eh6at3t531.apps.googleusercontent.com',
    });
    assert.deepEqual(h.calls.find(c => c.kind === 'token')?.value, { provider: 'google', token: 'mock-id-token' });
    assert.equal(h.navigation.authenticating, false);
    assert.equal(await h.api.appleAvailable(), false);
  }
});

test('署名の設定不足・処理中・Play Servicesなしは取消として黙らずエラー。背景移動の例外も解除', async () => {
  for (const options of [{ nativeError: '10' }, { nativeError: 'progress' }, { playServices: false }, { tokenFails: true }, { missingSession: true }]) {
    const h = await social({ platform: 'android', ...options });
    await assert.rejects(h.api.signInWithGoogle());
    assert.equal(h.navigation.authenticating, false);
    assert.equal(h.calls.some(c => c.kind === 'browser' || c.kind === 'oauth'), false);
  }
  const config = await social({ platform: 'android', nativeError: '10' });
  await assert.rejects(config.api.signInWithGoogle(), { message: 'このアプリでは、まだGoogleのログインを使えないみたい。メールでログインしてね。' });
});

test('Androidでアカウント選択を取り消した場合はセッションを作らず、もう一度選べる', async () => {
  for (const options of [{ cancel: true }, { nativeError: 'cancel' }]) {
    const h = await social({ platform: 'android', ...options });
    assert.equal(await h.api.signInWithGoogle(), 'cancel');
    assert.equal(await h.api.signInWithGoogle(), 'cancel');
    assert.equal(h.navigation.authenticating, false);
    assert.equal(h.calls.some(c => c.kind === 'token'), false);
  }
});

test('AppleもSupabaseセッションなし・交換失敗は次へ進めない', async () => {
  for (const options of [{ missingSession: true }, { tokenFails: true }]) {
    const h = await social(options);
    await assert.rejects(h.api.signInWithApple());
  }
});

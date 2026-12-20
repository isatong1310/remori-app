import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { AUTH_REDIRECT, codeFromRedirect } from './auth-redirect';
import { androidNavigation } from './android-navigation';

export { AUTH_REDIRECT };
export type SocialResult = 'done' | 'cancel';

// Googleとアップルでのログイン（10/18 社長「Google とアップルを足していいよ」・10/22「Google で準備させた方がいい」）。
// メールの6桁のログインも残す。同じメールアドレスなら、Supabaseが同じアカウントにまとめる（同じ本・REMORI）。
// Google（iPhone）：Googleのログインをアプリの中で済ませ、受け取った鍵（IDトークン）をSupabaseに渡す。
//   ブラウザの画面で「〇〇.supabase.co」が出て不審に見えた（10/23 社長）ため。Supabaseは iOS のクライアントIDを受け付け、nonceは確かめない設定（社長が設定済み）
// Google（Android）もネイティブ認証。ブラウザ復帰の通知順やApp Linksに依存しない。
// Google Cloudには jp.remori.app と、EAS / Play の各SHA-1を登録する（review/1029_01）。
// Apple：iPhoneの「Appleでサインイン」で受け取った鍵を、Supabaseに渡す（nonceで、すり替えを防ぐ）。
// クライアントIDは秘密の鍵ではない（アプリに入って配られる）
const GOOGLE_IOS_CLIENT_ID = '928697952121-6fn8n8dgfucvf8v12g9a2ssnu1ofb5rn.apps.googleusercontent.com';
const GOOGLE_WEB_CLIENT_ID = '928697952121-0beg1ul5s3173stlokknq2eh6at3t531.apps.googleusercontent.com';
// Android SDKはpackageと署名でクライアントを選び、IDトークンの宛先にはWebのIDを使う。
let googleConfigured = false;
async function signInWithGoogleNative(): Promise<SocialResult> {
  if (!supabase) throw new Error('いまは、ログインの準備中だよ。');
  if (!googleConfigured) { GoogleSignin.configure({ iosClientId: GOOGLE_IOS_CLIENT_ID, webClientId: GOOGLE_WEB_CLIENT_ID }); googleConfigured = true; }
  let idToken: string | null;
  try {
    if (Platform.OS === 'android' && !(await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }))) throw new Error('play-services');
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return 'cancel';
    idToken = response.data.idToken;
  } catch (failure) {
    if (isErrorWithCode(failure) && failure.code === statusCodes.SIGN_IN_CANCELLED) return 'cancel';
    if (isErrorWithCode(failure) && failure.code === statusCodes.IN_PROGRESS) throw new Error('Googleの画面を閉じてから、もう一度ためしてね。');
    if (Platform.OS === 'android' && isErrorWithCode(failure) && failure.code === '10') throw new Error('このアプリでは、まだGoogleのログインを使えないみたい。メールでログインしてね。');
    throw new Error('Googleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  }
  if (!idToken) throw new Error('Googleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error || !data.session) throw new Error('Googleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  return 'done';
}
export async function signInWithGoogle(): Promise<SocialResult> {
  const finish = Platform.OS === 'android' ? androidNavigation.beginAuth() : undefined;
  try {
    if (Platform.OS === 'android' || Platform.OS === 'ios') return await signInWithGoogleNative();
    return await signInWithGoogleBrowser();
  } finally { finish?.(); }
}

async function signInWithGoogleBrowser(): Promise<SocialResult> {
  if (!supabase) throw new Error('いまは、ログインの準備中だよ。');
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: AUTH_REDIRECT, skipBrowserRedirect: true } });
  if (error || !data?.url) throw new Error('Googleのログインを開けなかったよ。少ししてからもう一度ためしてね。');
  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT);
  if (result.type !== 'success') return 'cancel';
  const code = codeFromRedirect(result.url);
  if (!code) throw new Error('Googleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw new Error('Googleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  return 'done';
}

// Appleでサインインは、iPhoneでだけ出す。
// 10/23：社長がApple Developerで jp.remori.app に「Sign In with Apple」をオンにしたので再開（ビルド5・6はこれがなくて失敗した）
export const APPLE_SIGN_IN_READY = true;
export async function appleAvailable(): Promise<boolean> {
  if (!APPLE_SIGN_IN_READY || Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

export async function signInWithApple(): Promise<SocialResult> {
  if (!supabase) throw new Error('いまは、ログインの準備中だよ。');
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL, AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      nonce: hashedNonce,
    });
  } catch (failure) {
    if ((failure as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return 'cancel';
    throw new Error('Appleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  }
  if (!credential.identityToken) throw new Error('Appleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error || !data.session) throw new Error('Appleのログインが、うまくいかなかったよ。もう一度ためしてね。');
  return 'done';
}

import { Redirect } from 'expo-router';

// 実物の本をつなぎ直す旧リンクは、アプリの目次へ戻す。
export default function RelinkRoute() { return <Redirect href="/" />; }

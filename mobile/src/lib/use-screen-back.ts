import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import { useAndroidLinkGuard } from './use-android-link-guard';

// 画面にある戻るとAndroidの戻るを同じ処理へ渡す。裏の画面には登録しない。
export function useScreenBack(back?: () => void, blocked = false) {
  const navigation = useNavigation();
  useAndroidLinkGuard(undefined, blocked);
  // iPhoneの端から戻る操作も、入力・録音・送信中は画面上の戻るとそろえる。
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'ios') return;
    navigation.setOptions({ gestureEnabled: !blocked });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [blocked, navigation]));
  useFocusEffect(useCallback(() => {
    const handle = () => {
      if (blocked) return true;
      if (!back) return false;
      back(); return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', handle);
    // 開発Webでは同じハンドラをEscapeで試す。実機の戻る試験は別に行う。
    const key = (event: KeyboardEvent) => { if (!event.defaultPrevented && event.key === 'Escape' && handle()) event.preventDefault(); };
    if (__DEV__ && Platform.OS === 'web') window.addEventListener('keydown', key);
    return () => {
      subscription.remove();
      if (__DEV__ && Platform.OS === 'web') window.removeEventListener('keydown', key);
    };
  }, [back, blocked]));
}

import { useCallback } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { androidNavigation } from './android-navigation';
import type { TagTarget } from './tag-url';

export function useAndroidLinkGuard(target?: TagTarget, blocked = false) {
  const kind = target?.kind, id = target?.id;
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    return androidNavigation.hold(kind && id ? { kind, id } : undefined, blocked);
  }, [kind, id, blocked]));
}

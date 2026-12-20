import { createContext, useContext } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

// 開発Webの負荷試験だけで使う。実機はOSの文字倍率をそのまま使う。
export const ReviewTextScale = createContext<number | null>(null);
export function useTextLayout() {
  const dimensions = useWindowDimensions();
  const reviewScale = useContext(ReviewTextScale);
  const fontScale = __DEV__ && Platform.OS === 'web' && reviewScale !== null ? reviewScale : dimensions.fontScale;
  return { ...dimensions, fontScale, largeText: fontScale > 1.3 };
}

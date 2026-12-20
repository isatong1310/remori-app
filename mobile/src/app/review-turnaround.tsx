import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { TurnaroundReview } from '../../review/1102_07';

export default function ReviewTurnaround() {
  const enabled = __DEV__ && (Platform.OS === 'web' || process.env.EXPO_PUBLIC_UI_REVIEW === '1');
  return enabled ? <TurnaroundReview/> : <Redirect href="/"/>;
}

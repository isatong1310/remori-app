import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { RealGapsReview } from '../../review/1102_04';

export default function ReviewRealGaps() {
  return __DEV__ && Platform.OS === 'web' ? <RealGapsReview/> : <Redirect href="/"/>;
}

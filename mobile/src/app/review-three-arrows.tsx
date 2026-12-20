import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { ThreeArrowsReview } from '../../review/1102_06';

export default function ReviewThreeArrows() {
  return __DEV__ && Platform.OS === 'web' ? <ThreeArrowsReview /> : <Redirect href="/" />;
}

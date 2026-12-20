import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { MemoriesReview } from '../../review/1102_03';

export default function ReviewMemories() {
  return __DEV__ && Platform.OS === 'web' ? <MemoriesReview /> : <Redirect href="/" />;
}

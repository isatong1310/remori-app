import { useEffect } from 'react';
import { cancelAnimation, Easing, ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { observeMemoryWeight, type WeightSource } from './memory-weight';
import { useReducedMotion } from './use-reduced-motion';

export function useMemoryWeight(source: WeightSource) {
  const weight = useSharedValue(0), reduced = useReducedMotion();
  useEffect(() => {
    cancelAnimation(weight);
    if (reduced) { weight.set(0); return; }
    const stop = observeMemoryWeight(source, value => {
      weight.set(withTiming(value, { duration: 600, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }));
    });
    return () => { stop(); cancelAnimation(weight); };
  }, [reduced, source, weight]);
  return weight;
}

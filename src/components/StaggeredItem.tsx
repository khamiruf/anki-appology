import React, { useEffect, useRef } from 'react';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withTiming,
  Easing,
} from 'react-native-reanimated';

const MAX_ANIMATED_INDEX = 10;
const STAGGER_DELAY = 50;
const DURATION = 300;

interface Props {
  index: number;
  children: React.ReactNode;
}

export function StaggeredItem({ index, children }: Props) {
  const hasAnimated = useRef(false);
  const opacity = useSharedValue(index < MAX_ANIMATED_INDEX ? 0 : 1);
  const translateY = useSharedValue(index < MAX_ANIMATED_INDEX ? 8 : 0);

  useEffect(() => {
    if (hasAnimated.current || index >= MAX_ANIMATED_INDEX) return;
    hasAnimated.current = true;

    const delay = STAGGER_DELAY * index;
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: DURATION, easing: Easing.out(Easing.quad) })
    );
    translateY.value = withDelay(
      delay,
      withTiming(0, { duration: DURATION, easing: Easing.out(Easing.quad) })
    );
  }, []);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

import React, { useEffect, useCallback, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  interpolate,
  Extrapolation,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useReviewStore } from '../../src/stores/reviewStore';
import type { Rating } from '../../src/types';
import {
  useTheme,
  space,
  radius,
  fontSize,
  lineHeight,
  fontFamily,
  detectScript,
  scriptTypography,
} from '../../src/theme';

const { width: W, height: H } = Dimensions.get('window');
const CARD_W = Math.min(W - 32, 560);
const CARD_H = Math.min(H * 0.5, 460);
const SWIPE_THRESHOLD = CARD_W * 0.4;
const SWIPE_V_THRESHOLD = CARD_H * 0.35;

const RATING_LABELS: Record<Rating, string> = {
  again: 'Again',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};

type HintPos = 'Left' | 'Right' | 'Top' | 'Bottom';
const DIRECTION_HINTS: Array<{
  rating: Rating;
  icon: 'arrow-left' | 'arrow-right' | 'arrow-up' | 'arrow-down';
  pos: HintPos;
}> = [
  { rating: 'again', icon: 'arrow-left', pos: 'Left' },
  { rating: 'good', icon: 'arrow-right', pos: 'Right' },
  { rating: 'easy', icon: 'arrow-up', pos: 'Top' },
  { rating: 'hard', icon: 'arrow-down', pos: 'Bottom' },
];

export default function ReviewScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const { loadQueue, rateCard, currentCard, progress, queue, currentIndex, sessionTotal } =
    useReviewStore();

  const [flipped, setFlipped] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const flipRotation = useSharedValue(0);
  const cardOpacity = useSharedValue(1);
  const cardEntranceY = useSharedValue(0);

  useEffect(() => {
    if (deckId) loadQueue(deckId);
  }, [deckId]);

  useEffect(() => {
    setFlipped(false);
    setIsFlipped(false);
  }, [currentIndex]);

  const card = currentCard();
  const done = currentIndex >= queue.length && sessionTotal > 0;

  const ratingAccents: Record<Rating, string> = useMemo(
    () => ({ again: colors.again, hard: colors.hard, good: colors.good, easy: colors.easy }),
    [colors]
  );

  const flipCard = useCallback(() => {
    if (flipped) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    flipRotation.value = withSpring(180, {
      damping: 20,
      stiffness: 90,
      overshootClamping: true,
    });
    setFlipped(true);
    setIsFlipped(true);
  }, [flipped]);

  function advance(rating: Rating) {
    translateX.value = 0;
    translateY.value = 0;
    flipRotation.value = 0;
    cardOpacity.value = 0;
    cardEntranceY.value = 12;
    setFlipped(false);
    setIsFlipped(false);

    rateCard(rating).then(() => {
      cardOpacity.value = withTiming(1, { duration: 260 });
      cardEntranceY.value = withTiming(0, {
        duration: 300,
        easing: Easing.out(Easing.quad),
      });
    });
  }

  const doRate = useCallback((rating: Rating) => {
    Haptics.impactAsync(
      rating === 'again' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium
    );
    const tx = rating === 'good' ? W * 1.5 : rating === 'again' ? -W * 1.5 : 0;
    const ty = rating === 'easy' ? -H : rating === 'hard' ? H * 0.8 : 0;

    translateX.value = withTiming(tx, { duration: 260 });
    translateY.value = withTiming(ty, { duration: 260 }, (finished) => {
      if (finished) runOnJS(advance)(rating);
    });
  }, []);

  const tapGesture = Gesture.Tap().onEnd((_e, success) => {
    if (success && !isFlipped) runOnJS(flipCard)();
  });

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      translateX.value = e.translationX;
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      const dx = e.translationX;
      const dy = e.translationY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (!isFlipped) {
        translateX.value = withSpring(0, { damping: 18 });
        translateY.value = withSpring(0, { damping: 18 });
        return;
      }

      let rating: Rating | null = null;
      if (absDx > SWIPE_THRESHOLD && absDx > absDy) {
        rating = dx > 0 ? 'good' : 'again';
      } else if (absDy > SWIPE_V_THRESHOLD && absDy > absDx) {
        rating = dy < 0 ? 'easy' : 'hard';
      }

      if (rating) {
        runOnJS(doRate)(rating);
      } else {
        translateX.value = withSpring(0, { damping: 18 });
        translateY.value = withSpring(0, { damping: 18 });
      }
    });

  const cardGesture = Gesture.Simultaneous(tapGesture, panGesture);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value + cardEntranceY.value },
      {
        rotate: `${interpolate(
          translateX.value,
          [-W / 2, 0, W / 2],
          [-10, 0, 10],
          Extrapolation.CLAMP
        )}deg`,
      },
    ],
  }));

  const frontOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(flipRotation.value, [0, 90], [1, 0], Extrapolation.CLAMP),
  }));

  const backOpacity = useAnimatedStyle(() => ({
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: interpolate(flipRotation.value, [90, 180], [0, 1], Extrapolation.CLAMP),
  }));

  const hintTintStyle = useAnimatedStyle(() => {
    const dx = translateX.value;
    const dy = translateY.value;
    const intensity =
      Math.min(
        Math.max(Math.abs(dx) / SWIPE_THRESHOLD, Math.abs(dy) / SWIPE_V_THRESHOLD),
        1
      ) * 0.22;
    const color =
      dx > 30 ? ratingAccents.good
        : dx < -30 ? ratingAccents.again
        : dy < -30 ? ratingAccents.easy
        : dy > 30 ? ratingAccents.hard
        : 'transparent';
    return { opacity: intensity, backgroundColor: color };
  });

  const againHint = useAnimatedStyle(() => {
    const p = Math.min(Math.max(0, -translateX.value / SWIPE_THRESHOLD), 1);
    return { opacity: 0.4 + p * 0.6, transform: [{ scale: 1 + p * 0.15 }] };
  });
  const goodHint = useAnimatedStyle(() => {
    const p = Math.min(Math.max(0, translateX.value / SWIPE_THRESHOLD), 1);
    return { opacity: 0.4 + p * 0.6, transform: [{ scale: 1 + p * 0.15 }] };
  });
  const easyHint = useAnimatedStyle(() => {
    const p = Math.min(Math.max(0, -translateY.value / SWIPE_V_THRESHOLD), 1);
    return { opacity: 0.4 + p * 0.6, transform: [{ scale: 1 + p * 0.15 }] };
  });
  const hardHint = useAnimatedStyle(() => {
    const p = Math.min(Math.max(0, translateY.value / SWIPE_V_THRESHOLD), 1);
    return { opacity: 0.4 + p * 0.6, transform: [{ scale: 1 + p * 0.15 }] };
  });
  const hintStyles = { again: againHint, hard: hardHint, good: goodHint, easy: easyHint };

  const s = useMemo(() => styles(colors), [colors]);

  if (done) {
    return (
      <View style={[s.container, s.doneContainer]}>
        <View style={s.doneCircle}>
          <Feather name="check" size={32} color={colors.onPrimary} strokeWidth={2.5} />
        </View>
        <Text style={s.doneText}>Session complete</Text>
        <Text style={s.doneSub}>
          {sessionTotal} {sessionTotal === 1 ? 'card' : 'cards'} reviewed
        </Text>
        <TouchableOpacity
          style={s.doneBtn}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Text style={s.doneBtnText}>Back to Decks</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!card) return null;

  const hasBack = card.back && card.back.trim().length > 0;
  const frontScript = detectScript(card.front);
  const backScript = hasBack ? detectScript(card.back) : frontScript;
  const frontTypo = scriptTypography[frontScript];
  const backTypo = scriptTypography[backScript];

  return (
    <View style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 12, left: 12, right: 12, bottom: 12 }}
        >
          <Feather name="x" size={22} color={colors.textMuted} />
        </TouchableOpacity>
        <View style={s.progressBar}>
          <View style={[s.progressFill, { width: `${progress() * 100}%` }]} />
        </View>
        <Text style={s.progressText}>
          {currentIndex}<Text style={s.progressTextMuted}>/{sessionTotal}</Text>
        </Text>
      </View>

      {/* Card stage */}
      <View style={s.cardArea}>
        {flipped && DIRECTION_HINTS.map(({ rating, icon, pos }) => {
          const posStyle = pos === 'Left' ? s.hintPosLeft
            : pos === 'Right' ? s.hintPosRight
            : pos === 'Top' ? s.hintPosTop
            : s.hintPosBottom;
          return (
          <Animated.View
            key={rating}
            style={[posStyle, hintStyles[rating]]}
            pointerEvents="none"
          >
            <View style={[s.hintChip, { backgroundColor: ratingAccents[rating] }]}>
              <Feather name={icon} size={14} color={colors.onPrimary} strokeWidth={2.5} />
            </View>
          </Animated.View>
          );
        })}

        <GestureDetector gesture={cardGesture}>
          <Animated.View style={[s.cardWrapper, cardStyle]}>
            <Animated.View style={[StyleSheet.absoluteFill, s.swipeHint, hintTintStyle]} />

            {/* Front face */}
            <Animated.View style={[s.cardFace, frontOpacity]}>
              <Text style={s.cardLabel}>Question</Text>
              <Text style={[
                s.cardText,
                {
                  fontFamily: frontTypo.fontFamily,
                  lineHeight: (fontSize.title + 2) * frontTypo.lineHeight,
                  letterSpacing: frontTypo.letterSpacing,
                  fontSize: (fontSize.title + 2) * frontTypo.fontSizeScale,
                },
              ]}>
                {card.front}
              </Text>
              {!flipped && (
                <View style={s.tapHintRow}>
                  <Feather name="chevron-down" size={14} color={colors.textFaint} />
                  <Text style={s.tapHint}>Tap to reveal answer</Text>
                </View>
              )}
            </Animated.View>

            {/* Back face */}
            <Animated.View style={[s.cardFace, backOpacity]}>
              <Text style={s.cardLabel}>Answer</Text>
              {hasBack ? (
                <Text style={[
                  s.cardText,
                  {
                    fontFamily: backTypo.fontFamily,
                    lineHeight: (fontSize.title + 2) * backTypo.lineHeight,
                    letterSpacing: backTypo.letterSpacing,
                    fontSize: (fontSize.title + 2) * backTypo.fontSizeScale,
                  },
                ]}>
                  {card.back}
                </Text>
              ) : (
                <View style={s.emptyBackBlock}>
                  <Feather name="minus" size={20} color={colors.textFaint} />
                  <Text style={s.emptyBackText}>This card has no answer side</Text>
                  <Text style={s.emptyBackSub}>Rate it to continue</Text>
                </View>
              )}
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>

      {/* Rating buttons — Good is primary, others are secondary */}
      {flipped && (
        <View style={s.ratingRow}>
          <TouchableOpacity
            style={[s.ratingBtn, s.ratingBtnSecondary, { backgroundColor: colors.dangerSoft }]}
            onPress={() => doRate('again')}
            activeOpacity={0.82}
          >
            <Text style={[s.ratingBtnTextSecondary, { color: colors.again }]}>
              {RATING_LABELS.again}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.ratingBtn, s.ratingBtnSecondary, { backgroundColor: colors.warningSoft }]}
            onPress={() => doRate('hard')}
            activeOpacity={0.82}
          >
            <Text style={[s.ratingBtnTextSecondary, { color: colors.hard }]}>
              {RATING_LABELS.hard}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.ratingBtn, s.ratingBtnPrimary, { backgroundColor: colors.good }]}
            onPress={() => doRate('good')}
            activeOpacity={0.82}
          >
            <Text style={s.ratingBtnTextPrimary}>{RATING_LABELS.good}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.ratingBtn, s.ratingBtnSecondary, { backgroundColor: colors.primarySoft }]}
            onPress={() => doRate('easy')}
            activeOpacity={0.82}
          >
            <Text style={[s.ratingBtnTextSecondary, { color: colors.easy }]}>
              {RATING_LABELS.easy}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function styles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },

    doneContainer: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
    doneCircle: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: c.success,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: space.sm,
    },
    doneText: {
      fontSize: fontSize.display,
      fontFamily: fontFamily.displayMedium,
      color: c.text,
      letterSpacing: -0.4,
    },
    doneSub: {
      fontSize: fontSize.body,
      fontFamily: fontFamily.body,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 320,
      lineHeight: fontSize.body * lineHeight.normal,
    },
    doneBtn: {
      marginTop: space.lg,
      backgroundColor: c.primary,
      borderRadius: radius.md,
      paddingHorizontal: space.xxl,
      paddingVertical: space.md + 2,
    },
    doneBtnText: {
      color: c.onPrimary,
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.body,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingTop: 56,
      paddingBottom: space.md,
      gap: space.md,
      backgroundColor: c.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    progressBar: {
      flex: 1,
      height: 6,
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', backgroundColor: c.primary, borderRadius: radius.pill },
    progressText: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.bodySemiBold,
      color: c.text,
      minWidth: 40,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    progressTextMuted: { color: c.textFaint, fontFamily: fontFamily.body },

    cardArea: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space.lg,
    },
    cardWrapper: {
      width: CARD_W,
      height: CARD_H,
      borderRadius: radius.xl,
      backgroundColor: c.cardBg,
      shadowColor: c.shadow,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 1,
      shadowRadius: 28,
      elevation: 8,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    swipeHint: { borderRadius: radius.xl, zIndex: 1 },
    cardFace: {
      flex: 1,
      paddingHorizontal: space.xxl,
      paddingVertical: space.xxl,
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.lg,
    },
    cardLabel: {
      fontSize: fontSize.micro,
      fontFamily: fontFamily.bodySemiBold,
      letterSpacing: 1.8,
      color: c.textFaint,
      textTransform: 'uppercase',
    },
    cardText: {
      fontSize: fontSize.title + 2,
      fontFamily: fontFamily.displayRegular,
      color: c.text,
      textAlign: 'center',
      lineHeight: (fontSize.title + 2) * lineHeight.relaxed,
      letterSpacing: -0.2,
    },
    tapHintRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: space.sm,
    },
    tapHint: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textFaint,
    },

    emptyBackBlock: {
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.lg,
    },
    emptyBackText: {
      fontSize: fontSize.body,
      fontFamily: fontFamily.bodyMedium,
      color: c.textMuted,
    },
    emptyBackSub: {
      fontSize: fontSize.small,
      fontFamily: fontFamily.body,
      color: c.textFaint,
    },

    hintPosLeft: { position: 'absolute', left: space.md, top: '50%', marginTop: -16, zIndex: 2 },
    hintPosRight: { position: 'absolute', right: space.md, top: '50%', marginTop: -16, zIndex: 2 },
    hintPosTop: { position: 'absolute', top: space.sm, left: '50%', marginLeft: -16, zIndex: 2 },
    hintPosBottom: { position: 'absolute', bottom: space.sm, left: '50%', marginLeft: -16, zIndex: 2 },
    hintChip: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: c.shadow,
      shadowOpacity: 1,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },

    ratingRow: {
      flexDirection: 'row',
      paddingHorizontal: space.md,
      paddingTop: space.sm,
      paddingBottom: space.xl + space.sm,
      gap: space.sm,
    },
    ratingBtn: {
      flex: 1,
      borderRadius: radius.md,
      alignItems: 'center',
    },
    ratingBtnPrimary: {
      flex: 1.4,
      paddingVertical: space.md + 6,
    },
    ratingBtnSecondary: {
      paddingVertical: space.md + 2,
    },
    ratingBtnTextPrimary: {
      fontFamily: fontFamily.bodyBold,
      fontSize: fontSize.body,
      color: c.onPrimary,
      letterSpacing: 0.2,
    },
    ratingBtnTextSecondary: {
      fontFamily: fontFamily.bodySemiBold,
      fontSize: fontSize.small,
    },
  });
}

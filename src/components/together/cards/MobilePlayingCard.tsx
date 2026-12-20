import React, { useEffect } from 'react';
import { Text, TouchableOpacity, StyleSheet, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
  useReducedMotion,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

export type MobileCardSuit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export interface MobileCardInstance {
  id: string;
  suit: MobileCardSuit;
  rank: string;
}

const SUIT_META: Record<MobileCardSuit, { symbol: string; color: string }> = {
  hearts: { symbol: '♥', color: '#e11d48' },
  diamonds: { symbol: '♦', color: '#e11d48' },
  clubs: { symbol: '♣', color: '#0f172a' },
  spades: { symbol: '♠', color: '#0f172a' },
};

interface MobilePlayingCardProps {
  card?: MobileCardInstance | null;
  faceDown?: boolean;
  playable?: boolean;
  rejected?: boolean;
  pending?: boolean;
  onPress?: () => void;
}

export const MobilePlayingCard: React.FC<MobilePlayingCardProps> = ({
  card,
  faceDown = false,
  playable = false,
  rejected = false,
  pending = false,
  onPress,
}) => {
  const reducedMotion = useReducedMotion();
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (rejected && !reducedMotion) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      translateX.value = withSequence(
        withTiming(-8, { duration: 45 }),
        withTiming(8, { duration: 45 }),
        withTiming(-6, { duration: 45 }),
        withTiming(6, { duration: 45 }),
        withTiming(0, { duration: 45 })
      );
    }
  }, [rejected, reducedMotion, translateX]);

  useEffect(() => {
    if (!reducedMotion) {
      translateY.value = withSpring(playable ? -6 : 0, { damping: 14, stiffness: 180 });
      scale.value = withSpring(playable ? 1.03 : 1, { damping: 14, stiffness: 180 });
    }
  }, [playable, reducedMotion, translateY, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
    opacity: pending ? 0.65 : 1,
  }));

  const suit = card ? SUIT_META[card.suit] : null;

  const handlePress = () => {
    if (!onPress) return;
    Haptics.impactAsync(
      faceDown ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
    ).catch(() => {});
    onPress();
  };

  return (
    <Animated.View style={animatedStyle}>
      <TouchableOpacity
        activeOpacity={0.85}
        disabled={!onPress}
        onPress={handlePress}
        style={[
          styles.card,
          faceDown ? styles.cardBack : styles.cardFace,
          playable && styles.playableRing,
        ]}
      >
        {faceDown || !card || !suit ? (
          <View style={styles.backInner}>
            <Text style={styles.backEmoji}>🂠</Text>
          </View>
        ) : (
          <>
            <View style={styles.cornerTop}>
              <Text style={[styles.rank, { color: suit.color }]}>{card.rank}</Text>
              <Text style={[styles.suitSm, { color: suit.color }]}>{suit.symbol}</Text>
            </View>
            <Text style={[styles.suitCenter, { color: suit.color }]}>{suit.symbol}</Text>
            <View style={[styles.cornerTop, styles.cornerBottom]}>
              <Text style={[styles.rank, { color: suit.color }]}>{card.rank}</Text>
              <Text style={[styles.suitSm, { color: suit.color }]}>{suit.symbol}</Text>
            </View>
          </>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: 68,
    height: 98,
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 6,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  cardFace: {
    backgroundColor: '#ffffff',
    borderColor: '#cbd5e1',
  },
  cardBack: {
    backgroundColor: '#4338ca',
    borderColor: '#818cf8',
  },
  playableRing: {
    borderColor: '#34d399',
    borderWidth: 2.5,
    shadowColor: '#10b981',
    shadowOpacity: 0.5,
  },
  backInner: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backEmoji: {
    fontSize: 24,
  },
  cornerTop: {
    alignItems: 'flex-start',
  },
  cornerBottom: {
    alignItems: 'flex-end',
    transform: [{ rotate: '180deg' }],
  },
  rank: {
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 14,
  },
  suitSm: {
    fontSize: 11,
    lineHeight: 12,
  },
  suitCenter: {
    fontSize: 22,
    alignSelf: 'center',
  },
});

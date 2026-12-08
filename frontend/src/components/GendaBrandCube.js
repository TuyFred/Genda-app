import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Colors } from '../constants/brand';

const NATIVE = Platform.OS !== 'web';

const WORDS = ['SAFE', 'FAST', 'NEAR', 'RIDE', 'TRACK', 'GO'];

const FACES = [
  { front: Colors.primary, side: '#2A5FA8', top: '#6BA3E8' },
  { front: Colors.primaryDeep, side: '#245090', top: '#5B92D4' },
  { front: Colors.cta, side: '#2F6FB8', top: '#7AB0EF' },
  { front: Colors.secondary, side: '#2863A0', top: '#6299D4' },
  { front: '#4A7FC4', side: '#3568A8', top: '#78A4DC' },
  { front: Colors.onSurface, side: '#122845', top: '#3D5F8F' },
];

/** Alternate tumble axes so it feels like a die, not a card flip. */
const ROLLS = [
  { axis: 'Y', dir: 1 },
  { axis: 'X', dir: 1 },
  { axis: 'Y', dir: -1 },
  { axis: 'X', dir: -1 },
  { axis: 'Y', dir: 1 },
  { axis: 'X', dir: 1 },
];

/**
 * Bundle bust: v6 — dice tumble via rotateX/Y + perspective (no translateZ).
 */
export default function GendaBrandCube() {
  const { width } = useWindowDimensions();
  const box = width < 360 ? 78 : width < 420 ? 92 : 104;
  const depth = Math.round(box * 0.22);

  const roll = useRef(new Animated.Value(0)).current;
  const settle = useRef(new Animated.Value(0)).current;
  const [face, setFace] = useState(0);
  const [axis, setAxis] = useState('Y');
  const [dir, setDir] = useState(1);
  const [reduceMotion, setReduceMotion] = useState(false);
  const rollIndex = useRef(0);
  const faceRef = useRef(0);
  const running = useRef(false);

  useEffect(() => {
    let live = true;
    try {
      AccessibilityInfo.isReduceMotionEnabled?.()
        ?.then?.((v) => {
          if (live) setReduceMotion(!!v);
        })
        ?.catch?.(() => {});
    } catch {
      /* ignore */
    }
    return () => {
      live = false;
    };
  }, []);

  const tumbleOnce = useCallback(() => {
    if (running.current) return;
    running.current = true;

    const next = ROLLS[rollIndex.current % ROLLS.length];
    rollIndex.current += 1;
    setAxis(next.axis);
    setDir(next.dir);

    roll.setValue(0);
    Animated.timing(roll, {
      toValue: 1,
      duration: 720,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start(({ finished }) => {
      running.current = false;
      if (!finished) return;
      roll.setValue(0);
      Animated.sequence([
        Animated.timing(settle, {
          toValue: 1,
          duration: 90,
          useNativeDriver: NATIVE,
        }),
        Animated.timing(settle, {
          toValue: 0,
          duration: 140,
          useNativeDriver: NATIVE,
        }),
      ]).start();
    });

    // Swap face when the die is edge-on (~halfway).
    setTimeout(() => {
      faceRef.current = (faceRef.current + 1) % WORDS.length;
      setFace(faceRef.current);
    }, 360);
  }, [roll, settle]);

  useEffect(() => {
    if (reduceMotion) return undefined;

    tumbleOnce();
    const timer = setInterval(tumbleOnce, 2600);
    return () => {
      clearInterval(timer);
      running.current = false;
      roll.stopAnimation();
      settle.stopAnimation();
    };
  }, [reduceMotion, tumbleOnce, roll, settle]);

  const palette = FACES[face];
  const word = WORDS[face];
  const wordColor = face === 5 ? Colors.primarySoft : '#FFFFFF';

  // 0→90 then snap to −90→0 so the new face lands upright (dice tumble).
  const angle = roll.interpolate({
    inputRange: [0, 0.499, 0.5, 1],
    outputRange: ['0deg', `${dir * 90}deg`, `${dir * -90}deg`, '0deg'],
  });

  const scale = roll.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.88, 1],
  });

  const bounce = settle.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -5],
  });

  const dieTransform =
    axis === 'X'
      ? [{ perspective: 900 }, { rotateX: angle }, { scale }, { translateY: bounce }]
      : [{ perspective: 900 }, { rotateY: angle }, { scale }, { translateY: bounce }];

  // Hide word when nearly edge-on so text doesn't stretch badly.
  const wordOpacity = roll.interpolate({
    inputRange: [0, 0.28, 0.5, 0.72, 1],
    outputRange: [1, 0.15, 0, 0.15, 1],
  });

  return (
    <View
      style={styles.wrap}
      accessibilityRole="image"
      accessibilityLabel="GENDA: Safe, Fast, Near, Ride, Track, Go"
    >
      <View
        style={[
          styles.stage,
          {
            width: box + depth + 16,
            height: box + depth + 28,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.shadow,
            {
              width: box * 0.9,
              opacity: roll.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.85, 0.35, 0.85],
              }),
              transform: [
                {
                  scaleX: roll.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [1, 0.7, 1],
                  }),
                },
              ],
            },
          ]}
        />

        <Animated.View style={[styles.die, { transform: dieTransform }]}>
          <View style={[styles.boxGroup, { width: box + depth, height: box + depth }]}>
            <View
              style={[
                styles.topFace,
                {
                  width: box,
                  height: depth,
                  backgroundColor: palette.top,
                  left: depth / 2,
                  top: 0,
                },
              ]}
            >
              <View style={[styles.topSheen, { height: depth * 0.45 }]} />
            </View>

            <View
              style={[
                styles.sideFace,
                {
                  width: depth,
                  height: box,
                  backgroundColor: palette.side,
                  right: 0,
                  top: depth / 2,
                },
              ]}
            />

            <View
              style={[
                styles.frontFace,
                {
                  width: box,
                  height: box,
                  backgroundColor: palette.front,
                  left: 0,
                  top: depth / 2,
                },
              ]}
            >
              <View style={styles.frontEdgeL} pointerEvents="none" />
              <View style={styles.frontEdgeT} pointerEvents="none" />
              <View style={styles.frontSheen} pointerEvents="none" />
              <View style={styles.pipTL} pointerEvents="none" />
              <View style={styles.pipBR} pointerEvents="none" />
              <Animated.Text
                style={[
                  styles.word,
                  {
                    fontSize: box < 86 ? 15 : 17,
                    color: wordColor,
                    opacity: wordOpacity,
                  },
                ]}
                numberOfLines={1}
              >
                {word}
              </Animated.Text>
              <Animated.Text style={[styles.brandTiny, { opacity: wordOpacity }]}>
                GENDA
              </Animated.Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginBottom: 4,
    paddingVertical: 10,
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  shadow: {
    position: 'absolute',
    bottom: 4,
    height: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 58, 107, 0.22)',
  },
  die: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxGroup: {
    position: 'relative',
  },
  topFace: {
    position: 'absolute',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
  },
  topSheen: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  sideFace: {
    position: 'absolute',
    borderBottomRightRadius: 10,
    borderTopRightRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  frontFace: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    overflow: 'hidden',
    elevation: 8,
  },
  frontEdgeL: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: 'rgba(0,0,0,0.1)',
  },
  frontEdgeT: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 7,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  frontSheen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  pipTL: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  pipBR: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  word: {
    fontWeight: '800',
    letterSpacing: 2,
    textAlign: 'center',
    textShadowColor: 'rgba(26, 58, 107, 0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  brandTiny: {
    position: 'absolute',
    bottom: 10,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.4,
    color: 'rgba(255,255,255,0.72)',
  },
});

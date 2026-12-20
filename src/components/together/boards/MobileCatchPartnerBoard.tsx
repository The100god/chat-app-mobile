import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  PanResponder,
  Pressable,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import {
  TogetherRoom,
  CatchPartnerState,
} from '../../../states/togetherTypes';
import {
  Trophy,
  RotateCcw,
  Sparkles,
  Users,
  Zap,
  ArrowUp,
  ArrowDown,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  ArrowRightLeft,
} from 'lucide-react-native';

const ARENA_W = 800;
const ARENA_H = 600;
const PLAYER_RADIUS = 18;
const BASE_SPEED = 6.2; // px per 60fps frame (~370 px/s)
const BOOST_SPEED = 9.8; // px per 60fps frame (~590 px/s)
const EMIT_INTERVAL_MS = 45; // ~20Hz matching web
const JOYSTICK_RADIUS = 42;

const toPctX = (x: number) => `${(x / ARENA_W) * 100}%` as const;
const toPctY = (y: number) => `${(y / ARENA_H) * 100}%` as const;

interface MobileCatchPartnerBoardProps {
  room: TogetherRoom;
  currentUserId: string;
  partnerName: string;
  onEmit: (event: string, data: any) => void;
  onLeaveGame?: () => void;
}

export const MobileCatchPartnerBoard: React.FC<MobileCatchPartnerBoardProps> = ({
  room,
  currentUserId,
  partnerName,
  onEmit,
  onLeaveGame,
}) => {
  const { theme } = useTheme();

  const participants = room.participants || [];
  const partnerId = participants.find((id) => id !== currentUserId) || '';

  const rawCP = room.state?.catchPartner as CatchPartnerState | undefined;
  const rawStatus = rawCP?.status;
  const resolvedStatus =
    rawStatus === 'setup'
      ? 'setup'
      : rawStatus === 'waiting' && participants.length >= 2
      ? 'setup'
      : rawStatus || (participants.length >= 2 ? 'setup' : 'waiting');

  const cpState: CatchPartnerState = rawCP || {
    status: resolvedStatus,
    players: {},
    roles: { catcher: room.hostId, runner: partnerId || null },
    round: 1,
    maxRounds: 5,
    timer: 30,
    scores: {},
    winner: null,
    obstacles: [],
  };

  const {
    players = {},
    roles = { catcher: room.hostId, runner: partnerId || null },
    round = 1,
    maxRounds = 5,
    timer = 30,
    scores = {},
    winner = null,
    roundResult,
    obstacles = [],
    powerUps = [],
  } = cpState;
  const status = cpState.status || resolvedStatus;
  const isRoomPaused = Boolean((room.state as any)?.isPaused);

  const isCatcher = roles.catcher === currentUserId;
  const myRole = isCatcher ? 'Catcher' : 'Runner';
  const partnerRole = isCatcher ? 'Runner' : 'Catcher';

  const myServerPlayer = players[currentUserId] || {
    x: isCatcher ? 100 : 700,
    y: 300,
    vx: 0,
    vy: 0,
    role: isCatcher ? 'catcher' : 'runner',
  };
  const partnerServerPlayer = partnerId
    ? players[partnerId] || {
        x: isCatcher ? 700 : 100,
        y: 300,
        vx: 0,
        vy: 0,
        role: isCatcher ? 'runner' : 'catcher',
      }
    : null;

  // Refs for smooth 60fps loop without stale closures
  const localPosRef = useRef({ x: myServerPlayer.x, y: myServerPlayer.y });
  const partnerPosRef = useRef({
    x: partnerServerPlayer?.x ?? 700,
    y: partnerServerPlayer?.y ?? 300,
  });
  const partnerTargetRef = useRef({
    x: partnerServerPlayer?.x ?? 700,
    y: partnerServerPlayer?.y ?? 300,
  });
  const moveDirRef = useRef({ x: 0, y: 0 });
  const isBoostingRef = useRef(false);
  const statusRef = useRef(status);
  const pausedRef = useRef(isRoomPaused);
  const obstaclesRef = useRef(obstacles);
  const isCatcherRef = useRef(isCatcher);
  const lastEmitRef = useRef(0);
  const prevRoundRef = useRef(round);
  const prevStatusRef = useRef(status);

  const [renderMyPos, setRenderMyPos] = useState({ x: myServerPlayer.x, y: myServerPlayer.y });
  const [renderPartnerPos, setRenderPartnerPos] = useState({
    x: partnerServerPlayer?.x ?? 700,
    y: partnerServerPlayer?.y ?? 300,
  });
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isBoosting, setIsBoosting] = useState(false);
  const boostTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep refs synced with latest props
  statusRef.current = status;
  pausedRef.current = isRoomPaused;
  obstaclesRef.current = obstacles;
  isCatcherRef.current = isCatcher;

  // Update partner target from server
  useEffect(() => {
    if (partnerServerPlayer) {
      partnerTargetRef.current = { x: partnerServerPlayer.x, y: partnerServerPlayer.y };
    }
  }, [partnerServerPlayer?.x, partnerServerPlayer?.y]);

  // Hard-reset positions on round/status transitions (matching web)
  useEffect(() => {
    const roundChanged = prevRoundRef.current !== round;
    const statusChanged = prevStatusRef.current !== status;

    if (roundChanged || statusChanged || status !== 'playing') {
      localPosRef.current = { x: myServerPlayer.x, y: myServerPlayer.y };
      setRenderMyPos({ x: myServerPlayer.x, y: myServerPlayer.y });
      if (partnerServerPlayer) {
        partnerPosRef.current = { x: partnerServerPlayer.x, y: partnerServerPlayer.y };
        partnerTargetRef.current = { x: partnerServerPlayer.x, y: partnerServerPlayer.y };
        setRenderPartnerPos({ x: partnerServerPlayer.x, y: partnerServerPlayer.y });
      }
      moveDirRef.current = { x: 0, y: 0 };
      setKnobOffset({ x: 0, y: 0 });
      lastEmitRef.current = 0;
    }

    prevRoundRef.current = round;
    prevStatusRef.current = status;
  }, [round, status, myServerPlayer.x, myServerPlayer.y, partnerServerPlayer?.x, partnerServerPlayer?.y]);

  // 60fps local prediction + obstacle slide + partner lerp loop
  useEffect(() => {
    let rafId: number;
    let lastFrameTime = Date.now();

    const tick = () => {
      const now = Date.now();
      const dtFactor = Math.min(2.2, Math.max(0.5, (now - lastFrameTime) / 16.67));
      lastFrameTime = now;

      if (statusRef.current === 'playing' && !pausedRef.current) {
        const dir = moveDirRef.current;
        const mag = Math.hypot(dir.x, dir.y);

        if (mag > 0.05) {
          const clampedMag = Math.min(1, mag);
          const normX = dir.x / mag;
          const normY = dir.y / mag;
          const speed = (isBoostingRef.current ? BOOST_SPEED : BASE_SPEED) * clampedMag * dtFactor;

          let nextX = localPosRef.current.x + normX * speed;
          let nextY = localPosRef.current.y + normY * speed;

          // Arena bounds (800 x 600)
          nextX = Math.max(PLAYER_RADIUS, Math.min(ARENA_W - PLAYER_RADIUS, nextX));
          nextY = Math.max(PLAYER_RADIUS, Math.min(ARENA_H - PLAYER_RADIUS, nextY));

          // Obstacle collision slide response (matches backend & web)
          for (const obs of obstaclesRef.current) {
            const closestX = Math.max(obs.x, Math.min(nextX, obs.x + obs.w));
            const closestY = Math.max(obs.y, Math.min(nextY, obs.y + obs.h));
            const distX = nextX - closestX;
            const distY = nextY - closestY;
            const dist = Math.hypot(distX, distY);

            if (dist < PLAYER_RADIUS) {
              const overlap = PLAYER_RADIUS - dist;
              if (dist > 0) {
                nextX += (distX / dist) * overlap;
                nextY += (distY / dist) * overlap;
              } else {
                nextX += PLAYER_RADIUS;
              }
            }
          }

          localPosRef.current = { x: nextX, y: nextY };
          setRenderMyPos({ x: nextX, y: nextY });

          if (now - lastEmitRef.current >= EMIT_INTERVAL_MS) {
            onEmit('together:catchpartner:move', {
              roomId: room.roomId,
              position: {
                x: Math.round(nextX),
                y: Math.round(nextY),
                isBoosting: isBoostingRef.current,
              },
            });
            lastEmitRef.current = now;
          }
        }
      }

      // Smoothly interpolate partner avatar toward latest server coordinates
      const px = partnerPosRef.current.x;
      const py = partnerPosRef.current.y;
      const tx = partnerTargetRef.current.x;
      const ty = partnerTargetRef.current.y;
      const pdx = tx - px;
      const pdy = ty - py;
      if (Math.hypot(pdx, pdy) > 0.5) {
        const lerp = 0.28;
        const nx = px + pdx * lerp;
        const ny = py + pdy * lerp;
        partnerPosRef.current = { x: nx, y: ny };
        setRenderPartnerPos({ x: nx, y: ny });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onEmit, room.roomId]);

  useEffect(() => {
    return () => {
      if (boostTimeoutRef.current) clearTimeout(boostTimeoutRef.current);
    };
  }, []);

  // Virtual thumb joystick for responsive 360° movement
  const joystickPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => statusRef.current === 'playing',
        onMoveShouldSetPanResponder: () => statusRef.current === 'playing',
        onPanResponderGrant: (evt) => {
          const dx = evt.nativeEvent.locationX - (JOYSTICK_RADIUS + 14);
          const dy = evt.nativeEvent.locationY - (JOYSTICK_RADIUS + 14);
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(dist, JOYSTICK_RADIUS);
          const angle = Math.atan2(dy, dx);
          const kx = Math.cos(angle) * clamped;
          const ky = Math.sin(angle) * clamped;
          setKnobOffset({ x: kx, y: ky });
          moveDirRef.current = { x: kx / JOYSTICK_RADIUS, y: ky / JOYSTICK_RADIUS };
        },
        onPanResponderMove: (_evt, gesture) => {
          const dist = Math.hypot(gesture.dx, gesture.dy);
          const clamped = Math.min(dist, JOYSTICK_RADIUS);
          const angle = Math.atan2(gesture.dy, gesture.dx);
          const kx = Math.cos(angle) * clamped;
          const ky = Math.sin(angle) * clamped;
          setKnobOffset({ x: kx, y: ky });
          moveDirRef.current = { x: kx / JOYSTICK_RADIUS, y: ky / JOYSTICK_RADIUS };
        },
        onPanResponderRelease: () => {
          setKnobOffset({ x: 0, y: 0 });
          moveDirRef.current = { x: 0, y: 0 };
        },
        onPanResponderTerminate: () => {
          setKnobOffset({ x: 0, y: 0 });
          moveDirRef.current = { x: 0, y: 0 };
        },
      }),
    []
  );

  const setDpadDir = (dx: number, dy: number) => {
    moveDirRef.current = { x: dx, y: dy };
  };

  const stopDpad = () => {
    moveDirRef.current = { x: 0, y: 0 };
  };

  const triggerBoost = () => {
    if (status !== 'playing') return;
    isBoostingRef.current = true;
    setIsBoosting(true);
    if (boostTimeoutRef.current) clearTimeout(boostTimeoutRef.current);
    boostTimeoutRef.current = setTimeout(() => {
      isBoostingRef.current = false;
      setIsBoosting(false);
    }, 1800);
  };

  const handleStartGame = () => {
    onEmit('together:catchpartner:start', { roomId: room.roomId });
  };

  const handleSwapRole = () => {
    onEmit('together:catchpartner:swapFirstRole', {
      roomId: room.roomId,
      firstCatcherId: isCatcher ? partnerId : currentUserId,
    });
  };

  const handleNextRound = () => {
    onEmit('together:catchpartner:nextRound', { roomId: room.roomId });
  };

  const handleRestart = () => {
    onEmit('together:catchpartner:restart', { roomId: room.roomId });
  };

  return (
    <View style={styles.container}>
      {/* Top Header & Round / Timer */}
      <View style={[styles.topCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.topHeaderRow}>
          <View style={styles.titleWithIcon}>
            <Image
              source={require('../../../../assets/game-icons/catchpartner.png')}
              style={styles.gameIcon}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.gameTitle, { color: theme.foreground }]} numberOfLines={1}>
                  Pakdam Pakdai
                </Text>
                <View style={styles.levelBadge}>
                  <Text style={styles.levelBadgeText}>
                    Lvl {Number((room.state as any)?.currentLevel || 1)}
                  </Text>
                </View>
              </View>
              <Text style={[styles.gameSubtitle, { color: theme.mutedText }]} numberOfLines={1}>
                Round {round} of {maxRounds} • {timer}s
                {(room.state as any)?.levelConfig?.courtyardLayout?.preset
                  ? ` • ${String((room.state as any).levelConfig.courtyardLayout.preset).replace(/_/g, ' ')}`
                  : ''}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.smallIconBtn, { backgroundColor: theme.muted }]}
            onPress={handleRestart}
          >
            <RotateCcw size={14} color={theme.foreground} />
          </TouchableOpacity>
        </View>

        {/* Roles & Scores Row */}
        <View style={styles.rolesRow}>
          <View
            style={[
              styles.roleBadge,
              isCatcher
                ? { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: '#ef4444' }
                : { backgroundColor: 'rgba(16,185,129,0.15)', borderColor: '#10b981' },
            ]}
          >
            <Text style={{ fontSize: 15 }}>{isCatcher ? '🎯' : '⚡'}</Text>
            <Text style={[styles.roleName, { color: isCatcher ? '#ef4444' : '#10b981' }]} numberOfLines={1}>
              You: {myRole} ({scores[currentUserId] || 0})
            </Text>
          </View>

          <View
            style={[
              styles.roleBadge,
              !isCatcher
                ? { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: '#ef4444' }
                : { backgroundColor: 'rgba(16,185,129,0.15)', borderColor: '#10b981' },
            ]}
          >
            <Text style={{ fontSize: 15 }}>{!isCatcher ? '🎯' : '⚡'}</Text>
            <Text style={[styles.roleName, { color: !isCatcher ? '#ef4444' : '#10b981' }]} numberOfLines={1}>
              {partnerName}: {partnerRole} ({scores[partnerId] || 0})
            </Text>
          </View>
        </View>
      </View>

      {/* Setup First Catcher Screen */}
      {status === 'setup' && (
        <View style={[styles.setupCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.setupTitleRow}>
            <Sparkles size={14} color="#ef4444" />
            <Text style={[styles.setupTitle, { color: theme.foreground }]}>
              Pakdam Pakdai - Starting Roles
            </Text>
          </View>
          <Text style={[styles.setupDesc, { color: theme.mutedText }]}>
            {isCatcher
              ? 'You are starting as the Catcher 🎯! Catch your partner before time runs out.'
              : 'You are starting as the Runner ⚡! Escape your partner until time expires.'}
          </Text>

          <View style={styles.swapRolesRow}>
            <TouchableOpacity
              style={[
                styles.swapRoleBtn,
                { backgroundColor: theme.input, borderColor: theme.border },
                isCatcher && { backgroundColor: '#ef4444', borderColor: '#ef4444' },
              ]}
              onPress={() =>
                onEmit('together:catchpartner:swapFirstRole', {
                  roomId: room.roomId,
                  firstCatcherId: currentUserId,
                })
              }
            >
              <Text style={[styles.swapRoleText, { color: isCatcher ? '#fff' : theme.foreground }]}>
                🎯 You Catch 1st
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.swapRoleBtn,
                { backgroundColor: theme.input, borderColor: theme.border },
                !isCatcher && { backgroundColor: '#ef4444', borderColor: '#ef4444' },
              ]}
              onPress={() =>
                onEmit('together:catchpartner:swapFirstRole', {
                  roomId: room.roomId,
                  firstCatcherId: partnerId,
                })
              }
            >
              <Text style={[styles.swapRoleText, { color: !isCatcher ? '#fff' : theme.foreground }]}>
                🎯 {partnerName} Catches 1st
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.startChaseBtn} onPress={handleStartGame}>
            <Text style={styles.startChaseBtnText}>🚀 Start Round</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Quick Swap Button when round just started */}
      {status === 'playing' && timer === 30 && (
        <TouchableOpacity
          style={[styles.quickSwapBtn, { backgroundColor: theme.muted, borderColor: theme.border }]}
          onPress={handleSwapRole}
        >
          <ArrowRightLeft size={13} color={theme.accent} style={{ marginRight: 6 }} />
          <Text style={[styles.quickSwapText, { color: theme.accent }]}>
            Swap Role: You are {isCatcher ? 'Catcher 🎯' : 'Runner ⚡'}
          </Text>
        </TouchableOpacity>
      )}

      {/* Finished State */}
      {status === 'finished' && (
        <View style={[styles.banner, { backgroundColor: 'rgba(245,158,11,0.2)', borderColor: '#f59e0b' }]}>
          <Trophy size={16} color="#f59e0b" style={{ marginRight: 6 }} />
          <Text style={[styles.bannerText, { color: '#f59e0b' }]}>
            Match Finished! {winner === currentUserId ? 'You Won! 🎉' : `${partnerName} Won! 💔`}
          </Text>
        </View>
      )}

      {/* Round Result Banner */}
      {status === 'round_ended' && roundResult && (
        <View style={[styles.roundEndCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.roundEndText, { color: theme.foreground }]}>
            {roundResult.reason}
          </Text>
          <TouchableOpacity style={styles.nextRoundBtn} onPress={handleNextRound}>
            <Sparkles size={13} color="#ffffff" style={{ marginRight: 6 }} />
            <Text style={styles.nextRoundBtnText}>Next Round</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Scaled 800x600 Courtyard Arena */}
      <View style={styles.arenaFrame}>
        {/* Subtle Courtyard Grid Lines */}
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          {[20, 40, 60, 80].map((pct) => (
            <View key={`v-${pct}`} style={[styles.gridV, { left: `${pct}%` }]} />
          ))}
          {[25, 50, 75].map((pct) => (
            <View key={`h-${pct}`} style={[styles.gridH, { top: `${pct}%` }]} />
          ))}
        </View>

        {/* Obstacles scaled from 800x600 */}
        {obstacles.map((obs, idx) => (
          <View
            key={`obs-${idx}`}
            style={[
              styles.obstacle,
              {
                left: toPctX(obs.x),
                top: toPctY(obs.y),
                width: toPctX(obs.w),
                height: toPctY(obs.h),
              },
            ]}
          />
        ))}

        {/* PowerUps scaled from 800x600 */}
        {powerUps.map((p) => (
          <View
            key={p.id}
            style={[
              styles.powerUp,
              {
                left: toPctX(p.x),
                top: toPctY(p.y),
              },
            ]}
          >
            <Text style={{ fontSize: 15 }}>{p.type === 'speed' ? '⚡' : '🛡️'}</Text>
          </View>
        ))}

        {/* Partner Player */}
        {partnerServerPlayer && (
          <View
            style={[
              styles.playerAvatar,
              {
                left: toPctX(renderPartnerPos.x),
                top: toPctY(renderPartnerPos.y),
              },
              !isCatcher ? styles.catcherAura : styles.runnerAura,
            ]}
          >
            <Text style={styles.playerEmoji}>{!isCatcher ? '🎯' : '🏃'}</Text>
            <Text style={styles.playerTag} numberOfLines={1}>
              {partnerName.slice(0, 6)}
            </Text>
          </View>
        )}

        {/* Local Player */}
        <View
          style={[
            styles.playerAvatar,
            {
              left: toPctX(renderMyPos.x),
              top: toPctY(renderMyPos.y),
              zIndex: 10,
            },
            isCatcher ? styles.catcherAura : styles.runnerAura,
            isBoosting && styles.boostAura,
          ]}
        >
          <Text style={styles.playerEmoji}>{isCatcher ? '🎯' : '🏃'}</Text>
          <Text style={[styles.playerTag, styles.myTag]}>YOU</Text>
        </View>
      </View>

      {/* Controls: Virtual Thumb Joystick + Hold D-Pad + Boost */}
      {status === 'playing' && (
        <View style={styles.controlsRow}>
          {/* 360° Touch Joystick */}
          <View style={styles.joystickBase} {...joystickPan.panHandlers}>
            <View style={styles.joystickRing} />
            <View
              style={[
                styles.joystickKnob,
                {
                  transform: [{ translateX: knobOffset.x }, { translateY: knobOffset.y }],
                  backgroundColor: isCatcher ? '#ef4444' : '#10b981',
                },
              ]}
            />
          </View>

          {/* Compact Hold-to-Move D-Pad */}
          <View style={styles.dpad}>
            <Pressable
              style={({ pressed }) => [styles.dpadBtn, pressed && styles.dpadBtnPressed]}
              onPressIn={() => setDpadDir(0, -1)}
              onPressOut={stopDpad}
            >
              <ArrowUp size={18} color="#ffffff" />
            </Pressable>
            <View style={styles.dpadMiddleRow}>
              <Pressable
                style={({ pressed }) => [styles.dpadBtn, pressed && styles.dpadBtnPressed]}
                onPressIn={() => setDpadDir(-1, 0)}
                onPressOut={stopDpad}
              >
                <ArrowLeftIcon size={18} color="#ffffff" />
              </Pressable>
              <View style={styles.dpadCenter} />
              <Pressable
                style={({ pressed }) => [styles.dpadBtn, pressed && styles.dpadBtnPressed]}
                onPressIn={() => setDpadDir(1, 0)}
                onPressOut={stopDpad}
              >
                <ArrowRightIcon size={18} color="#ffffff" />
              </Pressable>
            </View>
            <Pressable
              style={({ pressed }) => [styles.dpadBtn, pressed && styles.dpadBtnPressed]}
              onPressIn={() => setDpadDir(0, 1)}
              onPressOut={stopDpad}
            >
              <ArrowDown size={18} color="#ffffff" />
            </Pressable>
          </View>

          {/* Speed Boost Button */}
          <TouchableOpacity
            style={[styles.boostBtn, isBoosting && styles.boostBtnActive]}
            onPress={triggerBoost}
            activeOpacity={0.8}
          >
            <Zap size={22} color="#ffffff" />
            <Text style={styles.boostText}>{isBoosting ? 'ON!' : 'BOOST'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Action Footer */}
      <View style={styles.actionFooter}>
        <TouchableOpacity style={[styles.rematchBtn, { backgroundColor: theme.accent }]} onPress={handleRestart}>
          <RotateCcw size={15} color="#ffffff" style={{ marginRight: 6 }} />
          <Text style={styles.rematchBtnText}>Restart Chase</Text>
        </TouchableOpacity>

        {onLeaveGame && (
          <TouchableOpacity
            style={[styles.switchGameBtn, { backgroundColor: theme.muted, borderColor: theme.border }]}
            onPress={onLeaveGame}
          >
            <Users size={14} color={theme.foreground} style={{ marginRight: 6 }} />
            <Text style={[styles.switchGameBtnText, { color: theme.foreground }]}>Switch Game</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  topCard: {
    width: '100%',
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  gameIcon: {
    width: 32,
    height: 32,
    resizeMode: 'contain',
    flexShrink: 0,
  },
  gameTitle: {
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  gameSubtitle: {
    fontSize: 10,
    fontWeight: '600',
  },
  smallIconBtn: {
    padding: 6,
    borderRadius: 10,
  },
  rolesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roleBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
  },
  roleName: {
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  setupCard: {
    width: '100%',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  setupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setupTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  setupDesc: {
    fontSize: 11,
    textAlign: 'center',
  },
  quickSwapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    width: '100%',
  },
  quickSwapText: {
    fontSize: 12,
    fontWeight: '700',
  },
  swapRolesRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
  },
  swapRoleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  swapRoleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  startChaseBtn: {
    width: '100%',
    backgroundColor: '#10b981',
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  startChaseBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '800',
  },
  banner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  roundEndCard: {
    width: '100%',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  roundEndText: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  nextRoundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  nextRoundBtnText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  arenaFrame: {
    width: '100%',
    aspectRatio: ARENA_W / ARENA_H,
    backgroundColor: '#0f172a',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#38bdf8',
    position: 'relative',
    overflow: 'hidden',
  },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  gridH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  obstacle: {
    position: 'absolute',
    backgroundColor: '#1e293b',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#64748b',
  },
  powerUp: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(250, 204, 21, 0.2)',
    borderWidth: 1,
    borderColor: '#facc15',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateX: -12 }, { translateY: -12 }],
  },
  playerAvatar: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateX: -14 }, { translateY: -14 }],
  },
  playerEmoji: {
    fontSize: 14,
  },
  playerTag: {
    position: 'absolute',
    top: -13,
    fontSize: 8,
    fontWeight: '800',
    color: '#e2e8f0',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 3,
    borderRadius: 4,
    overflow: 'hidden',
  },
  myTag: {
    color: '#fde047',
  },
  catcherAura: {
    backgroundColor: 'rgba(239, 68, 68, 0.38)',
    borderWidth: 2,
    borderColor: '#ef4444',
  },
  runnerAura: {
    backgroundColor: 'rgba(16, 185, 129, 0.38)',
    borderWidth: 2,
    borderColor: '#10b981',
  },
  boostAura: {
    borderColor: '#facc15',
    backgroundColor: 'rgba(250, 204, 21, 0.45)',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 6,
    marginTop: 4,
    gap: 8,
  },
  joystickBase: {
    width: (JOYSTICK_RADIUS + 14) * 2,
    height: (JOYSTICK_RADIUS + 14) * 2,
    borderRadius: JOYSTICK_RADIUS + 14,
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderWidth: 2,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  joystickRing: {
    position: 'absolute',
    width: JOYSTICK_RADIUS * 1.4,
    height: JOYSTICK_RADIUS * 1.4,
    borderRadius: JOYSTICK_RADIUS * 0.7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  joystickKnob: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.75)',
    elevation: 4,
  },
  dpad: {
    alignItems: 'center',
  },
  dpadMiddleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dpadBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dpadBtnPressed: {
    backgroundColor: '#475569',
    transform: [{ scale: 0.94 }],
  },
  dpadCenter: {
    width: 24,
    height: 24,
  },
  boostBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: '#e11d48',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    elevation: 4,
  },
  boostBtnActive: {
    backgroundColor: '#f59e0b',
    transform: [{ scale: 1.06 }],
  },
  boostText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '900',
  },
  actionFooter: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
    marginTop: 4,
  },
  rematchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 12,
  },
  rematchBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  switchGameBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  switchGameBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  levelBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  levelBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#fbbf24',
  },
});

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  AppState,
  ActivityIndicator,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ZoomIn,
  useReducedMotion,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAtomValue } from 'jotai';
import { friendsAtom, userIdAtom } from '../../../states/States';
import { useTheme } from '../../../context/ThemeContext';
import { useSystemConfig } from '../../../context/ConfigContext';
import { getApiUrl } from '../../../utils/apiUrl';
import { apiFetch } from '../../../utils/apiFetch';
import { getSocket } from '../../../hooks/useSocket';
import { MobilePlayingCard, MobileCardInstance } from './MobilePlayingCard';

function makeActionId() {
  return `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const MobileCardGameHub: React.FC = () => {
  const { theme } = useTheme();
  const { isFeatureEnabled } = useSystemConfig();
  const pointLocksEnabled = isFeatureEnabled('feature_game_point_locks');
  const reducedMotion = useReducedMotion();
  const userId = useAtomValue(userIdAtom);
  const friends = useAtomValue(friendsAtom);

  const [partnerId, setPartnerId] = useState('');
  const [games, setGames] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [match, setMatch] = useState<any | null>(null);
  const [invite, setInvite] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingCardId, setPendingCardId] = useState<string | null>(null);
  const [rejectedCardId, setRejectedCardId] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(30);
  const [shuffling, setShuffling] = useState(false);
  const lastVersionRef = useRef(0);

  const showError = useCallback((msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg((c) => (c === msg ? null : c)), 3500);
  }, []);

  useEffect(() => {
    if (!partnerId && Array.isArray(friends) && friends.length > 0) {
      setPartnerId(String(friends[0].friendId));
    }
  }, [friends, partnerId]);

  const loadLobby = useCallback(async () => {
    setLoading(true);
    try {
      const qs = partnerId ? `?partnerId=${encodeURIComponent(partnerId)}` : '';
      const res = await apiFetch(`${getApiUrl()}/api/together/card-games${qs}`);
      if (res.ok) {
        const data = await res.json();
        setGames(data.games || []);
      }
    } catch {
      showError('Failed to load card games.');
    } finally {
      setLoading(false);
    }
  }, [partnerId, showError]);

  useEffect(() => {
    loadLobby();
  }, [loadLobby]);

  // Resync on AppState resume from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && match?.matchId) {
        getSocket()?.emit('card:state:request', { matchId: match.matchId });
      }
    });
    return () => sub.remove();
  }, [match?.matchId]);

  // Turn countdown timer
  useEffect(() => {
    if (match?.status !== 'playing' || !match.turnDeadlineAt) return;
    const tick = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(match.turnDeadlineAt).getTime() - Date.now()) / 1000)
      );
      setTimeLeft(diff);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [match?.status, match?.turnDeadlineAt]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onInvite = (payload: any) => setInvite(payload);
    const onUpdated = (payload: any) => {
      setMatch((prev: any) => ({ ...(prev || {}), ...payload }));
      if (payload.stateVersion) lastVersionRef.current = payload.stateVersion;
    };
    const onPublic = (payload: any) => {
      if (payload.publicState?.lastAction?.type === 'deal' && !reducedMotion) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setShuffling(true);
        setTimeout(() => setShuffling(false), 650);
      }
      lastVersionRef.current = payload.stateVersion;
      setPendingCardId(null);
      setMatch((prev: any) => ({
        ...(prev || {}),
        matchId: payload.matchId,
        status: payload.status,
        phase: payload.phase,
        stateVersion: payload.stateVersion,
        configVersion: payload.configVersion,
        turnDeadlineAt: payload.turnDeadlineAt,
        publicState: payload.publicState,
        winnerUserId: payload.publicState?.winnerUserId ?? prev?.winnerUserId,
        result: payload.publicState?.result ?? prev?.result,
      }));
    };
    const onPrivate = (payload: any) => {
      setPendingCardId(null);
      setMatch((prev: any) => (prev ? { ...prev, privateState: payload.privateState } : prev));
    };
    const onRejected = (payload: any) => {
      if (pendingCardId) {
        setRejectedCardId(pendingCardId);
        setTimeout(() => setRejectedCardId(null), 320);
      }
      setPendingCardId(null);
      showError(payload?.message || 'Move rejected.');
    };
    const onFinished = (payload: any) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMatch((prev: any) =>
        prev
          ? {
              ...prev,
              status: 'finished',
              winnerUserId: payload.winnerUserId,
              result: payload.result,
              rewardSummary: payload.rewardSummary || prev.rewardSummary,
            }
          : prev
      );
      loadLobby();
    };
    const onReward = (payload: any) => {
      setMatch((prev: any) =>
        prev && prev.matchId === payload.matchId
          ? { ...prev, rewardSummary: payload.rewardSummary }
          : prev
      );
      loadLobby();
    };

    socket.on('card:match:created', onInvite);
    socket.on('card:match:updated', onUpdated);
    socket.on('card:state:public', onPublic);
    socket.on('card:state:private', onPrivate);
    socket.on('card:turn:rejected', onRejected);
    socket.on('card:match:finished', onFinished);
    socket.on('card:reward:awarded', onReward);
    socket.on('card:config_updated', loadLobby);
    socket.on('points:updated', loadLobby);

    return () => {
      socket.off('card:match:created', onInvite);
      socket.off('card:match:updated', onUpdated);
      socket.off('card:state:public', onPublic);
      socket.off('card:state:private', onPrivate);
      socket.off('card:turn:rejected', onRejected);
      socket.off('card:match:finished', onFinished);
      socket.off('card:reward:awarded', onReward);
      socket.off('card:config_updated', loadLobby);
      socket.off('points:updated', loadLobby);
    };
  }, [pendingCardId, reducedMotion, loadLobby, showError]);

  const createMatch = (gameKey: string) => {
    const socket = getSocket();
    if (!socket || !partnerId) return showError('Select a friend first.');
    socket.emit('card:match:create', {
      gameKey,
      partnerId,
      firstPlayerSelection: 'host',
      actionId: makeActionId(),
    });
  };

  const acceptInvite = () => {
    if (!invite) return;
    getSocket()?.emit('card:match:accept', { matchId: invite.matchId, actionId: makeActionId() });
    setInvite(null);
  };

  const swapFirst = (sel: 'host' | 'guest' | 'random') => {
    if (!match) return;
    getSocket()?.emit('card:match:swapFirstTurn', {
      matchId: match.matchId,
      firstPlayerSelection: sel,
      actionId: makeActionId(),
    });
  };

  const startMatch = () => {
    if (!match) return;
    getSocket()?.emit('card:match:ready', { matchId: match.matchId, actionId: makeActionId() });
  };

  const playCard = (cardId: string) => {
    if (!match) return;
    setPendingCardId(cardId);
    getSocket()?.emit('card:turn:play', {
      matchId: match.matchId,
      actionId: makeActionId(),
      expectedStateVersion: lastVersionRef.current || match.stateVersion,
      cardInstanceId: cardId,
    });
  };

  const drawCard = () => {
    if (!match) return;
    getSocket()?.emit('card:turn:draw', {
      matchId: match.matchId,
      actionId: makeActionId(),
      expectedStateVersion: lastVersionRef.current || match.stateVersion,
    });
  };

  const passTurn = () => {
    if (!match) return;
    getSocket()?.emit('card:turn:pass', {
      matchId: match.matchId,
      actionId: makeActionId(),
      expectedStateVersion: lastVersionRef.current || match.stateVersion,
    });
  };

  const rematch = async () => {
    if (!match) return;
    try {
      const res = await apiFetch(`${getApiUrl()}/api/together/card-matches/${match.matchId}/rematch`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) return showError(data.message || 'Rematch unavailable.');
      setMatch(data.match);
    } catch {
      showError('Failed to start rematch.');
    }
  };

  const leaveMatch = () => {
    if (match) getSocket()?.emit('card:match:leave', { matchId: match.matchId });
    setMatch(null);
    loadLobby();
  };

  const myHand: MobileCardInstance[] = match?.privateState?.hand || [];
  const playableIds = new Set<string>(match?.privateState?.legalActions?.canPlay || []);
  const canDraw = Boolean(match?.privateState?.legalActions?.canDraw);
  const canPass = Boolean(match?.privateState?.legalActions?.canPass);
  const isMyTurn =
    match?.status === 'playing' &&
    String(match?.publicState?.currentTurnUserId) === String(userId);
  const opponentId = match?.participantUserIds?.find((id: string) => String(id) !== String(userId));
  const oppCount = (opponentId && match?.publicState?.handCounts?.[opponentId]) || 0;
  const myReward = (userId && match?.rewardSummary?.byUser?.[String(userId)]) || null;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {errorMsg && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      )}

      {invite && !match && (
        <View style={[styles.cardBox, { backgroundColor: theme.card, borderColor: '#6366f1' }]}>
          <Text style={[styles.title, { color: theme.foreground }]}>
            {invite.hostUsername} invited you to {invite.gameTitle}!
          </Text>
          <View style={styles.row}>
            <TouchableOpacity style={[styles.btn, { backgroundColor: '#10b981' }]} onPress={acceptInvite}>
              <Text style={styles.btnText}>Accept</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.muted }]} onPress={() => setInvite(null)}>
              <Text style={[styles.btnText, { color: theme.foreground }]}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* LOBBY */}
      {!match && (
        <>
          {loading ? (
            <ActivityIndicator color={theme.primary} style={{ marginTop: 24 }} />
          ) : (
            games.map((g) => (
              <View
                key={g.key}
                style={[styles.cardBox, { backgroundColor: theme.card, borderColor: theme.border }]}
              >
                <Text style={styles.emoji}>{g.icon}</Text>
                <Text style={[styles.title, { color: theme.foreground }]}>{g.title}</Text>
                <Text style={[styles.sub, { color: theme.mutedText }]}>{g.description}</Text>
                <Text style={[styles.meta, { color: '#f59e0b' }]}>
                  Pair Lvl {g.pairProgress.level} · {g.pairProgress.combinedEligiblePoints} pts · {g.rules.startingHandSize} cards
                </Text>
                <TouchableOpacity
                  disabled={!g.enabled || (pointLocksEnabled && !g.pairProgress.unlocked) || !partnerId}
                  onPress={() => createMatch(g.key)}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: g.enabled && (!pointLocksEnabled || g.pairProgress.unlocked) ? theme.primary : '#475569' },
                  ]}
                >
                  <Text style={styles.btnText}>
                    {!g.enabled
                      ? 'Disabled by Admin'
                      : pointLocksEnabled && !g.pairProgress.unlocked
                      ? 'Locked for Pair'
                      : 'Invite Partner & Play'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </>
      )}

      {/* SETUP */}
      {match && (match.status === 'waiting' || match.status === 'setup') && (
        <View style={[styles.cardBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.foreground }]}>🃏 Match & Draw — Setup</Text>
          <Text style={[styles.sub, { color: theme.mutedText }]}>Who Plays First?</Text>
          <View style={styles.row}>
            {(['host', 'guest', 'random'] as const).map((opt) => (
              <TouchableOpacity
                key={opt}
                onPress={() => swapFirst(opt)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: match.firstPlayerSelection === opt ? '#10b981' : theme.muted,
                  },
                ]}
              >
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>
                  {opt === 'host' ? 'Host' : opt === 'guest' ? 'Partner' : 'Random 🎲'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            onPress={startMatch}
            style={[styles.primaryBtn, { backgroundColor: '#10b981' }]}
          >
            <Text style={styles.btnText}>Start Match (Deal Cards)</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={leaveMatch} style={[styles.btn, { backgroundColor: theme.muted }]}>
            <Text style={[styles.btnText, { color: theme.foreground }]}>Leave</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ACTIVE TABLE */}
      {match && match.status === 'playing' && (
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.badge}>Opponent: {oppCount} cards</Text>
            <Text style={[styles.badge, timeLeft <= 7 && { backgroundColor: '#e11d48' }]}>
              ⏱ {timeLeft}s
            </Text>
            <Text style={[styles.badge, isMyTurn && { backgroundColor: '#10b981', color: '#052e16' }]}>
              {isMyTurn ? 'YOUR TURN' : 'PARTNER'}
            </Text>
          </View>

          {shuffling && (
            <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.shufflePill}>
              <Text style={styles.btnText}>Shuffling & Dealing...</Text>
            </Animated.View>
          )}

          <View style={styles.centerPiles}>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <MobilePlayingCard
                faceDown
                playable={isMyTurn && canDraw}
                onPress={isMyTurn && canDraw ? drawCard : undefined}
              />
              <Text style={styles.pileLabel}>Draw ({match.publicState?.drawCount ?? 0})</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Animated.View key={match.publicState?.activeCard?.id || 'top'} entering={ZoomIn.duration(220)}>
                <MobilePlayingCard card={match.publicState?.activeCard} />
              </Animated.View>
              <Text style={styles.pileLabel}>Discard ({match.publicState?.discardCount ?? 0})</Text>
            </View>
          </View>

          {isMyTurn && canPass && (
            <TouchableOpacity onPress={passTurn} style={[styles.primaryBtn, { backgroundColor: '#f59e0b' }]}>
              <Text style={[styles.btnText, { color: '#0f172a' }]}>Keep Card & Pass Turn</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.handHeader}>Your Hand ({myHand.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.handRow}>
            {myHand.map((card) => {
              const isPlayable = isMyTurn && playableIds.has(card.id);
              return (
                <MobilePlayingCard
                  key={card.id}
                  card={card}
                  playable={isPlayable}
                  pending={pendingCardId === card.id}
                  rejected={rejectedCardId === card.id}
                  onPress={isPlayable ? () => playCard(card.id) : undefined}
                />
              );
            })}
          </ScrollView>

          <TouchableOpacity onPress={leaveMatch} style={[styles.btn, { backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 8 }]}>
            <Text style={styles.btnText}>Leave Match</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* RESULT */}
      {match && match.status === 'finished' && (
        <View style={[styles.cardBox, { backgroundColor: theme.card, borderColor: '#10b981' }]}>
          <Text style={styles.emoji}>🏆</Text>
          <Text style={[styles.title, { color: theme.foreground }]}>
            {match.winnerUserId
              ? String(match.winnerUserId) === String(userId)
                ? 'You Won!'
                : 'Partner Won!'
              : "It's a Draw!"}
          </Text>
          {myReward && (
            <View style={{ width: '100%', paddingVertical: 8, gap: 4 }}>
              {myReward.entries.map((e: any, idx: number) => (
                <Text key={idx} style={{ color: '#34d399', fontSize: 13, textAlign: 'center' }}>
                  {e.type.replace('_', ' ')}: +{e.points} pts
                </Text>
              ))}
              <Text style={{ color: '#fbbf24', fontWeight: '700', textAlign: 'center', marginTop: 4 }}>
                Pair Total: {match.rewardSummary.pairTotalPoints} pts (Lvl {match.rewardSummary.pairLevel})
              </Text>
            </View>
          )}
          <View style={styles.row}>
            <TouchableOpacity style={[styles.btn, { backgroundColor: '#10b981' }]} onPress={rematch}>
              <Text style={styles.btnText}>Rematch</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.muted }]} onPress={leaveMatch}>
              <Text style={[styles.btnText, { color: theme.foreground }]}>Lobby</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { padding: 12, gap: 12 },
  errorBanner: {
    backgroundColor: 'rgba(225, 29, 72, 0.25)',
    borderColor: '#f43f5e',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  errorText: { color: '#fecdd3', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  cardBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    alignItems: 'center',
  },
  emoji: { fontSize: 32 },
  title: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  sub: { fontSize: 12, textAlign: 'center' },
  meta: { fontSize: 11, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center' },
  primaryBtn: { width: '100%', paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  table: {
    backgroundColor: '#064e3b',
    borderRadius: 22,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#10b981',
  },
  tableHeader: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  shufflePill: {
    alignSelf: 'center',
    backgroundColor: '#4f46e5',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  centerPiles: { flexDirection: 'row', justifyContent: 'center', gap: 28, paddingVertical: 10 },
  pileLabel: { color: '#d1fae5', fontSize: 11, fontWeight: '700' },
  handHeader: { color: '#e2e8f0', fontSize: 12, fontWeight: '700', marginTop: 4 },
  handRow: { gap: 8, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' },
});

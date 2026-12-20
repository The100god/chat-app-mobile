import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAtomValue } from 'jotai';
import { RotateCcw, Clock } from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { friendsAtom, userAtom } from '../../../states/States';
import { TogetherRoom } from '../../../states/togetherTypes';
import { getSocket } from '../../../hooks/useSocket';
import { useRoundTimer } from '../../../hooks/useRoundTimer';
import { MobilePlayingCard, MobileCardInstance } from '../cards/MobilePlayingCard';

interface MobileMatchDrawBoardProps {
  room: TogetherRoom;
  currentUserId: string;
  partnerName: string;
  onEmit: (event: string, data: any) => void;
  onLeaveGame?: () => void;
}

export const MobileMatchDrawBoard: React.FC<MobileMatchDrawBoardProps> = ({
  room,
  currentUserId,
  partnerName,
  onEmit,
  onLeaveGame,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const { timeLeft, isLowTime } = useRoundTimer(room);
  const friends = useAtomValue(friendsAtom);
  const currentUser = useAtomValue(userAtom);

  const md = ((room.state as any)?.matchDraw || {}) as {
    status?: 'waiting' | 'setup' | 'playing' | 'finished';
    firstPlayerSelection?: 'host' | 'guest' | 'random';
    activeCard?: MobileCardInstance | null;
    discardCount?: number;
    drawCount?: number;
    handCounts?: Record<string, number>;
    currentTurnUserId?: string | null;
    winnerUserId?: string | null;
    lastAction?: { type?: string; reshuffled?: boolean } | null;
  };

  const participants = room.participants || [];
  const partnerId = participants.find((id) => String(id) !== String(currentUserId)) || '';
  const status =
    md.status === 'playing' || md.status === 'finished'
      ? md.status
      : participants.length >= 2
      ? 'setup'
      : 'waiting';

  const [privateState, setPrivateState] = useState<{
    hand: MobileCardInstance[];
    pendingDrawnCardId: string | null;
    legalActions: { canPlay: string[]; canDraw: boolean; canPass: boolean };
  } | null>(null);
  const [shuffling, setShuffling] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onPrivate = (payload: { roomId?: string; privateState?: any }) => {
      if (payload?.roomId === room.roomId && payload.privateState) {
        setPrivateState(payload.privateState);
      }
    };
    socket.on('together:matchDraw:privateState', onPrivate);
    if (status === 'playing') {
      socket.emit('together:matchDraw:requestPrivate', { roomId: room.roomId });
    }
    return () => {
      socket.off('together:matchDraw:privateState', onPrivate);
    };
  }, [room.roomId, status]);

  useEffect(() => {
    if ((md.lastAction?.type === 'deal' || md.lastAction?.reshuffled) && !reducedMotion) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setShuffling(true);
      const t = setTimeout(() => setShuffling(false), 600);
      return () => clearTimeout(t);
    }
  }, [md.lastAction?.type, md.lastAction?.reshuffled, md.discardCount, reducedMotion]);

  const myHand = privateState?.hand || [];
  const playableIds = new Set(privateState?.legalActions?.canPlay || []);
  const canDraw = Boolean(privateState?.legalActions?.canDraw);
  const canPass = Boolean(privateState?.legalActions?.canPass);
  const isMyTurn = status === 'playing' && String(md.currentTurnUserId) === String(currentUserId);
  const opponentCount = (partnerId && md.handCounts?.[partnerId]) || 0;

  const getPlayerInfo = (uid: string) => {
    const isSelf = String(uid) === String(currentUserId);
    if (isSelf) {
      return { name: 'You', avatar: currentUser?.profilePic || '', isSelf: true };
    }
    const f = friends.find((fr) => String(fr.friendId) === String(uid));
    return {
      name: f?.name || f?.username || partnerName || 'Partner',
      avatar: f?.profilePic || '',
      isSelf: false,
    };
  };

  const hostId = String(room.hostId || currentUserId);
  const guestId = String(participants.find((id) => String(id) !== hostId) || '');
  const hostInfo = getPlayerInfo(hostId);
  const guestInfo = guestId ? getPlayerInfo(guestId) : { name: partnerName || 'Partner', avatar: '', isSelf: false };
  const firstSel = md.firstPlayerSelection || 'host';
  const hostActive = (status === 'setup' && firstSel === 'host') || (status === 'playing' && String(md.currentTurnUserId) === hostId);
  const guestActive = (status === 'setup' && firstSel === 'guest') || (status === 'playing' && String(md.currentTurnUserId) === guestId);

  return (
    <View style={styles.container}>
      {/* Header matching MobileConnect4Board */}
      <View style={[styles.header, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.headerLeft}>
          <Image
            source={require('../../../../assets/game-icons/match_draw.png')}
            style={{ width: 32, height: 32, borderRadius: 8 }}
          />
          <View>
            <Text style={[styles.title, { color: theme.foreground }]}>Match & Draw</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.sub, { color: theme.mutedText }]}>
                {status === 'playing'
                  ? isMyTurn
                    ? 'Your Turn!'
                    : `${partnerName}'s Turn`
                  : 'Real-Time Card Duel'}
              </Text>
              {status === 'playing' && (
                <View
                  style={[
                    styles.timerPill,
                    { backgroundColor: isLowTime ? '#e11d48' : 'rgba(245,158,11,0.2)' },
                  ]}
                >
                  <Clock size={10} color={isLowTime ? '#fff' : '#f59e0b'} />
                  <Text style={{ fontSize: 10, fontWeight: '800', color: isLowTime ? '#fff' : '#f59e0b' }}>
                    {timeLeft}s
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            onPress={() => onEmit('together:matchDraw:restart', { roomId: room.roomId })}
            style={[styles.iconBtn, { backgroundColor: theme.muted }]}
          >
            <RotateCcw size={15} color={theme.foreground} />
          </TouchableOpacity>
          {onLeaveGame && (
            <TouchableOpacity
              onPress={onLeaveGame}
              style={[styles.iconBtn, { backgroundColor: 'rgba(239,68,68,0.18)' }]}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#f87171' }}>Games</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ─── Player Cards (matches Web MatchDrawBoard & TicTacToeBoard) ─── */}
      <View style={styles.playerRow}>
        {/* Player 1 (Host) */}
        <View
          style={[
            styles.playerCard,
            {
              backgroundColor: hostActive ? 'rgba(6,182,212,0.12)' : theme.card,
              borderColor: hostActive ? '#22d3ee' : theme.border,
              opacity: hostActive ? 1 : 0.78,
            },
          ]}
        >
          <View style={styles.avatarWrap}>
            {hostInfo.avatar ? (
              <Image source={{ uri: hostInfo.avatar }} style={[styles.avatar, { borderColor: '#22d3ee' }]} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: '#06b6d4' }]}>
                <Text style={styles.avatarLetter}>{hostInfo.name.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={[styles.badgeDot, { backgroundColor: '#06b6d4' }]}>
              <Text style={styles.badgeDotText}>1</Text>
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.playerName, { color: theme.foreground }]} numberOfLines={1}>
              {hostInfo.name} {hostInfo.isSelf ? '(You)' : ''}
            </Text>
            <Text style={{ fontSize: 10, fontWeight: '700', color: '#22d3ee' }}>
              {status === 'setup'
                ? firstSel === 'host'
                  ? 'Plays 1st'
                  : 'Plays 2nd'
                : hostActive
                ? 'Turn'
                : 'Player 1'}
            </Text>
          </View>
        </View>

        {/* Player 2 (Guest) */}
        <View
          style={[
            styles.playerCard,
            {
              backgroundColor: guestActive ? 'rgba(244,63,94,0.12)' : theme.card,
              borderColor: guestActive ? '#fb7185' : theme.border,
              opacity: guestActive ? 1 : 0.78,
            },
          ]}
        >
          <View style={styles.avatarWrap}>
            {guestInfo.avatar ? (
              <Image source={{ uri: guestInfo.avatar }} style={[styles.avatar, { borderColor: '#fb7185' }]} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: '#f43f5e' }]}>
                <Text style={styles.avatarLetter}>{guestInfo.name.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={[styles.badgeDot, { backgroundColor: '#f43f5e' }]}>
              <Text style={styles.badgeDotText}>2</Text>
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.playerName, { color: theme.foreground }]} numberOfLines={1}>
              {guestInfo.name} {guestInfo.isSelf ? '(You)' : ''}
            </Text>
            <Text style={{ fontSize: 10, fontWeight: '700', color: '#fb7185' }}>
              {status === 'setup'
                ? firstSel === 'guest'
                  ? 'Plays 1st'
                  : 'Plays 2nd'
                : guestActive
                ? 'Turn'
                : 'Player 2'}
            </Text>
          </View>
        </View>
      </View>

      {/* Setup / Waiting (matches TicTacToe setup layout) */}
      {status === 'waiting' && (
        <View style={[styles.setupCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.setupTitle, { color: theme.foreground }]}>
            Waiting for partner to join...
          </Text>
        </View>
      )}
      {status === 'setup' && (
        <View style={[styles.setupCard, { backgroundColor: theme.card, borderColor: theme.accent }]}>
          <Text style={[styles.setupTitle, { color: theme.foreground }]}>
            ✨ Who Plays First? Select & Start
          </Text>
          <Text style={{ fontSize: 11, color: theme.mutedText, textAlign: 'center' }}>
            Ask in live comments below or choose turn order before launching the game!
          </Text>
          <View style={styles.chipRow}>
            {([
              { id: 'host', label: String(room.hostId) === String(currentUserId) ? 'You 1st' : `${partnerName} 1st` },
              { id: 'guest', label: String(room.hostId) === String(currentUserId) ? `${partnerName} 1st` : 'You 1st' },
              { id: 'random', label: '🎲 Random' },
            ] as const).map((opt) => {
              const active = (md.firstPlayerSelection || 'host') === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() =>
                    onEmit('together:matchDraw:swapFirstTurn', {
                      roomId: room.roomId,
                      firstPlayerSelection: opt.id,
                    })
                  }
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: active
                        ? opt.id === 'host'
                          ? '#06b6d4'
                          : opt.id === 'guest'
                          ? '#f43f5e'
                          : '#f59e0b'
                        : theme.muted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active && opt.id === 'random' ? '#0f172a' : '#fff',
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            disabled={participants.length < 2}
            onPress={() => onEmit('together:matchDraw:startGame', { roomId: room.roomId })}
            style={[
              styles.primaryBtn,
              { width: '100%', backgroundColor: participants.length >= 2 ? '#10b981' : '#475569' },
            ]}
          >
            <Text style={styles.btnText}>🚀 Start Game Interface</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Playing Table */}
      {status === 'playing' && (
        <View style={styles.table}>
          <View style={styles.tableTop}>
            <Text style={styles.pill}>{partnerName}: {opponentCount} cards</Text>
            <Text
              style={[
                styles.pill,
                isMyTurn && { backgroundColor: '#10b981', color: '#052e16' },
              ]}
            >
              {isMyTurn ? 'YOUR TURN' : 'WAITING'}
            </Text>
          </View>

          {shuffling && (
            <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.shufflePill}>
              <Text style={styles.btnText}>
                {md.lastAction?.reshuffled ? 'Reshuffling Deck...' : 'Shuffling & Dealing...'}
              </Text>
            </Animated.View>
          )}

          <View style={styles.piles}>
            <View style={{ alignItems: 'center', gap: 5 }}>
              <MobilePlayingCard
                faceDown
                playable={isMyTurn && canDraw}
                onPress={
                  isMyTurn && canDraw
                    ? () => onEmit('together:matchDraw:drawCard', { roomId: room.roomId })
                    : undefined
                }
              />
              <Text style={styles.pileLabel}>Draw ({md.drawCount ?? 0})</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 5 }}>
              <Animated.View key={md.activeCard?.id || 'top'} entering={ZoomIn.duration(220)}>
                <MobilePlayingCard card={md.activeCard} />
              </Animated.View>
              <Text style={styles.pileLabel}>Discard ({md.discardCount ?? 0})</Text>
            </View>
          </View>

          {isMyTurn && canPass && (
            <TouchableOpacity
              onPress={() => onEmit('together:matchDraw:passTurn', { roomId: room.roomId })}
              style={[styles.primaryBtn, { backgroundColor: '#f59e0b' }]}
            >
              <Text style={[styles.btnText, { color: '#0f172a' }]}>Keep Card & Pass Turn</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.handLabel}>
            Your Hand ({myHand.length}) ·{' '}
            {playableIds.size > 0 && isMyTurn ? `${playableIds.size} playable` : 'Tap Draw Pile'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.handRow}>
            {myHand.map((card) => {
              const isPlayable = isMyTurn && playableIds.has(card.id);
              return (
                <MobilePlayingCard
                  key={card.id}
                  card={card}
                  playable={isPlayable}
                  onPress={
                    isPlayable
                      ? () =>
                          onEmit('together:matchDraw:playCard', {
                            roomId: room.roomId,
                            cardInstanceId: card.id,
                          })
                      : undefined
                  }
                />
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Finished */}
      {status === 'finished' && (
        <View style={[styles.setupCard, { backgroundColor: theme.card, borderColor: '#10b981' }]}>
          <Text style={{ fontSize: 36 }}>🏆</Text>
          <Text style={[styles.setupTitle, { color: theme.foreground }]}>
            {md.winnerUserId
              ? String(md.winnerUserId) === String(currentUserId)
                ? 'You Won!'
                : `${partnerName} Won!`
              : "It's a Draw!"}
          </Text>
          <View style={styles.chipRow}>
            <TouchableOpacity
              onPress={() => onEmit('together:matchDraw:restart', { roomId: room.roomId })}
              style={[styles.primaryBtn, { backgroundColor: '#10b981', flex: 1 }]}
            >
              <Text style={styles.btnText}>Play Again</Text>
            </TouchableOpacity>
            {onLeaveGame && (
              <TouchableOpacity
                onPress={onLeaveGame}
                style={[styles.primaryBtn, { backgroundColor: theme.muted, flex: 1 }]}
              >
                <Text style={[styles.btnText, { color: theme.foreground }]}>Other Games</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', padding: 8, gap: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 13, fontWeight: '900', textTransform: 'uppercase' },
  sub: { fontSize: 11, fontWeight: '700' },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  iconBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  setupCard: { borderRadius: 18, borderWidth: 1, padding: 18, gap: 12, alignItems: 'center' },
  setupTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  chipRow: { flexDirection: 'row', gap: 8, width: '100%', justifyContent: 'center' },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10 },
  primaryBtn: { paddingVertical: 11, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  playerRow: { flexDirection: 'row', gap: 8, width: '100%' },
  playerCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  avatarWrap: { position: 'relative' },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5 },
  avatarFallback: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#fff', fontSize: 13, fontWeight: '900' },
  badgeDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  playerName: { fontSize: 12, fontWeight: '800' },
  table: {
    backgroundColor: '#064e3b',
    borderRadius: 22,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#10b981',
  },
  tableTop: { flexDirection: 'row', justifyContent: 'space-between' },
  pill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  shufflePill: { alignSelf: 'center', backgroundColor: '#4f46e5', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  piles: { flexDirection: 'row', justifyContent: 'center', gap: 28, paddingVertical: 8 },
  pileLabel: { color: '#d1fae5', fontSize: 11, fontWeight: '700' },
  handLabel: { color: '#e2e8f0', fontSize: 11, fontWeight: '700' },
  handRow: { gap: 8, paddingVertical: 6, alignItems: 'center' },
});

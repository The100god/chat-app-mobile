import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ScrollView,
  Image,
  Platform,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UIConfirmDialog } from '../UIModal';
import { useTheme } from '../../context/ThemeContext';
import { useTogetherRoom } from '../../hooks/useTogetherRoom';
import { useAtom } from 'jotai';
import { useRouter } from 'expo-router';
import { userIdAtom, friendsAtom, userAtom, unreadCountAtom, groupUnreadTotalAtom } from '../../states/States';
import { TogetherGameId } from '../../states/togetherTypes';
import {
  LogOut,
  X,
  Copy,
  Check,
  Users,
  Crown,
  Gamepad2,
  Tv,
  Music,
  Heart,
  ArrowRightLeft,
  MessageSquare,
  Clock,
} from 'lucide-react-native';
import { useRoundTimer } from '../../hooks/useRoundTimer';

import { MobileTicTacToeBoard } from './boards/MobileTicTacToeBoard';
import { MobileRPSBoard } from './boards/MobileRPSBoard';
import { MobileConnect4Board } from './boards/MobileConnect4Board';
import { MobileMemoryMatchBoard } from './boards/MobileMemoryMatchBoard';
import { MobileDrawingBoard } from './boards/MobileDrawingBoard';
import { MobileQuizBoard } from './boards/MobileQuizBoard';
import { MobileCatchPartnerBoard } from './boards/MobileCatchPartnerBoard';
import { MobileMatchDrawBoard } from './boards/MobileMatchDrawBoard';
import { GAME_RULES } from './gameRules';
import { BookOpen, Pause } from 'lucide-react-native';
import { MobileActivityBoard } from './boards/MobileActivityBoard';
import { MobileWatchBoard } from './boards/MobileWatchBoard';
import { MobileListenBoard } from './boards/MobileListenBoard';
import { MobileGameSelector, GAMES_REGISTRY } from './MobileGameSelector';
import { TogetherChatBox, TogetherComment } from './TogetherChatBox';
import { showToast } from '../Toast';
import { useGamification } from '../../hooks/useGamification';
import { MobileGameResultModal } from './MobileGameResultModal';

const TYPE_CONFIG: Record<
  string,
  { label: string; color: string; emoji: string }
> = {
  game: { label: 'Game Room', color: '#8b5cf6', emoji: '🎮' },
  watch: { label: 'Watch Together', color: '#ef4444', emoji: '🎬' },
  music: { label: 'Listen Together', color: '#06b6d4', emoji: '🎵' },
  activity: { label: 'Couple Activity', color: '#ec4899', emoji: '❤️' },
};

interface TogetherRoomShellProps {
  onExit?: () => void;
}

export const TogetherRoomShell: React.FC<TogetherRoomShellProps> = ({ onExit }) => {
  const { theme } = useTheme();
  const [userId] = useAtom(userIdAtom);
  const [friends] = useAtom(friendsAtom);
  const [currentUser] = useAtom(userAtom);
  const [unreadCount] = useAtom(unreadCountAtom);
  const [groupUnreadTotal] = useAtom(groupUnreadTotalAtom);
  const totalUnread = unreadCount + groupUnreadTotal;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const { room, isHost, leaveRoom, closeRoom, switchGame, emit } = useTogetherRoom();
  const [isChangingGame, setIsChangingGame] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const switchingGameBy = (room?.state as any)?.switchingGameBy as string | null | undefined;
  const isPartnerSwitching = Boolean(
    (room?.state as any)?.isSwitchingGame &&
      switchingGameBy &&
      userId &&
      String(switchingGameBy) !== String(userId)
  );
  const updateChangingGame = (next: boolean) => {
    setIsChangingGame(next);
    if (room) {
      emit('together:switchingGame', { roomId: room.roomId, isSwitching: next });
    }
  };
  useEffect(() => {
    if (!room?.state || !(room.state as any).isSwitchingGame) {
      setIsChangingGame(false);
    }
  }, [room?.gameId]);
  const activeRule = room?.gameId ? GAME_RULES[room.gameId] : null;
  const isRoomPaused = Boolean((room?.state as any)?.isPaused);
  const pausedBy = (room?.state as any)?.pausedBy as string | null | undefined;
  const isPausedByMe = Boolean(pausedBy && userId && String(pausedBy) === String(userId));
  const activeSubState =
    room?.gameId === 'tictactoe' ? (room?.state as any)?.ticTacToe :
    room?.gameId === 'connect4' ? (room?.state as any)?.connect4 :
    room?.gameId === 'memory' ? (room?.state as any)?.memoryMatch :
    room?.gameId === 'rps' ? (room?.state as any)?.rps :
    room?.gameId === 'catchpartner' ? (room?.state as any)?.catchPartner :
    room?.gameId === 'quiz' ? (room?.state as any)?.quiz :
    room?.gameId === 'match_draw' ? (room?.state as any)?.matchDraw :
    null;
  const isGameStarted = Boolean(activeSubState && activeSubState.status && activeSubState.status !== 'waiting' && activeSubState.status !== 'setup');

  const openRules = () => {
    setShowRulesModal(true);
    if (isGameStarted && room) {
      emit('together:pause', { roomId: room.roomId, reason: 'Viewing Rules' });
    }
  };
  const closeRules = () => {
    setShowRulesModal(false);
    if (isRoomPaused && isPausedByMe && room) {
      emit('together:resume', { roomId: room.roomId });
    }
  };

  useEffect(() => {
    if (!showRulesModal) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRules();
      return true;
    });
    return () => sub.remove();
  }, [showRulesModal, isRoomPaused, isPausedByMe, room?.roomId]);
  const [copied, setCopied] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'close' | null>(null);

  const partnerId = room?.participants?.find((p) => p !== userId);
  const { gamificationState, lastResult, showResultModal, dismissResultModal } = useGamification(partnerId);
  const { timeLeft, isLowTime, isRoundOff } = useRoundTimer(room);

  if (!room) return null;

  const config = TYPE_CONFIG[room.type] || TYPE_CONFIG.game;
  const gameDef = room.gameId
    ? GAMES_REGISTRY.find((g) => g.id === room.gameId)
    : undefined;

  const partnerFriend = friends.find((f) => f.friendId === partnerId);
  const partnerName = partnerFriend?.username || (room.participants.length > 1 ? 'Partner' : 'Waiting...');

  const handleCopyRoomId = () => {
    setCopied(true);
    showToast(`Room ID copied: #${room.roomId.slice(-6)}`, 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLeavePress = () => {
    setConfirmAction('leave');
  };

  const handleClosePress = () => {
    setConfirmAction('close');
  };

  const handleConfirmAction = () => {
    if (confirmAction === 'close') {
      setConfirmAction(null);
      closeRoom();
      onExit?.();
    } else if (confirmAction === 'leave') {
      setConfirmAction(null);
      leaveRoom();
      onExit?.();
    }
  };

  const getParticipantName = (pid: string) => {
    if (pid === userId) return 'You';
    const friend = friends.find((f) => f.friendId === pid);
    return friend?.username || 'User';
  };

  const getRoomComments = (): TogetherComment[] => {
    const stateObj = room.state || {};
    const commentsList =
      room.type === 'game'
        ? stateObj.ticTacToe?.comments ||
          stateObj.rps?.comments ||
          stateObj.connect4?.comments ||
          stateObj.memoryMatch?.comments ||
          stateObj.drawing?.comments ||
          stateObj.quiz?.comments ||
          stateObj.catchPartner?.comments ||
          stateObj.comments
        : room.type === 'activity'
        ? stateObj.activity?.comments || stateObj.comments
        : stateObj.comments;

    return Array.isArray(commentsList) ? (commentsList as TogetherComment[]) : [];
  };

  const handleSendComment = (text: string) => {
    const senderName = currentUser?.username || (userId === room.hostId ? 'Host' : 'Partner');
    if (room.type === 'game') {
      emit('together:game:comment', {
        roomId: room.roomId,
        gameId: room.gameId,
        text,
        username: senderName,
      });
    } else if (room.type === 'activity') {
      emit('together:activity:comment', {
        roomId: room.roomId,
        text,
        username: senderName,
      });
    } else {
      emit('together:room:comment', {
        roomId: room.roomId,
        text,
        username: senderName,
      });
    }
  };

  return (
    <View style={styles.shellRoot}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
      {/* Compact Room Header */}
      <View style={[styles.headerBanner, { backgroundColor: config.color }]}>
        {/* Row 1: Identity & Room Meta */}
        <View style={styles.headerTopRow}>
          <View style={styles.headerIdentity}>
            {gameDef ? (
              <Image source={gameDef.iconAsset} style={styles.headerGameIcon} />
            ) : (
              <Text style={{ fontSize: 20 }}>{config.emoji}</Text>
            )}
            <Text style={styles.headerTitleText} numberOfLines={1} ellipsizeMode="tail">
              {gameDef ? gameDef.title : config.label}
            </Text>

            {room.type === 'game' && (
              <View style={styles.lvlBadge}>
                <Text style={styles.lvlBadgeText}>
                  Lvl {Number((room.state as any)?.currentLevel || 1)}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.headerActions}>
            {totalUnread > 0 && (
              <TouchableOpacity
                style={styles.unreadChatBtn}
                onPress={() => router.push('/(app)/(tabs)')}
                activeOpacity={0.8}
              >
                <MessageSquare size={12} color="#ffffff" />
                <Text style={styles.unreadChatText}>{totalUnread > 99 ? '99+' : totalUnread}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.headerBtn} onPress={handleCopyRoomId} activeOpacity={0.75}>
              <Text style={styles.roomIdMono}>#{room.roomId.slice(-6)}</Text>
              {copied ? <Check size={12} color="#ffffff" /> : <Copy size={12} color="#ffffff" />}
            </TouchableOpacity>

            <View style={styles.usersPill}>
              <Users size={12} color="#ffffff" />
              <Text style={styles.usersCountText}>{room.participants.length}</Text>
            </View>
          </View>
        </View>

        {/* Row 2: Game Status & Controls (Only for game rooms) */}
        {room.type === 'game' && (
          <View style={styles.headerSubRow}>
            {/* Left: Round Status / Timer */}
            {room.participants.length < 2 ? (
              <View style={styles.statusPill}>
                <Clock size={11} color="rgba(255,255,255,0.7)" />
                <Text style={styles.statusPillText}>Waiting for partner...</Text>
              </View>
            ) : isRoundOff ? (
              <View style={styles.roundOffPill}>
                <Text style={styles.roundOffText}>🏁 Round Ended</Text>
              </View>
            ) : isRoomPaused ? (
              <View style={[styles.roundTimerChip, { backgroundColor: 'rgba(245,158,11,0.35)', borderColor: '#fbbf24', borderWidth: 1 }]}>
                <Pause size={11} color="#fde68a" />
                <Text style={[styles.roundTimerText, { color: '#fde68a' }]}>
                  {timeLeft}s · Paused
                </Text>
              </View>
            ) : (
              <View style={[styles.roundTimerChip, isLowTime && styles.roundTimerChipLow]}>
                <Clock size={11} color={isLowTime ? '#ffffff' : '#fbbf24'} />
                <Text style={[styles.roundTimerText, isLowTime && styles.roundTimerTextLow]}>
                  {timeLeft}s
                </Text>
              </View>
            )}

            {/* Right: Rules + Switch Game */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {activeRule && (
                <TouchableOpacity
                  style={styles.switchGameBtn}
                  onPress={openRules}
                  activeOpacity={0.75}
                >
                  <BookOpen size={12} color="#ffffff" />
                  <Text style={styles.switchGameBtnText}>Rules</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.switchGameBtn}
                onPress={() => updateChangingGame(!isChangingGame)}
                activeOpacity={0.75}
              >
                <ArrowRightLeft size={12} color="#ffffff" />
                <Text style={styles.switchGameBtnText}>
                  {isChangingGame ? 'Resume' : 'Switch Game'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Waiting for Partner Invitation Overlay */}
      {room.participants.length < 2 ? (
        <View style={[styles.waitingCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={[styles.waitingPulseCircle, { backgroundColor: `${config.color}20` }]}>
            <Users size={32} color={config.color} />
          </View>
          <Text style={[styles.waitingTitle, { color: theme.foreground }]}>Waiting for Partner</Text>
          <Text style={[styles.waitingDesc, { color: theme.mutedText }]}>
            Waiting for your friend to accept or join the invitation.
          </Text>
          <TouchableOpacity
            style={[styles.cancelRoomBtn, { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: '#ef4444' }]}
            onPress={isHost ? closeRoom : leaveRoom}
          >
            <X size={14} color="#ef4444" style={{ marginRight: 4 }} />
            <Text style={{ color: '#ef4444', fontSize: 12, fontWeight: '700' }}>
              Cancel Session
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Game Rooms */}
          {room.type === 'game' && (
            <View style={{ width: '100%' }}>
              {/* Paused banner synced for both players */}
              {isRoomPaused && !showRulesModal && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: 'rgba(245,158,11,0.18)',
                    borderColor: '#f59e0b',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    marginBottom: 8,
                  }}
                >
                  {isPausedByMe ? (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Pause size={13} color="#fbbf24" />
                        <Text style={{ color: '#fde68a', fontSize: 11, fontWeight: '700' }}>
                          Game Paused — Timer stopped
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => emit('together:resume', { roomId: room.roomId })}
                        style={{ backgroundColor: '#f59e0b', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
                      >
                        <Text style={{ color: '#0f172a', fontSize: 11, fontWeight: '800' }}>Resume</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Pause size={13} color="#fbbf24" />
                      <Text style={{ color: '#fde68a', fontSize: 11, fontWeight: '700', flex: 1 }}>
                        Partner {pausedBy ? getParticipantName(pausedBy) : partnerName} is reading rules...
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {/* Pre-game simple How to Play & Win card */}
              {activeRule && !isGameStarted && !isChangingGame && (
                <View
                  style={{
                    backgroundColor: theme.muted,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 8,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <BookOpen size={13} color={theme.accent} />
                    <Text style={{ color: theme.foreground, fontSize: 12, fontWeight: '800' }}>
                      How to Play {activeRule.title}
                    </Text>
                  </View>
                  {activeRule.howToPlay.map((step, i) => (
                    <Text key={i} style={{ color: theme.mutedText, fontSize: 11 }}>
                      • {step}
                    </Text>
                  ))}
                  <Text style={{ color: '#34d399', fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                    🏆 Win: {activeRule.howToWin}
                  </Text>
                </View>
              )}

              {!room.gameId || isChangingGame ? (
                <View style={[styles.switchGameSection, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <View style={styles.switchGameHeader}>
                    <Text style={[styles.switchGameTitle, { color: theme.foreground }]}>
                      {room.gameId ? 'Select New Game for Room' : 'Choose a Game to Play!'}
                    </Text>
                    {room.gameId && (
                      <TouchableOpacity
                        style={styles.cancelSwitchBtn}
                        onPress={() => updateChangingGame(false)}
                      >
                        <X size={14} color={theme.foreground} />
                      </TouchableOpacity>
                    )}
                  </View>
                  <MobileGameSelector
                    selectedGameId={room.gameId}
                    userStats={room.sessionStats}
                    currentUserId={userId || undefined}
                    partnerId={partnerId}
                    partnerName={partnerName}
                    gamificationState={gamificationState}
                    onSelectGame={(newGameId) => {
                      if (!newGameId) return;
                      switchGame(newGameId);
                      updateChangingGame(false);
                    }}
                  />
                </View>
              ) : (
                <>
                  {room.gameId === 'tictactoe' && (
                    <MobileTicTacToeBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'rps' && (
                    <MobileRPSBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'connect4' && (
                    <MobileConnect4Board
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'memory' && (
                    <MobileMemoryMatchBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'drawing' && (
                    <MobileDrawingBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'quiz' && (
                    <MobileQuizBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'catchpartner' && (
                    <MobileCatchPartnerBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                  {room.gameId === 'match_draw' && (
                    <MobileMatchDrawBoard
                      room={room}
                      currentUserId={userId || ''}
                      partnerName={partnerName}
                      onEmit={emit}
                      onLeaveGame={() => updateChangingGame(true)}
                    />
                  )}
                </>
              )}
            </View>
          )}

          {/* Activity Rooms */}
          {room.type === 'activity' && (
            <MobileActivityBoard
              room={room}
              currentUserId={userId || ''}
              partnerName={partnerName}
              onEmit={emit}
              onLeaveRoom={leaveRoom}
            />
          )}

          {/* Watch Rooms */}
          {room.type === 'watch' && (
            <MobileWatchBoard
              room={room}
              currentUserId={userId || ''}
              onEmit={emit}
              onLeaveRoom={leaveRoom}
            />
          )}

          {/* Music Rooms */}
          {room.type === 'music' && (
            <MobileListenBoard
              room={room}
              currentUserId={userId || ''}
              onEmit={emit}
              onLeaveRoom={leaveRoom}
            />
          )}

          {/* Room Live WhatsApp Chat for Games & Activities */}
          {(room.type === 'game' || room.type === 'activity') && (
            <TogetherChatBox
              comments={getRoomComments()}
              currentUserId={userId || ''}
              hostId={room.hostId}
              onSendMessage={handleSendComment}
              title={`${room.type === 'game' ? 'Game' : 'Activity'} Room Live Chat`}
              accentColor={room.type === 'game' ? '#8b5cf6' : '#ec4899'}
              collapsible={true}
              defaultExpanded={true}
            />
          )}
        </>
      )}

      {/* Participants Card */}
      <View style={[styles.participantsCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.participantsHeader}>
          <Users size={16} color={theme.foreground} />
          <Text style={[styles.participantsTitle, { color: theme.foreground }]}>
            Participants ({room.participants.length})
          </Text>
        </View>

        <View style={styles.participantsList}>
          {room.participants.map((pid) => {
            const isSelf = pid === userId;
            const isParticipantHost = pid === room.hostId;
            const name = getParticipantName(pid);

            return (
              <View
                key={pid}
                style={[styles.participantRow, { backgroundColor: theme.input, borderColor: theme.border }]}
              >
                <View style={styles.participantLeft}>
                  <View style={[styles.participantAvatar, { backgroundColor: config.color }]}>
                    <Text style={styles.avatarInitialText}>{name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text style={[styles.participantNameText, { color: theme.foreground }]}>
                    {name} {isSelf && '(You)'}
                  </Text>
                </View>

                {isParticipantHost && (
                  <View style={styles.hostBadge}>
                    <Crown size={11} color="#f59e0b" style={{ marginRight: 3 }} />
                    <Text style={styles.hostBadgeText}>Host</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>

      {/* Action Exit Buttons Footer */}
      <View style={styles.exitFooter}>
        {isHost ? (
          <TouchableOpacity style={styles.closeBtn} onPress={handleClosePress}>
            <X size={15} color="#ef4444" style={{ marginRight: 6 }} />
            <Text style={styles.closeBtnText}>Close Room for Everyone</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.leaveBtn} onPress={handleLeavePress}>
            <LogOut size={15} color="#ef4444" style={{ marginRight: 6 }} />
            <Text style={styles.leaveBtnText}>Leave Room Session</Text>
          </TouchableOpacity>
        )}
      </View>

      </ScrollView>

      {/* Rules Overlay rendered directly above the room for reliable visibility across all mobile devices */}
      {showRulesModal && activeRule ? (
        <View
          style={[
            styles.rulesModalOverlay,
            {
              paddingTop: Math.max(insets.top, 20),
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          <Pressable style={styles.rulesModalBackdrop} onPress={closeRules} />
          <View
            style={[
              styles.rulesModalCard,
              {
                width: Math.min(screenWidth - 28, 390),
                maxHeight: screenHeight * 0.78,
                backgroundColor: theme.card,
                borderColor: theme.accent,
              },
            ]}
          >
            <View style={styles.rulesModalHeader}>
              <View style={styles.rulesModalTitleWrap}>
                <View style={[styles.rulesModalIconBadge, { backgroundColor: `${theme.accent}22` }]}>
                  <BookOpen size={16} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rulesModalTitle, { color: theme.foreground }]} numberOfLines={1}>
                    {activeRule.title} — Rules
                  </Text>
                  <Text style={[styles.rulesModalSubtitle, { color: theme.mutedText }]}>
                    Quick guide to play & win
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.rulesModalCloseBtn, { backgroundColor: theme.muted }]}
                onPress={closeRules}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.75}
              >
                <X size={16} color={theme.foreground} />
              </TouchableOpacity>
            </View>

            {isRoomPaused && (
              <View style={styles.rulesPausedBadge}>
                <Pause size={12} color="#fbbf24" />
                <Text style={styles.rulesPausedText}>
                  Game & timer are paused while reading.
                </Text>
              </View>
            )}

            <ScrollView
              style={styles.rulesModalScroll}
              contentContainerStyle={styles.rulesModalScrollContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              <View style={styles.rulesList}>
                {activeRule.howToPlay.map((step, i) => (
                  <View
                    key={i}
                    style={[
                      styles.rulesStepRow,
                      { backgroundColor: theme.input, borderColor: theme.border },
                    ]}
                  >
                    <View style={[styles.rulesStepNum, { backgroundColor: `${theme.primary}26` }]}>
                      <Text style={[styles.rulesStepNumText, { color: theme.primary }]}>
                        {i + 1}
                      </Text>
                    </View>
                    <Text style={[styles.rulesStepText, { color: theme.foreground }]}>
                      {step}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.rulesWinBox}>
                <Text style={styles.rulesWinLabel}>🏆 How to Win</Text>
                <Text style={styles.rulesWinText}>{activeRule.howToWin}</Text>
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={closeRules}
              activeOpacity={0.85}
              style={[styles.rulesConfirmBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.rulesConfirmBtnText}>
                {isRoomPaused && isPausedByMe ? 'Got It — Resume Game' : 'Got It'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* Minimal overlay shown to the second user while partner is switching games */}
      {isPartnerSwitching ? (
        <View style={styles.rulesModalOverlay}>
          <View style={styles.rulesModalBackdrop} />
          <View
            style={[
              styles.switchingModalCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.switchingModalText, { color: theme.foreground }]}>
              Switching game...
            </Text>
          </View>
        </View>
      ) : null}

      {/* Themed Confirmation Modal */}
      <UIConfirmDialog
        visible={confirmAction !== null}
        title={confirmAction === 'close' ? 'Close Room for Everyone?' : 'Leave Room Session?'}
        description={
          confirmAction === 'close'
            ? 'This will end the session and disconnect all participants.'
            : 'You will leave this room session. You can rejoin if the host keeps it open.'
        }
        confirmText={confirmAction === 'close' ? 'Close Room' : 'Leave'}
        cancelText="Cancel"
        variant="danger"
        iconType={confirmAction === 'close' ? 'delete' : 'logout'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      {/* Gamification Celebration & Match Result Modal */}
      <MobileGameResultModal
        isOpen={showResultModal}
        result={lastResult}
        currentUserId={userId || ''}
        partnerName={partnerName}
        onClose={dismissResultModal}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  shellRoot: {
    flex: 1,
    width: '100%',
    position: 'relative',
  },
  container: {
    flex: 1,
    width: '100%',
  },
  contentContainer: {
    padding: 12,
    alignItems: 'center',
    gap: 12,
    paddingBottom: 40,
  },
  headerBanner: {
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    flexDirection: 'column',
    gap: 8,
    elevation: 3,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  headerIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  headerGameIcon: {
    width: 26,
    height: 26,
    resizeMode: 'contain',
    flexShrink: 0,
  },
  headerTitleText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  lvlBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    flexShrink: 0,
  },
  lvlBadgeText: {
    color: '#fbbf24',
    fontSize: 9,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusPillText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10,
    fontWeight: '700',
  },
  roundOffPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  roundOffText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  roundTimerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
  },
  roundTimerChipLow: {
    backgroundColor: '#ef4444',
    borderColor: '#fca5a5',
  },
  roundTimerText: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  roundTimerTextLow: {
    color: '#ffffff',
  },
  switchGameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  switchGameBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  roomIdMono: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  unreadChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ef4444',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  unreadChatText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  usersPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  usersCountText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  waitingCard: {
    width: '100%',
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
    marginVertical: 10,
  },
  waitingPulseCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  waitingTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  waitingDesc: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  cancelRoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  switchGameSection: {
    width: '100%',
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
  },
  switchGameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  switchGameTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  cancelSwitchBtn: {
    padding: 4,
  },
  participantsCard: {
    width: '100%',
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
  },
  participantsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  participantsTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  participantsList: {
    gap: 6,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  participantLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  participantAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitialText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  participantNameText: {
    fontSize: 12,
    fontWeight: '600',
  },
  hostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245,158,11,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
  },
  hostBadgeText: {
    color: '#f59e0b',
    fontSize: 10,
    fontWeight: '800',
  },
  exitFooter: {
    width: '100%',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
  },
  closeBtnText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  leaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
  },
  leaveBtnText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  rulesModalOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  rulesModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
  },
  rulesModalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    zIndex: 10000,
    elevation: 10000,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
  },
  rulesModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rulesModalTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  rulesModalIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesModalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  rulesModalSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  rulesModalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesPausedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  rulesPausedText: {
    color: '#fde68a',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  rulesModalScroll: {
    flexGrow: 0,
  },
  rulesModalScrollContent: {
    gap: 10,
    paddingVertical: 2,
  },
  rulesList: {
    gap: 8,
  },
  rulesStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  rulesStepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  rulesStepNumText: {
    fontSize: 11,
    fontWeight: '800',
  },
  rulesStepText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  rulesWinBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: '#10b981',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  rulesWinLabel: {
    color: '#34d399',
    fontSize: 12,
    fontWeight: '800',
  },
  rulesWinText: {
    color: '#a7f3d0',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
  },
  rulesConfirmBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesConfirmBtnText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '800',
  },
  switchingModalCard: {
    paddingHorizontal: 28,
    paddingVertical: 20,
    borderRadius: 18,
    borderWidth: 1,
    zIndex: 10000,
    elevation: 10000,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
  },
  switchingModalText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
});

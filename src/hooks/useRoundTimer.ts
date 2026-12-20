import { useState, useEffect } from 'react';
import { TogetherRoom } from '../states/togetherTypes';

export function useRoundTimer(room?: TogetherRoom | null): {
  timeLeft: number;
  totalTimeSec: number;
  isLowTime: boolean;
  isRoundOff: boolean;
  isWaitingOrSetup: boolean;
} {
  const [timeLeft, setTimeLeft] = useState<number>(30);

  const gameKey =
    room?.gameId === 'tictactoe' ? 'ticTacToe' :
    room?.gameId === 'connect4' ? 'connect4' :
    room?.gameId === 'memory' ? 'memoryMatch' :
    room?.gameId === 'rps' ? 'rps' :
    room?.gameId === 'catchpartner' ? 'catchPartner' :
    room?.gameId === 'quiz' ? 'quiz' :
    room?.gameId === 'match_draw' ? 'matchDraw' :
    room?.gameId === 'drawing' ? 'drawing' : null;

  const sub = gameKey ? (room?.state as any)?.[gameKey] : null;

  const totalTimeSec =
    sub?.timeSec ||
    (room?.state as any)?.levelConfig?.timeSec ||
    (room?.gameId === 'rps' ? 15 : room?.gameId === 'memory' ? 25 : 30);

  const isRoundOff = Boolean(
    sub?.status === 'finished' ||
    sub?.status === 'round_ended' ||
    sub?.winner ||
    sub?.isDraw ||
    sub?.roundResult
  );

  const isPaused = Boolean((room?.state as any)?.isPaused);
  const isWaitingOrSetup = Boolean(
    sub?.status === 'waiting' || sub?.status === 'setup'
  );

  useEffect(() => {
    if (!room || room.type !== 'game') {
      setTimeLeft(30);
      return;
    }

    if (isWaitingOrSetup) {
      setTimeLeft(totalTimeSec);
      return;
    }

    const startTs =
      sub?.turnStartedAt ||
      sub?.roundStartedAt ||
      (room.state as any)?.turnStartedAt ||
      (room as any)?.createdAt ||
      Date.now();

    // Freeze timer completely at the exact paused second while viewing rules
    if (isPaused) {
      const pausedAt = (room.state as any)?.pausedAt;
      if (pausedAt && typeof startTs === 'number') {
        const elapsedAtPause = Math.floor((pausedAt - startTs) / 1000);
        setTimeLeft(Math.max(0, totalTimeSec - Math.max(0, elapsedAtPause)));
      }
      return;
    }

    if (room.gameId === 'catchpartner' && typeof sub?.timer === 'number') {
      setTimeLeft(sub.timer);
      return;
    }

    // If round has ended, freeze/stop the timer and do not start interval
    if (isRoundOff) {
      const endTs =
        sub?.roundEndedAt ||
        sub?.endedAt ||
        Date.now();
      const elapsed = Math.floor((endTs - startTs) / 1000);
      const remaining = Math.max(0, totalTimeSec - Math.max(0, elapsed));
      setTimeLeft(remaining);
      return;
    }

    const calcTime = () => {
      const elapsed = Math.floor((Date.now() - startTs) / 1000);
      const remaining = Math.max(0, totalTimeSec - elapsed);
      setTimeLeft(remaining);
    };

    calcTime();
    const interval = setInterval(calcTime, 500);
    return () => clearInterval(interval);
  }, [
    room?.gameId,
    totalTimeSec,
    isRoundOff,
    isWaitingOrSetup,
    isPaused,
    sub?.status,
    sub?.winner,
    sub?.winnerUserId,
    sub?.isDraw,
    sub?.roundResult,
    sub?.roundEndedAt,
    sub?.endedAt,
    sub?.turnStartedAt,
    sub?.roundStartedAt,
    sub?.currentTurn,
    sub?.currentTurnUserId,
    sub?.turnNumber,
    sub?.round,
    sub?.timer,
    sub?.currentQuestionIndex,
    (room?.state as any)?.currentLevel,
  ]);

  return {
    timeLeft,
    totalTimeSec,
    isLowTime: !isRoundOff && !isWaitingOrSetup && timeLeft > 0 && timeLeft <= 5,
    isRoundOff,
    isWaitingOrSetup,
  };
}

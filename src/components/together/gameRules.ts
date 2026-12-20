export interface GameRuleGuide {
  title: string;
  howToPlay: string[];
  howToWin: string;
}

export const GAME_RULES: Record<string, GameRuleGuide> = {
  tictactoe: {
    title: 'Tic-Tac-Toe',
    howToPlay: [
      'Choose who goes first (X) before starting.',
      'Take turns tapping an empty square on the 3×3 grid.',
      'Each player places their symbol (X or O) before the timer runs out.',
    ],
    howToWin: 'Get 3 of your symbols in a row — horizontally, vertically, or diagonally.',
  },
  rps: {
    title: 'Rock Paper Scissors',
    howToPlay: [
      'Each round, secretly pick Rock, Paper, or Scissors.',
      'Both choices are revealed at the same time.',
      'Rock beats Scissors, Scissors beats Paper, Paper beats Rock.',
    ],
    howToWin: 'Score the most round wins in the match.',
  },
  connect4: {
    title: 'Connect 4',
    howToPlay: [
      'Choose who plays Red (1st) before starting.',
      'Tap a column to drop your disc to the lowest open row.',
      'Alternate turns blocking your partner and building a line.',
    ],
    howToWin: 'Connect 4 discs of your color horizontally, vertically, or diagonally.',
  },
  memory: {
    title: 'Memory Match',
    howToPlay: [
      'All cards start face down on the board.',
      'On your turn, flip 2 cards to look for a matching pair.',
      'Remember card positions when non-matching pairs flip back.',
    ],
    howToWin: 'Match more pairs than your partner before all pairs are cleared.',
  },
  drawing: {
    title: 'Drawing Board',
    howToPlay: [
      'Take turns drawing, doodling, and adding shapes together.',
      'Pick brush colors and sizes from the toolbar.',
      'Switch to secret/guess mode or clear the canvas anytime.',
    ],
    howToWin: "Create fun art together or guess your partner's secret doodle!",
  },
  quiz: {
    title: 'Trivia Quiz',
    howToPlay: [
      'Read each question carefully before the round timer expires.',
      'Pick your answer — scores update automatically after both answer.',
      'Play through all questions in the quiz set.',
    ],
    howToWin: 'Finish with the highest score when all questions are answered.',
  },
  catchpartner: {
    title: 'Pakdam Pakdai (Tag)',
    howToPlay: [
      'One player is the Catcher and the other is the Runner.',
      'Move around the courtyard obstacles using the joystick / controls.',
      'Roles swap each round — grab power-ups for a boost!',
    ],
    howToWin: 'Catcher wins by tagging the Runner; Runner wins by surviving until time runs out.',
  },
  match_draw: {
    title: 'Match & Draw',
    howToPlay: [
      'Each player starts with 5 private cards (hidden from your partner).',
      "On your turn, play a card matching the active card's suit or rank.",
      'If you have no match, tap the Draw Pile to draw a card (you may play it immediately if it matches, or pass).',
    ],
    howToWin: 'Play your very last card to empty your hand first and win!',
  },
};

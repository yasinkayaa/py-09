export interface UserProfile {
  id: string;
  email: string;
  username: string;
  bestScore: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  unlockedBadges: string[];
}

export interface LeaderboardEntry {
  id: string;
  userId: string;
  username: string;
  score: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  accuracy: number;
  playTimeSec: number;
  createdAt: string;
}

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  topic: string;
  icon: 'terminal' | 'git-branch' | 'repeat' | 'infinity' | 'crosshair' | 'sparkles' | 'shield';
  accent: string;
}

export interface PythonTestCase {
  inputs: string[];
  expectedOutput: string[];
  description: string;
}

export interface CodingTask {
  id: string;
  terminalName: string;
  title: string;
  kind: 'puzzle' | 'practice';
  topicLabel: string;
  storyBrief: string;
  instructions: string;
  requiredKeywords: string[];
  requiredKeywordsHint: string;
  starterCode: string;
  solutionCode: string;
  hint: string;
  conceptSummary: {
    syntax: string;
    explanation: string;
  };
  testCases: PythonTestCase[];
  points: number;
}

export interface StoryLevel {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  pythonTopic: string;
  storyIntro: string;
  storyOutro: string;
  accentHex: number;
  droneCount: number;
  droneSpeed: number;
  droneHp: number;
  tasks: [CodingTask, CodingTask];
}

export interface GameHudState {
  levelIndex: number;
  health: number;
  maxHealth: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  dronesRemaining: number;
  dronesTotal: number;
  solvedTaskIds: string[];
  doorUnlocked: boolean;
  nearbyTerminalIndex: number | null;
  nearbyExitDoor: boolean;
  pointerLocked: boolean;
  hitMarker: boolean;
  damageFlash: boolean;
  shotsFired: number;
  shotsHit: number;
  hintsUsedInLevel: number;
  elapsedSec: number;
  statusMessage: string | null;
}

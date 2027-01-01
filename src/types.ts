export type AgentRole = 'Planner' | 'Architect' | 'Critic' | 'Codex' | 'Synthesizer';

export type ContextStrategy = 'snapshot' | 'replay';

export interface StateModule {
  name: string;
  responsibility: string;
  status: 'proposed' | 'active' | 'revised' | 'deprecated';
}

export interface StateArtifact {
  path: string;
  summary: string;
  snippet: string;
}

export interface CodexState {
  phase: string;
  decisions: string[];
  constraints: string[];
  modules: StateModule[];
  risks: string[];
  openQuestions: string[];
  artifacts: StateArtifact[];
}

export interface StatePatch {
  phase?: string;
  addDecisions?: string[];
  removeDecisions?: string[];
  addConstraints?: string[];
  removeConstraints?: string[];
  upsertModules?: StateModule[];
  removeModules?: string[];
  addRisks?: string[];
  removeRisks?: string[];
  addOpenQuestions?: string[];
  removeOpenQuestions?: string[];
  upsertArtifacts?: StateArtifact[];
}

export interface Checkpoint {
  id: string;
  parentId: string | null;
  branch: string;
  role: AgentRole;
  title: string;
  directive: string;
  summary: string;
  output: string;
  patch: StatePatch;
  stateSnapshot: CodexState;
  createdAt: string;
  durationMs: number;
  contextStrategy: ContextStrategy;
  source: 'seed' | 'live';
}

export interface SwarmRun {
  id: string;
  title: string;
  goal: string;
  repoHint: string;
  updatedAt: string;
  checkpoints: Checkpoint[];
  activeCheckpointId: string;
}

export interface DiffEntry {
  section: string;
  key: string;
  kind: 'added' | 'removed' | 'modified';
  before?: string;
  after?: string;
}

export interface ContextComparison {
  replayChars: number;
  snapshotChars: number;
  replayTokens: number;
  snapshotTokens: number;
  savingsPercent: number;
  reductionFactor: number;
  stepCount: number;
  decisionCount: number;
  replayPayload: string;
  snapshotPayload: string;
}

export interface SubmissionConfig {
  projectName: string;
  authorName: string;
  repoUrl: string;
  walkthroughUrl: string;
  liveUrl: string;
  tagline: string;
  irysNote: string;
  checklist: Record<string, boolean>;
}

export interface ServerStatus {
  geminiConfigured: boolean;
  irysConfigured: boolean;
  model: string;
}

export interface RecallBenchmarkResult {
  question: string;
  expectedFact: string;
  replay: {
    answer: string;
    tokens: number;
    durationMs: number;
    matched: boolean;
  };
  snapshot: {
    answer: string;
    tokens: number;
    durationMs: number;
    matched: boolean;
  };
  mode: 'gemini' | 'irys';
}

export type AppView = 'workbench' | 'benchmark' | 'decisions' | 'ideas' | 'video' | 'shipkit' | 'runs';

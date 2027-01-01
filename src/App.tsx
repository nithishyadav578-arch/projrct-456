import React, { useEffect, useMemo, useState } from 'react';
import {
  FileCheck2,
  FolderGit2,
  Gauge,
  GitBranch,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquare,
  Scale,
  Video,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  AppView,
  Checkpoint,
  ServerStatus,
  SubmissionConfig,
  SwarmRun,
} from './types';
import { SEED_RUNS } from './data/seedRuns';
import { applyStatePatch, EMPTY_CODEX_STATE } from './lib/stateEngine';
import { auth, signInWithGoogle, signOutUser, testFirestoreConnection } from './lib/firebase';
import {
  deleteIdeaFromCloud,
  deleteRunFromCloud,
  loadChatMessagesFromCloud,
  loadDecisionsFromCloud,
  loadIdeasFromCloud,
  loadRunsFromCloud,
  loadSubmissionConfigFromCloud,
  saveChatMessageToCloud,
  saveDecisionToCloud,
  saveIdeaToCloud,
  saveRunToCloud,
  saveSubmissionConfigToCloud,
  syncUserProfile,
  type CloudChatMessage,
  type CloudDecisionRecord,
  type CloudIdea,
} from './lib/firestoreService';
import { WorkbenchView } from './components/WorkbenchView';
import { BenchmarkView } from './components/BenchmarkView';
import { DecisionsView } from './components/DecisionsView';
import { IdeasView } from './components/IdeasView';
import { VideoStudioView } from './components/VideoStudioView';
import { ShipKitView } from './components/ShipKitView';
import { RunsLibraryView } from './components/RunsLibraryView';
import { NewRunModal } from './components/NewRunModal';
import { ChatDrawer } from './components/ChatDrawer';

const STORAGE_RUNS_KEY = 'relay.runs.v1';
const STORAGE_ACTIVE_KEY = 'relay.activeRun.v1';
const STORAGE_SHIP_KEY = 'relay.shipConfig.v1';
const STORAGE_IDEAS_KEY = 'relay.ideas.v1';
const STORAGE_DECISIONS_KEY = 'relay.decisions.v1';

const DEFAULT_SHIP_CONFIG: SubmissionConfig = {
  projectName: 'Relay',
  authorName: 'Open Source Contributors',
  repoUrl: '',
  walkthroughUrl: '',
  liveUrl: '',
  tagline:
    'Open-source Stateful Swarm & Codex workbench for branching AI agent turns, inspecting state diffs, and benchmarking context compaction.',
  irysNote:
    'Compares Full Linear Transcript replay against Compacted State Snapshot payloads using exact token counts and live factual recall probes.',
  checklist: {
    readme: true,
    license: true,
  },
};

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'workbench', label: 'Workbench', icon: GitBranch },
  { id: 'benchmark', label: 'Benchmark', icon: Gauge },
  { id: 'decisions', label: 'Decisions', icon: Scale },
  { id: 'ideas', label: 'Ideas', icon: Lightbulb },
  { id: 'video', label: 'Video Studio', icon: Video },
  { id: 'shipkit', label: 'Ship Kit', icon: FileCheck2 },
  { id: 'runs', label: 'Saved Runs', icon: FolderGit2 },
];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
            <p className="text-sm text-slate-600">{this.state.message || 'Unexpected rendering error.'}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <RelayShell />
    </ErrorBoundary>
  );
}

function RelayShell() {
  const [view, setView] = useState<AppView>('workbench');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newRunOpen, setNewRunOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const [runs, setRuns] = useState<SwarmRun[]>(() => {
    const saved = safeReadJson<SwarmRun[]>(STORAGE_RUNS_KEY, SEED_RUNS);
    return Array.isArray(saved) && saved.length > 0 ? saved : SEED_RUNS;
  });
  const [activeRunId, setActiveRunId] = useState<string>(() => {
    const saved = safeReadJson<string>(STORAGE_ACTIVE_KEY, SEED_RUNS[0].id);
    return saved || SEED_RUNS[0].id;
  });
  const [shipConfig, setShipConfig] = useState<SubmissionConfig>(() =>
    safeReadJson<SubmissionConfig>(STORAGE_SHIP_KEY, DEFAULT_SHIP_CONFIG),
  );
  const [savedIdeas, setSavedIdeas] = useState<CloudIdea[]>(() =>
    safeReadJson<CloudIdea[]>(STORAGE_IDEAS_KEY, []),
  );
  const [decisionHistory, setDecisionHistory] = useState<CloudDecisionRecord[]>(() =>
    safeReadJson<CloudDecisionRecord[]>(STORAGE_DECISIONS_KEY, []),
  );
  const [chatMessages, setChatMessages] = useState<CloudChatMessage[]>([]);

  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? runs[0],
    [runs, activeRunId],
  );

  // Persist local cache immediately so offline/anonymous mode works seamlessly
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RUNS_KEY, JSON.stringify(runs));
      localStorage.setItem(STORAGE_ACTIVE_KEY, JSON.stringify(activeRunId));
    } catch {
      // Ignore quota issues in local cache
    }
  }, [runs, activeRunId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SHIP_KEY, JSON.stringify(shipConfig));
    } catch {
      // ignore
    }
  }, [shipConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_IDEAS_KEY, JSON.stringify(savedIdeas));
    } catch {
      // ignore
    }
  }, [savedIdeas]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DECISIONS_KEY, JSON.stringify(decisionHistory));
    } catch {
      // ignore
    }
  }, [decisionHistory]);

  // Check server capabilities and Firestore connection
  useEffect(() => {
    testFirestoreConnection();
    fetch('/api/status')
      .then((r) => r.json())
      .then((d) => setServerStatus(d as ServerStatus))
      .catch(() => setServerStatus(null));
  }, []);

  // Firebase Auth listener + one-time cloud hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) return;
      try {
        await syncUserProfile(nextUser);
        const [cloudRuns, cloudIdeas, cloudDecisions, cloudChats, cloudShip] = await Promise.all([
          loadRunsFromCloud(),
          loadIdeasFromCloud(),
          loadDecisionsFromCloud(),
          loadChatMessagesFromCloud(),
          loadSubmissionConfigFromCloud(),
        ]);
        if (cloudRuns.length > 0) {
          setRuns(cloudRuns);
          setActiveRunId(cloudRuns[0].id);
        }
        if (cloudIdeas.length > 0) setSavedIdeas(cloudIdeas);
        if (cloudDecisions.length > 0) setDecisionHistory(cloudDecisions);
        if (cloudChats.length > 0) setChatMessages(cloudChats);
        if (cloudShip) setShipConfig(cloudShip);
      } catch (err) {
        console.error('Cloud sync error:', err);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleSelectCheckpoint = (checkpointId: string) => {
    setRuns((prev) =>
      prev.map((r) => (r.id === activeRun.id ? { ...r, activeCheckpointId: checkpointId } : r)),
    );
  };

  const handleAddCheckpoint = (cp: Checkpoint) => {
    setRuns((prev) => {
      const next = prev.map((r) => {
        if (r.id !== activeRun.id) return r;
        const updated: SwarmRun = {
          ...r,
          updatedAt: new Date().toISOString(),
          checkpoints: [...r.checkpoints, cp],
          activeCheckpointId: cp.id,
        };
        if (auth.currentUser) {
          saveRunToCloud(updated).catch(() => {});
        }
        return updated;
      });
      return next;
    });
  };

  const handleCreateRun = (input: {
    title: string;
    goal: string;
    repoHint: string;
    seedDirective: string;
  }) => {
    const now = new Date().toISOString();
    const cpId = `cp-${Date.now()}`;
    const patch = {
      phase: 'Discovery & Plan',
      addConstraints: ['Keep state changes explicit and reversible.'],
      addOpenQuestions: ['What is the highest-risk assumption to validate first?'],
    };
    const newRun: SwarmRun = {
      id: `run-${Date.now()}`,
      title: input.title,
      goal: input.goal,
      repoHint: input.repoHint,
      updatedAt: now,
      activeCheckpointId: cpId,
      checkpoints: [
        {
          id: cpId,
          parentId: null,
          branch: 'main',
          role: 'Planner',
          title: 'Initialize swarm objective',
          directive: input.seedDirective,
          summary: 'Created root checkpoint with project goal and initial constraints.',
          output: `### Objective\n\n${input.goal}\n\nUse the **Run Next Agent Step** panel to execute a live Planner, Architect, Critic, or Codex turn from this checkpoint.`,
          patch,
          stateSnapshot: applyStatePatch(EMPTY_CODEX_STATE, patch),
          createdAt: now,
          durationMs: 0,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
      ],
    };
    setRuns((prev) => [newRun, ...prev]);
    setActiveRunId(newRun.id);
    setView('workbench');
    if (auth.currentUser) {
      saveRunToCloud(newRun).catch(() => {});
    }
  };

  const handleDuplicateRun = (runId: string) => {
    const source = runs.find((r) => r.id === runId);
    if (!source) return;
    const copy: SwarmRun = {
      ...source,
      id: `run-${Date.now()}`,
      title: `${source.title} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    setRuns((prev) => [copy, ...prev]);
    setActiveRunId(copy.id);
    if (auth.currentUser) {
      saveRunToCloud(copy).catch(() => {});
    }
  };

  const handleDeleteRun = (runId: string) => {
    if (runs.length <= 1) return;
    const remaining = runs.filter((r) => r.id !== runId);
    setRuns(remaining);
    if (activeRunId === runId) {
      setActiveRunId(remaining[0].id);
    }
    if (auth.currentUser) {
      deleteRunFromCloud(runId).catch(() => {});
    }
  };

  const handleUpdateShipConfig = (next: SubmissionConfig) => {
    setShipConfig(next);
    if (auth.currentUser) {
      saveSubmissionConfigToCloud(next).catch(() => {});
    }
  };

  const handleSaveIdea = async (idea: Omit<CloudIdea, 'id' | 'createdAt'>) => {
    const saved = await saveIdeaToCloud(idea);
    setSavedIdeas((prev) => [saved, ...prev]);
  };

  const handleDeleteIdea = async (id: string) => {
    setSavedIdeas((prev) => prev.filter((i) => i.id !== id));
    if (auth.currentUser) {
      await deleteIdeaFromCloud(id);
    }
  };

  const handleSaveDecision = async (rec: Omit<CloudDecisionRecord, 'id' | 'createdAt'>) => {
    const saved = await saveDecisionToCloud(rec);
    setDecisionHistory((prev) => [saved, ...prev]);
  };

  const handleSendChatMessage = async (msg: {
    role: 'user' | 'assistant';
    text: string;
    runId?: string;
  }) => {
    const saved = await saveChatMessageToCloud(msg);
    setChatMessages((prev) => [...prev, saved]);
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === view)?.label ?? 'Workbench';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setView('workbench');
              setSidebarOpen(false);
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Relay
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setView(id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </button>
            );
          })}

          <div className="pt-5 pb-1 px-3">
            <p className="text-[11px] font-medium text-slate-400">Recent Runs</p>
          </div>
          {runs.slice(0, 5).map((run) => {
            const isActive = run.id === activeRun.id && view === 'workbench';
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => {
                  setActiveRunId(run.id);
                  setView('workbench');
                  setSidebarOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs truncate transition-colors ${
                  isActive
                    ? 'text-blue-800 font-medium bg-slate-100'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
                title={run.title}
              >
                {run.title}
              </button>
            );
          })}
        </nav>

        {/* Bottom Auth Section */}
        <div className="p-3 border-t border-slate-200 space-y-2">
          {authError && <p className="text-[11px] text-red-700 px-2">{authError}</p>}
          {user ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'Signed in'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean breadcrumb + Assistant + 1 primary action) */}
        <header className="h-14 sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-medium text-slate-900 whitespace-nowrap">{activeNavLabel}</span>
              {view === 'workbench' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span className="text-slate-500 truncate">{activeRun.title}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Assistant
            </button>
            <button
              type="button"
              onClick={() => setNewRunOpen(true)}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              New Run
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {view === 'workbench' && (
            <WorkbenchView
              run={activeRun}
              onSelectCheckpoint={handleSelectCheckpoint}
              onAddCheckpoint={handleAddCheckpoint}
              onOpenNewRun={() => setNewRunOpen(true)}
            />
          )}
          {view === 'benchmark' && (
            <BenchmarkView runs={runs} activeRun={activeRun} serverStatus={serverStatus} />
          )}
          {view === 'decisions' && (
            <DecisionsView history={decisionHistory} onSaveRecord={handleSaveDecision} />
          )}
          {view === 'ideas' && (
            <IdeasView
              savedIdeas={savedIdeas}
              onSaveIdea={handleSaveIdea}
              onDeleteIdea={handleDeleteIdea}
              onStartRunFromIdea={(idea) =>
                handleCreateRun({
                  title: idea.title,
                  goal: idea.goal,
                  repoHint: '',
                  seedDirective: 'Outline architecture modules, constraints, and first milestone.',
                })
              }
            />
          )}
          {view === 'video' && (
            <VideoStudioView activeRun={activeRun} submissionConfig={shipConfig} />
          )}
          {view === 'shipkit' && (
            <ShipKitView
              config={shipConfig}
              onChangeConfig={handleUpdateShipConfig}
              activeRun={activeRun}
            />
          )}
          {view === 'runs' && (
            <RunsLibraryView
              runs={runs}
              activeRunId={activeRun.id}
              onOpenRun={(id) => {
                setActiveRunId(id);
                setView('workbench');
              }}
              onDuplicateRun={handleDuplicateRun}
              onDeleteRun={handleDeleteRun}
              onImportRun={(run) => {
                setRuns((prev) => [run, ...prev]);
                setActiveRunId(run.id);
                if (auth.currentUser) {
                  saveRunToCloud(run).catch(() => {});
                }
              }}
            />
          )}
        </main>
      </div>

      <NewRunModal
        open={newRunOpen}
        onClose={() => setNewRunOpen(false)}
        onCreate={handleCreateRun}
      />

      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        activeRun={activeRun}
        messages={chatMessages}
        onSendMessage={handleSendChatMessage}
      />
    </div>
  );
}

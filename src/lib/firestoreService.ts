import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { Checkpoint, SubmissionConfig, SwarmRun } from '../types';

export interface CloudIdea {
  id: string;
  title: string;
  pitch: string;
  irysAngle: string;
  swarmTopology: string;
  difficulty: 'Weekend' | 'Focused' | 'Ambitious';
  createdAt: string;
}

export interface CloudDecisionRecord {
  id: string;
  preset: string;
  inputPreview: string;
  verdict: string;
  confidence: number;
  results: Record<string, unknown>;
  createdAt: string;
}

export interface CloudChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  runId?: string;
  createdAt: string;
}

const sanitizeId = (raw: string) =>
  raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || `id-${Date.now()}`;

const clip = (val: string | undefined | null, max: number) => (val ?? '').slice(0, max);

function toIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof ts === 'string' ? ts : new Date().toISOString();
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clip(user.displayName || user.email?.split('@')[0] || 'Builder', 120),
        email: clip(user.email || '', 254),
        photoURL: clip(user.photoURL || '', 512),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clip(user.displayName || user.email?.split('@')[0] || 'Builder', 120),
        email: clip(user.email || '', 254),
        photoURL: clip(user.photoURL || '', 512),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRunToCloud(run: SwarmRun): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const runId = sanitizeId(run.id);
  const path = `runs/${runId}`;
  try {
    const runRef = doc(db, 'runs', runId);
    const existing = await getDoc(runRef);
    const batch = writeBatch(db);
    if (!existing.exists()) {
      batch.set(runRef, {
        ownerId: uid,
        title: clip(run.title, 160),
        goal: clip(run.goal, 2000),
        repoHint: clip(run.repoHint, 160),
        activeCheckpointId: sanitizeId(run.activeCheckpointId),
        checkpointCount: Math.min(200, Math.max(1, run.checkpoints.length)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(runRef, {
        title: clip(run.title, 160),
        goal: clip(run.goal, 2000),
        repoHint: clip(run.repoHint, 160),
        activeCheckpointId: sanitizeId(run.activeCheckpointId),
        checkpointCount: Math.min(200, Math.max(1, run.checkpoints.length)),
        updatedAt: serverTimestamp(),
      });
    }

    for (const cp of run.checkpoints.slice(0, 50)) {
      const cpId = sanitizeId(cp.id);
      const cpRef = doc(db, 'runs', runId, 'checkpoints', cpId);
      const cpSnap = await getDoc(cpRef);
      if (!cpSnap.exists()) {
        batch.set(cpRef, {
          ownerId: uid,
          runId,
          parentId: cp.parentId ? sanitizeId(cp.parentId) : null,
          branch: sanitizeId(cp.branch).slice(0, 64),
          role: cp.role,
          title: clip(cp.title, 200),
          directive: clip(cp.directive, 2000),
          summary: clip(cp.summary, 1000),
          output: clip(cp.output, 20000),
          stateSnapshot: cp.stateSnapshot,
          patch: cp.patch,
          durationMs: Math.max(0, Math.min(600000, Math.round(cp.durationMs))),
          contextStrategy: cp.contextStrategy,
          source: cp.source,
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadRunsFromCloud(): Promise<SwarmRun[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'runs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const snap = await getDocs(q);
    const runs: SwarmRun[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const cpQuery = query(
        collection(db, 'runs', d.id, 'checkpoints'),
        where('ownerId', '==', uid),
        limit(100),
      );
      const cpSnap = await getDocs(cpQuery);
      const checkpoints: Checkpoint[] = cpSnap.docs
        .map((c) => {
          const cd = c.data();
          return {
            id: c.id,
            parentId: typeof cd.parentId === 'string' ? cd.parentId : null,
            branch: String(cd.branch || 'main'),
            role: cd.role,
            title: String(cd.title || 'Step'),
            directive: String(cd.directive || ''),
            summary: String(cd.summary || ''),
            output: String(cd.output || ''),
            patch: cd.patch || {},
            stateSnapshot: cd.stateSnapshot,
            createdAt: toIso(cd.createdAt),
            durationMs: Number(cd.durationMs || 0),
            contextStrategy: cd.contextStrategy === 'replay' ? 'replay' : 'snapshot',
            source: cd.source === 'live' ? 'live' : 'seed',
          } as Checkpoint;
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      if (checkpoints.length > 0) {
        runs.push({
          id: d.id,
          title: String(data.title || 'Untitled Run'),
          goal: String(data.goal || ''),
          repoHint: String(data.repoHint || ''),
          updatedAt: toIso(data.updatedAt),
          checkpoints,
          activeCheckpointId: checkpoints.some((c) => c.id === data.activeCheckpointId)
            ? String(data.activeCheckpointId)
            : checkpoints[checkpoints.length - 1].id,
        });
      }
    }
    return runs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteRunFromCloud(runId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeId(runId);
  const path = `runs/${safeId}`;
  try {
    const cpSnap = await getDocs(
      query(collection(db, 'runs', safeId, 'checkpoints'), where('ownerId', '==', uid), limit(200)),
    );
    const batch = writeBatch(db);
    for (const c of cpSnap.docs) {
      batch.delete(c.ref);
    }
    batch.delete(doc(db, 'runs', safeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveIdeaToCloud(idea: Omit<CloudIdea, 'id' | 'createdAt'>): Promise<CloudIdea> {
  const uid = auth.currentUser?.uid;
  const id = sanitizeId(`idea-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const createdAt = new Date().toISOString();
  if (!uid) return { id, ...idea, createdAt };
  const path = `ideas/${id}`;
  try {
    await setDoc(doc(db, 'ideas', id), {
      ownerId: uid,
      title: clip(idea.title, 160),
      pitch: clip(idea.pitch, 2000),
      irysAngle: clip(idea.irysAngle, 1000),
      swarmTopology: clip(idea.swarmTopology, 1000),
      difficulty: idea.difficulty,
      createdAt: serverTimestamp(),
    });
    return { id, ...idea, createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadIdeasFromCloud(): Promise<CloudIdea[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'ideas';
  try {
    const snap = await getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(30)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          pitch: String(data.pitch || ''),
          irysAngle: String(data.irysAngle || ''),
          swarmTopology: String(data.swarmTopology || ''),
          difficulty: data.difficulty === 'Ambitious' ? 'Ambitious' : data.difficulty === 'Weekend' ? 'Weekend' : 'Focused',
          createdAt: toIso(data.createdAt),
        } as CloudIdea;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteIdeaFromCloud(id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'ideas', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ideas/${safeId}`);
  }
}

export async function saveDecisionToCloud(
  rec: Omit<CloudDecisionRecord, 'id' | 'createdAt'>,
): Promise<CloudDecisionRecord> {
  const uid = auth.currentUser?.uid;
  const id = sanitizeId(`dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const createdAt = new Date().toISOString();
  if (!uid) return { id, ...rec, createdAt };
  const path = `decisions/${id}`;
  try {
    await setDoc(doc(db, 'decisions', id), {
      ownerId: uid,
      preset: clip(rec.preset, 64),
      inputPreview: clip(rec.inputPreview, 2000),
      verdict: clip(rec.verdict, 120),
      confidence: Math.max(0, Math.min(1, Number(rec.confidence || 0))),
      results: rec.results,
      createdAt: serverTimestamp(),
    });
    return { id, ...rec, createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadDecisionsFromCloud(): Promise<CloudDecisionRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'decisions';
  try {
    const snap = await getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(30)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          preset: String(data.preset || ''),
          inputPreview: String(data.inputPreview || ''),
          verdict: String(data.verdict || ''),
          confidence: Number(data.confidence || 0),
          results: (data.results as Record<string, unknown>) || {},
          createdAt: toIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessageToCloud(
  msg: Omit<CloudChatMessage, 'id' | 'createdAt'>,
): Promise<CloudChatMessage> {
  const uid = auth.currentUser?.uid;
  const id = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const createdAt = new Date().toISOString();
  if (!uid) return { id, ...msg, createdAt };
  const path = `chats/${id}`;
  try {
    await setDoc(doc(db, 'chats', id), {
      ownerId: uid,
      role: msg.role,
      text: clip(msg.text, 12000),
      runId: clip(msg.runId || '', 128),
      createdAt: serverTimestamp(),
    });
    return { id, ...msg, createdAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadChatMessagesFromCloud(): Promise<CloudChatMessage[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'chats';
  try {
    const snap = await getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(60)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          role: data.role === 'assistant' ? 'assistant' : 'user',
          text: String(data.text || ''),
          runId: data.runId ? String(data.runId) : undefined,
          createdAt: toIso(data.createdAt),
        } as CloudChatMessage;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSubmissionConfigToCloud(config: SubmissionConfig): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `submissionConfigs/${uid}`;
  try {
    const ref = doc(db, 'submissionConfigs', uid);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      projectName: clip(config.projectName, 120),
      authorName: clip(config.authorName, 120),
      repoUrl: clip(config.repoUrl, 512),
      walkthroughUrl: clip(config.walkthroughUrl, 512),
      liveUrl: clip(config.liveUrl, 512),
      tagline: clip(config.tagline, 500),
      irysNote: clip(config.irysNote, 2000),
      checklist: config.checklist,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSubmissionConfigFromCloud(): Promise<SubmissionConfig | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `submissionConfigs/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'submissionConfigs', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      projectName: String(d.projectName || ''),
      authorName: String(d.authorName || ''),
      repoUrl: String(d.repoUrl || ''),
      walkthroughUrl: String(d.walkthroughUrl || ''),
      liveUrl: String(d.liveUrl || ''),
      tagline: String(d.tagline || ''),
      irysNote: String(d.irysNote || ''),
      checklist: (d.checklist as Record<string, boolean>) || {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

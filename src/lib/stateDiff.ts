import type { CodexState, DiffEntry } from '../types';

function diffStringList(
  section: string,
  before: string[],
  after: string[],
): DiffEntry[] {
  const entries: DiffEntry[] = [];
  const beforeMap = new Map(before.map((s) => [s.trim().toLowerCase(), s]));
  const afterMap = new Map(after.map((s) => [s.trim().toLowerCase(), s]));

  for (const [norm, val] of beforeMap.entries()) {
    if (!afterMap.has(norm)) {
      entries.push({ section, key: val, kind: 'removed', before: val });
    }
  }
  for (const [norm, val] of afterMap.entries()) {
    if (!beforeMap.has(norm)) {
      entries.push({ section, key: val, kind: 'added', after: val });
    }
  }
  return entries;
}

export function diffCodexStates(before: CodexState, after: CodexState): DiffEntry[] {
  const entries: DiffEntry[] = [];

  if (before.phase !== after.phase) {
    entries.push({
      section: 'Phase',
      key: 'phase',
      kind: 'modified',
      before: before.phase,
      after: after.phase,
    });
  }

  entries.push(...diffStringList('Decisions', before.decisions, after.decisions));
  entries.push(...diffStringList('Constraints', before.constraints, after.constraints));

  const beforeMods = new Map(before.modules.map((m) => [m.name.trim().toLowerCase(), m]));
  const afterMods = new Map(after.modules.map((m) => [m.name.trim().toLowerCase(), m]));

  for (const [key, mod] of beforeMods.entries()) {
    if (!afterMods.has(key)) {
      entries.push({
        section: 'Modules',
        key: mod.name,
        kind: 'removed',
        before: `${mod.status} — ${mod.responsibility}`,
      });
    }
  }
  for (const [key, mod] of afterMods.entries()) {
    const prev = beforeMods.get(key);
    const formatted = `${mod.status} — ${mod.responsibility}`;
    if (!prev) {
      entries.push({
        section: 'Modules',
        key: mod.name,
        kind: 'added',
        after: formatted,
      });
    } else if (prev.status !== mod.status || prev.responsibility !== mod.responsibility) {
      entries.push({
        section: 'Modules',
        key: mod.name,
        kind: 'modified',
        before: `${prev.status} — ${prev.responsibility}`,
        after: formatted,
      });
    }
  }

  entries.push(...diffStringList('Risks', before.risks, after.risks));
  entries.push(...diffStringList('Open Questions', before.openQuestions, after.openQuestions));

  const beforeArts = new Map(before.artifacts.map((a) => [a.path.trim().toLowerCase(), a]));
  const afterArts = new Map(after.artifacts.map((a) => [a.path.trim().toLowerCase(), a]));

  for (const [key, art] of beforeArts.entries()) {
    if (!afterArts.has(key)) {
      entries.push({
        section: 'Artifacts',
        key: art.path,
        kind: 'removed',
        before: art.summary,
      });
    }
  }
  for (const [key, art] of afterArts.entries()) {
    const prev = beforeArts.get(key);
    if (!prev) {
      entries.push({
        section: 'Artifacts',
        key: art.path,
        kind: 'added',
        after: art.summary,
      });
    } else if (prev.summary !== art.summary || prev.snippet !== art.snippet) {
      entries.push({
        section: 'Artifacts',
        key: art.path,
        kind: 'modified',
        before: prev.summary,
        after: art.summary,
      });
    }
  }

  return entries;
}

export function summarizeDiffCounts(entries: DiffEntry[]): {
  added: number;
  modified: number;
  removed: number;
  total: number;
} {
  let added = 0;
  let modified = 0;
  let removed = 0;
  for (const entry of entries) {
    if (entry.kind === 'added') added += 1;
    else if (entry.kind === 'modified') modified += 1;
    else removed += 1;
  }
  return { added, modified, removed, total: entries.length };
}

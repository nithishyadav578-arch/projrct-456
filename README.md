# Relay

**Open-source Stateful Swarm & Codex Workbench**

Relay treats every multi-agent turn as a versioned state checkpoint. Instead of losing decisions inside long linear chat transcripts, you can inspect cumulative Codex state, diff changes between any two steps, fork a reasoning branch from an earlier checkpoint, and benchmark context compaction against full transcript replay.

## Features

- **Stateful Swarm Execution**: Run real multi-role agent steps (`Planner`, `Architect`, `Critic`, `Codex`, `Synthesizer`) backed by the Gemini Interactions API on an Express server (`server.ts`).
- **Checkpoint Branching & Time-Travel**: Fork from any prior checkpoint with a custom directive to explore alternative architectures without overwriting history.
- **Structural State Diffing**: Inspect exact added, modified, and removed keys across `decisions`, `constraints`, `modules`, `risks`, and `artifacts`.
- **Context Compaction Benchmark**: Compare token footprint and recall accuracy between **Full Linear Transcript** replay and **Compacted State Snapshot** injection (with an optional server-side IRYS Long-Context API hook).
- **Ship Kit**: Export customized `README.md`, `LICENSE`, timed 3-minute walkthrough script, and structured session JSON for open-source publishing.

## Architecture

- **Frontend**: React 19, Vite, Tailwind CSS v4, TypeScript
- **Backend**: Express (`server.ts`) mounting Vite middleware in development and serving `/dist` in production
- **Core Pure Logic**:
  - `src/lib/stateEngine.ts` — immutable checkpoint DAG traversal, state patch application, token estimation, and import validation
  - `src/lib/stateDiff.ts` — deterministic deep state comparison across checkpoints
  - `src/lib/exportKit.ts` — README, MIT License, and timed 3-minute walkthrough generators

## Quickstart

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (and optionally IRYS_API_URL / IRYS_API_KEY)
npm run dev
```

## Testing

```bash
npx tsx --test src/lib/stateEngine.test.ts src/lib/stateDiff.test.ts src/lib/exportKit.test.ts
```

## License

MIT — see [LICENSE](./LICENSE).

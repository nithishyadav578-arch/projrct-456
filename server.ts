import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getCliArg(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === flag && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1);
  }
  return undefined;
}

const PORT = Number(getCliArg('--port') || process.env.PORT || 3000);
const HOST = getCliArg('--host') || '0.0.0.0';
const TEXT_MODEL = 'gemini-helium';
const DECISIONS_MODEL = 'gemini-decision-2';
const VIDEO_MODEL = 'gemini-omni-1.2-flash';

function getTextClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getBetaClient(timeoutMs = 300_000) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { timeout: timeoutMs, headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key rejected or insufficient permissions. Verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached for this model. Wait a moment or check billing tier in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw.slice(0, 400) || 'Unexpected server error.' };
}

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const app = express();
app.use(express.json({ limit: '12mb' }));

// Health & capabilities (never expose secret values)
app.get('/api/status', (_req, res) => {
  const irysUrl = process.env.IRYS_API_URL || '';
  const irysKey = process.env.IRYS_API_KEY || '';
  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    irysConfigured: Boolean(irysUrl && irysKey && isSafeExternalHttpsUrl(irysUrl)),
    model: TEXT_MODEL,
    decisionsModel: DECISIONS_MODEL,
    videoModel: VIDEO_MODEL,
  });
});

// 1. Execute one Stateful Swarm agent turn
app.post('/api/swarm/step', async (req, res) => {
  const started = Date.now();
  try {
    const {
      role,
      directive,
      contextStrategy,
      contextPayload,
      runTitle,
      runGoal,
    } = req.body ?? {};

    const allowedRoles = ['Planner', 'Architect', 'Critic', 'Codex', 'Synthesizer'];
    if (!allowedRoles.includes(role)) {
      res.status(400).json({ error: 'Invalid agent role.' });
      return;
    }
    if (typeof directive !== 'string' || !directive.trim()) {
      res.status(400).json({ error: 'Directive is required.' });
      return;
    }
    if (typeof contextPayload !== 'string' || !contextPayload.trim()) {
      res.status(400).json({ error: 'Context payload is required.' });
      return;
    }

    const ai = getTextClient();
    const systemInstruction = `You are the ${role} agent inside Relay, a Stateful Swarm & Codex engineering workbench.
Your job is to advance the technical design from the provided ${contextStrategy === 'replay' ? 'full transcript history' : 'compacted Codex state snapshot'} and return a single concise step output plus a structured state patch.
Stay concrete, technical, and concise. Avoid filler, fake metrics, or decorative buzzwords. Output valid JSON matching the requested schema.`;

    const prompt = `Project: ${String(runTitle || 'Untitled').slice(0, 160)}
Goal: ${String(runGoal || '').slice(0, 1500)}

Current Context (${contextStrategy === 'replay' ? 'Full Linear Replay' : 'Compacted State Snapshot'}):
${contextPayload.slice(0, 24000)}

User Directive for ${role}:
${directive.trim().slice(0, 2000)}`;

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short action title, 4 to 8 words' },
            summary: { type: 'string', description: 'One concise sentence summarizing the state change' },
            output: { type: 'string', description: 'Detailed technical markdown output for this step' },
            patch: {
              type: 'object',
              properties: {
                phase: { type: 'string' },
                addDecisions: { type: 'array', items: { type: 'string' } },
                removeDecisions: { type: 'array', items: { type: 'string' } },
                addConstraints: { type: 'array', items: { type: 'string' } },
                removeConstraints: { type: 'array', items: { type: 'string' } },
                upsertModules: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      responsibility: { type: 'string' },
                      status: { type: 'string', enum: ['proposed', 'active', 'revised', 'deprecated'] },
                    },
                    required: ['name', 'responsibility', 'status'],
                  },
                },
                removeModules: { type: 'array', items: { type: 'string' } },
                addRisks: { type: 'array', items: { type: 'string' } },
                removeRisks: { type: 'array', items: { type: 'string' } },
                addOpenQuestions: { type: 'array', items: { type: 'string' } },
                removeOpenQuestions: { type: 'array', items: { type: 'string' } },
                upsertArtifacts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      path: { type: 'string' },
                      summary: { type: 'string' },
                      snippet: { type: 'string' },
                    },
                    required: ['path', 'summary', 'snippet'],
                  },
                },
              },
            },
          },
          required: ['title', 'summary', 'output', 'patch'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}');
    res.json({
      title: String(parsed.title || `${role} update`).slice(0, 180),
      summary: String(parsed.summary || '').slice(0, 900),
      output: String(parsed.output || '').slice(0, 18000),
      patch: parsed.patch && typeof parsed.patch === 'object' ? parsed.patch : {},
      durationMs: Date.now() - started,
    });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 2. Context Compaction Recall Benchmark (Replay vs. Snapshot)
app.post('/api/benchmark/recall', async (req, res) => {
  try {
    const { question, expectedFact, replayPayload, snapshotPayload } = req.body ?? {};
    if (
      typeof question !== 'string' ||
      !question.trim() ||
      typeof expectedFact !== 'string' ||
      !expectedFact.trim()
    ) {
      res.status(400).json({ error: 'Question and expectedFact are required.' });
      return;
    }

    const ai = getTextClient();
    const runProbe = async (payload: string) => {
      const start = Date.now();
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          'Answer the factual recall question in 1-2 short sentences using ONLY the provided context. Be exact.',
        input: `Context:\n${String(payload || '').slice(0, 24000)}\n\nQuestion: ${question.trim()}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const answer = (interaction.output_text || '').trim();
      const tokens = Math.max(1, Math.ceil(String(payload || '').length / 3.7));
      const needle = expectedFact.trim().toLowerCase();
      const matched = needle
        .split(/[\s,]+/)
        .filter((w) => w.length >= 3)
        .some((tok) => answer.toLowerCase().includes(tok));
      return {
        answer,
        tokens,
        durationMs: Date.now() - start,
        matched,
      };
    };

    const [replay, snapshot] = await Promise.all([
      runProbe(String(replayPayload || '')),
      runProbe(String(snapshotPayload || '')),
    ]);

    res.json({
      question: question.trim(),
      expectedFact: expectedFact.trim(),
      replay,
      snapshot,
      mode: 'gemini',
    });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3. Project Idea Generator (Irys + Stateful Swarms)
app.post('/api/ideas/generate', async (req, res) => {
  try {
    const { domain, focus, difficulty } = req.body ?? {};
    const ai = getTextClient();
    const prompt = `Generate 3 distinct, genuinely buildable open-source software project ideas optimized for the Irys platform and Stateful Swarms / Stateful Codex workflows.
Target domain: ${String(domain || 'Developer Tools').slice(0, 120)}
Technical focus: ${String(focus || 'Long-context agent memory and verifiable state checkpoints').slice(0, 400)}
Scope preference: ${String(difficulty || 'Focused').slice(0, 40)}

Each idea should be concrete, open-source friendly, easy to demonstrate in a 3-minute walkthrough, and clearly explain how Irys long-context or stateful checkpointing unlocks value.`;

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'You are a pragmatic open-source product architect. Output crisp, non-hype project concepts as JSON matching the schema.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            ideas: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  pitch: { type: 'string' },
                  irysAngle: { type: 'string' },
                  swarmTopology: { type: 'string' },
                  difficulty: { type: 'string', enum: ['Weekend', 'Focused', 'Ambitious'] },
                },
                required: ['title', 'pitch', 'irysAngle', 'swarmTopology', 'difficulty'],
              },
            },
          },
          required: ['ideas'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{"ideas":[]}');
    res.json({ ideas: Array.isArray(parsed.ideas) ? parsed.ideas.slice(0, 4) : [] });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 4. Context-Aware Gemini Chatbot
app.post('/api/chat', async (req, res) => {
  try {
    const { messages, runContext } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const ai = getTextClient();
    const recent = messages.slice(-16).map((m: { role?: string; text?: string }) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: String(m.text || '').slice(0, 4000),
    }));

    const transcript = recent
      .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.text}`)
      .join('\n\n');

    const contextBlock =
      runContext && typeof runContext === 'object'
        ? `Active Swarm Run Context:\nTitle: ${String((runContext as { title?: string }).title || '')}\nGoal: ${String((runContext as { goal?: string }).goal || '')}\nActive State Snapshot:\n${JSON.stringify((runContext as { state?: unknown }).state || {}).slice(0, 8000)}`
        : 'No active swarm run selected.';

    const interaction = await ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction:
        'You are the Relay engineering assistant. Remember the conversation, ground technical advice in the active swarm run state when relevant, and help users troubleshoot architecture, bookings/workflows, README docs, or Irys hackathon submission steps. Answer concisely and clearly.',
      input: `${contextBlock}\n\nConversation so far:\n${transcript}\n\nRespond to the latest User message as Assistant.`,
      store: false,
    });

    res.json({ reply: (interaction.output_text || '').trim() });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 5. Gemini Decisions API: Sort, Score & Decide (zero output tokens)
app.post('/api/decisions/evaluate', async (req, res) => {
  try {
    const { preset, textInput, imageBase64, imageMimeType } = req.body ?? {};
    const cleanText = typeof textInput === 'string' ? textInput.trim() : '';
    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;
    if (!cleanText && !hasImage) {
      res.status(400).json({ error: 'Provide text content or attach an image to evaluate.' });
      return;
    }

    const decisionsAi = getBetaClient(60_000);
    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string; resolution: 'low' | 'medium' }
    > = [];

    if (cleanText) {
      inputBlocks.push({ type: 'text', text: cleanText.slice(0, 16000) });
    }
    if (hasImage) {
      const allowedMime = ['image/png', 'image/jpeg', 'image/webp'];
      const mime = allowedMime.includes(String(imageMimeType)) ? String(imageMimeType) : 'image/jpeg';
      inputBlocks.push({
        type: 'image',
        data: imageBase64,
        mime_type: mime,
        resolution: 'medium',
      });
    }

    let questions: Record<string, unknown>;
    if (preset === 'hackathon-rubric') {
      questions = {
        meets_deliverables: {
          type: 'noul',
          instructions:
            'Does this submission mention or include a clear open-source repository, README/license, and a working demo or walkthrough?',
          criteria: {
            true_description: 'Clearly describes a working project plus open-source repo/docs/demo readiness.',
            false_description: 'Vague idea only or missing core hackathon deliverables.',
          },
        },
        strongest_pillar: {
          type: 'choice',
          instructions: 'Which judging pillar is strongest in this submission?',
          criteria: {
            product_sense: 'Clear user problem, sharp positioning, and thoughtful workflow.',
            engineering_quality: 'Strong architecture, reliability, tests, or state management depth.',
            go_to_market: 'Clear adoption path, compelling demo story, and open-source packaging.',
            other: 'Balanced or unclear pillar.',
          },
        },
        readiness_score: {
          type: 'score',
          instructions: 'Rate overall hackathon submission readiness from draft to judge-ready.',
          criteria: [
            'Early concept with no working demo described',
            'Prototype exists but documentation and story are thin',
            'Working project with clear features and partial polish',
            'Strong judge-ready open-source submission with clear demo and GTM',
          ],
        },
      };
    } else if (preset === 'issue-routing') {
      questions = {
        is_defect: {
          type: 'noul',
          instructions: 'Is the user reporting a technical defect, crash, or broken behavior?',
          criteria: {
            true_description: 'Describes a bug, error, broken feature, or crash.',
            false_description: 'Billing inquiry, feature suggestion, or general question.',
          },
        },
        department: {
          type: 'choice',
          instructions: 'Which team should handle this item?',
          criteria: {
            engineering: 'Bugs, crashes, API failures, or performance issues.',
            billing: 'Invoices, refunds, plans, or payment issues.',
            docs_onboarding: 'Setup confusion, missing README info, or usage questions.',
            other: 'Anything outside these teams.',
          },
        },
        urgency_score: {
          type: 'score',
          instructions: 'How urgent is this request?',
          criteria: [
            'Low: cosmetic or general curiosity',
            'Normal: workaround available',
            'High: primary workflow impaired',
            'Critical: production outage or data loss risk',
          ],
        },
      };
    } else {
      // Default: pr-triage
      questions = {
        ready_for_review: {
          type: 'noul',
          instructions: 'Does this engineering proposal or PR look clear, scoped, and ready for reviewer sign-off?',
          criteria: {
            true_description: 'Concrete scope, identifiable changes, and clear rationale.',
            false_description: 'Ambiguous, missing critical details, or unsafe.',
          },
        },
        category: {
          type: 'choice',
          instructions: 'Classify the primary type of change described.',
          criteria: {
            feature: 'New user-facing capability or workflow.',
            bugfix: 'Fixes incorrect behavior or regression.',
            architecture: 'Schema migration, refactor, state engine, or infrastructure.',
            docs: 'README, license, guides, or comments only.',
            other: 'Other change type.',
          },
        },
        risk_score: {
          type: 'score',
          instructions: 'Rate the operational or regression risk of shipping this change.',
          criteria: [
            'Minimal: docs or isolated cosmetic change',
            'Low: bounded UI or helper change with easy rollback',
            'Moderate: touches shared state, APIs, or core workflows',
            'High: database migration, auth, security, or irreversible change',
          ],
        },
      };
    }

    const result = await decisionsAi.decisions.create({
      model: DECISIONS_MODEL,
      input: inputBlocks as Parameters<typeof decisionsAi.decisions.create>[0]['input'],
      questions: questions as Parameters<typeof decisionsAi.decisions.create>[0]['questions'],
    });

    if (!result.answers) {
      res.status(400).json({
        error: 'Input could not be evaluated by the Decisions API. Adjust your content and try again.',
      });
      return;
    }

    res.json({
      preset: preset || 'pr-triage',
      model: DECISIONS_MODEL,
      answers: result.answers,
    });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 6. Video Generation from Text (Gemini Omni Flash — requires paid API key)
app.post('/api/video/generate', async (req, res) => {
  try {
    const { prompt, aspectRatio, duration, resolution } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Enter a script, blog excerpt, or product description first.' });
      return;
    }

    const safeAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
    const validRes = ['360p', '720p', '1080p'].includes(resolution) ? resolution : '720p';
    const parsedSec = Math.max(3, Math.min(15, Number.parseInt(String(duration || '6'), 10) || 6));
    const safeDuration = `${parsedSec}s`;

    const mediaBetaAi = getBetaClient(300_000);
    const interaction = await mediaBetaAi.interactions.create(
      {
        model: VIDEO_MODEL,
        input: prompt.trim().slice(0, 4000),
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: safeAspect,
          duration: safeDuration,
          resolution: validRes,
        },
      },
      { timeout: 300_000 },
    );

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer;
    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, 'base64');
    } else if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== 'https:' ||
        parsedUri.hostname !== 'generativelanguage.googleapis.com'
      ) {
        res.status(502).json({ error: 'Unexpected video output origin returned.' });
        return;
      }
      const upstream = await fetch(parsedUri, {
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY || '' },
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Video download failed (HTTP ${upstream.status}).` });
        return;
      }
      videoBuffer = Buffer.from(await upstream.arrayBuffer());
    } else {
      res.status(502).json({
        error: `No video output returned (status: ${interaction.status ?? 'unknown'}).`,
      });
      return;
    }

    res.setHeader('Content-Type', videoPart?.mime_type || 'video/mp4');
    res.setHeader('Content-Length', String(videoBuffer.length));
    res.send(videoBuffer);
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Mount Vite middleware in development, static dist in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Relay server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

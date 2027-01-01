import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, X } from 'lucide-react';
import type { SwarmRun } from '../types';
import type { CloudChatMessage } from '../lib/firestoreService';
import { MarkdownText } from './MarkdownText';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  activeRun: SwarmRun;
  messages: CloudChatMessage[];
  onSendMessage: (msg: { role: 'user' | 'assistant'; text: string; runId?: string }) => Promise<void>;
}

export function ChatDrawer({ open, onClose, activeRun, messages, onSendMessage }: ChatDrawerProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  if (!open) return null;

  const activeCheckpoint =
    activeRun.checkpoints.find((c) => c.id === activeRun.activeCheckpointId) ??
    activeRun.checkpoints[activeRun.checkpoints.length - 1];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    setInput('');
    setError('');
    setSending(true);
    try {
      await onSendMessage({ role: 'user', text: trimmed, runId: activeRun.id });
      const historyPayload = [...messages, { role: 'user' as const, text: trimmed }];
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: historyPayload.map((m) => ({ role: m.role, text: m.text })),
          runContext: {
            title: activeRun.title,
            goal: activeRun.goal,
            state: activeCheckpoint?.stateSnapshot ?? {},
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await onSendMessage({
        role: 'assistant',
        text: String(data.reply || 'No response received.'),
        runId: activeRun.id,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/25"
      role="dialog"
      aria-modal="true"
      aria-label="Relay Gemini Assistant"
    >
      <div className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Swarm Assistant</h2>
            <p className="text-xs text-slate-500 truncate max-w-[260px]">
              Context: {activeRun.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="text-xs text-slate-500 leading-relaxed space-y-2 py-4">
              <p>
                Ask follow-up questions about your active swarm state, troubleshoot tradeoffs, or
                rehearse your 3-minute walkthrough pitch.
              </p>
              <div className="space-y-1.5 pt-2">
                {[
                  'Summarize the top 2 unresolved risks in this run.',
                  'Suggest a branch directive to test a simpler architecture.',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="block w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] px-3.5 py-2.5 rounded-xl text-sm ${
                  msg.role === 'user'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                ) : (
                  <MarkdownText content={msg.text} />
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Thinking with current state context...
            </div>
          )}
          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="p-4 border-t border-slate-200 flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask about checkpoints, risks, or docs..."
            aria-label="Message Relay Assistant"
            className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="p-2.5 text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

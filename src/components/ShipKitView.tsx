import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { SubmissionConfig, SwarmRun } from '../types';
import {
  computeChecklistProgress,
  generateArchitectureSpec,
  generateLicense,
  generateReadme,
  generateWalkthroughScript,
  SUBMISSION_CHECKLIST,
} from '../lib/exportKit';

interface ShipKitViewProps {
  config: SubmissionConfig;
  onChangeConfig: (next: SubmissionConfig) => void;
  activeRun: SwarmRun;
}

type DocTab = 'readme' | 'license' | 'walkthrough' | 'spec';

export function ShipKitView({ config, onChangeConfig, activeRun }: ShipKitViewProps) {
  const [docTab, setDocTab] = useState<DocTab>('readme');
  const [copied, setCopied] = useState(false);

  const progress = useMemo(() => computeChecklistProgress(config.checklist), [config.checklist]);

  const docContent = useMemo(() => {
    if (docTab === 'license') return generateLicense(config.authorName, 2026);
    if (docTab === 'walkthrough') return generateWalkthroughScript(config, activeRun);
    if (docTab === 'spec') return generateArchitectureSpec(activeRun);
    return generateReadme(config, activeRun);
  }, [docTab, config, activeRun]);

  const fileName =
    docTab === 'license'
      ? 'LICENSE'
      : docTab === 'walkthrough'
        ? 'WALKTHROUGH.md'
        : docTab === 'spec'
          ? 'ARCHITECTURE.md'
          : 'README.md';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(docContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([docContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleCheck = (id: string) => {
    onChangeConfig({
      ...config,
      checklist: { ...config.checklist, [id]: !config.checklist[id] },
    });
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              README &amp; Submission Checklist
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Generate a ready-to-publish GitHub README, MIT license, and timed 3-minute walkthrough
              script while tracking every hackathon deliverable.
            </p>
          </div>
          <div className="text-right tabular-nums">
            <p className="text-xs text-slate-500">Required deliverables</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono">
              {progress.requiredDone}/{progress.requiredTotal}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Metadata & Launch Checklist */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Project Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                id="ship-name"
                label="Project name"
                value={config.projectName}
                onChange={(v) => onChangeConfig({ ...config, projectName: v })}
              />
              <Field
                id="ship-author"
                label="Author / License owner"
                value={config.authorName}
                onChange={(v) => onChangeConfig({ ...config, authorName: v })}
              />
            </div>
            <Field
              id="ship-tagline"
              label="One-line summary"
              value={config.tagline}
              onChange={(v) => onChangeConfig({ ...config, tagline: v })}
            />
            <Field
              id="ship-repo"
              label="Public GitHub repo URL"
              value={config.repoUrl}
              placeholder="https://github.com/username/project"
              onChange={(v) => onChangeConfig({ ...config, repoUrl: v })}
            />
            <Field
              id="ship-live"
              label="Live deployment URL"
              value={config.liveUrl}
              placeholder="https://..."
              onChange={(v) => onChangeConfig({ ...config, liveUrl: v })}
            />
            <Field
              id="ship-video"
              label="Walkthrough video URL (<= 3 min)"
              value={config.walkthroughUrl}
              placeholder="https://youtu.be/... or LinkedIn post"
              onChange={(v) => onChangeConfig({ ...config, walkthroughUrl: v })}
            />
            <div>
              <label htmlFor="ship-irys" className="block text-xs font-medium text-slate-600 mb-1">
                Optional Irys integration note
              </label>
              <textarea
                id="ship-irys"
                rows={3}
                value={config.irysNote}
                onChange={(e) => onChangeConfig({ ...config, irysNote: e.target.value })}
                placeholder="How you used or benchmarked the Irys Long-Context API..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              />
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Launch Checklist</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {progress.totalDone}/{progress.total} complete
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {SUBMISSION_CHECKLIST.map((item) => {
                const checked = Boolean(config.checklist[item.id]);
                return (
                  <label
                    key={item.id}
                    className="flex items-start gap-3 px-5 py-3.5 cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCheck(item.id)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-medium ${
                            checked ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {item.label}
                        </span>
                        {!item.required && (
                          <span className="text-[11px] text-slate-400">Optional</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{item.detail}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Live Export Preview */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0" role="tablist">
              {(
                [
                  ['readme', 'README.md'],
                  ['license', 'LICENSE'],
                  ['walkthrough', '3-Min Script'],
                  ['spec', 'Arch Spec'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={docTab === id}
                  onClick={() => setDocTab(id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    docTab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                title={`Download ${fileName}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>

          <pre className="p-5 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50/60 overflow-auto max-h-[680px] whitespace-pre-wrap">
            {docContent}
          </pre>
        </section>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onChange: (val: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-600 mb-1">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
      />
    </div>
  );
}

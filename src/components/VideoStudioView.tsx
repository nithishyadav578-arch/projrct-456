import { useEffect, useState } from 'react';
import { Download, Loader2, Video } from 'lucide-react';
import type { SubmissionConfig, SwarmRun } from '../types';
import { generateWalkthroughScript } from '../lib/exportKit';

interface VideoStudioViewProps {
  activeRun: SwarmRun;
  submissionConfig: SubmissionConfig;
}

export function VideoStudioView({ activeRun, submissionConfig }: VideoStudioViewProps) {
  const [prompt, setPrompt] = useState(
    `Clean minimalist software launch clip illustrating "${activeRun.title}": branching timeline cards unfolding on a crisp white architectural workspace, soft natural daylight, smooth slow dolly-in camera movement, subtle cobalt-blue connection lines.`,
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [duration, setDuration] = useState('6');
  const [resolution, setResolution] = useState<'360p' | '720p' | '1080p'>('720p');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const handleLoadScript = () => {
    const script = generateWalkthroughScript(submissionConfig, activeRun);
    setPrompt(
      `Product walkthrough teaser based on this script:\n${script.slice(0, 1200)}`,
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setError('Enter a script, blog excerpt, or product description.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio,
          duration,
          resolution,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Video generation failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrl = URL.createObjectURL(blob);
      setVideoUrl(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate video.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Text to Video Studio
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Turn blog posts, launch scripts, or product descriptions into short MP4 teaser clips
              for your hackathon walkthrough using Gemini Omni Flash.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadScript}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap self-start"
          >
            Load walkthrough teaser
          </button>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4 pt-2 border-t border-slate-100">
          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div>
            <label htmlFor="video-prompt" className="block text-xs font-medium text-slate-700 mb-1.5">
              Script, blog excerpt, or visual description
            </label>
            <textarea
              id="video-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="vid-aspect" className="block text-xs font-medium text-slate-700 mb-1">
                Aspect ratio
              </label>
              <select
                id="vid-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Vertical</option>
              </select>
            </div>
            <div>
              <label htmlFor="vid-duration" className="block text-xs font-medium text-slate-700 mb-1">
                Duration
              </label>
              <select
                id="vid-duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="4">4 seconds</option>
                <option value="6">6 seconds</option>
                <option value="10">10 seconds</option>
              </select>
            </div>
            <div>
              <label htmlFor="vid-res" className="block text-xs font-medium text-slate-700 mb-1">
                Resolution
              </label>
              <select
                id="vid-res"
                value={resolution}
                onChange={(e) => setResolution(e.target.value as '360p' | '720p' | '1080p')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="360p">360p</option>
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-500">
              Live video rendering requires a billing-enabled API key in Settings &gt; Secrets. All
              other Relay features run on the standard tier.
            </span>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
              {loading ? 'Rendering clip...' : 'Generate Video Clip'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Output Preview</h2>
          {videoUrl && (
            <a
              href={videoUrl}
              download="relay-clip.mp4"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              <Download className="w-3.5 h-3.5" />
              Download MP4
            </a>
          )}
        </div>

        {videoUrl ? (
          <video
            src={videoUrl}
            controls
            playsInline
            className="w-full max-h-[480px] rounded-lg bg-slate-900"
          />
        ) : (
          <div className="border border-dashed border-slate-300 rounded-lg py-16 text-center px-6">
            <Video className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-slate-600">
              Generated MP4 clips will play here once rendered.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

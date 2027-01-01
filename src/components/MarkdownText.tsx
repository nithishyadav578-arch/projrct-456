import React from 'react';

interface MarkdownTextProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={match.index} className="font-semibold text-slate-900">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={match.index}
          className="font-mono text-[0.875em] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function MarkdownText({ content }: MarkdownTextProps) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;
  let codeLines: string[] | null = null;

  const flushList = (key: number) => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol key={`ol-${key}`} className="list-decimal pl-5 space-y-1.5 text-sm leading-relaxed text-slate-700">
          {listItems.items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={`ul-${key}`} className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed text-slate-700">
          {listItems.items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
    }
    listItems = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine;
    if (line.trim().startsWith('```')) {
      flushList(idx);
      if (codeLines === null) {
        codeLines = [];
      } else {
        blocks.push(
          <pre
            key={`code-${idx}`}
            className="font-mono text-xs leading-relaxed bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        codeLines = null;
      }
      return;
    }

    if (codeLines !== null) {
      codeLines.push(line);
      return;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    if (trimmed.startsWith('### ')) {
      flushList(idx);
      blocks.push(
        <h3 key={`h3-${idx}`} className="text-base font-semibold text-slate-900 pt-1">
          {trimmed.slice(4)}
        </h3>,
      );
      return;
    }
    if (trimmed.startsWith('## ')) {
      flushList(idx);
      blocks.push(
        <h2 key={`h2-${idx}`} className="text-lg font-semibold text-slate-900 pt-2">
          {trimmed.slice(3)}
        </h2>,
      );
      return;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (!listItems || listItems.ordered) {
        flushList(idx);
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(trimmed.replace(/^[-*]\s+/, ''));
      return;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (!listItems || !listItems.ordered) {
        flushList(idx);
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(trimmed.replace(/^\d+\.\s+/, ''));
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="text-sm leading-relaxed text-slate-700">
        {renderInline(trimmed)}
      </p>,
    );
  });

  flushList(lines.length);
  return <div className="space-y-3">{blocks}</div>;
}

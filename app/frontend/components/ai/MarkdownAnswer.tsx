"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong className="font-semibold text-white" key={`b-${keyIdx++}`}>
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em className="italic text-slate-300" key={`i-${keyIdx++}`}>
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[0.85em] text-cyan-300"
          key={`c-${keyIdx++}`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownAnswer({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;
  let key = 0;

  const flushList = () => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol className="my-2 space-y-1.5 pl-1" key={`ol-${key++}`}>
          {listItems.items.map((item, idx) => (
            <li className="flex items-start gap-2.5 text-sm leading-6 text-slate-200" key={idx}>
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-mono text-[11px] font-semibold text-indigo-300">
                {idx + 1}
              </span>
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul className="my-2 space-y-1.5 pl-1" key={`ul-${key++}`}>
          {listItems.items.map((item, idx) => (
            <li className="flex items-start gap-2.5 text-sm leading-6 text-slate-200" key={idx}>
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-cyan-400" />
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ul>,
      );
    }
    listItems = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push(
        <h4
          className="mt-3 mb-1 text-xs font-bold uppercase tracking-wider text-cyan-300"
          key={`h-${key++}`}
        >
          {renderInline(headingMatch[1])}
        </h4>,
      );
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listItems || listItems.ordered) {
        flushList();
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(bulletMatch[1]);
      continue;
    }

    const numMatch = line.match(/^\d+\.\s+(.+)$/);
    if (numMatch) {
      if (!listItems || !listItems.ordered) {
        flushList();
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(numMatch[1]);
      continue;
    }

    flushList();
    blocks.push(
      <p className="text-sm leading-7 text-slate-200" key={`p-${key++}`}>
        {renderInline(line)}
      </p>,
    );
  }

  flushList();

  return <div className="space-y-2">{blocks}</div>;
}

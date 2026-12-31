import React, { useMemo } from 'react';
import katex from 'katex';
import { splitMathSegments } from '../lib/latex';

export interface MathTextProps {
  text: string;
  isMath?: boolean;
  className?: string;
  as?: 'span' | 'div' | 'p';
  'data-testid'?: string;
}

export interface RenderedMathResult {
  html: string;
  fallback: boolean;
}

export function renderMathSegmentHtml(
  latex: string,
  displayMode: boolean
): RenderedMathResult {
  try {
    const html = katex.renderToString(latex, {
      displayMode,
      strict: false,
      throwOnError: true,
    });
    return { html, fallback: false };
  } catch {
    return { html: '', fallback: true };
  }
}

export const MathText: React.FC<MathTextProps> = ({
  text,
  isMath = true,
  className,
  as = 'span',
  'data-testid': testId,
}) => {
  const segments = useMemo(
    () => splitMathSegments(text, isMath),
    [text, isMath]
  );

  if (!text) {
    return null;
  }

  const Tag = as;
  const isBlockTag = as === 'div';

  return (
    <Tag className={className} data-testid={testId}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return (
            <span key={idx} className="whitespace-pre-wrap">
              {seg.content}
            </span>
          );
        }

        const displayMode = seg.type === 'display';
        const { html, fallback } = renderMathSegmentHtml(seg.content, displayMode);

        if (fallback) {
          return (
            <span key={idx} className="whitespace-pre-wrap">
              {displayMode ? `$$${seg.content}$$` : `$${seg.content}$`}
            </span>
          );
        }

        if (displayMode) {
          if (isBlockTag) {
            return (
              <div
                key={idx}
                className="my-2 overflow-x-auto max-w-full"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto max-w-full"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={idx}
            className="inline-math align-baseline"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </Tag>
  );
};

export default MathText;

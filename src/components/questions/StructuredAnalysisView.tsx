import React from 'react';
import { MathText } from '../MathText';

export interface StructuredAnalysisViewProps {
  text: string;
  isMath: boolean;
  examFont?: boolean;
}

const SECTION_BADGE_COLORS: Record<string, string> = {
  一句话题意: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  这题考啥: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  题干翻译: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  整句翻译: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  对应句意: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  句子切分: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  审题拆解: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  白话破题: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  白话点拨: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  原文定位: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  选词思路: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  错因拆解: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  必背词组与句型: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  保底高分模板句: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  参考范文与白话译文: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  选项逐个排雷: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
  选项排雷与依据: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
  选项排雷: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
  易错提醒: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
  同类搭配与口诀: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
  避坑对比: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
};

interface ParsedSection {
  tag: string | null;
  body: string;
}

function parseAnalysisSections(raw: string): ParsedSection[] {
  const lines = raw.split('\n');
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;

  for (const line of lines) {
    const m = line.match(/^\s*【([^】]+)】\s*(.*)$/);
    if (m) {
      if (current) sections.push(current);
      current = { tag: m[1].trim(), body: m[2] ?? '' };
    } else if (current) {
      current.body = current.body ? `${current.body}\n${line}` : line;
    } else {
      current = { tag: null, body: line };
    }
  }
  if (current) sections.push(current);
  return sections.filter((s) => s.tag !== null || s.body.trim().length > 0);
}

export const StructuredAnalysisView: React.FC<StructuredAnalysisViewProps> = ({
  text,
  isMath,
  examFont = false,
}) => {
  const sections = parseAnalysisSections(text);
  const hasStructuredTags = sections.some((s) => s.tag !== null);

  if (!hasStructuredTags) {
    return (
      <div className={examFont ? 'exam-font' : 'text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]'}>
        <MathText text={text} isMath={isMath} as="div" />
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 ${examFont ? 'exam-font' : 'text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]'}`}>
      {sections.map((sec, idx) => {
        if (!sec.tag) {
          return (
            <div key={idx} className="text-[var(--text-primary)]">
              <MathText text={sec.body} isMath={isMath} as="div" />
            </div>
          );
        }

        const badgeTone =
          SECTION_BADGE_COLORS[sec.tag] ??
          'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]';

        return (
          <div key={`${sec.tag}_${idx}`} className="space-y-1">
            <span
              className={`caption-micro inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${badgeTone}`}
            >
              {sec.tag}
            </span>
            {sec.body.trim() && (
              <div className="pl-0.5 text-[var(--text-primary)]">
                <MathText text={sec.body.trim()} isMath={isMath} as="div" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default StructuredAnalysisView;

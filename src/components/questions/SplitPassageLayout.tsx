import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCoach } from '../Coach';
import { BookPlus, Check, FileText, ChevronsUpDown } from 'lucide-react';
import type { Question } from '../../types/question';
import type { VocabEntry } from '../../types/storage';

export interface SplitPassageLayoutProps {
  question: Question;
  examFont: boolean;
  onCaptureVocab: (
    entry: Omit<VocabEntry, 'id' | 'addedAt' | 'reviewCount' | 'mastered'>
  ) => void;
  customPassage?: React.ReactNode;
  children: React.ReactNode;
}

interface PendingWordCapture {
  word: string;
  exampleSentence: string;
}

function extractSentenceAround(passage: string, word: string): string {
  const normalized = passage.replace(/\s+/g, ' ').trim();
  if (!normalized) return word;
  const sentences = normalized.split(/(?<=[.!?。！？])\s+/);
  const rx = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const found = sentences.find((s) => rx.test(s));
  if (found) {
    return found.slice(0, 220);
  }
  const idx = normalized.toLowerCase().indexOf(word.toLowerCase());
  if (idx >= 0) {
    const start = Math.max(0, idx - 60);
    const end = Math.min(normalized.length, idx + word.length + 100);
    return normalized.slice(start, end);
  }
  return normalized.slice(0, 180);
}

function normalizePassageParagraphs(passage: string): string[] {
  if (!passage) return [];
  return passage
    .split(/\n{2,}/)
    .map((block) => block.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

export function renderPassageText(text: string): React.ReactNode {
  if (!text.includes('<')) return text;
  const parts = text.split(/(<u>[\s\S]*?<\/u>)/gi);
  if (parts.length === 1) return text;
  return parts.map((part, idx) => {
    const match = part.match(/^<u>([\s\S]*?)<\/u>$/i);
    if (match) {
      return (
        <u
          key={idx}
          className="underline decoration-2 underline-offset-4 decoration-amber-500/80 font-medium"
        >
          {match[1]}
        </u>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const SplitPassageLayout: React.FC<SplitPassageLayoutProps> = ({
  question,
  examFont,
  onCaptureVocab,
  customPassage,
  children,
}) => {
  const coach=useCoach();
  const [expanded,setExpanded]=useState(false);
  const passageRef = useRef<HTMLDivElement | null>(null);
  const activeMarkerRef = useRef<HTMLElement | null>(null);
  const [pendingWord, setPendingWord] = useState<PendingWordCapture | null>(null);
  const [capturedToast, setCapturedToast] = useState<string | null>(null);
  const activeClozeNumber =
    (question.questionType === 'cloze' || question.questionType === 'banked_cloze') &&
    Number.isFinite(question.number) &&
    question.number > 0
      ? question.number
      : undefined;

  const inspectSelection = useCallback(() => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const raw = sel.toString().trim();
    const cleaned = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    if (!/^[A-Za-z]{2,}(?:['-][A-Za-z]+)*$/.test(cleaned)) {
      setPendingWord(null);
      return;
    }

    // Ensure selection originated inside the passage pane
    if (passageRef.current && sel.anchorNode && !passageRef.current.contains(sel.anchorNode)) {
      return;
    }

    const exampleSentence = extractSentenceAround(question.passage, cleaned);
    if(coach?.settings.wordsAuto){
      onCaptureVocab({word:cleaned,exampleSentence,meaning:'选词收藏 · 待复习',sourceQuestionId:question.id,year:question.year})
      setCapturedToast(cleaned);window.setTimeout(()=>setCapturedToast(null),1600);return
    }
    setPendingWord({
      word: cleaned,
      exampleSentence,
    });
  }, [question.passage,question.id,question.year,coach?.settings.wordsAuto,onCaptureVocab]);

  const handleConfirmCapture = useCallback(() => {
    if (!pendingWord) return;
    onCaptureVocab({
      word: pendingWord.word,
      meaning: '真题生词（可在生词本编辑释义）',
      exampleSentence: pendingWord.exampleSentence,
      sourceQuestionId: question.id,
      year: question.year,
    });
    setCapturedToast(pendingWord.word);
    setPendingWord(null);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => setCapturedToast(null), 2200);
    }
  }, [pendingWord, onCaptureVocab, question.id, question.year]);

  React.useEffect(()=>{
    setExpanded(false)
    setPendingWord(null)
    setCapturedToast(null)
  },[question.passage])

  useEffect(() => {
    if (!activeClozeNumber) return;
    const pane = passageRef.current?.querySelector('.passage-copy') as HTMLElement | null;
    if (!pane) return;
    const scrollToMarker = () => {
      const marker = activeMarkerRef.current;
      if (!marker) return;
      const paneRect = pane.getBoundingClientRect();
      const markerRect = marker.getBoundingClientRect();
      const top = Math.max(
        0,
        pane.scrollTop + (markerRect.top - paneRect.top) - Math.min(pane.clientHeight * 0.32, 110)
      );
      if (typeof pane.scrollTo === 'function') {
        pane.scrollTo({ top, behavior: 'smooth' });
      } else {
        pane.scrollTop = top;
      }
    };
    const run = () => {
      if (typeof window.requestAnimationFrame === 'function') {
        return window.requestAnimationFrame(scrollToMarker);
      }
      scrollToMarker();
      return 0;
    };
    const raf = run();
    return () => {
      if (raf && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(raf);
      }
    };
  }, [activeClozeNumber, question.id, question.passageId, expanded]);

  const renderParagraph = (para: string) => {
    if (!activeClozeNumber) return renderPassageText(para);
    const n = String(activeClozeNumber);
    const markerText = `(${n})`;
    const altMarkerText = `（${n}）`;
    const blankPattern = new RegExp(`_{2,}\\s*${n}\\s*_{2,}`);
    const parts = para.split(new RegExp(`(\\(${n}\\)|（${n}）|_{2,}\\s*${n}\\s*_{2,})`));
    const isActiveMarker = (part: string) =>
      part === markerText || part === altMarkerText || blankPattern.test(part);
    const hasMarker = parts.some(isActiveMarker);
    if (!hasMarker) return renderPassageText(para);
    return parts.map((part, partIdx) =>
      isActiveMarker(part) ? (
        <mark
          key={partIdx}
          ref={(el) => {
            if (el) activeMarkerRef.current = el;
          }}
          data-testid={`cloze-marker-${activeClozeNumber}`}
          className="rounded-md bg-emerald-500/18 px-1 font-bold text-emerald-700 ring-1 ring-emerald-500/45 dark:text-emerald-300"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={partIdx}>{renderPassageText(part)}</React.Fragment>
      )
    );
  };

  const paragraphs = normalizePassageParagraphs(question.passage);

  return (
    <div className="reading-desk grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      {/* Left Independent Scrollable Passage Pane */}
      <article
        ref={passageRef}
        data-testid="reading-passage-pane"
        data-pane="passage" data-expanded={expanded}
        onMouseUp={inspectSelection}
        onTouchEnd={() => {
          if (typeof window !== 'undefined') {
            window.setTimeout(inspectSelection, 120);
          }
        }}
        onDoubleClick={inspectSelection}
        className="surface-card flex flex-col rounded-2xl lg:max-h-[calc(100dvh-13.5rem)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {question.simulated ? '原创模拟' : `${question.year}年`} · 短文原文{activeClozeNumber ? ` · 第 ${activeClozeNumber} 题` : ''}
            </span>
          </div>
          <span className="caption-micro text-[var(--text-muted)]">
            <span className="hidden sm:inline lg:hidden">长按单词可收生词</span>
            <span className="hidden lg:inline">选中单词可收录至生词本</span>
          </span>
          <button className="reading-toggle" aria-expanded={expanded} type="button" onClick={()=>setExpanded(v=>!v)}>
            <ChevronsUpDown size={15}/>{expanded?'收起原文':'展开原文'}
          </button>
        </div>

        {(pendingWord || capturedToast) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-emerald-500/8 px-4 py-2">
            {pendingWord ? (
              <>
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  选中单词：<strong className="font-bold text-emerald-700 dark:text-emerald-300">{pendingWord.word}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleConfirmCapture}
                  className="pressable inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  <BookPlus className="h-3.5 w-3.5" />
                  加入生词本
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                已将「{capturedToast}」收录至个人生词本
              </span>
            )}
          </div>
        )}

        <div
          key={question.passageId??question.passage}
          className={`passage-copy flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-4 py-3.5 text-[var(--text-primary)] sm:px-5 sm:py-4 ${
            examFont ? 'exam-font' : 'text-[15px] leading-relaxed'
          }`}
        >
          {customPassage
            ? customPassage
            : paragraphs.map((para, idx) => (
                <p key={idx} className="select-text">
                  {renderParagraph(para)}
                </p>
              ))}
        </div>
      </article>

      {/* Right Independent Scrollable Question Pane */}
      <div
        data-testid="reading-question-pane"
        data-pane="question"
        className="lg:max-h-[calc(100dvh-13.5rem)] lg:overflow-y-auto lg:overscroll-contain"
      >
        {children}
      </div>
    </div>
  );
};

export default SplitPassageLayout;

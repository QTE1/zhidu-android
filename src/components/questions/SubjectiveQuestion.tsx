import {englishToChinese,selfGradedEssay} from '../../lib/practiceBank'
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Camera, CheckCircle2, Eye, HelpCircle, Send, Upload, XCircle } from 'lucide-react';
import type { Question } from '../../types/question';
import type { SelfAssessTier } from '../../types/storage';
import { getT3StrategicReminder } from '../../lib/roiEngine';
import { gradeSubjective, type SubjectiveVerdict } from '../../lib/gradeSubjective';
import { pdfPageImage, photo, readFile } from '../../lib/tutor';
import { useCoach } from '../Coach';
import { RegionDiagram } from './RegionDiagram';
import { MathText } from '../MathText';
import { QuestionAnalysisPanel } from './QuestionAnalysisPanel';

export interface SubjectiveQuestionProps {
  question: Question;
  examFont: boolean;
  mockMode?: boolean;
  initialMockAnswer?: string;
  initialDraft?: string;
  onDraftChange?: (questionId: string, draft: string) => void;
  onSelectMockAnswer?: (questionId: string, answer: string) => void;
  onAssess?: (payload: {
    question: Question;
    tier: SelfAssessTier;
    draftText: string;
  }) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  const tag = el?.tagName?.toUpperCase();
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el?.isContentEditable)
  );
}

function hasOpenDialog(): boolean {
  if (typeof document === 'undefined') return false;
  const appRoot = document.querySelector('[data-modal-open]');
  if (appRoot) {
    return appRoot.getAttribute('data-modal-open') === 'true';
  }
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

export const SubjectiveQuestion: React.FC<SubjectiveQuestionProps> = ({
  question,
  examFont,
  mockMode = false,
  initialDraft = '',
  onDraftChange,
  onAssess,
}) => {
  const [draftText, setDraftText] = useState(initialDraft);
  const [revealed, setRevealed] = useState(false);
  const [assessedTier, setAssessedTier] = useState<SelfAssessTier | null>(null);
  const assessedRef = useRef(false);
  const coach = useCoach();
  const [grading, setGrading] = useState(false);
  const [verdict, setVerdict] = useState<SubjectiveVerdict | null>(null);
  const [gradeError, setGradeError] = useState('');
  const [gradeNote, setGradeNote] = useState('');
  const gradeAbort = useRef<AbortController | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftText(initialDraft);
    setRevealed(false);
    setAssessedTier(null);
    assessedRef.current = false;
    gradeAbort.current?.abort();
    gradeAbort.current = null;
    setGrading(false);
    setVerdict(null);
    setGradeError('');
    setGradeNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id]);

  const handleAssess = (tier: SelfAssessTier) => {
    if (!revealed || assessedRef.current || assessedTier !== null) return;
    assessedRef.current = true;
    setAssessedTier(tier);
    onAssess?.({
      question,
      tier,
      draftText,
    });
  };

  // Sends the written draft plus an optional photo or file to the connected model
  // and shows the teacher's verdict next to the question.
  const runGrade = async (picked?: File) => {
    const p = coach?.settings;
    if (!p) {
      setGradeError('请先在知渡里连接模型。');
      return;
    }
    gradeAbort.current?.abort();
    const ctrl = new AbortController();
    gradeAbort.current = ctrl;
    setGrading(true);
    setGradeError('');
    setGradeNote('');
    setVerdict(null);
    try {
      let image = '';
      let text = draftText.trim();
      if (picked) {
        if (picked.type.startsWith('image/')) {
          image = await photo(picked);
        } else {
          const extracted = (await readFile(picked)).join('\n').trim();
          if (extracted) {
            text = (text ? text + '\n' : '') + extracted.slice(0, 6000);
          } else if (/\.pdf$/i.test(picked.name)) {
            image = await pdfPageImage(picked);
            setGradeNote('这份 PDF 没有可提取的文字，已按扫描件只判第 1 页。');
          } else {
            throw Error('文件里没有可读文字，请改用拍照。');
          }
        }
      }
      const result = await gradeSubjective(p, question, { text, image }, ctrl.signal);
      if (gradeAbort.current === ctrl && !ctrl.signal.aborted) {
        setVerdict(result);
        if(result.essayNote)coach?.saveEssay('review-'+Date.now(),question.year+' 年作文批改',result.essayNote+'\n\n'+question.stem+'\n'+text);
      }
    } catch (e) {
      if (gradeAbort.current === ctrl && !ctrl.signal.aborted) {
        setGradeError(e instanceof Error ? e.message : '判分失败，请重试。');
      }
    } finally {
      if (gradeAbort.current === ctrl) {
        gradeAbort.current = null;
        setGrading(false);
      }
    }
  };

  const applyVerdict = () => {
    if (!verdict || assessedRef.current) return;
    assessedRef.current = true;
    setRevealed(true);
    setAssessedTier(verdict.tier);
    onAssess?.({ question, tier: verdict.tier, draftText });
  };

  const handleSubmitText = () => {
    if (grading || assessedTier !== null) return;
    if (!draftText.trim()) {
      setGradeError('先写一点答案或关键推导，再提交给老师判分。');
      return;
    }
    void runGrade();
  };

  useEffect(() => () => gradeAbort.current?.abort(), []);

  useEffect(() => {
    if (typeof window === 'undefined' || mockMode) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target) || hasOpenDialog()) return;

      if (e.code === 'Space' || e.key === ' ') {
        if (!revealed) {
          e.preventDefault();
          setRevealed(true);
        }
        return;
      }

      if (!revealed || assessedTier !== null) return;

      const lower = e.key.toLowerCase();
      if (lower === 'z') {
        e.preventDefault();
        handleAssess('mastered');
      } else if (lower === 'x') {
        e.preventDefault();
        handleAssess('half');
      } else if (lower === 'c') {
        e.preventDefault();
        handleAssess('forgot');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const isMath = question.subject === 'math';
  const showT3Reminder =
    assessedTier !== null &&
    assessedTier !== 'mastered' &&
    question.roiTier === 'T3';
  const t3Message = showT3Reminder ? getT3StrategicReminder(question) : null;

  return (
    <div className="space-y-4">
      {/* Stem */}
      <div
        data-testid="question-stem"
        className={`surface-card rounded-[20px] p-4 text-[var(--text-primary)] sm:p-5 ${
          examFont ? 'exam-font' : 'text-[15px] leading-relaxed'
        }`}
      >
        <MathText text={question.stem} isMath={isMath} as="div" />
        <RegionDiagram id={question.id}/>
      </div>

      {/* Optional Scratch / Draft Input */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          {mockMode ? '作答草稿 / 推导区（选填）' : '作答区 · 写下答案或关键推导'}
        </label>
        <textarea
          rows={question.questionType === 'writing' ? 5 : 3}
          value={draftText}
          disabled={!mockMode && (grading || assessedTier !== null)}
          onChange={(e) => {
            const val = e.target.value;
            setDraftText(val);
            onDraftChange?.(question.id, val);
            if (verdict || gradeError || gradeNote) {
              setVerdict(null);
              setGradeError('');
              setGradeNote('');
            }
          }}
          onKeyDown={(e) => {
            if (
              !mockMode &&
              (e.metaKey || e.ctrlKey) &&
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              handleSubmitText();
            }
          }}
          placeholder={
            question.questionType === 'writing'
              ? '在此起草英文提纲或作文正文...'
              : question.questionType === 'trans_ce'
                ? englishToChinese(question)?'在此输入你的中文译文...':'在此输入你的英文译文...'
                : '在此输入你的答案或关键推导步骤...'
          }
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-70"
        />

        {!mockMode && (
          <div className="space-y-2 pt-1">
            <button
              type="button"
              data-testid="subjective-text-submit"
              disabled={grading || assessedTier !== null || !draftText.trim()}
              onClick={handleSubmitText}
              className="pressable inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
              {grading ? '老师正在判分…' : '提交答案给老师判分'}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={grading}
                onClick={() => cameraInput.current?.click()}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                拍照判分
              </button>
              <button
                type="button"
                disabled={grading}
                onClick={() => fileInput.current?.click()}
                className="pressable inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                上传图片或文件
              </button>
              {grading && (
                <button
                  type="button"
                  onClick={() => gradeAbort.current?.abort()}
                  className="pressable rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-muted)]"
                >
                  停止
                </button>
              )}
              {grading && (
                <span className="caption-micro text-[var(--text-muted)]">正在判分…</span>
              )}
            </div>
            <input
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              ref={cameraInput}
              aria-label="拍照判分"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                if (picked) void runGrade(picked);
              }}
            />
            <input
              hidden
              type="file"
              accept="image/*,.pdf,.txt,.md"
              ref={fileInput}
              aria-label="上传图片或文件判分"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                if (picked) void runGrade(picked);
              }}
            />
            {gradeNote && (
              <p className="caption-micro text-[var(--text-muted)]">{gradeNote}</p>
            )}
            {gradeError && (
              <p role="alert" className="text-xs text-[var(--accent-error)]">
                {gradeError}
              </p>
            )}
            {verdict && (
              <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  老师判分：
                  {verdict.tier === 'mastered'
                    ? '要点齐全'
                    : verdict.tier === 'half'
                      ? '有进展但不完整'
                      : '基本没有有效作答'}
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  <MathText text={verdict.summary} isMath={isMath}/>
                </p>
                {verdict.firstIssue && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {!verdict.essayNote&&'第一处问题：'}<MathText text={verdict.firstIssue} isMath={isMath}/>
                  </p>
                )}
                {verdict.nextStep && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    下一步：<MathText text={verdict.nextStep} isMath={isMath}/>{verdict.essayNote&&' · 已存入英语红宝书'}
                  </p>
                )}
                <button
                  type="button"
                  data-testid="subjective-apply-verdict-btn"
                  disabled={assessedTier !== null}
                  onClick={applyVerdict}
                  className="pressable w-full rounded-xl bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {assessedTier !== null ? '已记录' : '确认并按这个结果记录'}
                </button>
              </div>
            )}
          </div>
        )}

        {mockMode ? (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            上方草稿与解题步骤已自动保存到本机。交卷后请到成绩单底部的「逐题核对答案与自评」中对照参考答案和解析逐题自评，总分与距 120 分差值会立即重新计算。
          </p>
        ) : (
          !revealed && (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="pressable inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-semibold text-white shadow-xs"
            >
              <Eye className="h-4 w-4" />
              翻开解析（Space）
            </button>
          )
        )}
      </div>

      {/* Solution and self-assessment */}
      <AnimatePresence>
        {!mockMode && revealed && (
          <QuestionAnalysisPanel
            question={question}
            examFont={examFont}
            t3Message={t3Message}
            showDetailedAnalysis={Boolean(
              question.analysis && question.analysis !== question.answer
            )}
            verdictHeader={
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {selfGradedEssay(question)?'原卷未附范文 · 对照写作要点自评':'标准参考答案与出题人解析'}
              </span>
            }
            standardAnswerBlock={
              <div className="rounded-[16px] bg-[var(--bg-subtle)] p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  标准参考答案 / 要点
                </div>
                <div className={examFont ? 'exam-font' : 'text-sm leading-relaxed'}>
                  <MathText text={question.answer} isMath={isMath} as="div" />
                </div>
              </div>
            }
            footerContent={
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="caption-micro text-[var(--text-muted)]">
                  对照解析，点选掌握程度后自动记录。
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={assessedTier !== null}
                    onClick={() => handleAssess('mastered')}
                    className={`pressable flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      assessedTier === 'mastered'
                        ? 'glow-correct bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-emerald-500/35 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 disabled:opacity-50'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>完全掌握</span>
                  </button>

                  <button
                    type="button"
                    disabled={assessedTier !== null}
                    onClick={() => handleAssess('half')}
                    className={`pressable flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      assessedTier === 'half'
                        ? 'border-amber-500 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                        : 'border-amber-500/35 bg-amber-500/8 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 disabled:opacity-50'
                    }`}
                  >
                    <HelpCircle className="h-4 w-4" />
                    <span>半对 / 算错数</span>
                  </button>

                  <button
                    type="button"
                    disabled={assessedTier !== null}
                    onClick={() => handleAssess('forgot')}
                    className={`pressable flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                      assessedTier === 'forgot'
                        ? 'glow-wrong bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'border-rose-500/35 bg-rose-500/8 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 disabled:opacity-50'
                    }`}
                  >
                    <XCircle className="h-4 w-4" />
                    <span>没思路</span>
                  </button>
                </div>
              </div>
            }
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default SubjectiveQuestion;

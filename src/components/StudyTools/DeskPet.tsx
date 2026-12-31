import {useCoach} from '../Coach'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { EyeOff, RefreshCw, Sparkles, X } from 'lucide-react';
import type { Subject } from '../../types/question';
import type { AttemptRecord, TrainingMode } from '../../types/storage';
import { SPRING_POPOVER, SPRING_SNAPPY } from '../../lib/motion';

export type PetMood = 'idle' | 'happy' | 'comfort' | 'focus' | 'petted' | 'sleepy';

export interface DeskPetProps {
  enabled: boolean;
  subject: Subject;
  mode: TrainingMode;
  combo: number;
  todayCount: number;
  dailyGoal?: number;
  latestAttempt?: AttemptRecord;
  customNotesCount?: number;
  suppressed?: boolean;
  onDisable: () => void;
}

const PET_SIZE = 52;
const VIEWPORT_PAD = 12;
const DRAG_THRESHOLD_PX = 6;
const BUBBLE_AUTO_HIDE_MS = 6000;
const IDLE_SLEEP_MS = 180_000;
const AMBIENT_CHEER_MS = 105_000;

const GENERAL_ENCOURAGEMENTS: readonly string[] = [
  '摸摸小刺猬的背不扎手哦～能量已充满，河南专升本 120+ 稳稳的！',
  '小刺猬收起小刺给你抱抱！别焦虑进度，你每天吃透一道真题就赢了很多人。',
  '写累了就抬头看远处 10 秒，喝口水，小刺猬在这儿乖乖等你回来。',
  '不用和别人比速度，今天比昨天的自己多懂一个考点就是胜利。',
  '正在角落竖起耳朵给你打气… 考场提笔那一刻，你会感谢现在的自己。',
  '状态有点飘？深吸一口气，咱们先做一道最拿手的基础题找回手感！',
  '刷完这几道，去「我的红宝书」翻一眼自己记的口诀，记忆直接翻倍！',
  '每消灭一道错题，上岸通知书就离你更近一步，冲呀！',
  '点「草稿画板」写下中间步骤，再检查一遍正负号。',
  '稳扎稳打就是最快的速度，你已经坚持得很棒啦！',
];

const MATH_ENCOURAGEMENTS: readonly string[] = [
  '高数卡住时，点「公式速查」看看公式和函数图像。',
  '遇到 e^(1/x)、arctan(1/x) 记得分左右极限，我帮你在旁边盯着坑呢！',
  '求不定积分最后别忘写 +C，这个小分咱们绝对不送给阅卷老师！',
  '遇到分部积分直接「反对幂指三」套表格法，又快又不容易算错符号。',
  '等价无穷小只用在乘除因子里，加减结构别直接硬换哦，稳住！',
];

const ENG_ENCOURAGEMENTS: readonly string[] = [
  '英语长难句先抓主谓宾，短文改错先扫 8 大套路，你一定能看出来！',
  '遇到生词别慌，点一下放进生词本，多见两面就变成熟词啦。',
  '阅读先看题干定位关键词，答案基本都藏在同义替换里！',
  '非谓语动词先看逻辑主语：主动用 doing，被动用 done，目的用 to do！',
];

const MASTERED_LINES: readonly string[] = [
  '漂亮！这道题的考法已经稳稳装进脑子里了！',
  '做对啦！高分就是这样一题一题稳稳攒出来的。',
  '丝滑拿下！给自己点个赞，下一题继续保持手感！',
  '答对咯！这套路彻底被你拿捏了，冲冲冲！',
];

const HALF_LINES: readonly string[] = [
  '思路已经对了一大半，补齐那个小细节就是满分！',
  '差一点就全对啦，顺手记一条踩坑便签，下次必秒它！',
  '方向完全正确！这种题复盘 10 秒就再也不会失分了。',
];

const COMFORT_LINES: readonly string[] = [
  '太好了，这道坑在考前被你提前排掉了！稳住，咱们看一眼解析。',
  '没关系！现在错一道，考场少丢两分，我陪你去错题本消灭它！',
  '别灰心呀，专升本最怕考场上才遇到盲区，现在发现就是赚到！',
  '卡壳说明这里正是提分点，记一条专属踩坑便签，下次见面直接秒！',
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) {
    return '早安！清晨思路最清晰，我陪你先把今天第一道题拿下 ✨';
  }
  if (hour >= 11 && hour < 14) {
    return '中午好呀，刷完这组题记得小憩一会儿，我一直在角落陪你。';
  }
  if (hour >= 14 && hour < 19) {
    return '下午好！状态拉满，我陪你把薄弱板块一个个稳稳攻破！';
  }
  if (hour >= 19 && hour < 23) {
    return '晚上好！今晚多吃透两道真题母题，上岸就多一分底气。';
  }
  return '夜深了还在努力！你的坚持我都看在眼里，刷完这题记得早点休息哦。';
}

function getDefaultPosition(): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 320, y: 620 };
  const isCompact = window.innerWidth < 640;
  const x = Math.max(VIEWPORT_PAD, window.innerWidth - PET_SIZE - (isCompact ? 14 : 24));
  const bottomOffset = isCompact ? 14 : 32;
  const y = Math.max(76, window.innerHeight - PET_SIZE - bottomOffset);
  return { x, y };
}

function clampPosition(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(VIEWPORT_PAD, window.innerWidth - PET_SIZE - VIEWPORT_PAD);
  const maxY = Math.max(76, window.innerHeight - PET_SIZE - 18);
  return {
    x: Math.min(Math.max(VIEWPORT_PAD, x), maxX),
    y: Math.min(Math.max(72, y), maxY),
  };
}

/**
 * Pure vector minimalist cute Hedgehog desk companion SVG ("小刺猬渡渡").
 * Zero external assets, 6 expressive moods, adapts cleanly to Light & Dark themes.
 */
export const HedgehogAvatar: React.FC<{ mood: PetMood; blinking: boolean }> = ({
  mood,
  blinking,
}) => {
  return (
    <svg
      viewBox="0 0 64 60"
      width="56"
      height="54"
      fill="none"
      aria-hidden="true"
      className="block select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.16)] dark:drop-shadow-[0_6px_16px_rgba(0,0,0,0.48)]"
    >
      {/* Mood Top Sparkle / Heart */}
      {mood === 'petted' && (
        <path
          d="M32 9.5 C32 7.2 29 6.2 28.2 8.2 C27.4 10.2 32 13 32 13 C32 13 36.6 10.2 35.8 8.2 C35 6.2 32 7.2 32 9.5 Z"
          fill="#fb7185"
        />
      )}
      {mood === 'happy' && (
        <path
          d="M32 3.5 L33.3 7.2 L37 8.5 L33.3 9.8 L32 13.5 L30.7 9.8 L27 8.5 L30.7 7.2 Z"
          fill="#10b981"
        />
      )}
      {mood === 'comfort' && (
        <circle cx="32" cy="8.5" r="2.8" fill="#f59e0b" />
      )}

      {/* Outer Spiky Quill Silhouette (rhythmic rounded hedgehog crown) */}
      <path
        d="M11 42
           L7 37 L10.5 32.5 L6.5 27.5 L11.5 24 L9.5 18.5 L15.5 17.5 L16 12
           L22.2 13.5 L25.5 9.5 L30.5 12.2 L32 9.2 L33.5 12.2 L38.5 9.5 L41.8 13.5
           L48 12 L48.5 17.5 L54.5 18.5 L52.5 24 L57.5 27.5 L53.5 32.5 L57 37 L53 42
           Q51 50 42 52 L22 52 Q13 50 11 42 Z"
        className="fill-[#3b332d] stroke-[#251f1b] dark:fill-[#685a50] dark:stroke-[#d9cfc5]/55"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />

      {/* Inner Quill Texture Arc (subtle minimalist depth) */}
      <path
        d="M15 27 L18.5 22 L22.5 24 L26.5 18.5 L32 21 L37.5 18.5 L41.5 24 L45.5 22 L49 27"
        className="stroke-[#594e46] dark:stroke-[#8a7a6d]"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Cute Round Ears */}
      <circle
        cx="17.5"
        cy="26"
        r="5.2"
        className="fill-[#e9d8c5] stroke-[#3b332d] dark:fill-[#eadbcf] dark:stroke-[#4a3f37]"
        strokeWidth="1.3"
      />
      <circle cx="17.5" cy="26.3" r="2.5" fill="#f3a8a8" opacity="0.85" />

      <circle
        cx="46.5"
        cy="26"
        r="5.2"
        className="fill-[#e9d8c5] stroke-[#3b332d] dark:fill-[#eadbcf] dark:stroke-[#4a3f37]"
        strokeWidth="1.3"
      />
      <circle cx="46.5" cy="26.3" r="2.5" fill="#f3a8a8" opacity="0.85" />

      {/* Plump Cream Hedgehog Face & Belly */}
      <path
        d="M15 36.5
           C15 26.5 22.5 21.5 32 21.5
           C41.5 21.5 49 26.5 49 36.5
           C49 46.5 42 52 32 52
           C22 52 15 46.5 15 36.5 Z"
        className="fill-[#fbf5ec] stroke-[#dfd2c2] dark:fill-[#f7efe4] dark:stroke-[#cbbba9]"
        strokeWidth="1.2"
      />

      {/* Rosy Cheek Blushes */}
      <ellipse
        cx="20.8"
        cy="38.2"
        rx="3.3"
        ry="2"
        fill="#fb7185"
        opacity={mood === 'petted' ? 0.55 : 0.28}
      />
      <ellipse
        cx="43.2"
        cy="38.2"
        rx="3.3"
        ry="2"
        fill="#fb7185"
        opacity={mood === 'petted' ? 0.55 : 0.28}
      />

      {/* Eyes by Mood */}
      {mood === 'happy' ? (
        <>
          <path
            d="M21 34.5 Q24.2 30.2 27.4 34.5"
            stroke="#241e1a"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M36.6 34.5 Q39.8 30.2 43 34.5"
            stroke="#241e1a"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : mood === 'petted' ? (
        <>
          <path
            d="M21.5 31.8 L26.5 34.2 L21.5 36.6"
            stroke="#241e1a"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d="M42.5 31.8 L37.5 34.2 L42.5 36.6"
            stroke="#241e1a"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      ) : mood === 'comfort' ? (
        <>
          <circle cx="24.2" cy="34.2" r="2.6" fill="#241e1a" />
          <circle cx="23.4" cy="33.3" r="0.9" fill="#ffffff" />
          <circle cx="39.8" cy="34.2" r="2.6" fill="#241e1a" />
          <circle cx="39" cy="33.3" r="0.9" fill="#ffffff" />
          <path
            d="M21.2 29.8 L26.5 30.8"
            stroke="#594e46"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M42.8 29.8 L37.5 30.8"
            stroke="#594e46"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      ) : mood === 'focus' ? (
        <>
          {/* Cute round study glasses for Focus / Mock Exam */}
          <g className="pet-gaze"><circle cx="24.2" cy="34" r="2.3" fill="#241e1a" />
          <circle cx="23.5" cy="33.2" r="0.8" fill="#ffffff" />
          <circle cx="39.8" cy="34" r="2.3" fill="#241e1a" />
          <circle cx="39.1" cy="33.2" r="0.8" fill="#ffffff" /></g>
          <circle cx="24.2" cy="34" r="5" stroke="#181818" strokeWidth="1.5" fill="rgba(56,189,248,0.12)" />
          <circle cx="39.8" cy="34" r="5" stroke="#181818" strokeWidth="1.5" fill="rgba(56,189,248,0.12)" />
          <line x1="29.2" y1="34" x2="34.8" y2="34" stroke="#181818" strokeWidth="1.5" />
        </>
      ) : mood === 'sleepy' ? (
        <>
          <path
            d="M21.2 34.4 Q24.2 36.2 27.2 34.4"
            stroke="#4a403a"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M36.8 34.4 Q39.8 36.2 42.8 34.4"
            stroke="#4a403a"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : blinking ? (
        <>
          <line
            x1="21.5"
            y1="34.2"
            x2="27"
            y2="34.2"
            stroke="#241e1a"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <line
            x1="37"
            y1="34.2"
            x2="42.5"
            y2="34.2"
            stroke="#241e1a"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="24.2" cy="33.8" r="2.8" fill="#241e1a" />
          <circle cx="23.2" cy="32.7" r="1.05" fill="#ffffff" />
          <circle cx="39.8" cy="33.8" r="2.8" fill="#241e1a" />
          <circle cx="38.8" cy="32.7" r="1.05" fill="#ffffff" />
        </>
      )}

      {/* Shiny Little Hedgehog Button Nose */}
      <ellipse cx="32" cy="37.4" rx="2.7" ry="2" fill="#241e1a" />
      <ellipse cx="31.2" cy="36.8" rx="0.9" ry="0.55" fill="#ffffff" opacity="0.65" />

      {/* Cute Tiny Mouth */}
      {mood === 'sleepy' ? (
        <circle cx="32" cy="42.2" r="1.2" fill="#6b5b50" />
      ) : (
        <path
          d="M28.6 41.2 Q30.3 43.2 32 41.4 Q33.7 43.2 35.4 41.2"
          stroke="#4a3f37"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      )}

      {/* Two Cute Little Paws Tucked in Front */}
      <ellipse
        cx="23.2"
        cy="50.5"
        rx="4"
        ry="2.6"
        className="fill-[#e6d3be] stroke-[#4a3f37]"
        strokeWidth="1.1"
      />
      <ellipse
        cx="40.8"
        cy="50.5"
        rx="4"
        ry="2.6"
        className="fill-[#e6d3be] stroke-[#4a3f37]"
        strokeWidth="1.1"
      />
    </svg>
  );
};

export const DeskPet: React.FC<DeskPetProps> = ({
  enabled,
  subject,
  mode,
  combo,
  todayCount,
  dailyGoal,
  latestAttempt,
  customNotesCount = 0,
  suppressed = false,
  onDisable,
}) => {
  const coach=useCoach()
  const prefersReducedMotion = useReducedMotion();
  const [pos, setPos] = useState<{ x: number; y: number }>(() => getDefaultPosition());
  const [mood, setMood] = useState<PetMood>('idle');
  const [blinking, setBlinking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [hopKey, setHopKey] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const moodTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const lastMsgIdxRef = useRef<number>(-1);
  const seenAttemptIdRef = useRef<string | undefined>(latestAttempt?.id);
  const prevModeRef = useRef<TrainingMode>(mode);
  const prevNotesCountRef = useRef<number>(customNotesCount);
  const prevTodayCountRef = useRef<number>(todayCount);
  const greetedRef = useRef<boolean>(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const pool = useMemo(
    () => [
      ...GENERAL_ENCOURAGEMENTS,
      ...(subject === 'math' ? MATH_ENCOURAGEMENTS : ENG_ENCOURAGEMENTS),
    ],
    [subject]
  );

  const pickFrom = useCallback((items: readonly string[]): string => {
    if (items.length === 0) return '加油！你一定能顺利上岸！';
    let idx = Math.floor(Math.random() * items.length);
    if (items.length > 1 && idx === lastMsgIdxRef.current) {
      idx = (idx + 1) % items.length;
    }
    lastMsgIdxRef.current = idx;
    return items[idx];
  }, []);

  const resetIdleSleep = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      setMood((curr) => (curr === 'idle' ? 'sleepy' : curr));
    }, IDLE_SLEEP_MS);
  }, []);

  const showReaction = useCallback(
    (text: string, nextMood: PetMood, durationMs = BUBBLE_AUTO_HIDE_MS) => {
      setMessage(text);
      setBubbleOpen(true);
      setMood(nextMood);
      setHopKey((k) => k + 1);
      resetIdleSleep();

      if (typeof window === 'undefined') return;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);

      hideTimerRef.current = window.setTimeout(() => {
        setBubbleOpen(false);
      }, durationMs);

      moodTimerRef.current = window.setTimeout(() => {
        setMood(mode === 'mock' ? 'focus' : 'idle');
      }, Math.max(2600, durationMs - 600));
    },
    [mode, resetIdleSleep]
  );

  // Clamp position on viewport resize / orientation change
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setPos((p) => clampPosition(p.x, p.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Natural blinking loop when idle
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let blinkTimeout: number | null = null;
    const interval = window.setInterval(() => {
      setBlinking(true);
      blinkTimeout = window.setTimeout(() => setBlinking(false), 150);
    }, 3900);
    return () => {
      window.clearInterval(interval);
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
    };
  }, [enabled]);

  // Warm first greeting shortly after mounting when enabled
  useEffect(() => {
    if (!enabled || greetedRef.current || typeof window === 'undefined') return;
    greetedRef.current = true;
    const t = window.setTimeout(() => {
      showReaction(getTimeGreeting(), 'happy', 5400);
    }, 900);
    return () => window.clearTimeout(t);
  }, [enabled, showReaction]);

  // Cleanup timers on unmount or disable
  useEffect(() => {
    return () => {
      if (typeof window === 'undefined') return;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, []);

  // React to new attempt records (right / half / wrong + combo milestones)
  useEffect(() => {
    if (!enabled || !latestAttempt) return;
    if (latestAttempt.id === seenAttemptIdRef.current) return;
    seenAttemptIdRef.current = latestAttempt.id;

    // Today milestone check
    const goal = dailyGoal && dailyGoal > 0 ? dailyGoal : 0;
    const crossedMilestone =
      todayCount > prevTodayCountRef.current &&
      (todayCount === 5 || (goal > 0 && todayCount === goal) || todayCount === 20 || todayCount === 30);
    prevTodayCountRef.current = todayCount;

    if (crossedMilestone) {
      showReaction(
        goal > 0 && todayCount === goal
          ? `今日目标 ${goal} 题打卡达成！稳稳走在上岸线上，太棒啦！`
          : `今天已经拿下 ${todayCount} 题啦！这份坚持考场一定会给你回报！`,
        'happy',
        6200
      );
      return;
    }

    if (latestAttempt.tier === 'mastered') {
      if (combo >= 5) {
        showReaction(`已经 ${combo} 连击啦！手感滚烫，出题人的套路全被你识破！`, 'happy');
      } else if (combo >= 2) {
        showReaction(`漂亮！${combo} 连对达成，保持这个节奏稳步上分！`, 'happy');
      } else {
        showReaction(pickFrom(MASTERED_LINES), 'happy');
      }
    } else if (latestAttempt.tier === 'half') {
      showReaction(pickFrom(HALF_LINES), 'comfort');
    } else {
      showReaction(pickFrom(COMFORT_LINES), 'comfort', 6200);
    }
  }, [enabled, latestAttempt, combo, todayCount, pickFrom, showReaction]);

  // React to mode switches
  useEffect(() => {
    if (!enabled) {
      prevModeRef.current = mode;
      return;
    }
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;

    if (mode === 'mock') {
      showReaction('真题模考开始！深呼吸稳拿基础分，我安静在角落陪你打满全场。', 'focus', 5200);
    } else if (mode === 'kill') {
      showReaction('错题本是提分最快的金矿，消灭一道稳赚两分，冲！', 'happy', 5000);
    } else if (mode === 'blast') {
      showReaction('专项爆破模式就位！把同一个考点的套路一次打穿！', 'focus', 4800);
    } else if (mode === 'smart') {
      showReaction('智能特训开始啦，一步一个脚印，我一直在旁边给你加油！', 'happy', 4800);
    } else if (mode === 'daily') {
      showReaction('今日好题来啦！把这几道题吃透，比盲目刷一堆更有用。', 'happy', 4600);
    } else {
      setMood('idle');
    }
  }, [enabled, mode, showReaction]);

  // React when user saves a new Red Book card
  useEffect(() => {
    if (!enabled) {
      prevNotesCountRef.current = customNotesCount;
      return;
    }
    if (customNotesCount > prevNotesCountRef.current) {
      showReaction('新大招已收录进「我的红宝书」！考前翻一眼直接秒杀！', 'happy', 5200);
    }
    prevNotesCountRef.current = customNotesCount;
  }, [enabled, customNotesCount, showReaction]);

  // Gentle periodic encouragement (paused during timed mock exam or overlays)
  useEffect(() => {
    if (!enabled || suppressed || mode === 'mock' || typeof window === 'undefined' || window.innerWidth < 640) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setBubbleOpen((open) => {
        if (open) return open;
        const line = pickFrom(pool);
        setMessage(line);
        setMood('happy');
        setHopKey((k) => k + 1);
        if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
        if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
        hideTimerRef.current = window.setTimeout(() => setBubbleOpen(false), 5200);
        moodTimerRef.current = window.setTimeout(() => setMood('idle'), 4600);
        return true;
      });
    }, AMBIENT_CHEER_MS);
    return () => window.clearInterval(id);
  }, [enabled, suppressed, mode, pool, pickFrom]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsDragging(true);
    }
    if (drag.moved) {
      setPos(clampPosition(drag.origX + dx, drag.origY + dy));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);

    if (!drag.moved) {
      if(coach){setBubbleOpen(false);coach.pet();return}
      const nextLine = pickFrom(pool);
      showReaction(nextLine, 'petted', 6500);
    }
  };

  const handlePointerCancel = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  const handleKeyboardClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Only trigger on keyboard activation (detail === 0); pointer taps are handled in pointerUp
    if (e.detail === 0) {
      if(coach){setBubbleOpen(false);coach.pet();return}
      showReaction(pickFrom(pool), 'petted', 6500);
    }
  };

  if (!enabled) return null;

  const vw = typeof window === 'undefined' ? 390 : window.innerWidth;
  const bubbleWidth = vw >= 640 ? 266 : 244;
  const idealBubbleLeft =
    pos.x + PET_SIZE / 2 >= vw / 2 ? pos.x + PET_SIZE - bubbleWidth : pos.x;
  const clampedBubbleLeft = Math.min(
    Math.max(VIEWPORT_PAD, idealBubbleLeft),
    Math.max(VIEWPORT_PAD, vw - bubbleWidth - VIEWPORT_PAD)
  );
  const bubbleLeftOffset = clampedBubbleLeft - pos.x;
  const isNearTop = pos.y < 185;

  return (
    <div
      data-testid="desk-pet-root"
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
      }}
      className={`fixed left-0 top-0 z-30 select-none transition-opacity duration-200 ${
        suppressed ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Encouraging Speech Bubble */}
      <AnimatePresence>
        {bubbleOpen && message && !isDragging && (!coach || vw >= 640 || mode === 'dashboard') && (
          <motion.div
            key="desk-pet-bubble"
            data-testid="desk-pet-bubble"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: isNearTop ? -6 : 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: isNearTop ? -4 : 6, scale: 0.95 }}
            transition={SPRING_POPOVER}
            style={{ left: bubbleLeftOffset, width: bubbleWidth }}
            className={`absolute rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[var(--text-primary)] shadow-[0_12px_32px_rgba(0,0,0,0.14)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.5)] ${
              isNearTop ? 'top-[60px]' : 'bottom-[62px]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    mood === 'comfort'
                      ? 'bg-amber-500'
                      : mood === 'petted'
                        ? 'bg-rose-500'
                        : mood === 'focus'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                  }`}
                />
                <span>小刺猬渡渡 · 陪伴学习中</span>
              </div>
              <button
                type="button"
                aria-label="收起鼓励气泡"
                onClick={() => setBubbleOpen(false)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="mt-1.5 text-[13px] leading-[1.6] text-[var(--text-primary)]">
              {message}
            </p>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
              <button
                type="button"
                data-testid="desk-pet-next-cheer"
                onClick={() => showReaction(pickFrom(pool), 'happy', 6500)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--border-subtle)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>换一句鼓励</span>
              </button>

              <button
                type="button"
                data-testid="desk-pet-hide-btn"
                aria-label="关闭小桌宠"
                onClick={onDisable}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <EyeOff className="h-3 w-3" />
                <span>先休息</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Stationary hit-target button; floating bob runs only on inner visual */}
      <button
        type="button"
        data-testid="desk-pet-avatar"
        aria-label="小刺猬桌宠渡渡，点击对话，按住可拖动位置"
        title="与渡渡对话 · 按住拖动位置"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={handleKeyboardClick}
        style={{ touchAction: 'none' }}
        className={`group relative flex h-[52px] w-[52px] items-center justify-center rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)] ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <motion.span
          key={hopKey}
          initial={hopKey > 0 && !prefersReducedMotion ? { scale: 0.88, y: 0 } : false}
          animate={
            prefersReducedMotion || isDragging
              ? { scale: isDragging ? 1.08 : 1, y: 0 }
              : {
                  scale: 1,
                  y: [0, -3.5, 0],
                }
          }
          transition={
            isDragging
              ? SPRING_SNAPPY
              : {
                  scale: SPRING_SNAPPY,
                  y: {
                    duration: mood === 'happy' || mood === 'petted' ? 1.4 : 3.2,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  },
                }
          }
          className="pointer-events-none block"
        >
          <HedgehogAvatar mood={mood==='idle'&&mode!=='dashboard'?'focus':mood} blinking={blinking} />
        </motion.span>

        {/* Live Combo Mini Pill (only when combo >= 2) */}
        {combo >= 2 && (
          <span
            data-testid="desk-pet-combo-badge"
            className="pointer-events-none absolute -right-1.5 -top-1 inline-flex items-center gap-0.5 rounded-full bg-[var(--ink)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--bg-app)] shadow-sm"
          >
            <Sparkles className="h-2.5 w-2.5 text-emerald-400 dark:text-emerald-600" />
            {combo}
          </span>
        )}

        {/* Sleepy z indicator */}
        {mood === 'sleepy' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 right-0 text-[11px] font-semibold text-[var(--text-muted)]"
          >
            zZ
          </span>
        )}
      </button>
    </div>
  );
};

export default DeskPet;

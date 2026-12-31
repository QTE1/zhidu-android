import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Question } from '../../src/types/question';
import type { QuestionProgress } from '../../src/types/storage';
import {
  MATH_MODULES,
  buildModuleBlastQueue,
  blastQuestionWeight,
  weightedBlastShuffle,
} from '../../src/lib/roiEngine';
import {
  computeModuleStats,
  moduleBlastWeight,
  orderBlastModules,
  pickRecommendedUnmasteredModule,
} from '../../src/lib/specialStats';

const ROOT = path.resolve(__dirname, '../..');
const mathQuestions: Question[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/math_questions.json'), 'utf-8'),
);

const prog = (over: Partial<QuestionProgress> = {}): QuestionProgress => ({
  questionId: over.questionId ?? 'x',
  mastery: 0,
  attempts: 0,
  correctCount: 0,
  streak: 0,
  inKillPool: false,
  lastAnsweredAt: 0,
  nextReviewAt: 0,
  notes: [],
  ...over,
});

const mini = (id: string): Question => ({ id } as unknown as Question);

describe('专项优先练已暴露的薄弱考点', () => {
  const question=(id:string,stem:string,questionType:Question['questionType']='choice'): Question=>({
    ...mathQuestions[0],subject:'math',moduleId:'math_limit',id,stem,questionType,routineId:undefined,
  })
  const rows=[
    question('done','已会的极限'),
    question('other','函数定义域'),
    question('same-topic','极限填空','fill'),
    question('same-format','极限选择'),
    question('wrong','有错的极限'),
  ]
  const progress={
    done:prog({attempts:1,correctCount:1,mastery:1}),
    wrong:prog({attempts:1,inKillPool:true,mastery:.5}),
  }
  it('随机值偏向已掌握也不能跨优先级抢跑，错题之后先练同考点同题型',()=>{
    const values=[.999,.9,.5,.4,.001]
    const out=weightedBlastShuffle(rows,progress,()=>values.shift()!)
    expect(out.map(q=>q.id)).toEqual(['wrong','same-format','same-topic','other','done'])
  })
  it('只在当前范围取题，重洗保留已掌握题，年份顺序不受优先级影响',()=>{
    const filt={moduleId:'math_limit',topicId:'limit'}
    const bank=rows.map((q,i)=>({...q,year:2020+i}))
    const year=buildModuleBlastQueue('math',bank,progress,filt)
    expect(year.map(q=>q.id)).toEqual(['done','same-topic','same-format','wrong'])
    for(let i=0;i<20;i++){
      const out=buildModuleBlastQueue('math',bank,progress,{...filt,weighted:true})
      expect(out.map(q=>q.id)).toEqual(['wrong','same-format','same-topic','done'])
    }
    const pending=buildModuleBlastQueue('math',bank,progress,{...filt,weighted:true,unmasteredOnly:true})
    expect(pending.map(q=>q.id)).toEqual(['wrong','same-format','same-topic'])
  })
  it('已掌握专项仅在未掌握专项之后出现，切换年均占分排序仍可独立处理',()=>{
    const {stats}=computeModuleStats(MATH_MODULES,mathQuestions,mathQuestions,{},'math')
    const done={...stats[0],masteredCount:stats[0].practiceCount}
    const values=[.9999,.001]
    expect(orderBlastModules([done,stats[1]],()=>values.shift()!).map(s=>s.id)).toEqual([stats[1].id,done.id])
  })
})

describe('3.17.1 专项训练：未掌握优先 + 加权洗牌', () => {
  it('① 打开即定位未掌握专项：推荐目标必为未掌握，全部掌握时为 null', () => {
    const firstModule = MATH_MODULES[0].id;
    const progressMap: Record<string, QuestionProgress> = {};
    // 把第一个专项全部掌握，其余专项保持未掌握
    for (const q of mathQuestions.filter((q) => q.moduleId === firstModule)) {
      progressMap[q.id] = prog({ questionId: q.id, mastery: 1, attempts: 1, correctCount: 1, streak: 1 });
    }
    const { stats } = computeModuleStats(MATH_MODULES, mathQuestions, mathQuestions, progressMap, 'math');
    const rec = pickRecommendedUnmasteredModule(stats);
    expect(rec).not.toBeNull();
    expect(rec!.practiceCount).toBeGreaterThan(rec!.masteredCount);
    expect(rec!.id).not.toBe(firstModule);

    // 全部掌握 → 无推荐
    const allMastered: Record<string, QuestionProgress> = {};
    for (const q of mathQuestions) allMastered[q.id] = prog({ questionId: q.id, mastery: 1 });
    const full = computeModuleStats(MATH_MODULES, mathQuestions, mathQuestions, allMastered, 'math');
    expect(pickRecommendedUnmasteredModule(full.stats)).toBeNull();
  });

  it('② 两次打开顺序不同（洗牌生效），且都是同一批题的排列', () => {
    const moduleId = MATH_MODULES[0].id;
    const list = mathQuestions.filter((q) => q.moduleId === moduleId);
    expect(list.length).toBeGreaterThan(10);
    const a = weightedBlastShuffle(list, {});
    const b = weightedBlastShuffle(list, {});
    const idsA = a.map((q) => q.id);
    const idsB = b.map((q) => q.id);
    expect(idsA).not.toEqual(idsB);
    // 不重不漏
    expect([...idsA].sort()).toEqual(list.map((q) => q.id).sort());
    expect([...idsB].sort()).toEqual(list.map((q) => q.id).sort());
    expect(new Set(idsA).size).toBe(list.length);
  });

  it('③ 权重生效：错题/未掌握优先，已掌握降权（恒定 rng 下按权重确定排序）', () => {
    const qWrong = mini('wrong');
    const qFresh = mini('fresh');
    const qMastered = mini('mastered');
    const pm: Record<string, QuestionProgress> = {
      wrong: prog({ questionId: 'wrong', mastery: 0, attempts: 3, correctCount: 0, inKillPool: true }),
      mastered: prog({ questionId: 'mastered', mastery: 1, attempts: 1, correctCount: 1, streak: 3 }),
    };
    expect(blastQuestionWeight(qWrong, pm.wrong)).toBeGreaterThan(blastQuestionWeight(qFresh, undefined));
    expect(blastQuestionWeight(qFresh, undefined)).toBeGreaterThan(blastQuestionWeight(qMastered, pm.mastered));
    const shuffled = weightedBlastShuffle([qMastered, qFresh, qWrong], pm, () => 0.5);
    expect(shuffled.map((q) => q.id)).toEqual(['wrong', 'fresh', 'mastered']);
  });

  it('④ 不重不漏：weightedBlastShuffle 与 orderBlastModules 均为原集合的排列', () => {
    const list = mathQuestions.slice(0, 40);
    const out = weightedBlastShuffle(list, {});
    expect(out).toHaveLength(list.length);
    expect(out.map((q) => q.id).sort()).toEqual(list.map((q) => q.id).sort());

    const firstModule = MATH_MODULES[0].id;
    const pm: Record<string, QuestionProgress> = {};
    for (const q of mathQuestions.filter((q) => q.moduleId === firstModule)) {
      pm[q.id] = prog({ questionId: q.id, mastery: 1 });
    }
    const { stats } = computeModuleStats(MATH_MODULES, mathQuestions, mathQuestions, pm, 'math');
    const ordered = orderBlastModules(stats, () => 0.5);
    expect(ordered.map((s) => s.id).sort()).toEqual(stats.map((s) => s.id).sort());
    // 恒定 rng 下未掌握专项整体排在已掌握专项之前
    const firstMasteredIdx = ordered.findIndex((s) => s.id === firstModule);
    const lastUnmasteredIdx = ordered.map((s, i) => ({ s, i })).filter((x) => x.s.practiceCount > x.s.masteredCount).pop()!.i;
    expect(lastUnmasteredIdx).toBeLessThan(firstMasteredIdx);
    expect(moduleBlastWeight(stats.find((s) => s.id === firstModule)!)).toBeLessThan(
      moduleBlastWeight(ordered.find((s) => s.practiceCount > s.masteredCount)!),
    );
  });

  it('buildModuleBlastQueue：weighted 开关切换洗牌/年份顺序，过滤条件不变（向后兼容）', () => {
    const moduleId = MATH_MODULES[0].id;
    const base = { moduleId, yearOrder: 'desc' as const };
    const yearOrdered = buildModuleBlastQueue('math', mathQuestions, {}, base);
    for (let i = 1; i < yearOrdered.length; i++) {
      expect(yearOrdered[i - 1].year >= yearOrdered[i].year).toBe(true);
    }
    const shuffled = buildModuleBlastQueue('math', mathQuestions, {}, { ...base, weighted: true });
    expect(shuffled.map((q) => q.id).sort()).toEqual(yearOrdered.map((q) => q.id).sort());
    expect(shuffled.every((q) => q.moduleId === moduleId)).toBe(true);
  });
});

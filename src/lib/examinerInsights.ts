import type { Question, RoiTier } from '../types/question';
import { getRoutineById, inferFallbackRoutineId } from '../data/routines';

export interface ExaminerInsight {
  /** 2–4 specific syllabus knowledge points tested by this exact question */
  knowledgePoints: string[];
  /** Examiner positioning badge based on ROI tier */
  roleBadge: string;
  /** Why the exam author wrote this question & what core ability is evaluated */
  examinerIntent: string;
  /** The exact trap or distractor planted by the exam author */
  plantedTrap: string;
  /** Concrete gap-check advice tied to these exact knowledge points */
  gapCheckAdvice: string;
  /** Linked secondary routine ID */
  routineId: string;
  /** Linked secondary routine title */
  routineTitle: string;
}

interface ConceptRule {
  label: string;
  pattern: RegExp;
}

const MATH_CONCEPT_RULES: readonly ConceptRule[] = [
  { label: '复合函数定义域', pattern: /复合函数.*定义域|定义域.*(?:内层|外层|复合)|f\([^x)]+.*定义域/i },
  { label: '定义域限制条件（根号/对数/分母）', pattern: /定义域|真数.*>\s*0|偶次根号|分母不为/i },
  { label: '反函数求解与定义域', pattern: /反函数/i },
  { label: '函数奇偶性判定', pattern: /奇函数|偶函数|奇偶性/i },
  { label: '函数有界性判定', pattern: /有界|无界|上下界|天花板和地板/i },
  { label: '无穷大与振荡函数辨析', pattern: /振荡|sin\s*\\frac\{1\}|cos\s*\\frac\{1\}|x\s*\\cos|x\s*\\sin/i },
  { label: '函数单调性与周期性', pattern: /单调递增|单调递减|周期函数|最小正周期/i },
  { label: '无穷小阶的比较', pattern: /高阶无穷小|低阶无穷小|同阶|比阶|等价无穷小/i },
  { label: '等价无穷小替换', pattern: /等价无穷小|\\sim|替换成/i },
  { label: '抓大头（最高次幂极限）', pattern: /抓大头|最高次幂|x\s*\\to\s*(?:\\infty|\+\\infty|-\\infty)|x→∞/i },
  { label: '根式有理化与因式分解', pattern: /有理化|共轭|因式分解|约去零因子/i },
  { label: '1^∞ 型重要极限', pattern: /1\^\\infty|1\^∞|两个重要极限|底数.*指数|重要极限/i },
  { label: '洛必达法则求未定式', pattern: /洛必达|L'H|分子分母同时求导/i },
  { label: '分段点左右极限与连续性', pattern: /左右极限|左极限|右极限|连续点|在.*连续|分段函数/i },
  { label: '间断点分类（可去/跳跃/无穷）', pattern: /间断点|可去间断点|跳跃间断点|第二类间断点/i },
  { label: '水平与垂直渐近线', pattern: /渐近线/i },
  { label: '导数定义凑型与可导性', pattern: /导数定义|可导|增量比|\\Delta x|h\s*\\to\s*0/i },
  { label: '复合函数链式求导', pattern: /链式法则|复合求导|由外向内求导/i },
  { label: '隐函数求导法', pattern: /隐函数|两边对\s*\$?x\$?\s*求导/i },
  { label: '参数方程求导', pattern: /参数方程|\\frac\{dy\/dt\}|对\s*\$?t\$?\s*求导/i },
  { label: '对数求导法（幂指函数）', pattern: /对数求导|两边取对数|幂指函数/i },
  { label: '切线与法线方程', pattern: /切线|法线|切点斜率/i },
  { label: '函数微分与高阶导数', pattern: /微分|dy\s*=|二阶导|高阶导|n阶导/i },
  { label: '单调区间与极值最值', pattern: /极值|极大值|极小值|驻点|单调区间|最大值|最小值/i },
  { label: '曲线凹凸性与拐点', pattern: /凹凸|凹区间|凸区间|拐点/i },
  { label: '原函数概念与性质', pattern: /原函数/i },
  { label: '第一换元（凑微分）积分', pattern: /凑微分|第一换元|基本积分公式/i },
  { label: '分部积分（反对幂三指）', pattern: /分部积分|反对幂三指/i },
  { label: '根式/三角换元与有理分式', pattern: /三角换元|根式换元|有理分式|拆项|配方法/i },
  { label: '定积分对称性（偶倍奇零）', pattern: /偶倍奇零|对称区间|奇函数.*积分为\s*0/i },
  { label: '定积分牛顿-莱布尼茨公式', pattern: /牛顿|莱布尼茨|上下限|定积分/i },
  { label: '变上限积分求导', pattern: /变上限|积分上限函数|\\int_\{[^}]+\}\^\{[^}]*x/i },
  { label: '反常（广义）积分敛散性', pattern: /反常积分|广义积分|无穷限积分/i },
  { label: '定积分求平面图形面积', pattern: /平面图形|围成的面积|所围.*面积/i },
  { label: '定积分求旋转体体积', pattern: /旋转体|绕\s*\$?[xy]\$?\s*轴旋转|体积/i },
  { label: '可分离变量微分方程', pattern: /分离变量/i },
  { label: '一阶线性微分方程通解', pattern: /一阶线性|通解公式|积分因子|齐次微分方程/i },
  { label: '二阶常系数微分方程（特征根/特解）', pattern: /特征方程|特征根|二阶常系数|特解|齐次通解/i },
  { label: '多元函数偏导数与全微分', pattern: /偏导|全微分|\\partial|dz\s*=/i },
  { label: '多元复合/隐函数求偏导', pattern: /多元复合|隐函数.*偏导/i },
  { label: '二元函数极值判定', pattern: /二元.*极值|AC\s*-\s*B\^2|无条件极值|条件极值/i },
  { label: '二重积分直角坐标定限与换序', pattern: /二重积分|交换积分次序|先\s*y\s*后\s*x|先\s*x\s*后\s*y/i },
  { label: '二重积分极坐标转换', pattern: /极坐标|r\s*dr\s*d\\theta|x\^2\+y\^2/i },
  { label: '空间向量点乘与垂直判定', pattern: /点乘|数量积|垂直|夹角/i },
  { label: '空间向量叉乘与法向量', pattern: /叉乘|向量积|法向量|平行四边形面积/i },
  { label: '空间平面与直线方程', pattern: /平面方程|直线方程|方向向量|点向式|点法式/i },
  { label: '点到平面距离与旋转曲面', pattern: /点到平面|旋转曲面|母线/i },
  { label: '常数项级数敛散性判别', pattern: /比值判别|比较判别|p-?级数|几何级数|调和级数|必要条件/i },
  { label: '交错级数与绝对/条件收敛', pattern: /莱布尼茨|交错级数|绝对收敛|条件收敛/i },
  { label: '幂级数收敛半径与收敛域', pattern: /收敛半径|收敛域|端点敛散|阿贝尔/i },
  { label: '幂级数展开与和函数', pattern: /麦克劳林|泰勒展开|逐项求导|逐项积分|和函数/i },
  { label: '零点存在与中值定理证明', pattern: /零点定理|罗尔|拉格朗日|柯西|中值定理|辅助函数/i },
  { label: '曲线积分与格林公式', pattern: /曲线积分|格林公式|路径无关|\\oint/i },
];

const ENG_CONCEPT_RULES: readonly ConceptRule[] = [
  { label: '定语从句关系词', pattern: /定语从句|非限制性定语|which|who|whom|whose|where|when/i },
  { label: '名词性从句（主/宾/表/同位）', pattern: /名词性从句|宾语从句|主语从句|表语从句|同位语从句/i },
  { label: '状语从句连词逻辑', pattern: /状语从句|让步|条件状语|时间状语|原因状语|结果状语/i },
  { label: '非谓语动词（to do / doing / done）', pattern: /非谓语|现在分词|过去分词|动名词|不定式/i },
  { label: '虚拟语气与倒退时态', pattern: /虚拟语气|should\s*省略|与现在事实相反|与过去事实相反|wish|if only|would rather/i },
  { label: '动词时态呼应', pattern: /时态|完成时|进行时|一般过去|一般将来|主将从现/i },
  { label: '主被动语态判定', pattern: /被动语态|主动语态|被动|be\s*\+\s*过去分词/i },
  { label: '主谓一致原则', pattern: /主谓一致|就近原则|就远原则|单数谓语|复数谓语/i },
  { label: '倒装句与强调句型', pattern: /倒装|强调句|It is.*that|否定词前置|only\s*位于句首/i },
  { label: '反意疑问句', pattern: /反意疑问/i },
  { label: '动词短语搭配辨析', pattern: /动词短语|固定短语|短语辨析|break|take|put|turn|look|give|set|make|come|get/i },
  { label: '固定介词搭配', pattern: /介词搭配|固定介词|固定搭配/i },
  { label: '词义与近义词辨析', pattern: /词义辨析|近义词|形近词|语义/i },
  { label: '形容词/副词与比较结构', pattern: /形容词|副词|比较级|最高级|enough|too.*to|so.*that|such.*that/i },
  { label: '代词指代与名词单复数', pattern: /代词|单复数|不可数名词|所有格|反身代词/i },
  { label: '冠词与固定表达', pattern: /冠词|定冠词|不定冠词/i },
  { label: '平行结构与连词冗余', pattern: /平行结构|并列连词|冗余|重复连词|although.*but|because.*so/i },
  { label: '细节定位与同义替换', pattern: /细节|原文定位|同义替换|定位句|正误判断/i },
  { label: '主旨大意与标题归纳', pattern: /主旨|大意|最佳标题|中心思想|主要讲/i },
  { label: '逻辑推理与排除过度推断', pattern: /推理|推断|infer|imply|conclude/i },
  { label: '语境词义猜测', pattern: /词义猜测|划线词|underlined|refer to|指代/i },
  { label: '作者态度与文章出处', pattern: /态度|语气|attitude|tone|出处|体裁/i },
  { label: '完形上下文复现与转折', pattern: /上下文|复现|前后句逻辑|转折|因果/i },
  { label: '十选五词性预判与配对', pattern: /词性|十选五|选词填空|缺动词|缺名词|缺形容词|缺副词/i },
  { label: '英译汉长难句切分与词义贴合', pattern: /句子切分|英译汉|长难句|忠实原意|译文/i },
  { label: '汉译英主干搭建与核心句型', pattern: /汉译英|形式主语|无灵主语|必背词组|核心句型/i },
  { label: '应用文格式与要点覆盖', pattern: /书信|应用文|申请信|建议信|邀请信|通知|称呼|落款/i },
  { label: '议论文三段结构与高分衔接', pattern: /议论文|现象观点|模板句|三段|论点/i },
];

const ROUTINE_FALLBACK_POINTS: Record<string, string[]> = {
  math_limit_domain: ['函数定义域限制条件', '复合函数与奇偶/反函数性质'],
  math_limit_rational: ['抓大头（最高次幂极限）', '根式有理化与因式分解'],
  math_limit_equiv: ['等价无穷小替换', '乘除因子与加减抵消边界'],
  math_limit_one_inf: ['1^∞ 型未定式识别', '两个重要极限转化公式'],
  math_limit_cont_disc: ['分段点左右极限判定', '间断点类型分类'],
  math_limit_asymptote: ['无穷小阶的比较', '水平与垂直渐近线排查'],
  math_deriv_def: ['导数定义式凑型', '可导与连续的关系'],
  math_deriv_composite: ['复合函数链式求导', '隐函数/参数方程求导'],
  math_deriv_tangent: ['切线与法线方程', '微分与高阶导数计算'],
  math_deriv_extrema: ['单调区间与极值最值', '凹凸性与拐点判定'],
  math_deriv_lhopital: ['洛必达法则适用条件', '导数工具化简极限/不等式'],
  math_int_subst: ['基本积分公式与原函数', '第一换元（凑微分）积分'],
  math_int_parts_trig: ['分部积分（反对幂三指）', '根式换元与有理分式拆项'],
  math_int_def_sym: ['定积分对称性（偶倍奇零）', '绝对值分段与定积分计算'],
  math_int_var_limit: ['变上限积分求导公式', '反常积分敛散性判定'],
  math_int_geom: ['定积分求平面图形面积', '定积分求旋转体体积'],
  math_ode_first: ['可分离变量微分方程', '一阶线性微分方程通解'],
  math_ode_second: ['二阶常系数特征方程求根', '非齐次特解形式设定'],
  math_multi_partial: ['多元函数偏导数与全微分', '隐函数偏导与二元极值'],
  math_multi_double: ['二重积分区域画图定限', '交换积分次序与极坐标转换'],
  math_vec_ops: ['空间向量坐标运算', '点乘（垂直/夹角）与叉乘'],
  math_vec_geom: ['空间平面与直线方程', '点到平面距离与旋转曲面'],
  math_series_conv: ['常数项级数敛散判别', '交错级数绝对/条件收敛'],
  math_series_power: ['幂级数收敛半径与端点域', '常见函数麦克劳林展开'],
  math_proof_mvt: ['零点存在与三大中值定理', '辅助函数构造思路'],
  math_curve_green: ['对弧长/对坐标曲线积分', '格林公式与路径无关条件'],
  eng_grammar_clause: ['三大从句类型判定', '关系词与连接词辨析'],
  eng_grammar_nonfinite: ['谓语与非谓语区分', 'doing/done/to do 逻辑主被动'],
  eng_grammar_tense_subj: ['时间线索与动词时态呼应', '虚拟语气倒退规则'],
  eng_grammar_inversion_emph: ['特殊句式（倒装/强调）', '主谓一致与反意疑问'],
  eng_vocab_collocation: ['高频词义与短语辨析', '固定介词与语境匹配'],
  eng_reading_detail: ['题干关键词定位原文', '同义替换与正误核验'],
  eng_reading_infer_main: ['段落首尾句主旨归纳', '依据原文的适度逻辑推理'],
  eng_reading_attitude: ['情感词判断作者态度', '文体特征与文章出处'],
  eng_cloze_context: ['完形上下文线索复现', '句间逻辑关系（转折/因果）'],
  eng_cloze_collocation: ['完形词汇语境辨析', '高频动词/介词固定搭配'],
  eng_banked_cloze: ['十选五空位词性预判', '备选词分类与语意回代'],
  eng_trans_choice: ['长难句主干与修饰切分', '关键词译义与选项排雷'],
  eng_ec_collocation: ['固定搭配与介冠词误用', '形容词与副词混用排查'],
  eng_ec_nonfinite: ['句子谓语数量核对', '非谓语主被动形态纠错'],
  eng_ec_pronoun_noun: ['代词指代单复数一致', '可数/不可数名词形态'],
  eng_ec_conj_parallel: ['并列平行结构对称', '连词逻辑与冗余排查'],
  eng_ec_tense_voice: ['上下文时态一致性', '主被动语态核查'],
  eng_ec_clause_agree_subj: ['从句引导词错用排查', '主谓一致与虚拟语气纠错'],
  eng_trans_ce_clause: ['汉译英主干提炼与从句衔接', '核心时态与比较句型'],
  eng_trans_ce_pattern: ['形式主语 It 与被动转化', '高频核心短语准确表达'],
  eng_writing_argument: ['议论文审题立意与三段结构', '观点论证与高级衔接表达'],
  eng_writing_letter: ['应用文格式规范（称呼/落款）', '要点完整覆盖与得体句型'],
};

const ROI_ROLE_BADGE: Record<RoiTier, string> = {
  T0: 'T0 必拿基础分 · 命题人送分稳盘点',
  T1: 'T1 核心提分区 · 冲刺 120 分的关键拿分点',
  T2: 'T2 区分度考点 · 拉开中上游分差的进阶点',
  T3: 'T3 高难筛选点 · 压轴区分（先保步骤分）',
};

function extractAnalysisBlock(analysis: string, tagNames: string[]): string | null {
  if (!analysis) return null;
  const lines = analysis.split('\n');
  let active = false;
  const collected: string[] = [];

  for (const line of lines) {
    const m = line.match(/^\s*【([^】]+)】\s*(.*)$/);
    if (m) {
      if (active) break;
      const tag = m[1].trim();
      if (tagNames.includes(tag)) {
        active = true;
        if (m[2]?.trim()) collected.push(m[2].trim());
      }
    } else if (active) {
      if (line.trim()) collected.push(line.trim());
    }
  }

  const joined = collected.join(' ').trim();
  return joined.length > 0 ? joined : null;
}

function trimSentence(text: string, maxLen = 115): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  // Prefer ending at a Chinese sentence boundary without cutting LaTeX $...$ in half
  const slice = clean.slice(0, maxLen);
  const dollarCount = (slice.match(/\$/g) || []).length;
  if (dollarCount % 2 === 1) {
    const nextDollar = clean.indexOf('$', maxLen);
    if (nextDollar !== -1 && nextDollar < maxLen + 45) {
      return `${clean.slice(0, nextDollar + 1)}…`;
    }
    const prevDollar = slice.lastIndexOf('$');
    if (prevDollar > 20) {
      return `${clean.slice(0, prevDollar).trim()}…`;
    }
  }
  const lastPunct = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('；'), slice.lastIndexOf('！'));
  if (lastPunct >= Math.floor(maxLen * 0.55)) {
    return slice.slice(0, lastPunct + 1);
  }
  return `${slice}…`;
}

export function getExaminerInsight(question: Question): ExaminerInsight {
  const routineId = question.routineId || inferFallbackRoutineId(question);
  const routine = getRoutineById(routineId);
  const isMath = question.subject === 'math';

  // Match strictly against THIS question's own stem/analysis/cheatTip/subTag
  // (never routine.title, which covers broader sibling topics)
  const haystack = [
    question.stem,
    question.analysis,
    question.cheatTip,
    question.subTag ?? '',
  ].join('\n');

  const rules = isMath ? MATH_CONCEPT_RULES : ENG_CONCEPT_RULES;
  const matched: string[] = [];

  if (question.subTag) {
    matched.push(`短文改错·${question.subTag}`);
  }

  for (const rule of rules) {
    if (rule.pattern.test(haystack) && !matched.includes(rule.label)) {
      matched.push(rule.label);
      if (matched.length >= 4) break;
    }
  }

  const fallbacks = ROUTINE_FALLBACK_POINTS[routineId] ?? [question.moduleName];
  for (const fb of fallbacks) {
    if (matched.length >= 2) break;
    if (!matched.includes(fb)) {
      matched.push(fb);
    }
  }

  const knowledgePoints = matched.slice(0, 4);

  // Build authentic Examiner Intent
  const intentLead = extractAnalysisBlock(question.analysis, [
    '一句话题意',
    '白话点拨',
    '错因拆解',
    '审题拆解',
    '选词思路',
    '这题考啥',
  ]);

  const kpSummary = knowledgePoints.slice(0, 2).join('」与「');
  const posDesc = question.simulated
    ? `原创模拟第 ${question.number} 题（${question.score}分）`
    : `${question.year}年真题第 ${question.number} 题（${question.score}分）`;

  let examinerIntent: string;
  if (intentLead) {
    examinerIntent = `这道 ${posDesc} 的核心出题意图，是通过「${kpSummary}」检验你对【${question.moduleName}】的实战识别力。${trimSentence(intentLead, 110)}`;
  } else if (routine) {
    examinerIntent = `这道 ${posDesc} 属于【${question.moduleName}】中的高频母题「${routine.title}」，出题人重点考查「${kpSummary}」的快速识别与规范运用。`;
  } else {
    examinerIntent = `这道 ${posDesc} 重点考查【${question.moduleName}】下的「${kpSummary}」，检验基础概念与题型条件反射。`;
  }

  // Extract Planted Trap directly from question analysis or routine traps
  const rawTrap =
    extractAnalysisBlock(question.analysis, ['易错提醒', '避坑对比', '同类搭配与口诀']) ??
    routine?.traps[0] ??
    '注意审清题干限定条件、符号细节与干扰项偷换概念。';
  const plantedTrap = trimSentence(rawTrap, 125);

  // Actionable gap-check advice
  const gapCheckAdvice =
    question.roiTier === 'T3'
      ? `本题属高难筛选题，查漏重点放在「${knowledgePoints[0]}」的起手式与步骤拿分，切勿考场死磕耗光时间。`
      : `若本题做错或犹豫，说明「${knowledgePoints.slice(0, 2).join(' / ')}」尚未形成条件反射，建议点开下方母题套路复盘并刷 3–5 道同类真题补漏。`;

  return {
    knowledgePoints,
    roleBadge: ROI_ROLE_BADGE[question.roiTier],
    examinerIntent,
    plantedTrap,
    gapCheckAdvice,
    routineId,
    routineTitle: routine?.title ?? question.moduleName,
  };
}

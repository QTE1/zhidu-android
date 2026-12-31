import {MATH_CHEATSHEETS, ENG_CHEATSHEETS} from '../data/cheatsheets'
import type {Question} from '../types/question'

// Every card / routine points to one verified bank row by full question id.
// No synthetic questions or answers; the year/number/answer are checked
// against the corpus in tests/unit/cheatsheetExamples.test.ts.
export interface ExampleLink {
  id: string;
  condition: string;
}

const mathLinks: Record<string, ExampleLink[]> = {
  math_limit: [
    {id:'math_2012_q03', condition:'把对数内的增量看成整体，先确认它趋于零。'},
    {id:'math_2012_q41', condition:'正切和正弦的一次项相消，先化成乘积，再比较三次项。'},
    {id:'math_2011_q31', condition:'底数趋于 1 且在邻域内为正，指数的绝对值趋于无穷。'},
    {id:'math_2018_q05', condition:'分母为零时先约去公因子，再分别比较极限和原函数值。'},
    {id:'math_2012_q06', condition:'分界点两侧分别去掉绝对值，比较左右差商。'},
  ],
  math_deriv: [
    {id:'math_2010_q06', condition:'凑成函数增量除以自变量增量，分母须同步乘除 3。'},
    {id:'math_2010_q34', condition:'先确认横坐标对参数的导数非零，二阶求导后还要再除一次。'},
    {id:'math_2012_q51', condition:'底数为正，先取自然对数再求导，最后比较整数点。'},
    {id:'math_2010_q13', condition:'二阶导数为零只给出候选点，还要检查两侧是否变号。'},
    {id:'math_2022_q11', condition:'先看有限奇点，再比较无穷远处的最高次项。'},
  ],
  math_integral: [
    {id:'math_2012_q13', condition:'从反正弦的原函数反推被积函数，注意常数项。'},
    {id:'math_2011_q44', condition:'多项式求导降次，指数函数反复积分形式不变。'},
    {id:'math_2017_q05', condition:'被积函数在考察点连续，上限等于自变量时直接代入。'},
    {id:'math_2010_q17', condition:'检查区间关于零对称、被积函数可积，再判断奇偶性。'},
    {id:'math_2010_q51', condition:'先找交点并划分上下边界，求体积时使用半径的平方。'},
  ],
  math_ode: [
    {id:'math_2015_q39', condition:'把含因变量的因子移到左边，确认分离时没有漏掉常数解。'},
    {id:'math_2012_q36', condition:'把方程化为标准一阶线性形式，再由初始条件确定常数。'},
    {id:'math_2010_q49', condition:'先写特征方程，重根时第二个线性无关解要乘自变量。'},
    {id:'math_2011_q45', condition:'先看右端指数是否对应特征根，再确定待定系数的形式。'},
  ],
  math_multi: [
    {id:'math_2011_q39', condition:'函数可微时，沿给定方向先将方向向量单位化，再与梯度点乘。'},
    {id:'math_2010_q37', condition:'分别把另一个变量视为常数求偏导，再代入指定点。'},
    {id:'math_2010_q46', condition:'偏导同时为零时得到驻点，再检查二阶导数组成的判别式。'},
    {id:'math_2011_q26', condition:'先画边界，改用另一方向的切片确定上下限。'},
    {id:'math_2010_q48', condition:'圆域和被积函数都可用半径表示，面积元要多乘一个半径。'},
  ],
  math_vector: [
    {id:'math_2011_q20', condition:'同时垂直于两个不平行方向时，可取叉积，再用点积检验。'},
    {id:'math_2010_q36', condition:'平面写成一般式，分子取绝对值，分母取法向量的模。'},
    {id:'math_2010_q45', condition:'从两个平面的法向量得到交线方向，再代入给定点。'},
    {id:'math_2018_q17', condition:'绕纵轴旋转时，母线上到轴的距离变为平面内的径向距离。'},
  ],
  math_series: [
    {id:'math_2012_q40', condition:'与调和级数比较，注意极限比较法要求尾项为正。'},
    {id:'math_2013_q50', condition:'先对通项绝对值作比值判别，等于 1 时另查端点。'},
    {id:'math_2012_q50', condition:'先找以 2 为中心的开区间，再分别代入左右端点。'},
    {id:'math_2010_q40', condition:'将通项与指数函数的麦克劳林展开逐项对照。'},
  ],
  math_proof_curve: [
    {id:'math_2011_q53', condition:'把相等问题改写成差函数的零点，核对连续性和端点异号。'},
    {id:'math_2010_q52', condition:'将待证导数右边积分构造辅助函数，检查端点值相同。'},
    {id:'math_2010_q38', condition:'验证闭曲线取正向、区域内偏导连续，再用格林公式。'},
  ],
  math_shortcuts: [
    {id:'math_2023_q03', condition:'分别从正负方向考察指数，不能把两侧无穷大混为一谈。'},
    {id:'math_2018_q36', condition:'先提取指数主项，剩余项与线性量比较增长速度。'},
    {id:'math_2010_q17', condition:'分子为奇函数，分母为不为零的偶函数，积分区间对称。'},
    {id:'math_2022_q53', condition:'体积中出现正弦平方的积分，利用对称性化为四分之一周期。'},
    {id:'math_2010_q19', condition:'无穷区间看尾部的幂次，有限奇点则检查局部可积性。'},
    {id:'math_2010_q33', condition:'四次多项式求四阶导时只需保留最高次项。'},
    {id:'math_2010_q41', condition:'分项使用等价无穷小与变上限积分，注意上下限尺度不同。'},
  ],
  math_graphs: [
    {id:'math_2011_q09', condition:'反正弦和反余弦都取主值，先限制定义域。'},
    {id:'math_2020_q46', condition:'令正切为新变量，用正割平方与正切平方的关系换元。'},
    {id:'math_2018_q36', condition:'先用对数积的性质把大指数项单独拆出。'},
    {id:'math_2023_q03', condition:'分界点处先分别画出左右两支的极限趋势。'},
    {id:'math_2018_q07', condition:'反正切两侧极限虽不同，但它有界，乘无穷小仍趋零。'},
    {id:'math_2012_q06', condition:'绝对值除以自变量在原点的左右极限分别处理。'},
    {id:'math_2011_q04', condition:'正弦值有界，使用夹逼定理，不能直接对振荡项取极限。'},
    {id:'math_2015_q11', condition:'尖点处比较一侧导数，连续不一定可导。'},
    {id:'math_2010_q13', condition:'从曲线的凹凸变化判断拐点，最后求纵坐标。'},
    {id:'math_2010_q26', condition:'把圆的方程配成标准式，先定位圆心，再判断积分区域。'},
    {id:'math_2014_q13', condition:'分母趋零、分子不趋零时检查铅直渐近线。'},
  ],
  math_jiang_tricks: [
    {id:'math_2012_q41', condition:'低阶项抵消时保留到第一个不抵消的幂次。'},
    {id:'math_2013_q41', condition:'先通分，再将对数展开到二次项。'},
    {id:'math_2021_q45', condition:'根式换元后分子次数不低于分母，先做多项式除法。'},
    {id:'math_2012_q35', condition:'分母能分解成互异一次因式，分项求系数再积分。'},
    {id:'math_2015_q28', condition:'令直线段参数从 0 到 1 变化，弧长微元也要一起换。'},
    {id:'math_2011_q44', condition:'把多项式逐次求导到零，逐次积分指数，符号正负交替。'},
    {id:'math_2021_q42', condition:'直线与曲线之差趋于零，先除多项式再比较系数。'},
    {id:'math_2017_q44', condition:'先认出半角的余弦平方，再用倍角关系降幂。'},
  ],
}

const engLinks: Record<string, ExampleLink[]> = {
  eng_reading: [
    {id:'eng_2010_q62', condition:'定位题干关键词回原文，选同义改写项 C。'},
    {id:'eng_2018_q67', condition:'选项含 must 等绝对词须回原文核实，答案 B。'},
    {id:'eng_2010_q61', condition:'主旨题抓首尾段与高频词，中心对象选 D。'},
    {id:'eng_2021_q41', condition:'判断题紧扣原句，同义成立选 A(True)。'},
  ],
  eng_fast_score: [
    {id:'eng_2021_q54', condition:'先判词性再对照中文锁定，空格选 B。'},
    {id:'eng_2021_q51', condition:'冠词/介词后找名词，空格选 H。'},
    {id:'eng_2021_q46', condition:'查否定、时态与漏译，排错选 D。'},
  ],
  eng_error: [
    {id:'eng_2011_q91', condition:'及物动词后多余介词，B 改为 to。'},
    {id:'eng_2011_q94', condition:'独立主格非谓语，B 改为 being。'},
  ],
  eng_trans_ce: [
    {id:'eng_2010_q81', condition:'套「……is one of the symbols of...」句型。'},
    {id:'eng_2010_q82', condition:'套「No matter how + 形容词」让步句型。'},
  ],
  eng_writing: [
    {id:'eng_2014_q101', condition:'三段式：表态—两点论证—总结呼吁。'},
    {id:'eng_2010_q101', condition:'书信先写来意、请求安排，再礼貌收尾。'},
  ],
  eng_cloze: [
    {id:'eng_2010_q41', condition:'先看上下文复现与搭配，空格选 C。'},
    {id:'eng_2010_q43', condition:'固定搭配 the way，空格选 A。'},
  ],
  eng_legacy_grammar: [
    {id:'eng_2010_q15', condition:'从句缺宾语用关系代词 on which，选 A。'},
    {id:'eng_2010_q05', condition:'介词后固定搭配用 doing，选 D。'},
  ],
}

const routineLinks: Record<string, ExampleLink> = {
  math_limit_domain: {id:'math_2010_q01', condition:'列定义域限制取交集，复合函数壳内整体进范围，答案 D。'},
  math_limit_rational: {id:'math_2018_q03', condition:'抓最高次幂比系数，答案 B。'},
  math_limit_equiv: {id:'math_2015_q08', condition:'x−sin x ∼ x³/6，答案 A。'},
  math_limit_one_inf: {id:'math_2017_q43', condition:'底减 1 乘指数取极限作 e 的指数，得 e⁶。'},
  math_limit_cont_disc: {id:'math_2010_q04', condition:'分段点左右分别算极限，判为可去间断点 A。'},
  math_limit_asymptote: {id:'math_2018_q10', condition:'无穷远比最高次得水平渐近线，答案 A。'},
  math_deriv_def: {id:'math_2010_q06', condition:'凑增量 h 乘系数 (a−b)/c，答案 D。'},
  math_deriv_composite: {id:'math_2010_q08', condition:'外层求导保留内层再乘内层导数，答案 B。'},
  math_deriv_tangent: {id:'math_2010_q07', condition:'切点导数作斜率写点斜式，答案 A。'},
  math_deriv_extrema: {id:'math_2010_q11', condition:'偶函数求导翻奇偶，结合二阶号判断，答案 D。'},
  math_deriv_lhopital: {id:'math_2020_q07', condition:'0/0 型分子分母分别求导，答案 C。'},
  math_int_subst: {id:'math_2010_q09', condition:'凑微分换元，定积分换回，答案 B。'},
  math_int_parts_trig: {id:'math_2012_q16', condition:'分部积分选易降幂项为 u，答案 C。'},
  math_int_def_sym: {id:'math_2010_q17', condition:'奇函数对称区间积分得 0，答案 B。'},
  math_int_var_limit: {id:'math_2010_q10', condition:'上下限代入乘各自导数，答案 D。'},
  math_int_geom: {id:'math_2011_q17', condition:'上减下面积分，sin x 在 [0,π] 面积为 2，答案 B。'},
  math_ode_first: {id:'math_2015_q21', condition:'识别可分离变量方程，答案 C。'},
  math_ode_second: {id:'math_2010_q49', condition:'写特征方程按根型写通解，二重根乘 x。'},
  math_multi_partial: {id:'math_2010_q25', condition:'固定其余变量求偏导再代点，答案 D。'},
  math_multi_double: {id:'math_2010_q26', condition:'画区域换序，答案 D。'},
  math_vec_ops: {id:'math_2010_q21', condition:'平行对应成比例，答案 B。'},
  math_vec_geom: {id:'math_2010_q36', condition:'点面距公式代入取绝对值，答案 √3。'},
  math_series_conv: {id:'math_2010_q29', condition:'正项比较判别，答案 B。'},
  math_series_power: {id:'math_2010_q28', condition:'收敛半径平移不变，答案 D。'},
  math_proof_mvt: {id:'math_2010_q05', condition:'差函数零点存在定理，答案 C。'},
  math_curve_green: {id:'math_2011_q27', condition:'顺时针加负号用格林公式，答案 D。'},
  eng_grammar_clause: {id:'eng_2010_q15', condition:'从句缺宾语选关系代词 on which，答案 A。'},
  eng_grammar_nonfinite: {id:'eng_2010_q05', condition:'介词后固定搭配用 doing，答案 D。'},
  eng_grammar_tense_subj: {id:'eng_2010_q10', condition:'虚拟与过去相反用 had done + would have done，答案 B。'},
  eng_grammar_inversion_emph: {id:'eng_2010_q27', condition:'as 引导让步倒装，答案 A。'},
  eng_vocab_collocation: {id:'eng_2010_q01', condition:'火灾爆发用 break out，答案 A。'},
  eng_reading_detail: {id:'eng_2010_q62', condition:'回原文定位选同义替换，答案 C。'},
  eng_reading_infer_main: {id:'eng_2010_q61', condition:'抓反复出现的主题，答案 D。'},
  eng_reading_attitude: {id:'eng_2010_q70', condition:'出处判断看体裁，答案 A。'},
  eng_cloze_context: {id:'eng_2010_q41', condition:'读空前后顺承转折，答案 C。'},
  eng_cloze_collocation: {id:'eng_2010_q43', condition:'固定搭配 the way，答案 A。'},
  eng_banked_cloze: {id:'eng_2021_q54', condition:'判词性对照中文，答案 B。'},
  eng_trans_choice: {id:'eng_2021_q46', condition:'查否定时态漏译，答案 D。'},
  eng_ec_collocation: {id:'eng_2011_q91', condition:'superior to 固定搭配，B 改 to。'},
  eng_ec_nonfinite: {id:'eng_2011_q94', condition:'独立主格逻辑主语用 being，B 改 being。'},
  eng_ec_pronoun_noun: {id:'eng_2011_q98', condition:'形式宾语用 it，A 改 it。'},
  eng_ec_conj_parallel: {id:'eng_2012_q91', condition:'and 前后形式对称，C 改 drive。'},
  eng_ec_tense_voice: {id:'eng_2011_q99', condition:'被动语态 be+done，B 改 are exposed。'},
  eng_ec_clause_agree_subj: {id:'eng_2011_q92', condition:'强调句用 that，C 改 that。'},
  eng_trans_ce_clause: {id:'eng_2010_q82', condition:'套 No matter how 让步从句。'},
  eng_trans_ce_pattern: {id:'eng_2010_q81', condition:'套 one of the symbols 句型。'},
  eng_writing_argument: {id:'eng_2014_q101', condition:'表态—理由例子—回扣主题。'},
  eng_writing_letter: {id:'eng_2010_q101', condition:'来意—请求安排—礼貌收尾。'},
}

const mathIndex = new Map<string, ExampleLink>(
  MATH_CHEATSHEETS.flatMap((sheet) =>
    mathLinks[sheet.moduleId].map((link, i) => [sheet.items[i].title, link] as const)
  )
)
const engIndex = new Map<string, ExampleLink>(
  ENG_CHEATSHEETS.flatMap((sheet) =>
    engLinks[sheet.moduleId].map((link, i) => [sheet.items[i].title, link] as const)
  )
)

export function exampleFor(title: string): ExampleLink | undefined {
  return mathIndex.get(title) ?? engIndex.get(title)
}

export function routineExampleFor(routineId: string): ExampleLink | undefined {
  return routineLinks[routineId]
}

export interface CardExample extends ExampleLink {
  subject: 'math' | 'eng'
  moduleId: string
  title: string
}

export function cardExamples(): CardExample[] {
  const math = MATH_CHEATSHEETS.flatMap((sheet) =>
    sheet.items.map((item, i) => ({
      subject: 'math' as const,
      moduleId: sheet.moduleId,
      title: item.title,
      ...mathLinks[sheet.moduleId][i],
    }))
  )
  const eng = ENG_CHEATSHEETS.flatMap((sheet) =>
    sheet.items.map((item, i) => ({
      subject: 'eng' as const,
      moduleId: sheet.moduleId,
      title: item.title,
      ...engLinks[sheet.moduleId][i],
    }))
  )
  return [...math, ...eng]
}

export interface RoutineExample extends ExampleLink {
  routineId: string
}

export function routineExamples(): RoutineExample[] {
  return Object.entries(routineLinks).map(([routineId, link]) => ({routineId, ...link}))
}

export function workedSteps(q: Question): string[] {
  if (q.id==='math_2022_q09')return [
    '先看连续性，$\\lim_{x\\to0}|\\tan x|=0=f(0)$。',
    '在原点两侧分别计算差商，$f^{\\prime}_-(0)=\\lim_{h\\to0^-}\\frac{-\\tan h}{h}=-1$，$f^{\\prime}_+(0)=\\lim_{h\\to0^+}\\frac{\\tan h}{h}=1$。',
    '左右导数不相等，所以函数在原点连续但不可导。'
  ]
  if (q.id==='math_2015_q06')return [
    'A 分子分母除以 $x^2$，$\\lim_{x\\to+\\infty}\\frac{x+1}{x^2}=\\lim_{x\\to+\\infty}(\\frac1x+\\frac1{x^2})=0$。',
    'B、C 分母在原点左右异号，左右极限不一致。D 从右侧趋近时根号内趋于正无穷。'
  ]
  if (q.id==='math_2018_q36')return [
    '当 $x\\to+\\infty$ 时，$e^x$ 是主项。把 $1+e^x$ 写成 $e^x(1+e^{-x})$。',
    '利用对数的乘积法则，$\\ln(1+e^x)=x+\\ln(1+e^{-x})$。',
    '分子分母同除以 $x$，得到 $1+\\frac{\\ln(1+e^{-x})}{x}$。第二项趋于零，极限为 $1$。'
  ]
  const body=(q.analysis.split('【白话破题】')[1]||q.analysis).split('【易错提醒】')[0].trim()
  return body.split(/[①②③④⑤⑥⑦⑧⑨⑩]|\n(?=\d+[.、])/).map(v=>v.trim()).filter(Boolean)
}
function mathParts(s:string){
  return [...s.matchAll(/\$([^$]+)\$/g)].map(m=>m[1].trim()).filter(s=>s&&!/[一-龥]/.test(s))
}
export function equationSteps(q:Question){
 if(q.subject!=='math'||q.hasVerifiedAnswer===false||!q.answer.trim())return []
 const useful=(s:string)=>s.length>1&&(/[=<>]|\\(?:le|ge|iff|to|sim|Rightarrow|implies|ne|in|approx)\b/.test(s))
 const answer=mathParts(q.answer)
 const proof=answer.filter(useful)
 const rows=proof.length>=2?proof:workedSteps(q).flatMap(mathParts).filter(useful)
 // Prefer the transcribed answer over isolated fragments in the commentary.
 const result=/^[A-D]$/.test(q.answer.trim())?q.answer.trim():answer.at(-1)
 if(result&&/^[A-D]$/.test(result)){
  const correct=q.options[result.charCodeAt(0)-65]
  if(correct){
   const conclusion=mathParts(correct)
   if(conclusion.length===1||!rows.length)rows.push(...conclusion)
  }
 }
 const items=Array.from(new Set(rows))
 if(!items.length&&!result)return []
 if(result&&!items.includes(result))items.push(result)
 return items
}

import type {Question} from '../types/question'

// Short retrieval cues. Long derivations stay available one tap away.
export const methods: Record<string,string> = {
  math_limit_domain:'分母不为零，对数真数正，偶次根号内非负 → 取交集',
  math_limit_rational:'根式差 → 乘共轭 → 约去零因子 → 代值',
  math_limit_equiv:'先提公因子 → 乘除可换等价量 → 加减抵消看高阶',
  math_limit_one_inf:'底数趋于 1 → 底数减 1 乘指数 → 取极限作 e 的指数',
  math_limit_cont_disc:'左右极限分别算 → 相等再对比点值',
  math_limit_asymptote:'有限点看是否趋于无穷 → 无穷远看水平线或斜线',
  math_deriv_def:'认准增量 h → 凑函数差除以 h → 补回倍数',
  math_deriv_composite:'外层求导 → 保留内层 → 乘内层导数',
  math_deriv_tangent:'找切点 → 导数作斜率 → 点斜式',
  math_deriv_extrema:'列驻点、不可导点和边界 → 看变号或比函数值',
  math_deriv_lhopital:'先确认 0/0 或 ∞/∞ → 检查条件 → 分子分母分别求导',
  math_int_subst:'圈出内层 → 凑微分 → 定积分换限，不定积分换回',
  math_int_parts_trig:'分部积分 → 让求导项越求越简单 → 另一项先积分',
  math_int_def_sym:'对称区间先判奇偶 → 奇为零，偶取右半乘二',
  math_int_var_limit:'上限代入乘上限导数 → 减去下限对应项',
  math_int_geom:'先找交点 → 面积用上减下，旋转用外半径平方减内半径平方',
  math_ode_first:'先试分离变量 → 线性方程整理为标准型 → 乘积分因子',
  math_ode_second:'写特征方程 → 看根的类型 → 非齐次再加特解',
  math_multi_partial:'求谁就固定其他变量 → 先求偏导，再代点',
  math_multi_double:'画区域 → 外层定范围 → 内层定边界 → 极坐标补 r',
  math_vec_ops:'垂直用点积 → 平行看比例 → 面积用叉积的模',
  math_vec_geom:'直线找方向，平面找法向 → 代入已知点',
  math_series_conv:'通项不趋零就发散 → 正项比大小 → 交错再验绝对值',
  math_series_power:'算半径 → 解开区间 → 左右端点分别代回',
  math_proof_mvt:'看目标式 → 构造辅助函数 → 验条件 → 套中值定理',
  math_curve_green:'先看是否闭合和方向 → 检查奇点 → 正向用 Q 对 x 偏导减 P 对 y 偏导',
  eng_grammar_clause:'找先行词 → 看从句缺什么 → 选连接词',
  eng_grammar_nonfinite:'先找谓语 → 看主动或被动 → 判断动作先后',
  eng_grammar_tense_subj:'找时间词 → 定时间轴 → 判断真实或假设',
  eng_grammar_inversion_emph:'看句首限制词 → 检查助动词位置 → 还原正常语序',
  eng_vocab_collocation:'看空前空后 → 定词性 → 代回固定搭配',
  eng_reading_detail:'圈题干关键词 → 回原文定位 → 找同义改写',
  eng_reading_infer_main:'读首尾与转折 → 找反复出现的主题 → 排除以偏概全',
  eng_reading_attitude:'找评价词 → 区分作者与被引者 → 比较语气强弱',
  eng_cloze_context:'读空前后两句 → 判断顺承或转折 → 代回通读',
  eng_cloze_collocation:'先查固定搭配 → 再看句意与时态',
  eng_banked_cloze:'判词性 → 看搭配 → 对照中文 → 检查是否重复使用',
  eng_trans_choice:'抓主谓宾 → 对否定和时态 → 查漏译',
  eng_ec_collocation:'圈动词或形容词 → 检查介词搭配',
  eng_ec_nonfinite:'找谓语 → 查逻辑主语 → 选 doing、done 或 to do',
  eng_ec_pronoun_noun:'回指先行词 → 对人称、单复数与格',
  eng_ec_conj_parallel:'圈并列词 → 比两边结构 → 对齐词性和形式',
  eng_ec_tense_voice:'定时间 → 找主语 → 看动作是发出还是承受',
  eng_ec_clause_agree_subj:'划开从句 → 找真正主语 → 核对谓语单复数',
  eng_trans_ce_clause:'先写主句 → 再接从句 → 检查从句成分',
  eng_trans_ce_pattern:'先搭句型骨架 → 填关键词 → 检查时态和单复数',
  eng_writing_argument:'表态 → 给理由和例子 → 回扣主题',
  eng_writing_letter:'点明来意 → 写清请求或安排 → 礼貌收尾',
}
export function cue(q:Question){
  if(q.subject==='math'){
    const s=q.stem
    if(/夹逼|有界量|有界函数/.test(q.cheatTip))return '找有界因子 → 取绝对值估上界 → 用夹逼定理'
    if(/方向导数/.test(s))return '求梯度 → 方向向量单位化 → 点乘'
    if(/梯度/.test(s))return '分别求偏导 → 代入坐标 → 按变量顺序排成向量'
    if(/全微分/.test(s))return '分别求偏导 → 各乘对应的微分 → 相加'
    if(/拐点|凹凸/.test(s))return '找二阶导为零或不存在的位置 → 验两侧变号 → 回代求点'
    if(/奇函数|偶函数|奇偶性/.test(s))return '先看定义域是否对称 → 比较 f(−x) 和 f(x)'
    if(/方向向量|法向量/.test(s))return '先找向量 → 平行看比例，垂直看点积'
    if(/二元|偏导|f\(x,y\)/.test(s)&&/极值|最[大小]值/.test(s))return '有约束先消元 → 无约束求驻点 → 再判极值'
    if(/极限都?存在|极限必定/.test(s))return '逐项检查运算条件 → 除法看分母极限，幂看底数'
    if(/定义域/.test(s))return methods.math_limit_domain
    if(/\\lim/.test(s)&&q.routineId==='math_limit_domain')return '先代入判断极限类型 → 约分、换等价量或看最高次项'
    if(q.routineId==='math_limit_domain')return '找自变量的取值范围 → 把括号里的整体当作新变量'
  }
  return methods[q.routineId||''] || (q.subject==='math'?'圈已知 → 写目标式 → 代值检查':'先找主干 → 看上下文 → 代回检查')
}
function clean(s:string){
  return s.replace(/\*\*|第\s*\d+\s*步[：:]?|千万|一定要|直接秒杀|全宇宙|小伙伴们|小白必看|死记硬背|一招秒杀/g,'').replace(/^口诀[：:]|^记住[：:]|^[①-⑩\s]+/g,'').trim()
}
export function shortWork(q:Question){
  const tip=clean(q.cheatTip||'')
  const body=q.analysis.split(/【(?:白话破题|白话点拨|原文定位|错因拆解|句子切分|选词思路)】/)[1]?.split('【')[0].trim() || ''
  if(body && body.length<=150)return clean(body).replace(/[②③④⑤⑥]/g,'\n')
  if(q.subject==='eng')return tip&&tip.length<155?tip:cue(q)
  // Only use a complete equation, never slice LaTeX or a sentence midway.
  const equations=[...body.matchAll(/\$([^$\n]{5,104})\$/g)].map(m=>m[1])
    .filter(x=>/[=]|\\sim|\\Rightarrow/.test(x)&&!/[=+\-]$/.test(x)&&!x.includes('text{'))
  const key=equations.reverse().find(x=>x.includes('=')&&/[0-9]/.test(x))
  const recall=tip&&tip.length<=95?tip:cue(q)
  return key && !recall.includes(key) ? recall+'\n$'+key+'$' : recall
}

import type {Question} from '../types/question'

import {englishToChinese} from './practiceBank'
type Topic = {id:string; name:string}
const topic = (id:string,name:string):Topic => ({id,name})

// Use each item's subject and verified chapter first. Many old routine tags
// describe a method (e.g. L'Hôpital), not what the exercise asks for.
export function topicFor(q:Question):Topic {
  const r=q.routineId||''
  if(q.subject==='eng') {
    switch(q.questionType) {
      case 'tf': return topic('tf','阅读判断')
      case 'reading': return topic('reading','阅读选择')
      case 'banked_cloze': return topic('banked_cloze','十选五')
      case 'trans_choice': return topic('trans_choice','英译汉选择')
      case 'trans_ce': return englishToChinese(q)?topic('ec_translation','英译汉 · 笔译'):r==='eng_trans_ce_clause'?topic('ce_clause','从句与复合句'):topic('ce_pattern','句型与短语')
      case 'error_corr': return topic(q.subTag||'error_corr',q.subTag||'综合改错')
      case 'writing': return r==='eng_writing_letter'?topic('letter','应用文'):topic('essay','主题作文')
      case 'cloze':
        if (r.startsWith('eng_grammar_')) return topic('cloze_grammar','语法辨析')
        return r==='eng_cloze_context'?topic('context','上下文与逻辑'):topic('collocation','词汇与搭配')
      case 'vocab_grammar':
        if(r==='eng_grammar_clause')return topic('clause','从句')
        if(r==='eng_grammar_nonfinite')return topic('nonfinite','非谓语动词')
        if(r==='eng_grammar_tense_subj')return topic('tense','时态与虚拟语气')
        if(r==='eng_grammar_inversion_emph')return topic('structure','句式与主谓一致')
        return topic('vocab','词汇与搭配')
    }
  }
  const s=q.stem.replace(/[\s$]/g,'')
  switch(q.moduleId){
    case 'math_limit':
      if(/渐近线/.test(s)||(['math_2010_q14','math_2011_q11'].includes(q.id)))return topic('asymptote','渐近线')
      if(/无穷[大小]|等价|高阶|低阶|同阶|\\sim/.test(s)||['math_2010_q03','math_2019_q07','math_2020_q01','math_2025_q06'].includes(q.id))return topic('infinitesimal','无穷小与无穷大')
      if(/连续|间断/.test(s)||r==='math_limit_cont_disc')return topic('continuity','连续与间断')
      if(/\\lim|极限/.test(s)||r==='math_deriv_lhopital')return topic('limit','极限计算与性质')
      return topic('function','函数与定义域')
    case 'math_deriv':
      if(/切线|法线|切点|斜率/.test(s))return topic('tangent','切线与法线')
      if(q.questionType==='app'||r==='math_deriv_extrema'||/单调|最[大小]值|极[大小值]|凹|凸|拐点|不等式/.test(s))return topic('extrema','单调性、极值与曲线')
      if(r==='math_deriv_def'||q.id==='math_2014_q07')return topic('definition','导数定义与可导性')
      return topic('derivative','求导与微分')
    case 'math_integral':
      if(r==='math_int_geom'||/体积|面积|弧长/.test(s))return topic('area','面积、体积与应用')
      if(/广义积分|反常积分|\\infty/.test(s)||['math_2016_q36','math_2024_q34'].includes(q.id))return topic('improper','反常积分')
      if(['math_2010_q10','math_2019_q18'].includes(q.id))return topic('definite','定积分与性质')
      if(r==='math_int_var_limit'||/变上限|变限积分/.test(s))return topic('variable','变限积分')
      if(/定积分|\\int[_^]|积分值/.test(s.replace(/不定积分/g,''))||r==='math_int_def_sym')return topic('definite','定积分与性质')
      return topic('indefinite','不定积分与原函数')
    case 'math_multi':
      if(/\\iint|二重积分|累次积分|二次积分/.test(s)||r==='math_multi_double')return topic('double','二重积分与换序')
      if(/\\lim|极限/.test(s)||q.id==='math_2011_q24')return topic('multi_limit','二元函数极限与连续')
      if(/方向导数|梯度|grad|方向的变化率/.test(s))return topic('gradient','方向导数与梯度')
      if(/极值|最[大小]|极[大小]|驻点/.test(s)||['math_2014_q25','math_2024_q21'].includes(q.id))return topic('multi_extreme','多元函数极值')
      return topic('partial','偏导数与全微分')
    case 'math_ode':
      if(q.questionType==='app')return topic('ode_app','微分方程应用')
      return r==='math_ode_second'?topic('second','高阶微分方程'):topic('first','一阶微分方程')
    case 'math_series':return r==='math_series_power'?topic('power','幂级数与展开'):topic('convergence','数项级数敛散性')
    case 'math_proof_curve':
      return r==='math_curve_green'||/曲线积分|\\oint|\\int_\{?L/.test(s)?topic('curve','曲线积分与格林公式'):topic('proof','中值定理、零点与证明')
    case 'math_vector':return r==='math_vec_ops'?topic('vector','向量运算'):topic('geometry','空间解析几何')
    default:return topic(q.moduleId,q.moduleName)
  }
}

export function topicsFor(questions:Question[],moduleId:string) {
  const groups=new Map<string,Topic & {count:number}>()
  for(const q of questions){
    if(q.moduleId!==moduleId)continue
    const t=topicFor(q)
    const group=groups.get(t.id)
    if(group)group.count++
    else groups.set(t.id,{...t,count:1})
  }
  return Array.from(groups.values())
}

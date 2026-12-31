import type {Question} from '../types/question'

type Step=[string,string,string,string]
const direction: Step=['沿 (3,4) 求方向导数，先用哪个向量？','(3/5, 4/5)','(3, 4)','模长为 5，每个分量都要除以 5。']
const steps:Record<string,Step>={
 math_limit_domain:['分母是 $\\sqrt{x-1}$，要满足？','$x>1$','$x\\ge1$','根号内非负，同时分母不能等于零。'],
 math_limit_rational:['遇到 $\\sqrt{1+x}-1$，先乘什么？','$\\sqrt{1+x}+1$','$\\sqrt{1+x}-1$','共轭相乘得到 x，分母也要乘。'],
 math_limit_equiv:['当 x 趋于 0，$1-\\cos x$ 和什么等价？','$x^2/2$','$x$','余弦展开的第一个非常数项为负二次项。'],
 math_limit_one_inf:['$\\lim_{x\\to0}(1+2x)^{1/x}$ 中 e 的指数是？','2','1/2','底数减 1，再乘原指数，得到 2。'],
 math_limit_cont_disc:['左右极限相同，点值不同，属于？','可去间断','跳跃间断','补上正确的点值就能连续。'],
 math_limit_asymptote:['$1/(x-2)$ 的垂直渐近线是？','x = 2','y = 2','分母趋零且分子固定为 1。'],
 math_deriv_def:['$[f(a+3h)-f(a)]/h$ 的自变量增量是？','3h','h','分母要凑成 3h，外面乘回 3。'],
 math_deriv_composite:['$\\sin(3x)$ 求导还要乘什么？','3','1/3','内层 3x 对 x 求导得 3。'],
 math_deriv_tangent:['$y=x^2$ 在 x = 2 处的切线斜率？','4','2','导数为 2x，代 x = 2。'],
 math_deriv_extrema:['导数从负变正，原函数在这一点？','取极小值','取极大值','先减后增，最低处是谷底。'],
 math_deriv_lhopital:['哪种未定式可以考虑直接用洛必达法则？','0/0','0 × ∞','乘积需先整理成分式，并检查求导条件。'],
 math_int_subst:['令 $u=x^2+1$，则 $x\\,dx$ 等于？','du/2','2du','du = 2x dx，移项得一半。'],
 math_int_parts_trig:['$\\int xe^x dx$ 中，优先对谁求导？','x','$e^x$','x 求导变为 1，指数函数积分后不变。'],
 math_int_def_sym:['连续奇函数在 [−2,2] 上的积分是？','0','右半边的两倍','两侧积分互为相反数。'],
 math_int_var_limit:['$\\int_0^{x^2} f(t)dt$ 求导，代上限后还乘？','2x','x²','乘的是上限函数的导数。'],
 math_int_geom:['绕 x 轴旋转，外半径 3，内半径 1，截面积是？','8π','4π','先分别平方再相减，乘 π。'],
 math_ode_first:["$y'+2y=1$ 的积分因子？",'$e^{2x}$','$e^{-2x}$','标准型中 y 的系数是 2，先积分再取指数。'],
 math_ode_second:["$y''-y=0$ 的特征根？",'1 和 −1','两个 1','特征方程是 r² − 1 = 0。'],
 math_multi_partial:['$z=x^2y$ 对 x 求偏导，结果是？','2xy','x²','对 x 求导时，y 当常数。'],
 math_multi_double:['极坐标下，面积微元要多乘什么？','r','r²','小扇形的弧长约为 r 乘角度增量。'],
 math_vec_ops:['两个非零向量垂直，它们的点积为？','0','1','点积含夹角的余弦，cos 90° = 0。'],
 math_vec_geom:['平面 $2x-y+z=1$ 的法向量？','(2,−1,1)','(2,1,1)','依次取三个变量的系数，带符号。'],
 math_series_conv:['级数通项趋于零，能否断定收敛？','不能','能','调和级数通项趋零，但级数发散。'],
 math_series_power:['求出幂级数的收敛半径后，还要验什么？','左右端点','只验中心','半径给出开区间，端点逐个代回。'],
 math_proof_mvt:['罗尔定理要求两个端点的函数值？','相等','均为零才行','相等即可，还要闭区间连续、开区间可导。'],
 math_curve_green:['闭曲线沿逆时针绕行，区域在行进方向的？','左边','右边','正向边界让区域始终位于左手边。'],
 eng_reading_detail:['题干含 NOT，要找哪一项？','不符合原文','最符合原文','先圈否定词，再按原文逐项排除。'],
 eng_reading_infer_main:['概括主旨优先看哪里？','全文反复出现的主题','单个数字','核对标题能否覆盖各段。'],
 eng_reading_attitude:['unfortunately 通常透露？','遗憾','赞许','看评价词，也要确认是谁说的。'],
 eng_trans_choice:['not until 的核心意思？','直到……才','一直不','先标否定的范围再看时间。'],
 eng_ec_nonfinite:['I enjoy ___ books.','reading','to read','enjoy 后接动名词。'],
 eng_ec_tense_voice:['The work ___ yesterday.','was finished','is finished','yesterday 指过去，工作是被完成的。'],
 eng_grammar_clause:['The book ___ I bought ...','which','who','先行词是物，从句缺宾语。']
}
const byModule:Record<string,Step>={
 eng_error:['Each student ___ a book.','has','have','each 加单数名词，谓语用单数。'],
 eng_cloze:['It was cold, ___ we went out.','but','so','天气冷却外出，前后是转折。'],
 eng_legacy_grammar:['She is good ___ math.','at','in','be good at 表示擅长。'],
 eng_fast_score:['He speaks English ___.','well','good','修饰动词 speaks 用副词。'],
 eng_trans_ce:['“近几年已经……”优先想到什么时态？','现在完成时','过去完成时','过去开始且与现在相关，用 have 或 has + 过去分词。'],
 eng_writing:['段首提出观点后，下一句最适合做什么？','给理由或例子','换一个无关话题','一个段落围绕一个中心展开。']
}
export function stepFor(q:Question){
 if(q.stem.includes('方向导数'))return direction
 if(/夹逼|有界量|有界函数/.test(q.cheatTip))return ['若 |g(x)| ≤ 1，x 趋于 0 时，xg(x) 趋于？','0','无法判断','绝对值不超过 |x|，两边都趋于零。'] as Step
 if(q.routineId==='math_limit_domain'&&!/定义域/.test(q.stem))return undefined
 if(q.routineId==='math_multi_partial'&&/极值|最大值|最小值/.test(q.stem))return ['可微函数在内点取极值，梯度必须？','等于零','不为零','这是必要条件，还要进一步判断。'] as Step
 if(q.questionType==='tf')return ['原文说 only adults，题目说 children too，判断？','False','True','only 排除了儿童。'] as Step
 return steps[q.routineId||''] || byModule[q.moduleId]
}

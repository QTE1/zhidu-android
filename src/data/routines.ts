import type { Question, QuestionType, RoiTier, Subject } from '../types/question';

export interface StudyRoutine {
  id: string;
  subject: Subject;
  moduleId: string;
  moduleName: string;
  roiTier: RoiTier;
  questionTypes: QuestionType[];
  title: string;
  frequencyHint: string;
  signals: string[];
  steps: string[];
  traps: string[];
  formulaOrTemplate?: string;
  cheatTip: string;
}

export const MATH_ROUTINES: readonly StudyRoutine[] = [
  {
    id: 'math_limit_domain',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill'],
    title: '定义域、函数性质与复合函数求法',
    frequencyHint: 'T0 必拿送分题 · 几乎年年第 1–3 题出现',
    signals: [
      '根号/对数/分母/arcsin 列定义域限制；或由 f(x) 反推 f(壳)。'
    ],
    steps: [
      '偶次根号≥0、分母≠0、对数真数>0、arcsin/arccos 括号∈[-1,1]，全部取交集。',
      '复合函数壳内整体满足 f 的定义域；判奇偶先看定义域是否关于原点对称。'
    ],
    traps: [
      '分母带根号只严格 >0；反函数最后互换 x、y。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\text{对数 } \ln u \Rightarrow u > 0,\quad \text{偶次根号 } \sqrt{u} \Rightarrow u \ge 0 \\
&\arcsin u,\; \arccos u \Rightarrow |u| \le 1,\quad \text{分母 } \neq 0
\end{aligned}`,
    cheatTip: "挨个列不等式取交集；复合函数壳里整体进范围。",
  },
  {
    id: 'math_limit_rational',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '“抓大头”与因式分解/有理化求极限',
    frequencyHint: 'T0 基础必考 · 选择/填空高频',
    signals: [
      'x→∞ 多项式或根式差；x→x₀ 代入成 0/0 型分式。'
    ],
    steps: [
      'x→∞ 只留分子分母最高次幂：同次比系数，分母高为 0，分子高为 ∞。',
      '根式差先平方差有理化；0/0 多项式先约去 (x−x₀) 零因子。'
    ],
    traps: [
      'x→−∞ 把 x 提出根号要变号：√x²=|x|=−x。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim_{x\to\infty}\frac{a_n x^n+\cdots}{b_m x^m+\cdots} = \begin{cases} \dfrac{a_n}{b_m}, & n=m \\ 0, & n<m \end{cases} \\
&\sqrt{A}-\sqrt{B}=\frac{A-B}{\sqrt{A}+\sqrt{B}}
\end{aligned}`,
    cheatTip: "x→∞ 抓最高次比系数；0/0 多项式先约零因子。",
  },
  {
    id: 'math_limit_equiv',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '等价无穷小替换求极限（含二阶/三阶）',
    frequencyHint: 'T0 超高频 · 计算题第一道常客',
    signals: [
      '核心因子→0，出现 sin/tan/ln(1+u)/e^u−1/1−cos u；或 x−sin x 类抵消项。'
    ],
    steps: [
      '先确认是 0/0 或 0·∞ 未定式；乘除整块因子可直接等价替换。',
      '加减不可直接换：x−sin x∼x³/6、tan x−x∼x³/3、tan x−sin x∼x³/2。'
    ],
    traps: [
      '加减里盲目等价（如把 tan x−sin x 换成 x−x=0）会全错；1−cos u∼½u² 别漏系数。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\sin u \sim u,\quad \ln(1+u)\sim u,\quad e^u-1\sim u \\
&1-\cos u\sim\frac{1}{2}u^2,\quad u-\sin u\sim\frac{1}{6}u^3
\end{aligned}`,
    cheatTip: "乘除随便换，加减不许换；记 1−cos u∼½u²、x−sin x∼x³/6。",
  },
  {
    id: 'math_limit_one_inf',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '1^∞ 型极限与两个重要极限秒杀法',
    frequencyHint: 'T0 每年必考 1–2 题 · 拿分极稳',
    signals: [
      '(1+趋于0)^趋于∞、(x+a/x+b)^{kx} 等幂指函数；或 sin u/u 型重要极限。'
    ],
    steps: [
      '先确认底数→1、指数→∞，属 1^∞ 型。',
      '结果=e^{lim(底−1)·指数}，指数部分用抓大头或等价无穷小算出。'
    ],
    traps: [
      '底数趋近 2 而指数→∞ 直接是 ∞，不是 1^∞；减 1 后负号别丢。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim_{u\to 0,\; v\to\infty} (1+u)^v = e^{\lim u\cdot v} \\
&\lim f(x)^{g(x)} = e^{\lim [f(x)-1]g(x)}
\end{aligned}`,
    cheatTip: "认准底→1 且指数→∞，套 e^{lim(底−1)×指数}。",
  },
  {
    id: 'math_limit_cont_disc',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '分段点连续性与间断点类型判定',
    frequencyHint: 'T0 年年必考 · 选择+计算大题高频',
    signals: [
      '分段函数反求连续参数；或问间断点个数、第几类间断点。'
    ],
    steps: [
      '连续：左极限=右极限=该点函数值，列等式解参数。',
      '找嫌疑点（分母为 0、分界点、无定义点），分别算左右极限再定类型。'
    ],
    traps: [
      'e^{1/x}、arctan(1/x)、|x|/x、sgn(x) 在 0 处必须拆左右分别算。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim_{x\to x_0^-} f(x) = \lim_{x\to x_0^+} f(x) = f(x_0)\quad(\text{连续}) \\
&\lim_{x\to 0^+} e^{\frac{1}{x}}=+\infty,\qquad \lim_{x\to 0^-} e^{\frac{1}{x}}=0
\end{aligned}`,
    cheatTip: "分界点连续考左=右=值；间断点拆左右极限定第一/二类。",
  },
  {
    id: 'math_limit_asymptote',
    subject: 'math',
    moduleId: 'math_limit',
    moduleName: '函数、极限与连续',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill'],
    title: '无穷小比阶与函数渐近线三步排查',
    frequencyHint: 'T0 选择填空高频小综合',
    signals: [
      '问无穷小比阶，或求水平/铅直/斜渐近线。'
    ],
    steps: [
      '比阶算 lim α/β：0 高阶、∞ 低阶、非零常数同阶（=1 等价）。',
      '先找分母为 0 的铅直渐近线；再看 ±∞ 水平渐近线；无水平才求斜渐近线。'
    ],
    traps: [
      '水平渐近线要分 +∞、−∞ 两方向；消掉的可去间断点不是铅直渐近线。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\text{比阶：}\lim\frac{\alpha}{\beta}=c\neq 0\;\text{同阶} \\
&\text{斜渐近线：}k=\lim_{x\to\infty}\frac{f(x)}{x},\quad b=\lim_{x\to\infty}[f(x)-kx]
\end{aligned}`,
    cheatTip: "比阶比最小幂次；渐近线先查无穷点，再看水平，无水平才求斜。",
  },
  {
    id: 'math_deriv_def',
    subject: 'math',
    moduleId: 'math_deriv',
    moduleName: '一元函数导数与微分',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill'],
    title: '导数定义万能凑型与可导/连续判定',
    frequencyHint: 'T0 年年必考第 3–6 题 · 10 秒出答案',
    signals: [
      '已知 f′(x₀) 求含增量 h 的极限；或判分段/绝对值点是否可导。'
    ],
    steps: [
      '已知可导时直接套 (a−b)/c·f′(x₀)。',
      '可导一定连续，连续不一定可导；一次 |x−a| 连续不可导，(x−a)|x−a| 才可导。'
    ],
    traps: [
      '只给对称差商极限不能反推 f′(x₀) 存在；a−b 符号别搞反。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim_{h\to 0}\frac{f(x_0+ah)-f(x_0+bh)}{ch}=\frac{a-b}{c}f'(x_0) \\
&(x-a)|x-a|\text{ 在 }x=a\text{ 处可导}
\end{aligned}`,
    cheatTip: "已知可导套 (a−b)/c·f′(x₀)；(x−a)f(x) 在 a 点导数等于 f(a)。",
  },
  {
    id: 'math_deriv_composite',
    subject: 'math',
    moduleId: 'math_deriv',
    moduleName: '一元函数导数与微分',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '复合、隐函数、参数方程与对数求导法',
    frequencyHint: 'T0 核心运算功 · 选填+计算必出',
    signals: [
      '多层复合、幂指/连乘分式，或隐函数、参数方程求导。'
    ],
    steps: [
      '复合逐层剥：外层求导乘内层导数直到纯 x。',
      '幂指/连乘先取 ln；隐函数见 y 求导跟 y′；参数方程二阶导最后再除一次 x′(t)。'
    ],
    traps: [
      '参数二阶导 ≠ y″(t)/x″(t)，末尾必须再除以 x′(t)。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\frac{dy}{dx}=\frac{y'(t)}{x'(t)} \\
&\frac{d^2y}{dx^2}=\frac{d}{dt}\!\left(\frac{y'(t)}{x'(t)}\right)\cdot\frac{1}{x'(t)}
\end{aligned}`,
    cheatTip: "连乘根式幂指取 ln；隐函数见 y 跟 y′；参数二阶导别忘再除 x′(t)。",
  },
  {
    id: 'math_deriv_tangent',
    subject: 'math',
    moduleId: 'math_deriv',
    moduleName: '一元函数导数与微分',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '切线/法线方程、微分与高阶导数',
    frequencyHint: 'T0 高频送分 · 每年 1–2 题',
    signals: [
      '求切线/法线方程、切线斜率，或求微分 dy、高阶导。'
    ],
    steps: [
      '切线：点 (x₀,y₀)+斜率 k=f′(x₀)，写 y−y₀=k(x−x₀)；法线斜率取负倒数。',
      'dy=f′(x)dx；高阶导先求 1、2 阶找规律，记 e^{kx}、sin x 的 n 阶导公式。'
    ],
    traps: [
      '只给斜率先令 f′(x)=k 解 x₀，再代回曲线求 y₀；微分末尾别漏 dx。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\text{切线：}y-y_0=f'(x_0)(x-x_0),\qquad k_n=-\frac{1}{f'(x_0)} \\
&\text{微分：}dy=f'(x)\,dx
\end{aligned}`,
    cheatTip: "切线找点再算导数 k；法线斜率 −1/k；dy 尾巴补 dx。",
  },
  {
    id: 'math_deriv_extrema',
    subject: 'math',
    moduleId: 'math_deriv',
    moduleName: '一元函数导数与微分',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc', 'app'],
    title: '单调性、极值最值、凹凸拐点与导数应用题',
    frequencyHint: 'T0 必考大块 · 选填+应用大题（7分）常考',
    signals: [
      '求单调区间、极值最值、凹凸拐点，或成本最低/利润最大应用题。'
    ],
    steps: [
      '一阶导定增减极值：f′=0 找驻点，左正右负取极大。',
      '二阶导定凹凸拐点：f″ 左右变号才是拐点；应用题唯一驻点即最值。'
    ],
    traps: [
      '极值点写横坐标；拐点必须写坐标 (x₀,f(x₀))。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&f'(x_0)=0,\; f''(x_0)<0 \Rightarrow \text{极大值} \\
&f''(x)\text{ 在 }x_0\text{ 左右变号} \Rightarrow \text{拐点 }(x_0, f(x_0))
\end{aligned}`,
    cheatTip: "一阶导判增减极值，二阶导判凹凸拐点；拐点写坐标，唯一驻点即最值。",
  },
  {
    id: 'math_deriv_lhopital',
    subject: 'math',
    moduleId: 'math_deriv',
    moduleName: '一元函数导数与微分',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc', 'proof'],
    title: '洛必达法则求极限与导数不等式证明',
    frequencyHint: 'T0–T1 必备技巧 · 计算与证明常用',
    signals: [
      '0/0 或 ∞/∞ 复杂极限；或用导数证不等式。'
    ],
    steps: [
      '0·∞、∞−∞ 先化成分式 0/0；先等价化简，再分子分母各自求导。',
      '证不等式：移项构造 F(x)，求 F′(x) 判单调，结合端点值 F(a)=0 得 F(x)>0。'
    ],
    traps: [
      '洛必达是分子导/分母导，不是商的求导；极限不存在（如含 cos x 震荡）就停用。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim \frac{f(x)}{g(x)} \stackrel{\frac{0}{0}\text{ 或 }\frac{\infty}{\infty}}{=} \lim \frac{f'(x)}{g'(x)} \\
&\text{证 } A>B \Rightarrow \text{令 } F(x)=A-B,\text{ 判 } F'(x)\text{ 正负}
\end{aligned}`,
    cheatTip: "洛必达前先等价化简，分子分母各自求导；证不等式构造函数判单调。",
  },
  {
    id: 'math_int_subst',
    subject: 'math',
    moduleId: 'math_integral',
    moduleName: '一元函数积分学',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '基本积分公式、凑微分（第一换元）与原函数性质',
    frequencyHint: 'T0 全卷最大头板块 · 选填计算年年 2–4 题',
    signals: [
      '原函数概念题，或被积式里复合式与其导数同时出现。'
    ],
    steps: [
      '原函数之间只差常数 C；先积后导抵消，先导后积多 +C。',
      '凑微分把复合式吸进 d(·)，缺的常数放积分号前取倒数；不定积分补 +C。'
    ],
    traps: [
      '不定积分漏 +C 扣分；凑 d(ax+b) 外面乘 1/a，别漏。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\int f(g(x))g'(x)\,dx = \int f(u)\,du = F(g(x))+C \\
&\int \frac{dx}{x^2+a^2}=\frac{1}{a}\arctan\frac{x}{a}+C
\end{aligned}`,
    cheatTip: "谁的导数在外面就凑进 d(谁)；先导后积补 +C，凑 d(ax+b) 乘 1/a。",
  },
  {
    id: 'math_int_parts_trig',
    subject: 'math',
    moduleId: 'math_integral',
    moduleName: '一元函数积分学',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '分部积分“反对幂三指”、根式换元与有理分式拆项',
    frequencyHint: 'T0 计算大题核心得分王',
    signals: [
      '两类函数相乘（xe^x、x sin x、x ln x 等），或根式/有理分式积分。'
    ],
    steps: [
      '分部按“反对幂三指”留前作 u，后排进 dv；高次用表格积分法。',
      '根式换元 t=√(ax+b)；假分式赊还化真，真分式裂项求挡代。'
    ],
    traps: [
      'ln x、反三角别凑进 dv；不定积分换元后回代 t，定积分直接换限。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\int u\,dv = uv - \int v\,du \quad (\text{留 } u\text{：反、对、幂、三、指}) \\
&\int\frac{dx}{x^2-a^2}=\frac{1}{2a}\ln\left|\frac{x-a}{x+a}\right|+C
\end{aligned}`,
    cheatTip: "反对幂三指谁在前留谁作 u；根式换元定积分换限、不定积分回代。",
  },
  {
    id: 'math_int_def_sym',
    subject: 'math',
    moduleId: 'math_integral',
    moduleName: '一元函数积分学',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '定积分对称性秒杀、绝对值分段与分部定积分',
    frequencyHint: 'T0 年年必考 · 5 秒钟秒选填空',
    signals: [
      '积分限关于原点对称，或含绝对值、分段、sinⁿ/(sinⁿ+cosⁿ)。'
    ],
    steps: [
      '[-a,a] 先拆奇偶：奇函数=0，偶函数=2∫₀^a。',
      '绝对值/分段找零点劈开；[0,π/2] 的 sinⁿ/(sinⁿ+cosⁿ) 区间再现相加得 π/4。'
    ],
    traps: [
      '牛莱公式上减下别算反；偶倍奇零只在被积函数连续时成立。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\int_{-a}^a (\text{奇}+\text{偶})\,dx = 2\int_0^a \text{偶}\,dx \\
&\int_0^{\frac{\pi}{2}}\frac{\sin^n x}{\sin^n x+\cos^n x}\,dx=\frac{\pi}{4}
\end{aligned}`,
    cheatTip: "对称限先砍奇函数为 0；√(a²−x²) 想圆面积，注意 cos0=1、e⁰=1。",
  },
  {
    id: 'math_int_var_limit',
    subject: 'math',
    moduleId: 'math_integral',
    moduleName: '一元函数积分学',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '变上限积分求导、积分中极限与反常积分敛散',
    frequencyHint: 'T0 必考重头 · 选择极限与大题极爱考',
    signals: [
      '积分上下限含 x，或出现 ±∞、无界瑕点。'
    ],
    steps: [
      '被积函数含 x 先拆分把 x 提出积分号；再上代乘上导减下代乘下导。',
      '反常积分先求原函数，再对无穷远取极限；p>1 收敛、p≤1 发散。'
    ],
    traps: [
      '上下限是 x²、2x 时，代入后别忘乘 ψ′(x) 链式因子。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\frac{d}{dx}\int_{\varphi(x)}^{\psi(x)}f(t)\,dt = f(\psi(x))\psi'(x)-f(\varphi(x))\varphi'(x) \\
&\int_1^{+\infty}\frac{dx}{x^p}\text{ 收敛}\iff p>1
\end{aligned}`,
    cheatTip: "被积函数有 x 先提出；上代乘上导 − 下代乘下导；无穷限先求原函数取极限。",
  },
  {
    id: 'math_int_geom',
    subject: 'math',
    moduleId: 'math_integral',
    moduleName: '一元函数积分学',
    roiTier: 'T0',
    questionTypes: ['choice', 'fill', 'calc', 'app'],
    title: '定积分求平面图形面积与旋转体体积',
    frequencyHint: 'T0 每年 7 分应用大题大概率二选一必考',
    signals: [
      '两曲线围成区域求面积，或绕 x/y 轴旋转体体积。'
    ],
    steps: [
      '联立方程求交点画草图，分清上下边界；面积 S=∫(上−下)dx。',
      '绕 x 轴 Vx=π∫|上²−下²|dx；绕 y 轴柱壳法 Vy=2π∫x|上−下|dx。'
    ],
    traps: [
      '体积是分别平方再相减，不是先减再平方；圆盘前缀 π，柱壳前缀 2π 乘 x。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&S=\int_a^b(y_{\text{上}}-y_{\text{下}})\,dx,\qquad V_x=\pi\int_a^b|y_1^2-y_2^2|\,dx \\
&V_y=2\pi\int_a^b x|y_1-y_2|\,dx
\end{aligned}`,
    cheatTip: "先画草图定上下；绕 x 轴 π∫(上²−下²)，绕 y 轴 2π∫x|上−下|。",
  },
  {
    id: 'math_ode_first',
    subject: 'math',
    moduleId: 'math_ode',
    moduleName: '常微分方程',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '一阶微分方程（可分离/齐次/一阶线性）通解特解',
    frequencyHint: 'T1 年年必考 2–3 题 · 套路极固定',
    signals: [
      '判方程阶数，或只含一阶导 y′ 的可分离/齐次/一阶线性方程。'
    ],
    steps: [
      '阶数看最高阶导数；能分家就两边各积各的，含 y/x 令 u=y/x。',
      '凑成 y′+P(x)y=Q(x) 先化 y′ 系数为 1，套通解公式；给初值尽早定 C。'
    ],
    traps: [
      '套公式前 y′ 前系数必须除成 1，P(x) 自带负号要带上。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&y'+P(x)y=Q(x) \\
&y=e^{-\int P(x)\,dx}\!\left(\int Q(x)e^{\int P(x)\,dx}\,dx + C\right)
\end{aligned}`,
    cheatTip: "能分家先分家，再看 y/x；线性先化 y′ 系数为 1，套公式带 P 符号。",
  },
  {
    id: 'math_ode_second',
    subject: 'math',
    moduleId: 'math_ode',
    moduleName: '常微分方程',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc', 'app'],
    title: '二阶常系数线性微分方程通解与特解设法',
    frequencyHint: 'T1 每年大题或选择稳考 · 照抄特征方程就满分',
    signals: [
      'y″+py′+qy=0，或右端含多项式/e^{λx}/sin ωx；问特解设法。'
    ],
    steps: [
      '齐次：y″→r²、y′→r、y→1 写特征方程求两根，按根型写通解。',
      '非齐次设 y*=x^k Q_m(x)e^{λx}，λ 是几重特征根 k 取几。'
    ],
    traps: [
      '非齐次通解=齐次通解 Y+特解 y*；缺 y′ 时 p=0，缺 y 时 q=0。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&r^2+pr+q=0 \\
&Y = \begin{cases} C_1e^{r_1x}+C_2e^{r_2x}, & r_1\neq r_2 \\ (C_1+C_2x)e^{rx}, & r_1=r_2 \\ e^{\alpha x}(C_1\cos\beta x+C_2\sin\beta x), & \alpha\pm\beta i\end{cases}
\end{aligned}`,
    cheatTip: "y″,y′,y 换 r²,r,1 解特征根；λ 撞几次特征根就多乘几个 x。",
  },
  {
    id: 'math_multi_partial',
    subject: 'math',
    moduleId: 'math_multi',
    moduleName: '多元函数微积分（偏导+二重积分）',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '多元偏导数、全微分、隐函数偏导与二元极值',
    frequencyHint: 'T1 年年必考 2–3 题 · 全白给步骤分',
    signals: [
      '求偏导、二阶混合偏导、全微分 dz，或隐函数、二元极值。'
    ],
    steps: [
      '对 x 求偏导把 y 当常数；dz=z_x dx+z_y dy。',
      '隐函数移项作 F=0，套 z_x=−F_x/F_z；驻点算 AC−B²，>0 才有极值。'
    ],
    traps: [
      '隐函数公式前面的负号别丢；A<0 极大、A>0 极小。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&dz=\frac{\partial z}{\partial x}\,dx+\frac{\partial z}{\partial y}\,dy \\
&\frac{\partial z}{\partial x}=-\frac{F_x}{F_z},\qquad \Delta=AC-B^2>0
\end{aligned}`,
    cheatTip: "对谁求偏导别人当常数；隐函数套 −F_x/F_z 别忘负号。",
  },
  {
    id: 'math_multi_double',
    subject: 'math',
    moduleId: 'math_multi',
    moduleName: '多元函数微积分（偏导+二重积分）',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '二重积分画图定限、交换积分次序与极坐标转换',
    frequencyHint: 'T1 每年必考 1 道大题 + 1 道小题 · 拿分极稳',
    signals: [
      '交换积分次序，或区域为圆/圆环/扇形、含 x²+y²。'
    ],
    steps: [
      '画区域 D 写不等式，积不出来（如 e^{x²}）必换序。',
      '圆域或 x²+y² 转极坐标：x=r cosθ,y=r sinθ，面积元 r dr dθ。'
    ],
    traps: [
      '极坐标面积元别漏乘雅可比因子 r；偏心圆 r 上限 2a cosθ，θ 范围别写成 [0,2π]。'
    ],
    formulaOrTemplate: String.raw`\iint_D f(x,y)\,d\sigma = \iint_D f(r\cos\theta, r\sin\theta)\,r\,dr\,d\theta`,
    cheatTip: "积不出来必换序；见圆域转极坐标务必乘 r。",
  },
  {
    id: 'math_vec_ops',
    subject: 'math',
    moduleId: 'math_vector',
    moduleName: '向量代数与空间解析几何',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '空间向量坐标运算、点乘（垂直/夹角）与叉乘（法向量/面积）',
    frequencyHint: 'T1 送分题高频 · 全靠坐标加减点乘',
    signals: [
      '判垂直/平行、夹角投影，或求面积、公垂向量。'
    ],
    steps: [
      '垂直点乘=0；平行对应分量成比例。',
      '公垂方向/法向量算叉乘 a×b；平行四边形面积=|叉乘|，三角形再乘 1/2。'
    ],
    traps: [
      '点乘是标量，叉乘是新向量；三角形面积对叉乘模长除以 2。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\vec{a}\perp\vec{b}\iff \vec{a}\cdot\vec{b}=0,\qquad S_{\triangle}=\frac{1}{2}|\vec{a}\times\vec{b}| \\
&\vec{a}\parallel\vec{b}\iff \frac{a_x}{b_x}=\frac{a_y}{b_y}=\frac{a_z}{b_z}
\end{aligned}`,
    cheatTip: "垂直点乘 0，平行成比例，公垂算叉乘，三角形面积叉乘模一半。",
  },
  {
    id: 'math_vec_geom',
    subject: 'math',
    moduleId: 'math_vector',
    moduleName: '向量代数与空间解析几何',
    roiTier: 'T1',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '空间平面、直线方程、点面距与旋转曲面',
    frequencyHint: 'T1 每年必考 1–2 题 · 模板直接套',
    signals: [
      '求平面/直线方程、点面距，或曲线绕轴旋转曲面。'
    ],
    steps: [
      '平面：定点+法向量写 A(x−x₀)+B(y−y₀)+C(z−z₀)=0；直线：定点+方向向量写对称式。',
      '点面距公式分子取绝对值；旋转曲面“绕谁谁不变”，另一字母换 ±√(x²+y²)。'
    ],
    traps: [
      '直线方向向量与平面法向量点乘为 0 反而是线面平行；平面缺哪个字母平行哪个轴。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&A(x-x_0)+B(y-y_0)+C(z-z_0)=0 \\
&d=\frac{|Ax_0+By_0+Cz_0+D|}{\sqrt{A^2+B^2+C^2}},\qquad \text{绕 }z\text{ 轴：}y\to\pm\sqrt{x^2+y^2}
\end{aligned}`,
    cheatTip: "平面捉法向、直线抓方向；交点先变参数式 t；旋转“绕谁谁不变”。",
  },
  {
    id: 'math_series_conv',
    subject: 'math',
    moduleId: 'math_series',
    moduleName: '无穷级数',
    roiTier: 'T2',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '常数项级数敛散性、p-级数与绝对/条件收敛',
    frequencyHint: 'T2 拿稳基础送分点（约 4–6 分）',
    signals: [
      '判级数收敛/发散、绝对/条件收敛，通项含 n^p、a^n、n!、(−1)^n。'
    ],
    steps: [
      '先看通项极限：非 0 必发散。',
      '正项看 p-级数（p>1 收）或比值法；(−1)^n 先去符号再定绝对还是条件收敛。'
    ],
    traps: [
      '通项趋 0 只是必要条件，不能推收敛；∑(−1)ⁿ/n 条件收敛，∑(−1)ⁿ/n² 绝对收敛。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\lim_{n\to\infty} u_n \neq 0 \Rightarrow \text{发散},\qquad \rho=\lim\frac{u_{n+1}}{u_n}<1\;\text{收敛} \\
&\sum\frac{1}{n^p}\begin{cases}\text{收敛}, & p>1 \\ \text{发散}, & p\le 1\end{cases}
\end{aligned}`,
    cheatTip: "先验通项是否趋 0（非零秒发散）；正项看 p-级数/比值，交错先去符号定绝对条件。",
  },
  {
    id: 'math_series_power',
    subject: 'math',
    moduleId: 'math_series',
    moduleName: '无穷级数',
    roiTier: 'T2',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '幂级数收敛半径/收敛域、和函数与麦克劳林展开',
    frequencyHint: 'T2 计算常客 · 套步骤拿下极稳',
    signals: [
      '求幂级数收敛半径/收敛域/和函数，或把函数展开成幂级数。'
    ],
    steps: [
      '标准式 ρ=lim|a_{n+1}/a_n|，R=1/ρ；收敛域必须单独代两端点验。',
      '记 1/(1−x)、e^x、ln(1+x) 母式，逐项求导/积分凑母式再还原。'
    ],
    traps: [
      '缺项级数（如 x^{2n}）不能直接套 a_n 比，要带 x 做比值。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\frac{1}{1-x}=\sum_{n=0}^{\infty}x^n\;(|x|<1),\qquad e^x=\sum_{n=0}^{\infty}\frac{x^n}{n!} \\
&\ln(1+x)=\sum_{n=1}^{\infty}\frac{(-1)^{n-1}}{n}x^n\;(-1<x\le 1)
\end{aligned}`,
    cheatTip: "算 R 后收敛域必验端点；缺项带 x 做比值；背熟 1/(1−x) 与 e^x 配合逐项微积分。",
  },
  {
    id: 'math_proof_mvt',
    subject: 'math',
    moduleId: 'math_proof_curve',
    moduleName: '中值定理证明题 & 曲线积分',
    roiTier: 'T3',
    questionTypes: ['choice', 'proof'],
    title: '零点存在、三大中值定理与辅助函数构造法',
    frequencyHint: 'T3 压轴证明题（6分）· 保底拿步骤分核心',
    signals: [
      '证方程至少一个实根，或证存在 ξ 使含 f′(ξ)、f(ξ) 等式成立。'
    ],
    steps: [
      '先写“在 [a,b] 连续、(a,b) 可导”拿步骤分。',
      '证根存在用零点定理，单调证唯一；含 ξ 等式把 ξ 换 x 凑辅助函数（e^x f、x f、f/x），验 F(a)=F(b) 套罗尔。'
    ],
    traps: [
      '证唯一根只用零点定理不写单调性会丢分；辅助函数要回代求导核对。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&f'(\xi)+f(\xi)=0 \Rightarrow F(x)=e^x f(x) \\
&xf'(\xi)+f(\xi)=0 \Rightarrow F(x)=x f(x) \\
&xf'(\xi)-f(\xi)=0 \Rightarrow F(x)=\frac{f(x)}{x}
\end{aligned}`,
    cheatTip: "唯一根=零点定理+单调；中值定理把 ξ 改 x 凑辅助函数，套闭连续开可导+F(a)=F(b)。",
  },
  {
    id: 'math_curve_green',
    subject: 'math',
    moduleId: 'math_proof_curve',
    moduleName: '中值定理证明题 & 曲线积分',
    roiTier: 'T3',
    questionTypes: ['choice', 'fill', 'calc'],
    title: '对弧长/对坐标曲线积分、格林公式与路径无关',
    frequencyHint: 'T3 高阶压轴 · 格林公式一键变二重积分',
    signals: [
      '对弧长/对坐标曲线积分，或问路径无关、封闭曲线积分。'
    ],
    steps: [
      '第一类 ds 按定积分算（下限小上限大）。',
      '第二类闭路逆时针套格林公式 ∬(Qx−Py)dσ；路径无关记 Qx=Py。'
    ],
    traps: [
      '顺时针闭路加负号；内部含奇点 (0,0) 不能直接用格林，需挖小圆。'
    ],
    formulaOrTemplate: String.raw`\begin{aligned}
&\oint_L P\,dx+Q\,dy = \iint_D\left(\frac{\partial Q}{\partial x}-\frac{\partial P}{\partial y}\right)dx\,dy \\
&\text{路径无关}\iff \frac{\partial Q}{\partial x}=\frac{\partial P}{\partial y}
\end{aligned}`,
    cheatTip: "第一类 ds 限小下大；闭路逆时针格林 ∬(Qx−Py)；路径无关 Qx=Py。",
  },
];

export const ENG_ROUTINES: readonly StudyRoutine[] = [
  {
    id: 'eng_grammar_clause',
    subject: 'eng',
    moduleId: 'eng_legacy_grammar',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    questionTypes: ['vocab_grammar'],
    title: '三大从句（定语 / 名词性 / 状语从句）连接词三步选法',
    frequencyHint: '英语核心语法基石 · 既考单选也反哺改错与翻译',
    signals: [
      '选项是 which/that/who/whom/whose/what/where/when 引导词；主干外多一句从句。'
    ],
    steps: [
      '空格前是名词多半定从；缺主宾选关系代词 which/that/who，主谓宾全选关系副词 where/when。',
      '逗号后、介词后不用 that；what 只引名词性从句；“某人的”用 whose。'
    ],
    traps: [
      '地点词后若从句缺宾语仍选 which/that，别盲选 where。'
    ],
    cheatTip: "缺主宾选关系代词，不缺选关系副词或 that；逗号介词后禁 that。",
  },
  {
    id: 'eng_grammar_nonfinite',
    subject: 'eng',
    moduleId: 'eng_legacy_grammar',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    questionTypes: ['vocab_grammar'],
    title: '非谓语动词（to do / doing / done）三态一眼判别',
    frequencyHint: '语法单选最高频 + 短文改错第二大考点',
    signals: [
      '选项是 do/to do/doing/done 变体；已有谓语却无并列连词。'
    ],
    steps: [
      '已有谓语且无连词，空填非谓语；找逻辑主语定关系。',
      '主动进行选 doing，被动完成选 done，目的将来选 to do。'
    ],
    traps: [
      'look forward to/be used to 等的 to 是介词，后接 doing。'
    ],
    cheatTip: "先数谓语定非谓语，再看逻辑主语：主动 doing、被动 done、目的 to do；介词 to 后 doing。",
  },
  {
    id: 'eng_grammar_tense_subj',
    subject: 'eng',
    moduleId: 'eng_legacy_grammar',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    questionTypes: ['vocab_grammar'],
    title: '动词时态语态与虚拟语气倒退法',
    frequencyHint: '单选与改错双栖高频送分题',
    signals: [
      '同一动词不同时态/被动；或出现 if/wish/suggest/insist/It is high time。'
    ],
    steps: [
      '时态看时间标志：since/so far 配 have done；by the end 配 had/will have done；物作主语常被动 be+done。',
      '虚拟：对现在 did/were+would do；对过去 had done+would have done；建议要求类用 (should)+原形。'
    ],
    traps: [
      'happen/occur/take place/belong to/consist of 无被动；suggest 暗示、insist 坚持认为用陈述语气。'
    ],
    cheatTip: "时态盯标志与主被动；虚拟：当前 did/were，过去 had done+would have done，建议要求 (should)+原形。",
  },
  {
    id: 'eng_grammar_inversion_emph',
    subject: 'eng',
    moduleId: 'eng_legacy_grammar',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    questionTypes: ['vocab_grammar'],
    title: '倒装句、强调句、主谓一致与反意疑问句',
    frequencyHint: '2010–2020 单选特色高频得分点',
    signals: [
      '否定词/Never/Only+状语放句首；或 It is...that... 强调句。'
    ],
    steps: [
      '否定词或 Only+状语放句首部分倒装（助动词提前）；Hardly...when/No sooner...than 前倒后不倒。',
      '拿掉 It is...that 句子仍完整即强调句，填 that（指人可用 who）。'
    ],
    traps: [
      'with/as well as 就远原则；neither...nor/there be 就近原则；the number of 单数，a number of 复数。'
    ],
    cheatTip: "否定/Only 状语句首=部分倒装；It is...that 完整=强调句只用 that/who；with 就远、neither 就近。",
  },
  {
    id: 'eng_vocab_collocation',
    subject: 'eng',
    moduleId: 'eng_legacy_grammar',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    roiTier: 'T2',
    questionTypes: ['vocab_grammar'],
    title: '英语词义辨析与固定短语搭配（选词单选）',
    frequencyHint: '占词汇语法单选近 45% · 靠语境与介词锁定',
    signals: [
      '同词性不同词义，或空格前后跟固定介词/宾语名词。'
    ],
    steps: [
      '先译全句抓感情逻辑；盯空后介词搭配淘汰选项。',
      '逐个代入比对词义，记形似词（affect/effect、adapt/adopt）。'
    ],
    traps: [
      '别按字面猜短语：turn down 拒绝/调低，put off 推迟，put out 扑灭。'
    ],
    cheatTip: "先译全句，再盯空前动词与空后介词，代入比对搭配。",
  },
  {
    id: 'eng_reading_detail',
    subject: 'eng',
    moduleId: 'eng_reading',
    moduleName: '阅读理解与判断',
    roiTier: 'T0',
    questionTypes: ['reading', 'tf'],
    title: '阅读细节定位、同义替换与正误判断（True/False）',
    frequencyHint: 'T0 50 分核心盘里占比超 70% · 必拿分阵地',
    signals: [
      '题干带人名/地名/数字，或 According to/Which is true；True/False 判断。'
    ],
    steps: [
      '圈关键词回原文定位原句，核对主语、否定、因果、时间范围。',
      '正确项多为同义替换；警惕偷换主语、only/all/never 极端词、无中生有。'
    ],
    traps: [
      '原词照搬却改了否定/范围词的多是诱饵；True 题要逐项排除其余三项。'
    ],
    cheatTip: "定位+同义替换；警惕绝对化与主语偷换，判断题紧扣原文对错对比。",
  },
  {
    id: 'eng_reading_infer_main',
    subject: 'eng',
    moduleId: 'eng_reading',
    moduleName: '阅读理解与判断',
    roiTier: 'T0',
    questionTypes: ['reading'],
    title: '阅读主旨大意、推理判断与词义猜测',
    frequencyHint: 'T0 每篇阅读结尾必考 1–2 题',
    signals: [
      'best title/main idea/purpose；或 infer/conclude/imply/猜词义。'
    ],
    steps: [
      '主旨读首段、各段首句、末段，高频核心词必须入题。',
      '推理不脑补；猜词看前后并列/转折/解释，代回通顺即选。'
    ],
    traps: [
      '局部细节不能当标题；熟词僻义要代入本句逻辑。'
    ],
    cheatTip: "主旨抓首段+段首句+末段高频词；推理不选脑补，猜词顺前后逻辑代。",
  },
  {
    id: 'eng_reading_attitude',
    subject: 'eng',
    moduleId: 'eng_reading',
    moduleName: '阅读理解与判断',
    roiTier: 'T0',
    questionTypes: ['reading'],
    title: '作者态度、语气观点与文章出处判断',
    frequencyHint: 'T0 高辨识送分阅读压轴题',
    signals: [
      '问 attitude/tone，或文章最可能来自哪种刊物。'
    ],
    steps: [
      '先划掉 indifferent/biased/puzzled/hostile 等态度词；盯转折后形容词定赞成/反对/客观。',
      '出处看体裁：号召购买=广告，科研新发现=科普杂志，事件五要素=新闻。'
    ],
    traps: [
      '态度站 However 之后；客观中立选 objective，不选 indifferent。'
    ],
    cheatTip: "砍掉 indifferent/biased/puzzled；盯转折后形容词定赞成/反对/客观。",
  },
  {
    id: 'eng_cloze_context',
    subject: 'eng',
    moduleId: 'eng_cloze',
    moduleName: '完形填空',
    roiTier: 'T2',
    questionTypes: ['cloze'],
    title: '完形填空·上下文复现与逻辑关系秒杀法',
    frequencyHint: 'T2 稳分核心技巧 · 不用靠背生词就能拿分',
    signals: [
      '空白前后有转折/因果/让步/并列连词；或前后原词/反义呼应。'
    ],
    steps: [
      '首句定基调；连词空译前后半句看顺反逻辑。',
      '实词空往前后 3 句找复现与同义提示。'
    ],
    traps: [
      'despite/in spite of 后接名词/动名词，although/though/while 才接句子。'
    ],
    cheatTip: "首句定基调，连词空看顺反，实词空找 3 句内复现与同义。",
  },
  {
    id: 'eng_cloze_collocation',
    subject: 'eng',
    moduleId: 'eng_cloze',
    moduleName: '完形填空',
    roiTier: 'T2',
    questionTypes: ['cloze'],
    title: '完形填空·词汇辨析与固定搭配速排',
    frequencyHint: 'T2 快速过题节奏控制 · 不恋战稳拿分',
    signals: [
      '四个不同动/名/形词义，或空格紧挨固定介词。'
    ],
    steps: [
      '先过语法门槛：介词后 doing，缺谓语看单复与时态。',
      '再查高频搭配（pay attention to/make progress 等）。'
    ],
    traps: [
      '别中式直译：学知识 acquire/gain knowledge，实现梦想 realize/achieve dream。'
    ],
    cheatTip: "看搭配+词性时态；生词辨析超 40 秒先过，保后文大题。",
  },
  {
    id: 'eng_banked_cloze',
    subject: 'eng',
    moduleId: 'eng_fast_score',
    moduleName: '翻译选择与十选五',
    roiTier: 'T0',
    questionTypes: ['banked_cloze'],
    title: '选词填空（十选五）词性分组 + 中英对译满分套路',
    frequencyHint: 'T0 全卷性价比天花板 · 5 题稳拿 15 分满分',
    signals: [
      '左栏中文原文+右栏 A–J 选词填 5 空。'
    ],
    steps: [
      '给 A–J 标词性（n/v/adj/adv）；对照中文原意锁定空格。',
      '同词性核对三单/时态/单复数，一空一锁定。'
    ],
    traps: [
      '只看英文空瞎猜会错；中文对了还要看动词形态与主被动。'
    ],
    cheatTip: "标词性→盯中文原意→核对三单时态，一空一锁定。",
  },
  {
    id: 'eng_trans_choice',
    subject: 'eng',
    moduleId: 'eng_fast_score',
    moduleName: '翻译选择与十选五',
    roiTier: 'T0',
    questionTypes: ['trans_choice'],
    title: '英译汉选择题三步精准排雷套路',
    frequencyHint: 'T0 稳定抢分板块（10 分）· 用排除法极准',
    signals: [
      '一句英文选最准中文翻译。'
    ],
    steps: [
      '查否定词、数字、比较级倍数、专有名词漏译/译反。',
      '查定语从句/介词短语修饰对象是否张冠李戴，核对时态与逻辑连词。'
    ],
    traps: [
      '通顺却改掉部分否定（not all）或间接宾语的选项是错项。'
    ],
    cheatTip: "先排否定/部分否定，再查修饰对象、被动与逻辑连词。",
  },
  {
    id: 'eng_ec_collocation',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·固定搭配、介词、冠词与形副混用',
    frequencyHint: 'T1 改错第一大高频榜首（占约 23%）',
    signals: [
      '划线处介词/冠词/形副后缀，或常见短语读着别扭。'
    ],
    steps: [
      '查固定短语介词配对与及物动词冗余（enter/marry/serve 后不加介）。',
      '形修名系、副修动形句；冠词 a/an 听读音。'
    ],
    traps: [
      '多余介词/冠词直接填“删掉”；hard 努力地 vs hardly 几乎不，friendly/lovely 是形容词。'
    ],
    cheatTip: "见介词查配对与及物冗余；形修名、副修形句；多余词填删掉。",
  },
  {
    id: 'eng_ec_nonfinite',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·非谓语动词与谓语数量排查法',
    frequencyHint: 'T1 改错第二高频主力（占约 22.5%）',
    signals: [
      '划线是动词原形/-ing/-ed/to do，或一句两个无连词动词。'
    ],
    steps: [
      '数谓语：有谓语无连词其余改非谓语；介词后改 doing。',
      '逻辑被动改 done；make/let/have sb. do 不加 to（被动 be made to do 补 to）。'
    ],
    traps: [
      '动词作主语用 Doing/To do；pay attention to/object to/look forward to 是介词接 doing。'
    ],
    cheatTip: "有谓语没连词改非谓语；介词/固定 to 后 doing；逻辑被动改 done。",
  },
  {
    id: 'eng_ec_pronoun_noun',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·代词指代一致与名词单复数',
    frequencyHint: 'T1 改错第三高频点（占约 13.8%）',
    signals: [
      '划线是名词单复或代词；前有 many/several/one of/much/little。'
    ],
    steps: [
      '可数名词遇 many/several/one of 加 -s；不可数（information/advice/news/equipment）不加 s。',
      '代词核对单复数、格位与反身代词。'
    ],
    traps: [
      'one of+the+最高级+复数名词；enjoy oneself/teach oneself 用反身代词。'
    ],
    cheatTip: "不可数别加 s，one of/many 后必加 s；代词核对单复数格位反身。",
  },
  {
    id: 'eng_ec_conj_parallel',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·连词逻辑冗余与平行结构对称',
    frequencyHint: 'T1 结构清晰一眼得分点（占约 11.3%）',
    signals: [
      'although/but 或 because/so 同现；或 and/or/than 并列连接。'
    ],
    steps: [
      'though/although 砍 but，because 砍 so；and/or/than 前后形式对齐。',
      '核对逻辑是否说反，转折用 but/yet。'
    ],
    traps: [
      'such...as/so...that、no sooner...than/hardly...when 关联词另一半别换错。'
    ],
    cheatTip: "though 砍 but、because 砍 so；并列前后形式照镜子对齐。",
  },
  {
    id: 'eng_ec_tense_voice',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·动词时态呼应与主被动语态',
    frequencyHint: 'T1 改错动词核心排查项（占约 10%）',
    signals: [
      '有时间坐标（yesterday/since/by the end/now），划线动词是某时态/被动式。'
    ],
    steps: [
      '对照前后句基准时态，过去叙事混现在时改过去式；since+过去点主句现在完成。',
      '主语是承受者改被动 be+done；三单别漏 -s。'
    ],
    traps: [
      'happen/occur/take place/break out/belong to/consist of 无被动。'
    ],
    cheatTip: "盯时间坐标与上下文时态；问自己主语主动还是被做，记牢无被动词。",
  },
  {
    id: 'eng_ec_clause_agree_subj',
    subject: 'eng',
    moduleId: 'eng_error',
    moduleName: '短文改错',
    roiTier: 'T1',
    questionTypes: ['error_corr'],
    title: '短文改错·从句引导词、主谓一致与虚拟语气',
    frequencyHint: 'T1 高辨识必杀三连查（占约 19.4%）',
    signals: [
      '划线是从句引导词，或 is/are/was/were/has/have，或 suggest/if/wish 从句。'
    ],
    steps: [
      '定从不用 what；逗号/介词后不用 that；从句完整用 where/when。',
      '剥插入语/介词短语找真正主谓；suggest/order 后用 (should)+原形，It is high time 用过去式。'
    ],
    traps: [
      'there be 就近；what/that 主语从句视为单数。'
    ],
    cheatTip: "what 不引定从、逗号介词不接 that；剥短语定主谓；suggest/time 查虚拟原形/过去式。",
  },
  {
    id: 'eng_trans_ce_clause',
    subject: 'eng',
    moduleId: 'eng_trans_ce',
    moduleName: '汉译英与翻译',
    roiTier: 'T1',
    questionTypes: ['trans_ce'],
    title: '汉译英·先主干后从句与经典比较/状从句型',
    frequencyHint: 'T1 汉译英（15 分）高频结构拿 12+ 分必用',
    signals: [
      '长句含如果/虽然/因为/当/只要/不管，或“越…越…”“最…的…”。'
    ],
    steps: [
      '先拎“谁+谓语+谁”搭主干；长“的”后置用 who/which/that 定从。',
      '套经典结构：The+比较级...,the+比较级...；最高级+ever done；not...until。'
    ],
    traps: [
      '两个动词无连词/that 连接是大忌；时间地点状语放句尾或句首。'
    ],
    cheatTip: "先搭主干，长的后置定从；背“越…越…”“最高级+ever done”模板。",
  },
  {
    id: 'eng_trans_ce_pattern',
    subject: 'eng',
    moduleId: 'eng_trans_ce',
    moduleName: '汉译英与翻译',
    roiTier: 'T1',
    questionTypes: ['trans_ce'],
    title: '汉译英·形式主语 It、被动无灵主语与核心短语',
    frequencyHint: 'T1 汉译英避免中式硬译（Chinglish）关键套路',
    signals: [
      '长/无主语句，或含被/使/让，或考核心短语。'
    ],
    steps: [
      '无主语句用 It is+adj.+to do / It is believed that；受事作主语用被动 be+done。',
      '交卷前查漏 be 动词、三单、时态。'
    ],
    traps: [
      '形容词前漏 be（He very busy ✗）；look forward to 后接 doing；动词作主语要 to/-ing。'
    ],
    cheatTip: "长/无主套 It is adj. to do；被/应该用 be+done；交卷查漏 be、三单、时态。",
  },
  {
    id: 'eng_writing_argument',
    subject: 'eng',
    moduleId: 'eng_writing',
    moduleName: '英语作文',
    roiTier: 'T1',
    questionTypes: ['writing'],
    title: '英语写作·议论文/现象观点类三段保底满分套路',
    frequencyHint: 'T1 20 分作文压轴大项 · 靠结构+零语法硬伤稳拿 15–17 分',
    signals: [
      '热点/谚语/图表/正反观点，写 120 词短文。'
    ],
    steps: [
      '三段：引话题亮观点→两点理由配例证→总结给建议。',
      '嵌一个定从+一个 It is adj. to do 或 Only in this way 倒装；写满 120–150 词。'
    ],
    traps: [
      '偏题/不足 100 词降档；避免 There have、Because...so、I very like 等中式错句。'
    ],
    formulaOrTemplate:
      '第一段（现象引出+明确观点） → 第二段（First and foremost... + Furthermore... 各配理由与例证） → 第三段（In conclusion... + Only in this way can we... 倒装升华）',
    cheatTip: "三段 130 词：观点→分论点例证→总结倒装；零三单错即稳 15+。",
  },
  {
    id: 'eng_writing_letter',
    subject: 'eng',
    moduleId: 'eng_writing',
    moduleName: '英语作文',
    roiTier: 'T1',
    questionTypes: ['writing'],
    title: '英语写作·应用文（书信 / 申请 / 建议信）格式套路',
    frequencyHint: 'T1 应用文考前必背格式分 · 格式对先保基本分',
    signals: [
      '书信/申请/建议/邀请等应用文，常规定身份 Li Hua。'
    ],
    steps: [
      '格式：称呼 Dear..., 结语 Yours sincerely, 署名 Li Hua。',
      '首段亮目的 I am writing to...；中段 First/Secondly 按点分条；尾段盼复 looking forward to hearing from you。'
    ],
    traps: [
      '漏称呼或落款丢分；look forward to 后接 hearing。'
    ],
    formulaOrTemplate:
      '称呼 Dear ..., → 首段点明写信目的（I am writing to...） → 中段按点分条（First / Secondly） → 尾段盼复（looking forward to hearing from you）+ Yours sincerely, Li Hua',
    cheatTip: "死盯 Dear... 与 Yours sincerely, 落款；首段目的、中段 123 点、尾段盼复。",
  },
];

export const ALL_ROUTINES: readonly StudyRoutine[] = [
  ...MATH_ROUTINES,
  ...ENG_ROUTINES,
];

export const ROUTINES_BY_ID: Record<string, StudyRoutine> = Object.fromEntries(
  ALL_ROUTINES.map((r) => [r.id, r])
);

export function getRoutineById(id?: string): StudyRoutine | undefined {
  if (!id) return undefined;
  return ROUTINES_BY_ID[id];
}

export function getRoutinesBySubject(subject: Subject): StudyRoutine[] {
  return ALL_ROUTINES.filter((r) => r.subject === subject);
}

/**
 * Fallback deterministic routine matcher when a question lacks explicit routineId.
 */
export function inferFallbackRoutineId(q: Question): string {
  if (q.routineId && ROUTINES_BY_ID[q.routineId]) {
    return q.routineId;
  }

  const blob = `${q.stem} ${q.options.join(' ')} ${q.analysis}`;

  if (q.subject === 'math') {
    switch (q.moduleId) {
      case 'math_limit':
        if (/定义域|值域|奇偶|反函数|复合函数|周期/.test(blob)) return 'math_limit_domain';
        if (/渐近线|高阶无穷小|低阶|同阶|比阶/.test(blob)) return 'math_limit_asymptote';
        if (/连续|间断点|e\^\{?1\/x|arctan/.test(blob)) return 'math_limit_cont_disc';
        if (/重要极限|1\^\\infty|\(1\+/.test(blob)) return 'math_limit_one_inf';
        if (/\\sin|\\tan|\\ln\(1|e\^x-1|1-\\cos|等价/.test(blob)) return 'math_limit_equiv';
        return 'math_limit_rational';
      case 'math_deriv':
        if (/导数定义|可导|不可导|\|x\|/.test(blob)) return 'math_deriv_def';
        if (/切线|法线|dy|微分|高阶导|y\^\{\(/.test(blob)) return 'math_deriv_tangent';
        if (/洛必达|不等式/.test(blob)) return 'math_deriv_lhopital';
        if (/单调|极值|最值|最大|最小|最省|利润|凹凸|拐点/.test(blob)) return 'math_deriv_extrema';
        return 'math_deriv_composite';
      case 'math_integral':
        if (/旋转|面积|体积/.test(blob)) return 'math_int_geom';
        if (/变上限|变下限|反常|广义/.test(blob)) return 'math_int_var_limit';
        if (/分部|反对幂三指|\\sqrt\{a\^2|\\ln x|\\arctan x/.test(blob)) return 'math_int_parts_trig';
        if (/\\int_\{?-|\\int_0\^|定积分/.test(blob)) return 'math_int_def_sym';
        return 'math_int_subst';
      case 'math_ode':
        if (/二阶|特征方程|特征根|y''/.test(blob)) return 'math_ode_second';
        return 'math_ode_first';
      case 'math_multi':
        if (/二重积分|\\iint|极坐标|交换.*次序/.test(blob)) return 'math_multi_double';
        return 'math_multi_partial';
      case 'math_vector':
        if (/平面|直线|距离|曲面|柱面|球面|旋转/.test(blob)) return 'math_vec_geom';
        return 'math_vec_ops';
      case 'math_series':
        if (/收敛半径|收敛域|幂级数|和函数|展开/.test(blob)) return 'math_series_power';
        return 'math_series_conv';
      case 'math_proof_curve':
        if (/曲线积分|\\oint|格林|路径无关/.test(blob)) return 'math_curve_green';
        return 'math_proof_mvt';
      default:
        return 'math_limit_rational';
    }
  }

  // English fallback matching
  switch (q.questionType) {
    case 'banked_cloze':
      return 'eng_banked_cloze';
    case 'trans_choice':
      return 'eng_trans_choice';
    case 'tf':
      return 'eng_reading_detail';
    case 'reading':
      if (/attitude|tone|from|magazine|newspaper/i.test(blob)) return 'eng_reading_attitude';
      if (/main idea|best title|mainly about|infer|imply|conclude|means|refers to/i.test(blob)) {
        return 'eng_reading_infer_main';
      }
      return 'eng_reading_detail';
    case 'cloze':
      if (/although|however|but|because|therefore|since|though|while|unless/i.test(blob)) {
        return 'eng_cloze_context';
      }
      return 'eng_cloze_collocation';
    case 'error_corr':
      switch (q.subTag) {
        case '非谓语动词':
          return 'eng_ec_nonfinite';
        case '代词与名词单复数':
          return 'eng_ec_pronoun_noun';
        case '连词与平行结构':
          return 'eng_ec_conj_parallel';
        case '时态语态':
          return 'eng_ec_tense_voice';
        case '定语从句':
        case '主谓一致':
        case '虚拟语气':
          return 'eng_ec_clause_agree_subj';
        case '固定搭配':
        default:
          return 'eng_ec_collocation';
      }
    case 'trans_ce':
      if (/越|如果|虽然|因为|无论|不管|直到|这是/.test(q.stem)) return 'eng_trans_ce_clause';
      return 'eng_trans_ce_pattern';
    case 'writing':
      if (/letter|apply|application|advice|suggest|invite|dear/i.test(q.stem)) {
        return 'eng_writing_letter';
      }
      return 'eng_writing_argument';
    case 'vocab_grammar':
    default:
      if (/which|that|who|whom|whose|what|where|when/i.test(q.options.join(' '))) {
        return 'eng_grammar_clause';
      }
      if (/hardly|seldom|not only|it is|neither|nor/i.test(blob)) {
        return 'eng_grammar_inversion_emph';
      }
      if (/if|wish|suggest|insist|would have/i.test(blob)) {
        return 'eng_grammar_tense_subj';
      }
      if (/\bto\s+\w+|\w+ing\b|\w+ed\b/i.test(q.options.join(' '))) {
        return 'eng_grammar_nonfinite';
      }
      return 'eng_vocab_collocation';
  }
}

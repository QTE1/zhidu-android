import type { ErrorSubTag, RoiTier, Subject } from '../types/question';
import type { MathGraphId } from '../components/StudyTools/MathFunctionGraphs';

export interface CheatsheetFormulaItem {
  title: string;
  badge?: '必背' | '巧记' | '二级结论' | '防坑' | '图像' | '大招';
  latex?: string;
  displayMode?: boolean;
  graphId?: MathGraphId;
  mnemonic?: string;
  note: string;
}

export interface ModuleCheatsheet {
  moduleId: string;
  subject: Subject;
  moduleName: string;
  shortName: string;
  roiTier: RoiTier;
  summary: string;
  items: CheatsheetFormulaItem[];
}

export interface ErrorCorrTrickItem {
  subTag: ErrorSubTag;
  frequencyHint: string;
  coreRule: string;
  traps: string[];
  exampleWrong: string;
  exampleRight: string;
}

export const MATH_CHEATSHEETS: readonly ModuleCheatsheet[] = [
  {
    moduleId: 'math_limit',
    subject: 'math',
    moduleName: '函数、极限与连续',
    shortName: '极限与连续',
    roiTier: 'T0',
    summary: 'T0 必拿满（约 28 分）：核心掌握等价无穷小、$1^\\infty$ 秒杀、左右极限与间断点四类速判。',
    items: [
      {
        title: '高频一阶等价无穷小（$x \\to 0$）',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\sin x &\sim x, & \tan x &\sim x \\
\arcsin x &\sim x, & \arctan x &\sim x \\
\ln(1+x) &\sim x, & e^x - 1 &\sim x
\end{aligned}`,
        displayMode: true,
        mnemonic: '整体趋零 → 乘除可换，加减先看是否抵消。',
        note: '将 $x$ 换成任意趋于 $0$ 的整体 $\\square$ 均成立，例如 $\\ln(1+2x)\\sim 2x$；遇加减抵消先用二阶/三阶等价或泰勒展开。',
      },
      {
        title: '高阶等价无穷小（加减抵消秒杀）',
        badge: '巧记',
        latex: String.raw`\begin{aligned}
1 - \cos x &\sim \frac{1}{2}x^2, & (1+x)^\alpha - 1 &\sim \alpha x \\
a^x - 1 &\sim x\ln a, & x - \sin x &\sim \frac{1}{6}x^3 \\
\tan x - x &\sim \frac{1}{3}x^3, & \tan x - \sin x &\sim \frac{1}{2}x^3
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「一减余弦半个方；$x$ 减正弦六分之一，正切减 $x$ 三分之一，切减弦是二分之一（全是三次方）」。',
        note: '看到 $x - \\sin x$、$\\tan x - x$、$1 - \\cos x$ 直接替换，一步省掉 2–3 次洛必达！',
      },
      {
        title: '$1^\\infty$ 型极限秒杀公式',
        badge: '必背',
        latex: String.raw`\begin{aligned}
&\lim [1 + u(x)]^{v(x)} = e^{\lim u(x)v(x)} \\[4pt]
&\lim f(x)^{g(x)} = e^{\lim [f(x)-1]\cdot g(x)} \\[4pt]
&\text{条件：}u\to 0,\; f\to 1,\; v,g\to\infty
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「底减 $1$，乘指数，戴上 $e$ 帽秒出数」，不用费劲硬凑 $1+\\frac{1}{\\square}$！',
        note: '先确认底数趋于 $1$、指数趋于 $\\infty$，直接算出指数极限 $A = \\lim [f(x)-1]\\cdot g(x)$，答案就是 $e^A$。',
      },
      {
        title: '间断点四类速判',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\text{可去：}&\lim_{x\to x_0^-} f(x) = \lim_{x\to x_0^+} f(x) \neq f(x_0) \\
\text{跳跃：}&\lim_{x\to x_0^-} f(x) \neq \lim_{x\to x_0^+} f(x)\;\text{（均存在）} \\
\text{无穷：}&\text{左或右极限为 }\infty \\
\text{振荡：}&\text{极限振荡不存在（如 }\sin\frac{1}{x}\text{）}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「左右都存在归第一类（等可去、不等跳）；任一不存在归第二类（冲无穷、来回荡）」。',
        note: '找间断点优先看：① 分母为 $0$ 的点；② 分段函数的分界点；③ 含 $\\frac{1}{x}$、$\\ln x$ 的无定义点。',
      },
      {
        title: '符号函数 $\\operatorname{sgn}(x)$ 与分界点连续性',
        badge: '防坑',
        graphId: 'sgn_and_abs',
        latex: String.raw`\begin{aligned}
\operatorname{sgn}(x) &= \begin{cases} 1, & x > 0 \\ 0, & x = 0 \\ -1, & x < 0 \end{cases} \\[4pt]
\lim_{x\to x_0^-} f(x) &= \lim_{x\to x_0^+} f(x) = f(x_0)\quad(\text{连续})
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「$\\operatorname{sgn}(x)$ 就是判正负号：正变 $1$、零为 $0$、负变 $-1$；连续必查左 $=$ 右 $=$ 值」。',
        note: '遇到 $|x|$、$e^{\\frac{1}{x}}$、$\\arctan\\frac{1}{x}$、$\\operatorname{sgn}(x)$ 时，分别求零点处的左右极限，再与函数值比较。',
      },
    ],
  },
  {
    moduleId: 'math_deriv',
    subject: 'math',
    moduleName: '一元函数导数与微分',
    shortName: '导数与微分',
    roiTier: 'T0',
    summary: 'T0 必拿满（约 28 分）：导数定义凑系数、参数/隐函数求导、幂指对数求导、极值拐点与渐近线。',
    items: [
      {
        title: '导数定义万能凑型公式',
        badge: '巧记',
        latex: String.raw`\lim_{h\to 0} \frac{f(x_0 + a h) - f(x_0 + b h)}{c h} = \frac{a - b}{c}\,f'(x_0)`,
        displayMode: true,
        mnemonic: "分子两系数相减除分母系数，乘 f′(x₀)；如 (2h−(−h))/3h。",
        note: "前提是 f 在 x₀ 可导；分子是 f(x₀)−f(x₀+h) 时先看成 a=0、b=1，别漏负号。",
      },
      {
        title: '参数方程一阶与二阶导数',
        badge: '防坑',
        latex: String.raw`\begin{aligned}
\frac{dy}{dx} &= \frac{y'(t)}{x'(t)} \\[4pt]
\frac{d^2 y}{dx^2} &= \frac{d}{dt}\!\left(\frac{y'(t)}{x'(t)}\right)\cdot\frac{1}{x'(t)} = \frac{y''(t)x'(t) - x''(t)y'(t)}{[x'(t)]^3}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「一阶 $y$ 导除 $x$ 导；二阶求完对 $t$ 导，千万再除一个 $x\'(t)$！」。',
        note: '全卷最高频丢分坑：很多人对 $\\frac{y\'(t)}{x\'(t)}$ 求完关于 $t$ 的导数就直接停手，忘了末尾再乘 $\\frac{1}{x\'(t)}$。',
      },
      {
        title: '幂指函数求导（对数求导法）',
        badge: '必背',
        latex: String.raw`\begin{aligned}
y = u(x)^{v(x)} &= e^{v(x)\ln u(x)} \\[4pt]
y' &= u(x)^{v(x)}\left[v'(x)\ln u(x) + v(x)\frac{u'(x)}{u(x)}\right]
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「底数指数都有 $x$，先变 $e^{\\text{指}\\cdot\\ln\\text{底}}$，再照搬原式乘指数导」。',
        note: '连乘、连除、多层根式也优先两边取 $\\ln$ 再求导，比硬套乘除法则快 3 倍且不易出错。',
      },
      {
        title: '极值点与拐点判定',
        badge: '防坑',
        latex: String.raw`\begin{aligned}
&f'(x_0)=0,\; f''(x_0)<0 \implies \text{极大值（}>0\text{ 极小值）} \\
&f''(x)\text{ 在 }x_0\text{ 左右变号} \implies \text{拐点 }\bigl(x_0,\,f(x_0)\bigr)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「二阶导负像哭脸（凸、极大），二阶导正像笑脸（凹、极小）；极值写 $x_0$，拐点写坐标 $(x_0, y_0)$」。',
        note: '填空题极高频扣分细节：问「极值点」只填横坐标 $x_0$；问「拐点」必须填完整坐标 $(x_0, f(x_0))$！',
      },
      {
        title: '渐近线三步排查法',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\text{铅直：}&\lim_{x\to x_0}f(x)=\infty \implies x=x_0 \\
\text{水平：}&\lim_{x\to\infty}f(x)=b \implies y=b \\
\text{斜渐近线：}&k=\lim_{x\to\infty}\frac{f(x)}{x},\;\; b=\lim_{x\to\infty}\bigl[f(x)-kx\bigr]
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「一找无定义点算铅直，二趋无穷算水平，水平没有再算斜」。',
        note: '在同一无穷方向（$+\\infty$ 或 $-\\infty$）上，水平渐近线与斜渐近线互斥，不会同时存在。',
      },
    ],
  },
  {
    moduleId: 'math_integral',
    subject: 'math',
    moduleName: '一元函数积分学',
    shortName: '一元积分',
    roiTier: 'T0',
    summary: 'T0 最高分板块（约 32 分）：基本积分表、分部「反对幂三指」、变上限求导、奇偶对称与面积体积。',
    items: [
      {
        title: '高频基本积分表（反三角与根式）',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\int \frac{dx}{x^2 + a^2} &= \frac{1}{a}\arctan\frac{x}{a} + C \\[4pt]
\int \frac{dx}{\sqrt{a^2 - x^2}} &= \arcsin\frac{x}{a} + C \\[4pt]
\int \frac{dx}{x^2 - a^2} &= \frac{1}{2a}\ln\left|\frac{x-a}{x+a}\right| + C \\[4pt]
\int \sec^2 x\,dx &= \tan x + C
\end{aligned}`,
        displayMode: true,
        mnemonic: "平方和配 arctan 带 1/a；根号减方配 arcsin；平方差配 1/(2a)ln。",
        note: "不定积分最后别漏 +C；二次式先配方再套这四个母公式。",
      },
      {
        title: '分部积分万能口诀：反对幂三指',
        badge: '巧记',
        graphId: 'tabular_integration_diagram',
        latex: String.raw`\int u\,dv = uv - \int v\,du`,
        displayMode: true,
        mnemonic: '口诀：「反三角、对数、幂函数、三角、指数——谁靠前留着当 $u$，谁靠后凑进 $d(\\cdots)$」。',
        note: '单独遇 $\\ln x$、$\\arcsin x$、$\\arctan x$ 把 $1$ 凑成 $dx$；遇 $e^{ax}\\sin bx$ 连续分部两次「回娘家」移项解出即可。',
      },
      {
        title: '变上限积分求导通用公式',
        badge: '必背',
        latex: String.raw`\frac{d}{dx}\int_{\varphi(x)}^{\psi(x)} f(t)\,dt = f\bigl(\psi(x)\bigr)\psi'(x) - f\bigl(\varphi(x)\bigr)\varphi'(x)`,
        displayMode: true,
        mnemonic: '口诀：「上限代入乘上导，减去下限代入乘下导」。',
        note: '若被积函数里混着自变量 $x$（如 $\\int_0^x (x-t)f(t)\\,dt$），必须先拆开把 $x$ 提到积分号外面，再求导！',
      },
      {
        title: '对称区间奇偶性与区间再现',
        badge: '巧记',
        latex: String.raw`\begin{aligned}
\int_{-a}^{a} f(x)\,dx &= \begin{cases} 0, & f \text{ 为奇函数} \\ 2\int_0^a f(x)\,dx, & f \text{ 为偶函数} \end{cases} \\[4pt]
\int_a^b f(x)\,dx &= \int_a^b f(a+b-x)\,dx
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「见 $[-a, a]$ 先拆奇偶，偶倍奇零省一半；见 $\\frac{\\sin x}{\\sin x+\\cos x}$ 用区间再现两式相加」。',
        note: '常见经典结论：$\\int_0^{\\frac{\\pi}{2}} \\frac{\\sin^n x}{\\sin^n x + \\cos^n x}\\,dx = \\frac{\\pi}{4}$（直接秒选！）。',
      },
      {
        title: '平面面积与旋转体体积',
        badge: '必背',
        latex: String.raw`\begin{aligned}
S &= \int_a^b \bigl|f(x)-g(x)\bigr|\,dx \\
V_x &= \pi \int_a^b [f(x)]^2\,dx, \qquad V_y = 2\pi \int_a^b x\,|f(x)|\,dx \;\;(a\ge 0)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「绕 $x$ 轴圆盘法 $\\pi\\int y^2\\,dx$；绕 $y$ 轴柱壳法 $2\\pi\\int x|y|\\,dx$（像卷卫生纸）」。',
        note: '应用大题几乎年年考！先画草图求交点定上下限，再决定按 $x$ 积还是按 $y$ 积更顺手。',
      },
    ],
  },
  {
    moduleId: 'math_ode',
    subject: 'math',
    moduleName: '常微分方程',
    shortName: '微分方程',
    roiTier: 'T1',
    summary: 'T1 套路提分区（约 14 分）：步骤最死板、最好拿满分的板块，记住三个通解公式即可通杀。',
    items: [
      {
        title: '可分离变量与齐次方程',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\frac{dy}{dx} = f(x)g(y) &\implies \int \frac{dy}{g(y)} = \int f(x)\,dx \\
\frac{dy}{dx} = \varphi\!\left(\frac{y}{x}\right) &\xrightarrow{u = \frac{y}{x}} x\frac{du}{dx} + u = \varphi(u)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「能分就分各回各家；见 $\\frac{y}{x}$ 令 $u=\\frac{y}{x}$，记住 $y\'=u+xu\'$」。',
        note: '两边同时积分只需在一边加常数 $C$；题目给初值条件 $y(x_0)=y_0$ 时，尽早代入把 $C$ 算出来。',
      },
      {
        title: '一阶线性非齐次通解公式',
        badge: '必背',
        latex: String.raw`\begin{aligned}
&y' + P(x)y = Q(x) \\[4pt]
&y = e^{-\int P(x)\,dx}\left(\int Q(x)\,e^{\int P(x)\,dx}\,dx + C\right)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「外负内正 $e$ 积分，括号里面乘 $Q$ 加 $C$；展开别漏乘常数 $C$！」。',
        note: '套公式前必须先把 $y\'$ 前的系数化为 $1$，并带符号认准 $P(x)$（如 $y\'-\\frac{2}{x}y$ 中 $P(x)=-\\frac{2}{x}$）。',
      },
      {
        title: '二阶常系数齐次方程（特征根 $r^2+pr+q=0$）',
        badge: '巧记',
        latex: String.raw`\begin{aligned}
\Delta > 0:\quad y &= C_1 e^{r_1 x} + C_2 e^{r_2 x} \\
\Delta = 0:\quad y &= (C_1 + C_2 x)e^{rx} \\
\Delta < 0:\quad y &= e^{\alpha x}(C_1\cos\beta x + C_2\sin\beta x) \quad (r=\alpha\pm\beta i)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「两实根各占一 $e$；重根括号带个 $x$；复根实部上 $e$ 指数，虚部进正余弦」。',
        note: '看到 $y\'\'$ 换成 $r^2$、$y\'$ 换成 $r$、$y$ 换成 $1$（不是 $0$！），3 秒写出特征方程。',
      },
      {
        title: '二阶非齐次特解 $y^*$ 设法',
        badge: '防坑',
        latex: String.raw`f(x) = P_m(x)e^{\lambda x} \implies y^* = x^k Q_m(x)e^{\lambda x}`,
        displayMode: true,
        mnemonic: '口诀：「照抄同次多项式，再看 $\\lambda$ 是特征根几重根就乘几个 $x$（$k\\in\\{0,1,2\\}$）」。',
        note: '若自由项为 $e^{\\lambda x}(A\\cos\\omega x+B\\sin\\omega x)$，看 $\\lambda\\pm\\omega i$ 是否为特征根，是就乘 $x$，且正余弦必须成对设。',
      },
    ],
  },
  {
    moduleId: 'math_multi',
    subject: 'math',
    moduleName: '多元函数微积分（偏导+二重积分）',
    shortName: '多元微积分',
    roiTier: 'T1',
    summary: 'T1 套路提分区（约 20 分）：偏导全微分、隐函数求导、$AC-B^2$ 判极值、画图换序与极坐标。',
    items: [
      {
        title: '方向导数',
        badge: '必背',
        latex: String.raw`D_{\vec l}f=\nabla f\cdot\frac{\vec l}{|\vec l|},\quad \vec l\ne 0`,
        displayMode: true,
        mnemonic: '函数可微时，求梯度 → 方向单位化 → 点乘。',
        note: '如梯度为 (2,1)，方向 (6,−8) 先除以 10，点乘得到 2/5。',
      },
      {
        title: '隐函数偏导与全微分公式',
        badge: '必背',
        latex: String.raw`\begin{aligned}
F(x,y,z)=0 &\implies \frac{\partial z}{\partial x} = -\frac{F_x}{F_z},\qquad \frac{\partial z}{\partial y} = -\frac{F_y}{F_z} \\[4pt]
dz &= \frac{\partial z}{\partial x}\,dx + \frac{\partial z}{\partial y}\,dy
\end{aligned}`,
        displayMode: true,
        mnemonic: '先移项。分母是对因变量的偏导，须非零，再加负号。',
        note: '最容易漏掉公式最前面的负号！算 $F_x$ 时把 $y,z$ 当纯数字常数即可。',
      },
      {
        title: '二元无条件极值（$AC-B^2$ 判别法）',
        badge: '必背',
        latex: String.raw`\begin{aligned}
&A = f_{xx},\quad B = f_{xy},\quad C = f_{yy} \\[4pt]
&\Delta = AC - B^2 \begin{cases} >0,\; A<0 &\implies \text{极大值} \\ >0,\; A>0 &\implies \text{极小值} \\ <0 &\implies \text{非极值} \end{cases}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「先解 $f_x=0, f_y=0$ 找驻点；$AC-B^2>0$ 才有极，$A$ 负极大 $A$ 正极小」。',
        note: '若题目带约束条件 $\\varphi(x,y)=0$，直接构造拉格朗日函数 $L = f(x,y) + \\lambda\\varphi(x,y)$ 求偏导联立。',
      },
      {
        title: '二重积分交换积分次序',
        badge: '巧记',
        latex: String.raw`\begin{aligned}
\iint_D f(x,y)\,d\sigma &= \int_a^b dx \int_{\varphi_1(x)}^{\varphi_2(x)} f(x,y)\,dy \\[4pt]
&= \int_c^d dy \int_{\psi_1(y)}^{\psi_2(y)} f(x,y)\,dx
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「先对 $y$ 积画竖线（下进上出），先对 $x$ 积画横线（左进右出）；见 $e^{x^2}$、$\\frac{\\sin x}{x}$ 必换序」。',
        note: '绝对不能把上下限里的字母直接对调！一定要画区域草图找交点，再反解边界方程。',
      },
      {
        title: '二重积分极坐标变换',
        badge: '防坑',
        graphId: 'polar_circles',
        latex: String.raw`\begin{aligned}
x &= r\cos\theta,\qquad y = r\sin\theta \\
x^2 + y^2 &= r^2,\qquad d\sigma = r\,dr\,d\theta
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「见圆见 $x^2+y^2$ 秒换极坐标，面积元 $r\\,dr\\,d\\theta$ 千万别忘乘 $r$！」。',
        note: '原点圆盘取 $0\\le r\\le R$。圆心 $(a,0)$、半径 $a>0$ 时，$0\\le r\\le 2a\\cos\\theta$，$-\\pi/2\\le\\theta\\le\\pi/2$。',
      },
    ],
  },
  {
    moduleId: 'math_vector',
    subject: 'math',
    moduleName: '向量代数与空间解析几何',
    shortName: '向量几何',
    roiTier: 'T1',
    summary: 'T1 稳分板块（约 10 分）：垂直点乘 0、平行成比例、点面距与旋转曲面「绕谁谁不变」。',
    items: [
      {
        title: '向量点乘与叉乘',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\vec{a}\cdot\vec{b} &= |\vec{a}||\vec{b}|\cos\theta = a_x b_x + a_y b_y + a_z b_z \\[4pt]
\vec{a}\times\vec{b} &= \begin{vmatrix} \vec{i} & \vec{j} & \vec{k} \\ a_x & a_y & a_z \\ b_x & b_y & b_z \end{vmatrix}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「垂直点乘等于 $0$；平行对应成比例（叉乘为 $\\vec{0}$）；面积模长看叉乘」。',
        note: '求同时垂直于两向量的公垂向量（或两平面交线方向向量），直接算 $\\vec{n}_1\\times\\vec{n}_2$。',
      },
      {
        title: '平面点法式与点到平面距离',
        badge: '必背',
        latex: String.raw`\begin{aligned}
&A(x-x_0)+B(y-y_0)+C(z-z_0)=0 \\[4pt]
&d = \frac{|Ax_0+By_0+Cz_0+D|}{\sqrt{A^2+B^2+C^2}}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「平面系数就是法向量 $(A,B,C)$；点面距分子代入取绝对，分母法向求模长」。',
        note: '平面缺哪个字母就平行于哪个轴（如 $2x+3y=5$ 缺 $z$，故平行于 $z$ 轴）。',
      },
      {
        title: '空间直线对称式与参数式',
        badge: '必背',
        latex: String.raw`\frac{x-x_0}{m} = \frac{y-y_0}{n} = \frac{z-z_0}{p} = t \iff \begin{cases} x = x_0 + mt \\ y = y_0 + nt \\ z = z_0 + pt \end{cases}`,
        displayMode: true,
        mnemonic: '口诀：「分母 $(m,n,p)$ 是方向向量；直线交平面，一律设 $=t$ 代入解 $t$」。',
        note: '若分子是 $1-x$ 务必先改写为 $\\frac{x-1}{-1}$，别搞错方向向量正负号！',
      },
      {
        title: '旋转曲面方程',
        badge: '巧记',
        latex: String.raw`f(y,z)=0 \text{ 绕 } z \text{ 轴旋转} \implies f\!\left(\pm\sqrt{x^2+y^2},\; z\right)=0`,
        displayMode: true,
        mnemonic: '口诀：「绕谁谁不变，另一个字母换成 $\\pm\\sqrt{\\text{另外两轴平方和}}$」。',
        note: '例：$y^2=2z$ 绕 $z$ 轴旋转，$z$ 不变，$y$ 换 $\\pm\\sqrt{x^2+y^2}$，瞬间得到 $x^2+y^2=2z$。',
      },
    ],
  },
  {
    moduleId: 'math_series',
    subject: 'math',
    moduleName: '无穷级数',
    shortName: '无穷级数',
    roiTier: 'T2',
    summary: 'T2 抓基础分（约 10 分）：必要条件、$p$-级数、比值法与幂级数收敛域（端点单独代入）。',
    items: [
      {
        title: '收敛必要条件与 $p$-级数',
        badge: '必背',
        latex: String.raw`\begin{aligned}
\sum_{n=1}^{\infty} u_n \text{ 收敛} &\implies \lim_{n\to\infty} u_n = 0 \\[4pt]
\sum_{n=1}^{\infty} \frac{1}{n^p} &\begin{cases} \text{收敛}, & p > 1 \\ \text{发散}, & p \le 1 \end{cases}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「通项不趋 $0$ 必发散；$p$-级数大 $1$ 收、小等 $1$ 散；交错调和 $\\sum\\frac{(-1)^n}{n}$ 条件收敛」。',
        note: '选择题秒杀第一招：先瞄一眼 $\\lim_{n\\to\\infty} u_n$ 是不是 $0$，不是 $0$ 直接秒判发散！',
      },
      {
        title: '正项级数比值法与根值法',
        badge: '必背',
        latex: String.raw`\rho = \lim_{n\to\infty}\frac{u_{n+1}}{u_n}\;\;\text{或}\;\;\lim_{n\to\infty}\sqrt[n]{u_n} \;\begin{cases} < 1, & \text{收敛} \\ > 1, & \text{发散} \\ = 1, & \text{失效} \end{cases}`,
        displayMode: true,
        mnemonic: '口诀：「见阶乘 $n!$、$a^n$ 用比值；见整体 $n$ 次方用根值；小于 $1$ 收、大于 $1$ 散」。',
        note: '当 $\\rho=1$ 时比值/根值法失效，需退回比较审敛法或与 $p$-级数做等价无穷小比较。',
      },
      {
        title: '幂级数收敛半径与收敛域',
        badge: '防坑',
        latex: String.raw`\begin{aligned}
\rho &= \lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right| \implies R = \frac{1}{\rho} \\[4pt]
&\text{收敛区间 }(-R,R)\text{，再单独代入验 }x=\pm R
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「收敛区间开括号，收敛域必须把两端点代回去验！缺项幂级数带 $x$ 一起做比值」。',
        note: '遇 $\\sum a_n x^{2n}$ 等缺项幂级数切勿直接套 $\\frac{a_{n+1}}{a_n}$，直接令 $\\lim\\left|\\frac{u_{n+1}(x)}{u_n(x)}\\right|<1$ 最稳。',
      },
      {
        title: '三大核心麦克劳林展开式',
        badge: '必背',
        latex: String.raw`\begin{aligned}
e^x &= \sum_{n=0}^{\infty}\frac{x^n}{n!}, \qquad x\in(-\infty,+\infty) \\
\frac{1}{1-x} &= \sum_{n=0}^{\infty} x^n, \qquad x\in(-1,1) \\
\ln(1+x) &= \sum_{n=1}^{\infty}\frac{(-1)^{n-1}}{n}x^n, \qquad x\in(-1,1]
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「$e^x$ 除以阶乘全实数；等比 $\\frac{1}{1-x}$ 区间开；$\\ln(1+x)$ 正负交替右端点闭」。',
        note: '牢记这三个展开式再配合逐项求导/积分，即可拿下 90% 的级数展开与求和函数题。',
      },
    ],
  },
  {
    moduleId: 'math_proof_curve',
    subject: 'math',
    moduleName: '中值定理证明题 & 曲线积分',
    shortName: '证明与曲线',
    roiTier: 'T3',
    summary: 'T3 稳拿步骤分区（约 8 分）：先写连续可导拿步骤分，背熟四大辅助函数与格林公式。',
    items: [
      {
        title: '零点定理与罗尔定理模板',
        badge: '必背',
        latex: String.raw`\begin{aligned}
f(a)f(b) < 0 &\implies \exists\,\xi\in(a,b),\; f(\xi)=0 \\
f(a) = f(b) &\implies \exists\,\xi\in(a,b),\; f'(\xi)=0
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「开头必写「在 $[a,b]$ 连续、$(a,b)$ 可导」，不管会不会做先白拿步骤分！」。',
        note: '遇 $f(b)-f(a)$ 与 $(b-a)$ 同现优先套拉格朗日；遇两函数比值 $\\frac{f(b)-f(a)}{g(b)-g(a)}$ 套柯西中值定理。',
      },
      {
        title: '罗尔定理四大经典辅助函数',
        badge: '巧记',
        latex: String.raw`\begin{aligned}
f'(\xi)+f(\xi)=0 &\implies F(x)=e^x f(x) \\
xf'(\xi)+f(\xi)=0 &\implies F(x)=x f(x) \\
xf'(\xi)-f(\xi)=0 &\implies F(x)=\frac{f(x)}{x} \\
f'(\xi)+g'(\xi)f(\xi)=0 &\implies F(x)=e^{g(x)}f(x)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「导加原乘 $e^x$，系数 $x$ 加乘 $x$、减除 $x$；遇到一般加 $g\'$ 就乘 $e^{g(x)}$」。',
        note: '万能反推法：把证明目标里的 $\\xi$ 换成 $x$，当成微分方程分离变量积分，凑出常数 $=C$ 的左边就是 $F(x)$。',
      },
      {
        title: '第二类平面曲线积分：格林公式',
        badge: '必背',
        latex: String.raw`\oint_L P\,dx + Q\,dy = \iint_D \left(\frac{\partial Q}{\partial x} - \frac{\partial P}{\partial y}\right)dx\,dy`,
        displayMode: true,
        mnemonic: '口诀：「正向（逆时针）闭曲线，$Q$ 对 $x$ 减 $P$ 对 $y$；若两者相等，积分与路径无关」。',
        note: '顺时针闭曲线前加负号；曲线未闭合时，可补一条简单直线段（如坐标轴）凑闭曲线后再减去补线段积分。',
      },
    ],
  },
  {
    moduleId: 'math_shortcuts',
    subject: 'math',
    moduleName: '河南专升本 · 必记二级结论',
    shortName: '必记二级结论',
    roiTier: 'T0',
    summary: '考场省时核武器：记住这些高频二级结论，选择填空题可直接 5 秒出答案，不用硬算。',
    items: [
      {
        title: '四大「分身怪」在 $x \\to 0^\\pm$ 的左右极限速查',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
\lim_{x\to 0^+} e^{\frac{1}{x}} &= +\infty, & \lim_{x\to 0^-} e^{\frac{1}{x}} &= 0 \\[4pt]
\lim_{x\to 0^+} \arctan\frac{1}{x} &= \frac{\pi}{2}, & \lim_{x\to 0^-} \arctan\frac{1}{x} &= -\frac{\pi}{2} \\[4pt]
\lim_{x\to 0^+} \frac{|x|}{x} &= 1, & \lim_{x\to 0^-} \frac{|x|}{x} &= -1
\end{aligned}`,
        displayMode: true,
        mnemonic: "指数函数右无穷左归零；反三角右正半 π 左负半 π；|x|/x 右 1 左 −1。",
        note: "含指数型、反三角型、符号函数的间断点题直接套表定性。",
      },
      {
        title: '无穷大增长速度排位（$x\\to +\\infty$）',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
&\ln^\alpha x \;\ll\; x^\beta \;\ll\; a^x \;\ll\; n! \;\ll\; n^n \\[4pt]
&(\alpha>0,\;\beta>0,\;a>1)
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「对幂指阶幂（对数最小，幂函数次之，指数压幂，阶乘压指数，$n^n$ 称王）」。',
        note: '当 $x,n\\to+\\infty$ 时，$\\frac{\\ln x}{x}$、$\\frac{x^{100}}{e^x}$ 和 $\\frac{2^n}{n!}$ 都趋于零。阶乘中的 $n$ 取正整数。',
      },
      {
        title: '奇偶性与周期性的导数/积分结论',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
&\text{求导翻奇偶：奇导偶、偶导奇（偶且可导}\Rightarrow f'(0)=0\text{）} \\[4pt]
&\int_0^x f(t)\,dt\text{：奇积偶、偶积奇（下限必须是 }0\text{）}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「导一次翻一次，从 $0$ 积一次也翻一次；偶函数若可导，$f\'(0)=0$ 白送条件」。',
        note: '特例经典奇函数：$\\ln\\bigl(x+\\sqrt{x^2+1}\\bigr)$、$\\frac{e^x-1}{e^x+1}$、$\\ln\\frac{1-x}{1+x}$，在 $[-a,a]$ 上积分直接等于 $0$！',
      },
      {
        title: '华里士点火公式（$\\sin^n x / \\cos^n x$ 积分秒杀）',
        badge: '二级结论',
        latex: String.raw`\int_0^{\frac{\pi}{2}} \sin^n x\,dx = \int_0^{\frac{\pi}{2}} \cos^n x\,dx = \begin{cases}
\dfrac{n-1}{n}\cdot\dfrac{n-3}{n-2}\cdots\dfrac{1}{2}\cdot\dfrac{\pi}{2}, & n\text{ 为偶数} \\[8pt]
\dfrac{n-1}{n}\cdot\dfrac{n-3}{n-2}\cdots\dfrac{2}{3}\cdot 1, & n\text{ 为奇数}
\end{cases}`,
        displayMode: true,
        mnemonic: '口诀：「分母 $n$ 起步，分子减一跟，每次各减 $2$；偶数末尾乘 $\\frac{\\pi}{2}$，奇数末尾乘 $1$」。',
        note: '高频记死前几个：$n=2\\to\\frac{\\pi}{4}$，$n=3\\to\\frac{2}{3}$，$n=4\\to\\frac{3\\pi}{16}$；区间若是 $[0,\\pi]$ 直接乘 $2$（偶次）或先看奇偶。',
      },
      {
        title: '反常积分 $p$-判别法（对比级数防混）',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
\int_1^{+\infty} \frac{1}{x^p}\,dx &\;\text{收敛} \iff p > 1 \qquad\text{（大区间：}p\text{ 要大）} \\[4pt]
\int_0^{1} \frac{1}{x^p}\,dx &\;\text{收敛} \iff p < 1 \qquad\text{（小区间：}p\text{ 要小）}
\end{aligned}`,
        displayMode: true,
        mnemonic: '口诀：「大区大收（$p>1$），小区小收（$p<1$）；$p=1$ 在哪边都发散！」。',
        note: '选择题秒杀神器：比如判断 $\\int_0^1 \\frac{1}{\\sqrt{x}}\\,dx$，小区间 $p=\\frac{1}{2}<1$，一眼判收敛！',
      },
      {
        title: '高频高阶导数通用公式',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
(e^{kx})^{(n)} &= k^n e^{kx}, & (x^n)^{(n)} &= n! \\
(\sin x)^{(n)} &= \sin\!\left(x+\frac{n\pi}{2}\right), & (\ln x)^{(n)} &= \frac{(-1)^{n-1}(n-1)!}{x^n}
\end{aligned}`,
        displayMode: true,
        mnemonic: "e^{kx} 每导吐一个 k；sin/cos 每导加 π/2；ln x 导 n 次交替乘 (n−1)!/xⁿ。",
        note: "先求 1、2 阶验证正负号和系数，再套模板，不必逐阶展开。",
      },
      {
        title: '几个常用定积分与极限快算值',
        badge: '二级结论',
        latex: String.raw`\begin{aligned}
\lim_{x\to 0}\left(\frac{a^x+b^x}{2}\right)^{\frac{1}{x}} &= \sqrt{ab} \\[4pt]
\int_0^a \sqrt{a^2-x^2}\,dx &= \frac{\pi a^2}{4} \\[4pt]
\int_0^{\frac{\pi}{2}} \frac{\sin^n x}{\sin^n x+\cos^n x}\,dx &= \frac{\pi}{4}
\end{aligned}`,
        displayMode: true,
        mnemonic: "∫₀^a√(a²−x²)=πa²/4（四分之一圆）；二重积分被积为 1 即区域面积。",
        note: "∫_{-a}^a√(a²−x²) 直接写半圆面积 πa²/2，无需三角换元。",
      },
    ],
  },
  {
    moduleId: 'math_graphs',
    subject: 'math',
    moduleName: '河南专升本 · 常考函数图像大全',
    shortName: '常考图像',
    roiTier: 'T0',
    summary: '数形结合提速核武器：11 张真题最高频函数图像与三角关系图，一看秒懂定义域、值域、左右极限、渐近线与三角转化。',
    items: [
      {
        title: '四大反三角函数图像（人鱼之尾 + 五线谱速记）',
        badge: '图像',
        graphId: 'mermaid_invtrig',
        latex: String.raw`\begin{aligned}
\arcsin x &: [-1,1] \to \left[-\frac{\pi}{2},\,\frac{\pi}{2}\right] \\[3pt]
\arccos x &: [-1,1] \to [0,\,\pi] \\[3pt]
\arctan x &: \mathbb{R} \to \left(-\frac{\pi}{2},\,\frac{\pi}{2}\right) \\[3pt]
\operatorname{arccot} x &: \mathbb{R} \to (0,\,\pi)
\end{aligned}`,
        displayMode: true,
        mnemonic: "左上 arcsin、右上 arccos，左下 arctan、右下 arccot；C 开头过 π/2，其余过 0。",
        note: "极限：arctan x→±π/2，arccot x→0，用于渐近线与间断点判断。",
      },
      {
        title: '三角函数「六边形战士」万能关系图（倒数 + 平方 + 乘商）',
        badge: '图像',
        graphId: 'trig_hexagon',
        latex: String.raw`\begin{aligned}
&\sin x=\frac{1}{\csc x},\quad \cos x=\frac{1}{\sec x},\quad \tan x=\frac{1}{\cot x} \\[4pt]
&\sin^2 x+\cos^2 x=1 \\
&\tan^2 x+1=\sec^2 x,\qquad 1+\cot^2 x=\csc^2 x
\end{aligned}`,
        displayMode: true,
        mnemonic: "左正右余，中心 1；对角互为倒数，倒三角上两角平方和=下角平方。",
        note: "相邻三点中间=两旁乘积；∫tan²x=∫(sec²x−1)dx=tan x−x+C。",
      },
      {
        title: String.raw`指数与对数对称双雄：$y=e^x$ 与 $y=\ln x$`,
        badge: '图像',
        graphId: 'exp_log_pair',
        latex: String.raw`\begin{aligned}
e^x > 0,\quad \lim_{x\to-\infty}e^x &= 0,\quad e^x \ge x+1 \\[4pt]
\ln x\;(x>0),\quad \lim_{x\to 0^+}\ln x &= -\infty,\quad \ln x \le x-1
\end{aligned}`,
        displayMode: true,
        mnemonic: "e^x 过 (0,1) 恒正，左贴 x 轴；ln x 过 (1,0) 在右半，二者关于 y=x 对称。",
        note: "不等式 e^x≥x+1、ln x≤x−1 是证明题与比大小常客，看切线位置记死。",
      },
      {
        title: String.raw`四大分身怪之首：$y = e^{\frac{1}{x}}$（无穷间断点）`,
        badge: '图像',
        graphId: 'exp_inv_x',
        latex: String.raw`\begin{aligned}
\lim_{x\to 0^+} e^{\frac{1}{x}} &= +\infty,\qquad \lim_{x\to 0^-} e^{\frac{1}{x}} = 0 \\[4pt]
\lim_{x\to\infty} e^{\frac{1}{x}} &= 1\quad(\text{水平渐近线 }y=1)
\end{aligned}`,
        displayMode: true,
        mnemonic: String.raw`口诀：「右边贴墙冲上天（$+\infty$），左边乖乖落回零（$0$），远方稳稳贴 $y=1$」。`,
        note: String.raw`在 $x=0$ 处因右极限为 $+\infty$，属于第二类（无穷）间断点；若换成 $y = \frac{1}{1+e^{\frac{1}{x}}}$ 则左极限 $1$、右极限 $0$，瞬间变成第一类跳跃间断点！`,
      },
      {
        title: String.raw`四大分身怪之二：$y = \arctan\frac{1}{x}$（跳跃间断点）`,
        badge: '图像',
        graphId: 'arctan_inv_x',
        latex: String.raw`\begin{aligned}
\lim_{x\to 0^+}\arctan\frac{1}{x} &= \frac{\pi}{2} \\[4pt]
\lim_{x\to 0^-}\arctan\frac{1}{x} &= -\frac{\pi}{2}
\end{aligned}`,
        displayMode: true,
        mnemonic: String.raw`口诀：「右逼正半 $\pi$，左逼负半 $\pi$；左右极限都在但不等，必是第一类跳跃间断点」。`,
        note: String.raw`当 $x\to\pm\infty$ 时 $\frac{1}{x}\to 0$，曲线两端贴近水平渐近线 $y=0$；考间断点分类几乎年年露脸。`,
      },
      {
        title: String.raw`符号函数 $y=\operatorname{sgn}(x)$ 与 $y=\frac{|x|}{x}$`,
        badge: '图像',
        graphId: 'sgn_and_abs',
        latex: String.raw`\operatorname{sgn}(x)=\begin{cases} 1,&x>0\\ 0,&x=0\\ -1,&x<0\end{cases},\quad \frac{|x|}{x}=\begin{cases} 1,&x>0\\ -1,&x<0\end{cases}`,
        displayMode: true,
        mnemonic: String.raw`口诀：「$\operatorname{sgn}(x)$ 不是乱码！就是取正负号：正数变 $1$、负数变 $-1$、零处单独点个 $0$」。`,
        note: String.raw`$\frac{|x|}{x}$ 在 $x=0$ 无定义，而 $\operatorname{sgn}(x)$ 在 $x=0$ 取值 $0$，两者在 $x=0$ 均为第一类跳跃间断点。`,
      },
      {
        title: String.raw`振荡间断点 vs 无穷小乘有界：$\sin\frac{1}{x}$ 与 $x\sin\frac{1}{x}$`,
        badge: '图像',
        graphId: 'sin_inv_oscillation',
        latex: String.raw`\begin{aligned}
\lim_{x\to 0}\sin\frac{1}{x} &\;\text{不存在（振荡发散）} \\[4pt]
\lim_{x\to 0}x\sin\frac{1}{x} &= 0\;\text{（无穷小}\times\text{有界）}
\end{aligned}`,
        displayMode: true,
        mnemonic: String.raw`口诀：「光秃 $\sin\frac{1}{x}$ 在 $\pm 1$ 间疯抖（第二类振荡）；前面乘个 $x$ 套上喇叭口，越抖越小被夹成 $0$」。`,
        note: String.raw`考「无穷小 $\times$ 有界函数 $=$ 无穷小」最爱用 $x\sin\frac{1}{x}$、$x\cos\frac{1}{x}$；再加一次方变成 $x^2\sin\frac{1}{x}$ 则在 $0$ 处甚至可导！`,
      },
      {
        title: String.raw`经典面积叶形与不可导尖点：$\sqrt{x}, x^2, |x|, x^{\frac{2}{3}}$`,
        badge: '图像',
        graphId: 'power_cusp_family',
        latex: String.raw`\begin{aligned}
&S = \int_0^1(\sqrt{x}-x^2)\,dx = \frac{1}{3} \\[4pt]
&|x|\text{ 与 }x^{\frac{2}{3}}\text{ 在 }x=0\text{ 处连续但不可导}
\end{aligned}`,
        displayMode: true,
        mnemonic: "[0,1] 内次方越小图越高；折角 |x|、尖刺 x^{2/3} 连续但不可导。",
        note: "0<x<1 时 √x>x>x²>x³，x>1 后顺序反过来。",
      },
      {
        title: String.raw`极值与拐点两大天王：$y=xe^{-x}$ 与 $y=\frac{\ln x}{x}$`,
        badge: '图像',
        graphId: 'x_exp_and_lnx_over_x',
        latex: String.raw`\begin{aligned}
y = xe^{-x} &: \text{极大}\left(1,\frac{1}{e}\right),\;\text{拐点 }x=2 \\[4pt]
y = \frac{\ln x}{x} &: \text{极大}\left(e,\frac{1}{e}\right),\;\text{拐点 }x=e^{\frac{3}{2}}
\end{aligned}`,
        displayMode: true,
        mnemonic: "xe^{−x} 峰在 1、拐在 2；ln x/x 峰在 e、根在 1，最大高度都是 1/e。",
        note: "比 e^π 与 π^e、求 xe^{−x}=k 实根个数、单调极值渐近线，背图 5 秒破题。",
      },
      {
        title: String.raw`二重积分极坐标必考偏心圆：$x^2+y^2 \le 2ax$ / $2ay$`,
        badge: '图像',
        graphId: 'polar_circles',
        latex: String.raw`\begin{aligned}
x^2+y^2\le 2ax &\Rightarrow 0\le r\le 2a\cos\theta \\
&\qquad\theta\in\left[-\frac{\pi}{2},\,\frac{\pi}{2}\right] \\[4pt]
x^2+y^2\le 2ay &\Rightarrow 0\le r\le 2a\sin\theta \\
&\qquad\theta\in[0,\,\pi]
\end{aligned}`,
        displayMode: true,
        mnemonic: "圆心偏 x 轴右半面用 cos（θ∈[−π/2,π/2]）；偏 y 轴上半面用 sin（θ∈[0,π]）。",
        note: "偏心圆角度别写成 [0,2π]；从原点射线扫过哪半平面角度就写哪半平面。",
      },
      {
        title: String.raw`铅直渐近线典型：$y=\tan x$ 与 $y=\frac{1}{x}$`,
        badge: '图像',
        graphId: 'tan_and_reciprocal',
        latex: String.raw`\lim_{x\to\frac{\pi}{2}^-}\tan x = +\infty,\qquad \lim_{x\to 0^+}\frac{1}{x} = +\infty`,
        displayMode: true,
        mnemonic: String.raw`口诀：「$\tan x$ 夹在 $\pm\frac{\pi}{2}$ 两条竖墙间单调增；$\frac{1}{x}$ 一三象限奇对称，坐标轴是双渐近线」。`,
        note: String.raw`求 $\int_{-1}^1 \frac{1}{x^2}\,dx$ 时千万别傻套偶函数！看图就知道在 $x=0$ 处有铅直渐近线，该反常积分发散。`,
      },
    ],
  },
  {
    moduleId: 'math_jiang_tricks',
    subject: 'math',
    moduleName: '专升本高数 · 高分大招通法（精选）',
    shortName: '高分大招',
    roiTier: 'T0',
    summary: '汇总专升本高数爆款实战大招：作图记泰勒、人鱼尾画反三角、六边形记三角关系、有理分式赊还+求挡代、隐函数换元、表格积分与斜渐近线一步出。',
    items: [
      {
        title: '① 作图泰勒记忆法：三扇形图秒杀全部加减等价',
        badge: '大招',
        graphId: 'taylor_fan',
        latex: String.raw`\begin{aligned}
&\text{奇函数 5 线（每格 }\frac{x^3}{6}\text{）：} \\
&\quad \tan x > \arcsin x > x > \sin x > \arctan x \\[4pt]
&\text{指对（每格 }\frac{x^2}{2}\text{）：}e^x-1 > x > \ln(1+x) \\[4pt]
&\text{分式（每格 }x^2\text{）：}\frac{x}{1-x} > x > \frac{x}{1+x}
\end{aligned}`,
        displayMode: true,
        mnemonic: "两函数相减数格数乘单格距；tan x−sin x 差 3 格=½x³。",
        note: "x−sin x∼x³/6 ⇒ sin x=x−x³/6；tan x−x∼x³/3 ⇒ tan x=x+x³/3。",
      },
      {
        title: '② 泰勒三类速写表（前两项定符号，10 个公式全记住）',
        badge: '大招',
        latex: String.raw`\begin{aligned}
&\text{阶乘类（带 }n!\text{）：}e^x,\;\sin x,\;\cos x,\;(1+x)^\alpha \\[4pt]
&\text{顺序类（无 }n!\text{）：}\frac{1}{1\mp x},\;\ln(1+x),\;\arctan x \\[4pt]
&\text{特殊类：}\tan x = x+\frac{x^3}{3}+\frac{2}{15}x^5 \\
&\qquad\quad\;\arcsin x = x+\frac{x^3}{6}+\frac{3}{40}x^5
\end{aligned}`,
        displayMode: true,
        mnemonic: "前两项同正后全正，一正一负交替；tan、arcsin 属特殊类。",
        note: "tan x 第三项 2/15 x⁵；arcsin x 第三项 3/40 x⁵。",
      },
      {
        title: '③ 有理分式积分（上）：假分式变真分式「赊还法」',
        badge: '大招',
        latex: String.raw`\begin{aligned}
\int \frac{x^3+x+1}{x^2+1}\,dx &= \int \frac{x(x^2+1)+1}{x^2+1}\,dx \\[4pt]
&= \int \left(x + \frac{1}{x^2+1}\right)dx \\[4pt]
&= \frac{1}{2}x^2 + \arctan x + C
\end{aligned}`,
        displayMode: true,
        mnemonic: "分子次数≥分母就是假分式；照分母写再减回去，拆项约分变真分式。",
        note: "例 (x⁴−x²)/(1+x²)=x²−2+2/(1+x²)，口算 5 秒拆完。",
      },
      {
        title: '④ 有理分式积分（下）：求挡代 + 抓大头极限 + 特殊值',
        badge: '大招',
        latex: String.raw`\begin{aligned}
&\text{① 求挡代：}\frac{1}{(x-1)(x-2)}=\frac{A}{x-1}+\frac{B}{x-2} \\
&\quad\Rightarrow A=\left.\frac{1}{x-2}\right|_{x=1}=-1,\;\; B=\left.\frac{1}{x-1}\right|_{x=2}=1 \\[4pt]
&\text{② 极限法：}x\to\infty\text{ 抓大头，高阶丢 }0\text{ 得系数和} \\[4pt]
&\text{③ 不裂项：高 }1\text{ 次导数赊还出 }\ln\text{；高 }2\text{ 次配平方}
\end{aligned}`,
        displayMode: true,
        mnemonic: "裂项先求挡代；重根降次抓大头；无有理根二次因子补代 x=0、−1 特殊值。",
        note: "不裂项：高一次导数赊还出 ln；高两次配平方出 arctan。",
      },
      {
        title: '⑤ 隐函数与参数方程积分万能通法',
        badge: '大招',
        latex: String.raw`\begin{aligned}
&\text{情形 A（反解 }x=\varphi(y)\text{）：} \\
&\quad \int_a^b y\,dx = \int_{y_1}^{y_2} y\,\varphi'(y)\,dy \\[4pt]
&\text{情形 B（齐次设 }t=\frac{x}{y}\text{）：} \\
&\quad x=yt \implies y=y(t),\;x=x(t),\;dx=x'(t)\,dt
\end{aligned}`,
        displayMode: true,
        mnemonic: "反解 y 不出就写 x=φ(y) 换 dx=φ′(y)dy；都解不出设 t=x/y 转参数方程。",
        note: "例 y+e^y−x−1=0 求 ∫₀^e y dx：x=y+e^y−1，dx=(1+e^y)dy，限 0→1，得 ∫₀^1 y(1+e^y)dy=3/2。",
      },
      {
        title: '⑥ 分部积分「表格积分法」（画表 10 秒出答案）',
        badge: '大招',
        graphId: 'tabular_integration_diagram',
        latex: String.raw`\begin{aligned}
\int x^2 e^x\,dx &= (+x^2)e^x - (2x)e^x + 2e^x + C \\
&= (x^2-2x+2)e^x + C
\end{aligned}`,
        displayMode: true,
        mnemonic: String.raw`口诀：「按『反、对、幂、三、指』排大哥小弟：大哥一路求导到 $0$，小弟一路积分，斜着连线相乘、正负交替（$+ - + -$）一步写答案！」。`,
        note: String.raw`专治 $\int P(x)e^{ax}\,dx$、$\int P(x)\sin(ax)\,dx$、$\int P(x)\cos(ax)\,dx$ 等高次多次分部积分，比传统写公式快 3 倍且几乎零符号错误！`,
      },
      {
        title: '⑦ 斜渐近线「一步速求法」（赊还 / 配方免算双极限）',
        badge: '大招',
        latex: String.raw`\begin{aligned}
&\text{分式：}\frac{ax^2+bx+c}{dx+e}=kx+b+\frac{r}{dx+e}\Rightarrow y=kx+b \\[4pt]
&\text{根式：}\sqrt{ax^2+bx+c}=\sqrt{a}\sqrt{\left(x+\frac{b}{2a}\right)^2+\Delta} \\
&\qquad\implies y=\pm\sqrt{a}\left(x+\frac{b}{2a}\right)
\end{aligned}`,
        displayMode: true,
        mnemonic: "分式分子高一次赊还读商式；根式配方扔常数，+∞ 取正、−∞ 取负。",
        note: "例 (2x²+3x+5)/(x+1)=2x+1+4/(x+1)，读出 y=2x+1。",
      },
      {
        title: '⑧ 三角函数「六边形战士」万能记忆法（告别记混 sec / csc）',
        badge: '大招',
        graphId: 'trig_hexagon',
        latex: String.raw`\begin{aligned}
&\sin x=\frac{1}{\csc x},\quad \cos x=\frac{1}{\sec x},\quad \tan x=\frac{1}{\cot x} \\[4pt]
&\sin^2 x+\cos^2 x=1 \\
&\tan^2 x+1=\sec^2 x,\qquad 1+\cot^2 x=\csc^2 x
\end{aligned}`,
        displayMode: true,
        mnemonic: "左正右余，中心 1；对角互为倒数，倒三角上两角平方和=下角平方。",
        note: "相邻三点中间=两旁乘积；∫tan²x=∫(sec²x−1)dx=tan x−x+C。",
      },
    ],
  },
];

export const ENG_CHEATSHEETS: readonly ModuleCheatsheet[] = [
  {
    moduleId: 'eng_reading',
    subject: 'eng',
    moduleName: '阅读理解与判断',
    shortName: '阅读与判断',
    roiTier: 'T0',
    summary: 'T0 基本盘（50 分：阅读 40 + 判断 10）：占卷面三分之一，坚持先题后文、原词定位与同义替换。',
    items: [
      {
        title: '阅读四步秒杀流',
        badge: '必背',
        mnemonic: '口诀：「圈路标 → 回文找 → 看上下 → 找同义，偷换无中生有直接叉」。',
        note: '1) 圈画题干人名/地名/数字/大写/核心动词回文定位；2) 精读定位句及上下一句；3) 正确项多为原文同义改写；4) 排除偷换主语、因果倒置与过度推理。',
      },
      {
        title: '绝对词红灯清单',
        badge: '巧记',
        mnemonic: '口诀：「太绝对多半错（only / must / never / all）；留余地常是对（may / likely / partly / tend to）」。',
        note: '选项出现 only, must, never, always, all, completely, impossible 等极端词时约 85% 是干扰项，务必回原文逐字核实。',
      },
      {
        title: '主旨题与态度题黄金位置',
        badge: '巧记',
        mnemonic: '口诀：「主旨抓首尾段 + 各段首句；态度题先杀陪跑词 indifferent / biased / puzzled」。',
        note: '河南专升本阅读作者态度多为客观（objective）、赞成（positive/supportive）或温和批评（critical），极少选漠不关心或偏见。',
      },
      {
        title: '阅读判断 True / False 判据',
        badge: '防坑',
        mnemonic: '口诀：「河南专升本没有 Not Given！完全同义选 A(True)，有矛盾/偷换选 B(False)」。',
        note: '重点核对 4 处常设陷阱：肯定变否定、因果倒置、比较级方向错位、数字与范围扩大/缩小。',
      },
    ],
  },
  {
    moduleId: 'eng_fast_score',
    subject: 'eng',
    moduleName: '翻译选择与十选五',
    shortName: '翻译与十选五',
    roiTier: 'T0',
    summary: 'T0 最快提分王（25 分）：十选五附中文原文对照，按词性分组几乎可稳拿 24/25！',
    items: [
      {
        title: '十选五三步满分法',
        badge: '巧记',
        mnemonic: '口诀：「先标词性分四堆，再看中文定词义，最后核对单复数与时态」。',
        note: 'Step 1：把 A–J 10 个词按名词 n. / 动词 v. / 形容词 adj. / 副词 adv. 分类；Step 2：对照左侧中文锁定空格含义；Step 3：代入通读确认搭配。',
      },
      {
        title: '十选五词性空位速判',
        badge: '二级结论',
        mnemonic: '口诀：「冠代介后找名词；情态 to 后接原形；be 后多跟形或分词；饰动饰形用副词 (-ly)」。',
        note: '同一词性通常只剩 2–3 个候选词，对照中文原文几乎不会选错。',
      },
      {
        title: '英译汉单选排错三原则',
        badge: '防坑',
        mnemonic: '口诀：「一查否定漏没漏，二查时态与虚拟，三查修饰张冠李戴」。',
        note: '特别盯紧隐含否定词（hardly, little, seldom, neither, fail to）和长定语究竟修饰哪个名词。',
      },
    ],
  },
  {
    moduleId: 'eng_error',
    subject: 'eng',
    moduleName: '短文改错',
    shortName: '短文改错',
    roiTier: 'T1',
    summary: 'T1 套路王（20 分）：100% 考点集中在 8 大语法套路（固定搭配 + 非谓语占比近半）。',
    items: [
      {
        title: '考场扫描四步检查表',
        badge: '巧记',
        mnemonic: '口诀：「一查动词（非谓语/时态/主谓一致），二查连词从句，三查名代单复数，四查介冠固定搭」。',
        note: '划线是动词优先数谓语个数（一句只能一个谓语）；划线是连词检查 although/but、because/so 是否重复。',
      },
      {
        title: '改错高频二级结论',
        badge: '二级结论',
        mnemonic: "无被动：happen/occur/take place/belong to/consist of；及物 marry/enter/serve/reach 不加介。",
        note: "多余词直接填“删掉”；建议/要求类动词后虚拟用 should+原形或动词原形。",
      },
    ],
  },
  {
    moduleId: 'eng_trans_ce',
    subject: 'eng',
    moduleName: '汉译英与翻译',
    shortName: '汉译英',
    roiTier: 'T1',
    summary: 'T1 模板提分区（15 分）：先写主谓宾主干，再套五大高频句型，避免中式逐字硬译。',
    items: [
      {
        title: '汉译英五大万能句型',
        badge: '必背',
        mnemonic: '口诀：「形式主语 It is...；强调句 It is...that...；越……越…… the more...；There be + doing；非谓语作伴随」。',
        note: 'It is necessary for us to plan ahead. / There are students reading. / The harder you work, the luckier you will be.',
      },
      {
        title: '避坑三红线（防扣步骤分）',
        badge: '防坑',
        mnemonic: '口诀：「一句只留一谓语，形容词前补 be 动，动笔先定时态单复数」。',
        note: '严禁写出 He very busy、There have many people 或一句连写两个裸动词。',
      },
    ],
  },
  {
    moduleId: 'eng_writing',
    subject: 'eng',
    moduleName: '英语作文',
    shortName: '英语作文',
    roiTier: 'T1',
    summary: 'T1 保底高分区（20 分）：工整三段式 + 零低级语法错 + 2 处亮点句型，稳保 15–17 分。',
    items: [
      {
        title: '三段式万能高分框架',
        badge: '必背',
        mnemonic: "首段引话题亮观点→中段 First & Furthermore 两点论证→尾段 In conclusion 总结呼吁。",
        note: "首段 Nowadays.../As far as I am concerned...；中段 First and foremost/Furthermore；尾段 Taking all factors into account。",
      },
      {
        title: '阅卷踩分红线清单',
        badge: '防坑',
        mnemonic: '口诀：「写够 120–150 词，清零三单漏 s 与 there have，至少塞 1 个定语从句 + 1 个非谓语」。',
        note: '卷面分段清晰（空行或首行缩进），用简单但 100% 正确的地道表达远胜拼错的生僻长词。',
      },
    ],
  },
  {
    moduleId: 'eng_cloze',
    subject: 'eng',
    moduleName: '完形填空',
    shortName: '完形填空',
    roiTier: 'T2',
    summary: 'T2 抓大放小（20 分）：每空 1 分性价比低于阅读，控制 15 分钟内，优先拿复现与搭配分。',
    items: [
      {
        title: '完形三大稳分策略',
        badge: '巧记',
        mnemonic: '口诀：「首句定基调，先捡复现词与搭配空，再抓转折因果连接词」。',
        note: '重点盯紧 but / however / yet（转折）、therefore / since（因果）、although / despite（让步）前后语义方向。',
      },
      {
        title: '考场止损线',
        badge: '防坑',
        mnemonic: '口诀：「单空超 40 秒果断先蒙跳过，绝不用 1 分完形挤占 2 分阅读！」。',
        note: '先保阅读 50 分 + 十选五 25 分，再回头稳吃完形基础分。',
      },
    ],
  },
  {
    moduleId: 'eng_legacy_grammar',
    subject: 'eng',
    moduleName: '经典词汇与语法单选（2010–2020巩固池）',
    shortName: '语法巩固',
    roiTier: 'T2',
    summary: '2010–2020 经典巩固池（440 题）：高度浓缩短文改错与汉译英的全部核心语法点。',
    items: [
      {
        title: '语法高频核心四大块',
        badge: '必背',
        mnemonic: '口诀：「非谓语看主被动，虚拟语气背触发词，倒装盯否定前置，从句先看缺不缺成分」。',
        note: '重点吃透：suggest/insist/wish/It is high time 虚拟；Not only/Only when/Hardly...when 倒装；that/which/what/where 辨析。',
      },
      {
        title: '高效刷题节奏',
        badge: '巧记',
        mnemonic: '口诀：「20 秒一题快过，错题全进错题本，专门反哺现行短文改错」。',
        note: '不必在老单选上死磕生僻词，重点积累固定介词搭配与从句结构敏感度。',
      },
    ],
  },
];

export const ERROR_CORR_TRICKS: readonly ErrorCorrTrickItem[] = [
  {
    subTag: '固定搭配',
    frequencyHint: '最高频榜首（约 23%，37/160 题）',
    coreRule: '介词、冠词（a/an/the）、固定短语及及物/不及物动词多余或缺失介词。',
    traps: [
      '及物动词后误加介词：marry with → marry、enter into → enter、serve for → serve。',
      '不及物动词漏掉介词：listen music → listen to music、arrive Beijing → arrive in Beijing。',
      '形容词/副词混用或比较级搭配错误（such...as / so...that / prefer A to B）。',
    ],
    exampleWrong: 'She graduated [in] (A) a famous university.',
    exampleRight: 'A|from',
  },
  {
    subTag: '非谓语动词',
    frequencyHint: '第二大必考项（约 22.5%，36/160 题）',
    coreRule: '判断一句是否已有谓语动词；若已有谓语且无连词，其余动词必须用非谓语（to do / doing / done）。',
    traps: [
      '主被动逻辑错位：逻辑主语承受动作误用 doing（应改为 done）。',
      '介词（by, for, without, look forward to, be used to）后误接动词原形（应改为 doing）。',
      'make/let/have sb. do 与感官动词 see/hear sb. do(ing) 不定式误加 to。',
    ],
    exampleWrong: 'I am looking forward to [hear] (C) from you soon.',
    exampleRight: 'C|hearing',
  },
  {
    subTag: '代词与名词单复数',
    frequencyHint: '高频稳拿项（约 13.8%，22/160 题）',
    coreRule: '核对名词可数/不可数与数词修饰的单复数变化，以及代词指代性别、单复数和主宾格/反身代词一致性。',
    traps: [
      '不可数名词误加 s（information, advice, news, equipment, furniture）。',
      'many / several / a number of / few / one of 后可数名词漏掉复数 -s。',
      '代词前后指代人称或单复数不一致（前面复数后面用 it，或主宾格混用）。',
    ],
    exampleWrong: 'He gave me many useful [suggestion] (B) on English learning.',
    exampleRight: 'B|suggestions',
  },
  {
    subTag: '连词与平行结构',
    frequencyHint: '结构必查项（约 11.3%，18/160 题）',
    coreRule: 'and / or / but / as well as / than 前后连接的词性、时态或非谓语形式必须对称一致；中式「虽然……但是 / 因为……所以」不可同时出现。',
    traps: [
      'although / though 与 but 连用；because 与 so 连用（必须删掉其中一个）。',
      'and/or 前后动词形态不一致（reading and write → reading and writing）。',
      '并列转折逻辑误用（明明转折却写 and，或条件误用 unless/if）。',
    ],
    exampleWrong: 'Though he was tired, [but] (B) he kept working.',
    exampleRight: 'B|删掉',
  },
  {
    subTag: '时态语态',
    frequencyHint: '核心动词项（约 10.0%，16/160 题）',
    coreRule: '结合句内时间状语及上下文叙事基准时态，检查一般现在/过去/将来/现在完成时及被动语态（be + done）。',
    traps: [
      'by the end of + 将来时间用将来完成时；since + 过去点用现在完成时。',
      '不及物动词/系动词无被动（happen, occur, take place, belong to, consist of）。',
      '主语是动作承受者时漏掉 be 动词或过去分词未变形。',
    ],
    exampleWrong: 'It [was] (A) over 30 years since I graduated from college.',
    exampleRight: 'A|is/has been',
  },
  {
    subTag: '定语从句',
    frequencyHint: '套路极稳项（约 8.1%，13/160 题）',
    coreRule: '先找先行词（人/物/时间/地点），再判关系词在从句中作主宾表还是状语；注意非限制性定语从句禁忌。',
    traps: [
      'what 不能引导定语从句；非限制性定语从句（逗号后）与介词后不能用 that。',
      '最高级 / 序数词 / only / all 修饰先行词时常用 that 而非 which。',
      '从句已有完整主谓宾却误用 which/that（应改为 where/when 或介词 + which）。',
    ],
    exampleWrong: 'The star refers to items [what] (B) are intended for advanced learners.',
    exampleRight: 'B|that/which',
  },
  {
    subTag: '主谓一致',
    frequencyHint: '一眼识别项（约 6.3%，10/160 题）',
    coreRule: '剥离插入语与介词短语找出真正主语，核对就近原则与单数概念谓语形式。',
    traps: [
      'A with / as well as / together with B 作主语，谓语由 A 决定（就远原则）。',
      'neither...nor / either...or / not only...but also / there be 遵循就近原则。',
      '动名词短语、不定式、each / every / the number of 作主语用单数；a number of 用复数。',
    ],
    exampleWrong: 'The teacher together with his students [are] (C) going to the museum.',
    exampleRight: 'C|is',
  },
  {
    subTag: '虚拟语气',
    frequencyHint: '高辨识送分项（约 5.0%，8/160 题）',
    coreRule: '看到 suggest / insist / order / demand / recommend / advise 引导的从句，以及 wish / if 条件句 / It is high time，立刻触发虚拟模板。',
    traps: [
      '建议/要求类动词后的从句用 (should) + 动词原形。',
      '与过去事实相反的 if 条件句：从句 had done，主句 would/could/should/might have done。',
      'It is (high) time that... 从句谓语用过去式（did / were）或 should + 动词原形。',
    ],
    exampleWrong: 'He suggested that a meeting [is] (C) held immediately.',
    exampleRight: 'C|(should) be',
  },
];

export const ALL_CHEATSHEETS: readonly ModuleCheatsheet[] = [
  ...MATH_CHEATSHEETS,
  ...ENG_CHEATSHEETS,
];

export const ALL_CHEATSHEETS_BY_MODULE: Record<string, ModuleCheatsheet> =
  Object.fromEntries(ALL_CHEATSHEETS.map((sheet) => [sheet.moduleId, sheet]));

export const ERROR_CORR_TRICKS_BY_TAG: Record<ErrorSubTag, ErrorCorrTrickItem> =
  Object.fromEntries(
    ERROR_CORR_TRICKS.map((item) => [item.subTag, item])
  ) as Record<ErrorSubTag, ErrorCorrTrickItem>;

export function getCheatsheetByModule(moduleId: string): ModuleCheatsheet | undefined {
  return ALL_CHEATSHEETS_BY_MODULE[moduleId];
}

export function getErrorCorrTrickByTag(subTag: ErrorSubTag): ErrorCorrTrickItem | undefined {
  return ERROR_CORR_TRICKS_BY_TAG[subTag];
}

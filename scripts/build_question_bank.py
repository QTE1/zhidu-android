#!/usr/bin/env python3
"""
Build verified JSON question banks for Henan ZSB (2010-2026) from Markdown sources.
Reads ONLY the 34 Markdown files:
  - bank-md/math_2010.md .. math_2026.md (17 files, 900 items)
  - bank-md/eng_2010.md .. eng_2026.md  (17 files, 1,537 items)
Outputs:
  - src/data/math_questions.json
  - src/data/eng_questions.json
Fails hard (sys.exit(1)) on any unexpected parsing, cardinality, or schema error.
"""

from __future__ import annotations

import os
import json
import re
import sys
from pathlib import Path
from typing import Any

MD_DIR = Path(os.environ.get("ZHIDU_BANK_MD", Path(__file__).resolve().parent.parent / "bank-md"))
ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "src" / "data"

# =============================================================================
# 1. Shared LaTeX Unicode Normalization (Math)
# =============================================================================

UNICODE_TO_LATEX: dict[str, str] = {
    "∑": r"\sum",
    "∬": r"\iint",
    "∮": r"\oint",
    "∂": r"\partial",
    "∼": r"\sim",
    "⋯": r"\cdots",
    "…": r"\ldots",
    "×": r"\times",
    "∘": r"\circ",
    "∪": r"\cup",
    "⊂": r"\subset",
    "≈": r"\approx",
    "∇": r"\nabla",
    "∖": r"\setminus",
    "↦": r"\mapsto",
    "≡": r"\equiv",
    "∗": r"\ast",
    "ξ": r"\xi",
    "φ": r"\varphi",
    "σ": r"\sigma",
    "γ": r"\gamma",
    "Π": r"\Pi",
}

_MATH_SEG_RE = re.compile(r"(\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\\])+\$)")


def _replace_unicode_in_math_seg(seg: str) -> str:
    seg = re.sub(r"\\sgn(?![a-zA-Z])", r"\\operatorname{sgn}", seg)
    out: list[str] = []
    n = len(seg)
    for i, ch in enumerate(seg):
        cmd = UNICODE_TO_LATEX.get(ch)
        if cmd is not None:
            out.append(cmd)
            if i + 1 < n and seg[i + 1].isalpha():
                out.append(" ")
        else:
            out.append(ch)
    return "".join(out)


def normalize_latex(text: str) -> str:
    if not text:
        return text
    # Fix 2023 quirk: `=（ ）$` inside $...$
    text = re.sub(r"=\s*（\s*）\$", "$=（ ）", text)
    return _MATH_SEG_RE.sub(lambda m: _replace_unicode_in_math_seg(m.group(0)), text)


def assert_balanced_latex(text: str, ctx: str) -> None:
    cleaned = text.replace(r"\$", "")
    dd_count = len(re.findall(r"\$\$", cleaned))
    if dd_count % 2 != 0:
        raise ValueError(f"Unbalanced $$ in {ctx}: {text[:120]!r}")
    no_dd = re.sub(r"\$\$[\s\S]*?\$\$", "", cleaned)
    d_count = len(re.findall(r"\$", no_dd))
    if d_count % 2 != 0:
        raise ValueError(f"Unbalanced $ in {ctx}: {text[:120]!r}")


# =============================================================================
# 2. Math 8-Module ROI Rules & CheatTip Generator
# =============================================================================

MATH_ROI_RULES: list[tuple[str, str, str, re.Pattern[str]]] = [
    (
        "math_proof_curve",
        "中值定理证明题 & 曲线积分",
        "T3",
        re.compile(
            r"证明|罗尔|拉格朗日|柯西中值|中值定理|零点|实根|根的个数|曲线积分|\\oint|∮|格林公式|路径无关|与路径无关|第二类曲线积分"
        ),
    ),
    (
        "math_ode",
        "常微分方程",
        "T1",
        re.compile(
            r"微分方程|通解|特解|特征方程|特征根|可分离变量|分离变量|一阶线性|二阶常系数|微分方程的阶|齐次方程|齐次微分|衰变|质点.*速度"
        ),
    ),
    (
        "math_series",
        "无穷级数",
        "T2",
        re.compile(
            r"级数|\\sum|∑|收敛半径|收敛域|收敛区间|幂级数|绝对收敛|条件收敛|调和级数|p\s*级数|敛散性|和函数|展开成.*幂级数|展开为.*幂级数|关于\s*\$?x\$?\s*的展开式"
        ),
    ),
    (
        "math_multi",
        "多元函数微积分（偏导+二重积分）",
        "T1",
        re.compile(
            r"偏导|\\partial|∂|全微分|二元函数|隐函数.*求\s*(?:dz|偏导)|由方程.*所确定.*(?:dz|\\frac\{\\partial|偏导)|求\s*\$?dz\$?|\$dz\s*=|二重积分|\\iint|∬|交换.*积分次序|极坐标|区域\s*D.*dxdy|dxdy|d\sigma|方向导数|\\mathrm\{grad\}|梯度|z_\{?[xy]|f_\{?[xy12]|\\lim_\{\\?(?:substack\{)?\(x,\s*y\)|\(x,y\)\\to"
        ),
    ),
    (
        "math_vector",
        "向量代数与空间解析几何",
        "T1",
        re.compile(
            r"向量|\\vec|(?<!\d)\\times(?!\s*\d)|(?<!\d)×(?!\s*\d)|点乘|叉乘|数量积|向量积|夹角|法向量|方向向量|切向量|法平面|切平面|空间直线|空间曲线|直线方程|平面方程|平面\s*\$?(?:\\Pi|Π|\\pi)|\\Pi_?\d|直线.*与平面|平面.*与平面|平面.*位置|平面.*距离|两平面|柱面|球面|球心|旋转曲面|旋转抛物面|垂足|对称点|平行于\s*\$?[xyz]\s*轴|三个顶点|三点.*三角形|\\triangle\s*ABC"
        ),
    ),
    (
        "math_integral",
        "一元函数积分学",
        "T0",
        re.compile(
            r"不定积分|定积分|原函数|\\int|广义积分|反常积分|变上限|变下限|换元积分|分部积分|旋转体|旋转.*体积|所围.*(?:面积|体积)|围成.*(?:面积|体积)|几何体.*体积|dx\s*=\s*____|dx\s*$"
        ),
    ),
    (
        "math_deriv",
        "一元函数导数与微分",
        "T0",
        re.compile(
            r"导数|可导|不可导|求导|微分|dy|df\(|d\(|dx\^2|d\^?\{?2\}?y|f\^?\{\'?\'?\}|f\'\(|f\^?\{\((?:\d+|n)\)\}|y\'\'|y\'|y\^?\{\'?\'?\}|y\^\{\((?:\d+|n)\)\}|切线|法线|斜率|单调|极值|极大值|极小值|最大|最小|最省|最低|最少|最高|利润|收入|凹凸|拐点|洛必达|近似值|变化率|不等式"
        ),
    ),
    (
        "math_limit",
        "函数、极限与连续",
        "T0",
        re.compile(
            r"定义域|值域|奇偶|奇函数|偶函数|反函数|f\^?\{-1\}|复合函数|周期函数|有界|极限|\\lim|x\\to|x\s*\\to|无穷小|无穷大|等价|同阶|高阶|低阶|连续|间断点|渐近线|f\(f\(|f\[f\(|f\[g\(|f\(x\+|f\(2x|f\(3\s*-|f\(\\ln|f\(e\^|f\((?:x|t|u)|\\arcsin\s*x\s*\+\s*\\arccos\s*x"
        ),
    ),
]


def classify_math_module(stem: str, options: list[str]) -> tuple[str, str, str]:
    blob = stem + " " + " ".join(options)
    for mod_id, mod_name, roi_tier, pattern in MATH_ROI_RULES:
        if mod_id == "math_vector" and re.search(r"切线|法线", blob) and not re.search(
            r"空间|切平面|法平面|法向量|方向向量|\\vec|\bz\b", blob
        ):
            continue
        if pattern.search(blob):
            return mod_id, mod_name, roi_tier
    raise ValueError(f"Unmatched math module for stem: {stem[:120]}")


def make_math_cheat_tip(module_id: str, stem: str) -> str:
    if module_id == "math_proof_curve":
        if re.search(r"格林|曲线积分|\\oint|路径无关", stem):
            return "曲线积分先验是否闭合与路径无关（∂Q/∂x = ∂P/∂y）；闭合直接套格林公式转为二重积分。"
        if re.search(r"零点|实根|根的个数", stem):
            return "证零点存在用零点定理（两端异号），证唯一性必补单调性（f'(x) 保号）或反证 + 罗尔定理。"
        return "中值定理证明题优先构造辅助函数（如乘 e^x 或移项积分），T3 板块考场先写辅助函数与定理条件拿步骤分。"
    if module_id == "math_ode":
        if re.search(r"特征|二阶", stem):
            return "二阶常系数齐次方程列 r^2+pr+q=0，分实根、重根、共轭复根套通解；非齐次特解遇重根必乘 x^k。"
        if re.search(r"一阶线性", stem):
            return "一阶线性方程 y'+P(x)y=Q(x) 直接套公式 y=e^{-∫Pdx}(∫Q·e^{∫Pdx}dx+C)，切勿漏掉常数 C。"
        return "先识别方程类型（可分离变量 / 齐次 y/x / 一阶线性 / 二阶常系数），再代入初值定常数 C。"
    if module_id == "math_series":
        if re.search(r"收敛半径|收敛域|幂级数|展开", stem):
            return "求幂级数收敛域先算比值半径 R，再单独代入左右端点 x=±R 判断敛散性，千万别漏端点！"
        return "正项级数优先比值/根值/p-级数判别，交错级数看莱布尼茨条件（单调递减且趋于 0）。"
    if module_id == "math_multi":
        if re.search(r"二重积分|\\iint|交换|极坐标", stem):
            return "二重积分先画积分区域草图：圆域/扇形转极坐标（别忘乘雅可比因子 r），复杂积分优先交换积分次序。"
        return "求偏导把其余变量当常数；隐函数 F(x,y,z)=0 记牢 ∂z/∂x = -F_x/F_z（别丢负号）。"
    if module_id == "math_vector":
        if re.search(r"平面|直线|距离|切平面|法平面", stem):
            return "空间解析几何抓住“点+法向量/方向向量”：平行取相同法向量，垂直用点积为 0，公垂方向用叉积。"
        return "向量题先算坐标分量：平行对应比例相等，垂直对应数量积 a·b=0，面积/法向量用叉积 a×b。"
    if module_id == "math_integral":
        if re.search(r"变上限|变下限", stem):
            return "变上限积分求导先看积分号内是否含外部变量 x（有则先换元提出来），再用上限代入乘上限导数。"
        if re.search(r"旋转|面积|体积", stem):
            return "定积分求面积/旋转体积先画草图定交点与上下限；绕 x 轴旋转体积记牢 V=π∫(y_上^2 - y_下^2)dx。"
        return "积分优先凑微分（第一换元），遇幂函数×指数/三角/对数用分部积分（反对幂三指），不定积分别漏 +C。"
    if module_id == "math_deriv":
        if re.search(r"拐点|凹凸", stem):
            return "拐点必是坐标点 (x_0, f(x_0)) 而非单写 x_0；判定需看 f''(x) 在两侧是否变号。"
        if re.search(r"切线|法线", stem):
            return "切线斜率 k=f'(x_0)，法线斜率为 -1/f'(x_0)；隐函数或参数方程先求 dy/dx 再代点坐标。"
        return "求导先化简（对数求导法克幂指函数），导数定义题注意构造增量 Δx 系数匹配。"
    # math_limit
    if re.search(r"间断点", stem):
        return "判断间断点先找无定义点，再算左右极限：都存在分可去/跳跃（第一类），至少一侧无穷或振荡为第二类。"
    if re.search(r"无穷小|等价", stem):
        return "等价无穷小替换仅限乘除因子，加减慎用（如 x-sin x ~ x^3/6）；1^∞ 型直接套 e^{lim (底-1)·指数}。"
    return "求极限先判未定式类型（0/0、∞/∞、1^∞），优先等价无穷小替换 + 泰勒/洛必达，分段点连续须左极限=右极限=函数值。"


# =============================================================================
# 3. Math Parser (math_2010.md .. math_2026.md -> 900 items)
# =============================================================================

def math_question_meta(year: int, num: int) -> tuple[str, int]:
    if year == 2010:
        if 1 <= num <= 30:
            return "choice", 2
        if 31 <= num <= 40:
            return "fill", 2
        if 41 <= num <= 49:
            return "calc", 5
        if 50 <= num <= 51:
            return "app", 7
        if num == 52:
            return "proof", 6
    elif 2011 <= year <= 2020:
        if 1 <= num <= 30:
            return "choice", 2
        if 31 <= num <= 40:
            return "fill", 2
        if 41 <= num <= 50:
            return "calc", 5
        if 51 <= num <= 52:
            return "app", 7
        if num == 53:
            return "proof", 6
    else:  # 2021..2026
        if 1 <= num <= 25:
            return "choice", 2
        if 26 <= num <= 40:
            return "fill", 2
        if 41 <= num <= 50:
            return "calc", 5
        if year in (2022, 2023):
            if num == 51:
                return "proof", 6
            if 52 <= num <= 53:
                return "app", 7
        else:
            if 51 <= num <= 52:
                return "app", 7
            if num == 53:
                return "proof", 6
    raise ValueError(f"Unexpected math (year={year}, num={num})")


def parse_math_body(year: int, q_sec: str) -> tuple[dict[int, dict[str, Any]], dict[int, str], dict[int, list[str]]]:
    expected_total = 52 if year == 2010 else 53
    questions: dict[int, dict[str, Any]] = {}
    inline_answers: dict[int, str] = {}
    editor_notes: dict[int, list[str]] = {}

    cur_num: int | None = None
    in_inline_ans = False
    inline_buf: list[str] = []
    next_expected = 1

    q_start_re = re.compile(r"^(\d{1,2})[、\.．]\s*(.*)$")
    opt_re = re.compile(r"^([A-D])(?:\.|．|\s|$)\s*(.*)$")

    for raw_line in q_sec.splitlines():
        line = raw_line.rstrip()
        stripped = line.strip()

        # Skip section headers
        if stripped.startswith("#"):
            continue
        if stripped == "进入练习":
            in_inline_ans = False
            if cur_num is not None and inline_buf:
                inline_answers[cur_num] = "\n".join(inline_buf).strip()
                inline_buf = []
            continue

        # Check if new sequential question starts
        m_q = q_start_re.match(stripped)
        if m_q and int(m_q.group(1)) == next_expected:
            if cur_num is not None and inline_buf:
                inline_answers[cur_num] = "\n".join(inline_buf).strip()
                inline_buf = []
            in_inline_ans = False
            cur_num = next_expected
            next_expected += 1
            questions[cur_num] = {
                "stem_lines": [m_q.group(2).strip()] if m_q.group(2).strip() else [],
                "opts": {},
                "last_opt": None,
            }
            continue

        if cur_num is None:
            continue

        if stripped.startswith("收起答案与解析"):
            in_inline_ans = True
            rest = stripped[len("收起答案与解析") :].strip()
            if rest:
                inline_buf.append(rest)
            continue

        if in_inline_ans:
            if stripped:
                inline_buf.append(stripped)
            continue

        if stripped.startswith("编者修订：") or stripped.startswith("编辑补入"):
            editor_notes.setdefault(cur_num, []).append(stripped)
            continue

        qtype, _ = math_question_meta(year, cur_num)
        qobj = questions[cur_num]

        if qtype == "choice":
            # Handle math_2016 Q13 typo `B. C. ...` when B already captured and C missing
            m_bc = re.match(r"^B\.\s*C\.\s*(.*)$", stripped)
            if m_bc and "B" in qobj["opts"] and "C" not in qobj["opts"]:
                qobj["opts"]["C"] = m_bc.group(1).strip()
                qobj["last_opt"] = "C"
                editor_notes.setdefault(cur_num, []).append("原卷选项 C 前缀误印作 'B. C.'")
                continue

            m_opt = opt_re.match(stripped)
            if m_opt and m_opt.group(1) in ("A", "B", "C", "D"):
                letter = m_opt.group(1)
                # Ensure options only appear sequentially or after stem exists
                if len(qobj["stem_lines"]) > 0 or qobj["opts"]:
                    val = m_opt.group(2).strip()
                    qobj["opts"][letter] = val
                    qobj["last_opt"] = letter
                    continue

        if not stripped:
            continue

        if qobj["last_opt"] is not None:
            prev = qobj["opts"][qobj["last_opt"]]
            qobj["opts"][qobj["last_opt"]] = (prev + " " + stripped).strip() if prev else stripped
        else:
            qobj["stem_lines"].append(stripped)

    if cur_num is not None and inline_buf:
        inline_answers[cur_num] = "\n".join(inline_buf).strip()

    if len(questions) != expected_total:
        raise ValueError(f"math_{year}: parsed {len(questions)} body items, expected {expected_total}")

    return questions, inline_answers, editor_notes


def _extract_doubt_notes(doubt_sec: str) -> dict[int, list[str]]:
    notes: dict[int, list[str]] = {}
    for line in doubt_sec.splitlines():
        s = line.strip()
        if not s or s == "无" or s.startswith("#"):
            continue
        # Match question numbers mentioned in doubt lines like "第 18 题" or "第 6—10 题"
        for m in re.finditer(r"第\s*(\d{1,2})\s*(?:[—\-–~～]\s*(\d{1,2})\s*)?题", s):
            start = int(m.group(1))
            end = int(m.group(2)) if m.group(2) else start
            for n in range(start, end + 1):
                notes.setdefault(n, []).append(s)
    return notes


def _parse_sequential_numbered_blocks(text: str, start_num: int, end_num: int) -> dict[int, str]:
    blocks: dict[int, list[str]] = {}
    cur: int | None = None
    expected = start_num
    num_re = re.compile(r"^(\d{1,2})(?:[、\.．]|(?=\s))\s*(.*)$")

    for raw in text.splitlines():
        s = raw.strip()
        if s.startswith("###") or s.startswith("##"):
            continue
        m = num_re.match(s)
        if m and int(m.group(1)) == expected and expected <= end_num:
            cur = expected
            expected += 1
            blocks[cur] = [m.group(2).strip()] if m.group(2).strip() else []
            continue
        if cur is not None and s:
            blocks[cur].append(s)

    if len(blocks) != (end_num - start_num + 1):
        raise ValueError(
            f"Sequential block mismatch {start_num}..{end_num}: got {sorted(blocks.keys())}"
        )
    return {k: "\n".join(v).strip() for k, v in blocks.items()}


def _is_balanced_latex(text: str) -> bool:
    cleaned = text.replace(r"\$", "")
    if len(re.findall(r"\$\$", cleaned)) % 2 != 0:
        return False
    no_dd = re.sub(r"\$\$[\s\S]*?\$\$", "", cleaned)
    return len(re.findall(r"\$", no_dd)) % 2 == 0


def _pick_safe_summary(text: str) -> str:
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    if not lines:
        return "见详细解析"
    if len(lines) == 1 and _is_balanced_latex(lines[0]):
        return lines[0]
    last = lines[-1]
    if len(last) <= 120 and _is_balanced_latex(last):
        return last
    # Try extracting the last line of an aligned block like `&= 6` -> `$6$`
    if last == r"\end{aligned}$$" and len(lines) >= 2:
        prev = lines[-2].rstrip("\\").strip()
        m_eq = re.match(r"^&?=\s*(.+)$", prev)
        if m_eq:
            cand = f"${m_eq.group(1).strip()}$"
            if _is_balanced_latex(cand) and len(cand) <= 120:
                return cand
    if _is_balanced_latex(text) and len(text) <= 240:
        return text
    return "见详细解析"


def _concise_subjective_answer(raw_block: str) -> tuple[str, str]:
    """Return (concise_answer, full_analysis) from a math subjective answer block."""
    text = raw_block.strip()
    if not text:
        return "见详细解析", ""

    # Check if 小问对应结果 exists (e.g. 2010/2011/2012/2013/2021/2025)
    if text.startswith("小问对应结果"):
        lines = text.splitlines()
        res_lines: list[str] = []
        idx = 1
        while idx < len(lines) and re.match(r"^\(\d+\)|^（\d+）", lines[idx].strip()):
            res_lines.append(lines[idx].strip())
            idx += 1
        concise = "；".join(res_lines) if res_lines else lines[0].strip()
        if _is_balanced_latex(concise):
            return concise, text
        return "见详细解析", text

    m_ans = re.search(r"【答案】([\s\S]*?)(?=【解析】|【证明】|【方法】|$)", text)
    m_ana = re.search(r"(?:【解析】|【证明】)([\s\S]*)$", text)
    if m_ans:
        ans_part = m_ans.group(1).strip()
        if m_ana and m_ana.group(1).strip():
            if _is_balanced_latex(ans_part):
                return ans_part, m_ana.group(1).strip()
            return _pick_safe_summary(ans_part), m_ana.group(1).strip()
        # 2020 Q41-53 put full derivation inside 【答案】
        return _pick_safe_summary(ans_part), ans_part

    if m_ana:
        ana_part = m_ana.group(1).strip()
        return _pick_safe_summary(ana_part), ana_part

    # Plain prose explanation (Family A fills/calc/app/proof or 2014-2019 calc/app/proof)
    return _pick_safe_summary(text), text


def parse_math_answers(
    year: int,
    a_sec: str,
    inline_answers: dict[int, str],
) -> dict[int, dict[str, Any]]:
    expected_total = 52 if year == 2010 else 53
    out: dict[int, dict[str, Any]] = {}

    # Family A: 2010-2013, 2021, 2025
    if year in (2010, 2011, 2012, 2013, 2021, 2025):
        blocks = _parse_sequential_numbered_blocks(a_sec, 1, expected_total)
        for num in range(1, expected_total + 1):
            qtype, _ = math_question_meta(year, num)
            raw = blocks[num]
            if not raw and num in inline_answers:
                raw = inline_answers[num]
            if not raw:
                raise ValueError(f"math_{year} Q{num} has empty answer block")
            if qtype == "choice":
                m = re.match(r"^(?:答案[:：]\s*)?([A-D])\b\s*([\s\S]*)$", raw)
                if not m:
                    raise ValueError(f"math_{year} Q{num} choice answer parse failed: {raw[:80]}")
                ans = m.group(1)
                ana = m.group(2).strip() or f"参考答案：{ans}"
                out[num] = {"answer": ans, "analysis": ana, "verified": True}
            else:
                ans, ana = _concise_subjective_answer(raw)
                out[num] = {"answer": ans, "analysis": ana or raw, "verified": True}
        return out

    # Individual Answer-Only: 2024
    if year == 2024:
        blocks = _parse_sequential_numbered_blocks(a_sec, 1, expected_total)
        for num in range(1, expected_total + 1):
            val = blocks[num].strip()
            if not val:
                raise ValueError(f"math_2024 Q{num} empty answer")
            out[num] = {
                "answer": val,
                "analysis": f"参考答案：{val}（2024年原卷仅提供标准答案，暂未附详细文字解析）",
                "verified": True,
            }
        return out

    # Detailed Sectioned: 2020, 2026
    if year in (2020, 2026):
        blocks = _parse_sequential_numbered_blocks(a_sec, 1, expected_total)
        for num in range(1, expected_total + 1):
            qtype, _ = math_question_meta(year, num)
            raw = blocks[num]
            if year == 2026 and num == 21:
                m21 = re.match(r"^答案[:：]\s*(.+)$", raw)
                ans21 = m21.group(1).strip() if m21 else raw
                out[num] = {
                    "answer": ans21,
                    "analysis": f"参考答案：{ans21}（原卷该选择题 A–D 选项空白且答案直接给出直线对称式方程，无法按常规 A–D 自动判分）",
                    "verified": False,
                    "anomaly": "原卷第 21 题 A–D 选项空白，答案直接给出直线方程而非选项字母",
                }
                continue

            if qtype == "choice":
                m_ans = re.search(r"【答案】\s*([A-D])\b", raw)
                m_ana = re.search(r"【解析】([\s\S]*)$", raw)
                if not m_ans:
                    raise ValueError(f"math_{year} Q{num} missing choice 【答案】: {raw[:80]}")
                ans = m_ans.group(1)
                ana = (
                    m_ana.group(1).strip()
                    if m_ana and m_ana.group(1).strip()
                    else f"参考答案：{ans}（{year}年原卷该题仅提供标准答案，暂未附详细文字解析）"
                )
                out[num] = {"answer": ans, "analysis": ana, "verified": True}
            elif qtype == "fill":
                m_ans = re.search(r"【答案】([\s\S]*?)(?=【解析】|$)", raw)
                m_ana = re.search(r"【解析】([\s\S]*)$", raw)
                ans = m_ans.group(1).strip() if m_ans else raw
                ana = (
                    m_ana.group(1).strip()
                    if m_ana and m_ana.group(1).strip()
                    else f"参考答案：{ans}（{year}年原卷该题仅提供标准答案，暂未附详细文字解析）"
                )
                out[num] = {"answer": ans, "analysis": ana, "verified": True}
            else:
                ans, ana = _concise_subjective_answer(raw)
                out[num] = {"answer": ans, "analysis": ana or raw, "verified": True}
        return out

    # Grouped Choice + Sectioned: 2014-2019, 2022-2023
    choice_end = 25 if year >= 2021 else 30
    fill_start = choice_end + 1
    fill_end = 40

    # Split into subsections by ###
    sub_parts = re.split(r"(?m)^###\s+", a_sec)
    choice_sec = ""
    fill_sec = ""
    subj_secs: list[str] = []
    for sp in sub_parts:
        sp = sp.strip()
        if not sp:
            continue
        first_line = sp.splitlines()[0]
        rest = "\n".join(sp.splitlines()[1:]).strip()
        if any(k in first_line for k in ("单选", "选择")):
            choice_sec = rest
        elif "填空" in first_line:
            fill_sec = rest
        elif any(k in first_line for k in ("计算", "应用", "证明")):
            subj_secs.append(rest)

    # 1) Choice grouped lines
    grp_re = re.compile(r"^(\d{1,2})\s*[-–~～—]\s*(\d{1,2})[、：:\.\s]+([A-Da-d\s]+)$")
    for line in choice_sec.splitlines():
        s = line.strip()
        if not s:
            continue
        m = grp_re.match(s)
        if not m:
            raise ValueError(f"math_{year} unparsed choice answer line: {s!r}")
        s_num, e_num = int(m.group(1)), int(m.group(2))
        letters = re.sub(r"\s+", "", m.group(3)).upper()
        if len(letters) == e_num - s_num + 1:
            for offset, ch in enumerate(letters):
                n = s_num + offset
                out[n] = {
                    "answer": ch,
                    "analysis": f"参考答案：{ch}（{year}年原卷选择题仅提供标准答案，暂未附详细文字解析）",
                    "verified": True,
                }
        else:
            # e.g. 2022 6-10 CABBBC
            for n in range(s_num, e_num + 1):
                out[n] = {
                    "answer": f"待核验（原卷{s_num}-{e_num}印作{letters}）",
                    "analysis": f"原卷第 {s_num}–{e_num} 题参考答案印作 {letters}（共 {len(letters)} 个字母，与 {e_num - s_num + 1} 道题数量不符），该题暂标记为待核验。",
                    "verified": False,
                    "anomaly": f"原卷第 {s_num}-{e_num} 题参考答案印作 {letters}（字母数不匹配）",
                }

    # Handle missing choice answers (e.g. 2019 Q5, Q15, Q25)
    for n in range(1, choice_end + 1):
        if n not in out:
            out[n] = {
                "answer": "原卷缺失",
                "analysis": f"{year}年原卷第 {n} 题参考答案缺失，无法自动核验判分。",
                "verified": False,
                "anomaly": f"{year}年原卷第 {n} 题参考答案缺失",
            }

    # 2) Fill section (parse sequentially by position, ignoring duplicate print numbers in 2015/2017)
    fill_items: list[str] = []
    for line in fill_sec.splitlines():
        s = line.strip()
        if not s:
            continue
        cleaned = re.sub(r"^\d{1,2}[、\.．]\s*", "", s)
        fill_items.append(cleaned)
    expected_fills = fill_end - fill_start + 1
    if len(fill_items) != expected_fills:
        raise ValueError(f"math_{year} fill count mismatch: got {len(fill_items)}, expected {expected_fills}")
    for idx, val in enumerate(fill_items):
        n = fill_start + idx
        out[n] = {
            "answer": val,
            "analysis": f"参考答案：{val}（{year}年原卷填空题仅提供标准答案，暂未附详细文字解析）",
            "verified": True,
        }

    # 3) Subjective sections (41..53)
    subj_blob = "\n\n".join(subj_secs).strip()
    if year == 2019:
        blocks_list = [b.strip() for b in re.split(r"\n\s*\n", subj_blob) if b.strip()]
        if len(blocks_list) != 13:
            raise ValueError(f"math_2019 subjective block count {len(blocks_list)} != 13")
        for idx, b in enumerate(blocks_list):
            n = 41 + idx
            cleaned = re.sub(r"^\d{1,2}[、\.．]\s*", "", b)
            ans, ana = _concise_subjective_answer(cleaned)
            out[n] = {"answer": ans, "analysis": ana or cleaned, "verified": True}
    else:
        # Handle 2015 unnumbered 【证明】 as Q53
        if year == 2015 and re.search(r"(?m)^【证明】", subj_blob):
            subj_blob = re.sub(r"(?m)^【证明】", "53. 【证明】", subj_blob, count=1)
        subj_blocks = _parse_sequential_numbered_blocks(subj_blob, 41, 53)
        for n in range(41, 54):
            raw = subj_blocks[n]
            if year == 2022:
                # Strip repeated stem line before 【答案】/【解析】/【方法】/【证明】
                m_tag = re.search(r"(【(?:答案|解析|方法|证明)】[\s\S]*)$", raw)
                if m_tag:
                    raw = m_tag.group(1).strip()
            ans, ana = _concise_subjective_answer(raw)
            out[n] = {"answer": ans, "analysis": ana or raw, "verified": True}

    return out


def parse_all_math() -> tuple[list[dict[str, Any]], dict[int, int], list[str]]:
    all_items: list[dict[str, Any]] = []
    year_counts: dict[int, int] = {}
    anomalies: list[str] = []

    for year in range(2010, 2027):
        path = MD_DIR / f"math_{year}.md"
        if not path.exists():
            raise FileNotFoundError(f"Missing {path}")
        txt = path.read_text(encoding="utf-8")
        txt = re.sub(r"(?m)^\s*\d{1,3}\s*[•·]\s*(?:20\d{2})?\s*$\n?", "", txt)

        m_ans_hdr = re.search(r"(?m)^##\s*参考答案.*$", txt)
        if not m_ans_hdr:
            raise ValueError(f"math_{year}.md missing ## 参考答案 header")

        q_sec = txt[: m_ans_hdr.start()]
        a_rest = txt[m_ans_hdr.end() :]
        m_doubt = re.search(r"(?m)^##\s*存疑项.*$", a_rest)
        if m_doubt:
            a_sec = a_rest[: m_doubt.start()]
            doubt_sec = a_rest[m_doubt.end() :]
        else:
            a_sec = a_rest
            doubt_sec = ""

        doubt_notes = _extract_doubt_notes(doubt_sec)
        body_map, inline_ans, editor_notes = parse_math_body(year, q_sec)
        ans_map = parse_math_answers(year, a_sec, inline_ans)

        expected_total = 52 if year == 2010 else 53
        year_counts[year] = expected_total

        for num in range(1, expected_total + 1):
            qtype, score = math_question_meta(year, num)
            b = body_map[num]
            a = ans_map[num]

            stem_raw = "\n".join(b["stem_lines"]).strip()
            stem = normalize_latex(stem_raw)
            if not stem:
                raise ValueError(f"math_{year} Q{num} empty stem")

            if qtype == "choice":
                opts_dict = b["opts"]
                if sorted(opts_dict.keys()) != ["A", "B", "C", "D"]:
                    raise ValueError(f"math_{year} Q{num} missing options: {opts_dict.keys()}")
                options = [
                    normalize_latex(f"{k}. {opts_dict[k]}" if opts_dict[k] else f"{k}. （原卷选项空白）")
                    for k in ("A", "B", "C", "D")
                ]
            else:
                options = []

            answer = normalize_latex(a["answer"])
            analysis = normalize_latex(a["analysis"])
            verified = bool(a.get("verified", True))

            mod_id, mod_name, roi_tier = classify_math_module(stem, options)
            cheat_tip = make_math_cheat_tip(mod_id, stem)

            # Collect sourceAnomaly notes honestly
            anom_parts: list[str] = []
            if a.get("anomaly"):
                anom_parts.append(a["anomaly"])
            if num in editor_notes:
                anom_parts.extend(editor_notes[num])
            if "编辑补入" in analysis:
                anom_parts.append("原卷第 23 题 B 选项为编辑补入项")
            if "[?]" in stem or "[?]" in " ".join(options) or "[?]" in answer or "[?]" in analysis:
                if num in doubt_notes:
                    anom_parts.extend(doubt_notes[num])
                else:
                    anom_parts.append("原卷局部印刷模糊/缺失（标有 [?]）")
            if "[图：" in stem or "[图：" in analysis:
                anom_parts.append("原卷含示意图文本占位描述（[图：...]）")

            qid = f"math_{year}_q{num:02d}"
            assert_balanced_latex(stem, f"{qid} stem")
            assert_balanced_latex("\n".join(options), f"{qid} options")
            assert_balanced_latex(answer, f"{qid} answer")
            assert_balanced_latex(analysis, f"{qid} analysis")

            item: dict[str, Any] = {
                "id": qid,
                "subject": "math",
                "year": year,
                "number": num,
                "questionType": qtype,
                "moduleId": mod_id,
                "moduleName": mod_name,
                "roiTier": roi_tier,
                "score": score,
                "passage": "",
                "stem": stem,
                "options": options,
                "answer": answer,
                "analysis": analysis,
                "cheatTip": cheat_tip,
                "hasVerifiedAnswer": verified,
            }
            if anom_parts:
                anom_str = "；".join(dict.fromkeys(anom_parts))
                item["sourceAnomaly"] = anom_str
                anomalies.append(f"[高数 {year} Q{num:02d}] (verified={verified}) {anom_str}")

            all_items.append(item)

    return all_items, year_counts, anomalies


# =============================================================================
# 4. English Sub-Tagging & CheatTips
# =============================================================================

ENG_EC_CHEAT_TIPS: dict[str, str] = {
    "非谓语动词": "先找逻辑主语：主动用 -ing，被动用 -ed，表目的/未发生用 to do；介词后与固定动词（enjoy/consider/suggest/appreciate/look forward to）后必接 doing。",
    "定语从句": "先看先行词是人还是物，再看从句缺不缺主宾表；介词后指物只用 which、指人只用 whom；非限制性定语从句逗号后不用 that/this。",
    "主谓一致": "找准真正主语：together with / as well as 就远一致，neither...nor / not only...but also 就近一致；the number of + 复名用单数。",
    "虚拟语气": "见到 if/wish/as if/would rather 或 insist/suggest/desirable 等词，立刻核对时态倒退或 (should) do 结构。",
    "固定搭配": "高频介词搭配（superior to / similar to / prevent...from / different from）与 adj/adv 修饰位置（形修名、副修动形句）是必考点。",
    "时态语态": "先抓时间标志词（yesterday / by the end of / since / in 2000）与主将从现，再判断主语与动词是主动还是被动。",
    "代词与名词单复数": "核对不可数名词（equipment/wood/information/advice）是否误加 -s，以及人称代词主宾格/反身代词/冠词 a vs an（honest/hour/university）。",
    "连词与平行结构": "牢记 although 与 but、because 与 so 不能连用；并列结构（and/or/than）前后词性与不定式/时态形式必须对称。",
}

ENG_MODULE_CHEAT_TIPS: dict[str, str] = {
    "eng_reading": "阅读题先读题干定位关键词回原文精确定位，警惕偷换概念/绝对化（only/never/all）；判断题紧扣原文细节比对同义替换。",
    "eng_fast_score": "十选五先按词性（名/动/形/副）给 A–J 分组再结合中文原文秒配；英译汉选择注意定语从句、被动语态与否定词的忠实还原。",
    "eng_trans_ce": "汉译英抓主干时态与固定句型（It is...to do / the more...the more / 倒装），确保无漏译且主谓一致。",
    "eng_writing": "作文套用三段式（现象引入 + 2–3 条分论点展开 + 总结升华），字数饱满、高级连接词+1–2 句从句即可稳拿 15+。",
    "eng_cloze": "完形先跳过难空通读抓逻辑走向（转折/因果/递进），重点拿固定搭配与上下文复现词，T2 板块忌恋战。",
    "eng_legacy_grammar": "经典单选重在巩固三大从句、非谓语动词、虚拟语气与时态语态基础规则，为改错和翻译筑底。",
}


def classify_ec_subtag(stem_marked: str, wrong: str, correction: str, analysis: str) -> str:
    stem_plain = re.sub(r"\[([^\]]+)\]\s*\([A-D]\)", r"\1", stem_marked)
    stem_l = stem_plain.replace("’", "'").replace("‘", "'").lower()
    w = wrong.strip().rstrip(",.;:!?").replace("’", "'").replace("‘", "'").lower()
    c = correction.strip().rstrip(",.;:!?").replace("’", "'").replace("‘", "'").lower()

    # Step 1: When 【精析】 prose exists (2020-2022)
    if "【精析】" in analysis or (len(analysis) > 35 and "原卷未附" not in analysis):
        ana_c = re.sub(r"\s+", "", analysis)
        if re.search(r"虚拟语气|非真实条件句", ana_c) or "should/would/could/might" in ana_c:
            return "虚拟语气"
        if re.search(r"部分倒装|倒装句", ana_c):
            return "连词与平行结构"
        if re.search(r"将来完成时|过去完成时|一般现在时|被动语态|动词时态", ana_c):
            return "时态语态"
        if re.search(r"非谓语|独立主格|动名词|现在分词|过去分词|不定式", ana_c):
            return "非谓语动词"
        if re.search(r"应用\w+指代", ana_c) or (w, c) in {("me", "myself"), ("i", "me"), ("me", "i"), ("he", "him"), ("she", "her"), ("they", "them"), ("we", "us")}:
            return "代词与名词单复数"
        if re.search(r"定语从句|非限制性定语从句|先行词", ana_c):
            return "定语从句"
        if re.search(r"主谓一致|就近原则|单数形式|谓语动词的单复数", ana_c):
            return "主谓一致"
        if re.search(r"指代|代词|名词|单复数", ana_c):
            return "代词与名词单复数"
        if re.search(r"固定搭配|固定用法|介词", ana_c) and not re.search(r"时态|语态", ana_c):
            return "固定搭配"
        if re.search(r"强调句|并列|连词|从句", ana_c):
            return "连词与平行结构"

    # Step 2: Deterministic rules for years without 【精析】 (2011-2019, 2023-2026)
    # 1. 虚拟语气
    if (
        "should" in c
        or re.search(r"\b(were|had|would|could)\b", c)
        and re.search(r"\b(if|wish|as if|would rather|without|had|were)\b", stem_l)
        or (w == "may" and c == "must" and "have" in stem_l)
        or (w == "be" and c == "were")
        or (w == "was" and c == "were" and ("if" in stem_l or "wish" in stem_l or "as if" in stem_l or "suggest" in stem_l))
        or (w == "is" and c == "were" and "as if" in stem_l)
        or (w == "has" and c == "had" and "if" in stem_l)
        or (w == "came" and c == "come" and ("insisted" in stem_l or "suggest" in stem_l or "demand" in stem_l))
        or (w == "doesn't" and c == "didn't" and "wish" in stem_l)
        or (w == "was" and c == "(should) be")
        or (w == "have" and c == "had" and "if" in stem_l)
    ):
        return "虚拟语气"

    # 2. 定语从句
    if (
        (w in ("them", "this", "what", "which", "whom", "that", "who", "whose", "it", "where", "when")
         and c in ("which", "who", "whom", "that", "where", "when", "whose", "as", "to which", "in which", "that/删掉", "that/which")
         and not (w == "it" and c == "that")
         and not (w == "what" and c == "that" and stem_l.startswith("what")))
        or (w == "by which" and c == "to which")
        or (w == "which" and c == "what" and "the" not in stem_l[:10])
    ):
        if w in ("what", "which") and c == "that" and ("believe" in stem_l or "fact" in stem_l or "what " in stem_l[:6]):
            pass
        elif w == "who" and c == "whom" and "wonder" in stem_l:
            pass
        else:
            return "定语从句"

    # 3. 主谓一致
    sv_pairs = {
        ("is", "are"), ("are", "is"), ("was", "were"), ("were", "was"),
        ("have", "has"), ("has", "have"), ("help", "helps"), ("helps", "help"),
        ("lays", "lay"), ("lays", "lie"), ("impressions", "impression"), ("goes", "go"), ("go", "goes"),
        ("makes", "make"), ("make", "makes"), ("was", "is"), ("were", "are"),
        ("need", "needs"), ("seem", "seems"), ("exist", "exists"), ("do", "does"),
    }
    if (w, c) in sv_pairs:
        # Exclude clear tense shifts (universal truth or since-clauses or past context)
        if (w, c) == ("was", "is") and ("travels" in stem_l or "earth" in stem_l or "since" in stem_l):
            pass
        elif (w, c) == ("was", "were") and ("if" in stem_l or "wish" in stem_l):
            return "虚拟语气"
        elif (w, c) == ("were", "was") and "yesterday" in stem_l:
            pass
        elif (w, c) == ("is", "was") and ("ago" in stem_l or "yesterday" in stem_l or "last " in stem_l):
            pass
        elif (w, c) in {("was", "were"), ("were", "was"), ("is", "are"), ("are", "is"), ("have", "has"), ("has", "have")} and re.search(
            r"\b(neither|either|not only|together with|as well as|the number of|a number of|each|every|nobody|someone|none|more than one|many a|family|class|team|couple|police|cattle|physics|mathematics|news|there|both)\b",
            stem_l,
        ):
            return "主谓一致"
        elif (w, c) in {("help", "helps"), ("helps", "help"), ("lays", "lay"), ("lays", "lie"), ("impressions", "impression"), ("need", "needs"), ("seem", "seems"), ("exist", "exists"), ("do", "does"), ("is", "are"), ("are", "is"), ("have", "has"), ("has", "have")}:
            return "主谓一致"

    # 4. 非谓语动词
    nonfinite_cues = (
        c.startswith("to ")
        or w.startswith("to ")
        or (w.endswith("ing") and not c.endswith("ing") and w != "everything" and w != "something" and w != "nothing" and w != "during")
        or (c.endswith("ing") and not w.endswith("ing") and c not in ("interesting", "exciting", "surprising", "boring", "amazing", "encouraging", "during", "anything"))
        or (w == "having" and "had" in c)
        or (c == "having" and not w.endswith("ing"))
        or (w == "being" or c == "being")
        or (w in ("give", "use", "make", "tell", "know", "write", "build", "seat", "dress", "bear", "satisfy", "distract", "wound", "deepen", "leave", "find", "take", "keep", "see", "lose", "surround", "devote", "compare", "face", "trap", "injure", "publish", "invite", "consider", "finish", "do", "speak", "call", "connect", "follow", "base", "satisfy")
            and c in ("given", "used", "made", "told", "known", "written", "built", "seated", "dressed", "born", "satisfied", "distracted", "wounded", "deepened", "left", "found", "taken", "kept", "seen", "lost", "surrounded", "devoted", "compared", "faced", "trapped", "injured", "published", "invited", "considered", "finished", "done", "spoken", "called", "connected", "followed", "based", "satisfying"))
        or (w in ("exciting", "interesting", "surprising", "boring", "disappointing", "encouraging", "amazing", "satisfying", "tiring", "moving")
            and c in ("excited", "interested", "surprised", "bored", "disappointed", "encouraged", "amazed", "satisfied", "tired", "moved"))
        or (w in ("excited", "interested", "surprised", "bored", "disappointed", "encouraged", "amazed", "satisfied", "tired", "moved")
            and c in ("exciting", "interesting", "surprising", "boring", "disappointing", "encouraging", "amazing", "satisfying", "tiring", "moving"))
        or (w == "be set up" and c == "have been set up")
        or (w == "to cut" and c == "cut")
        or (w == "to go out" and c == "go out")
        or (w == "being" and c == "to be")
        or (w == "to wait" and c == "waiting")
        or (w == "wait" and c == "waiting")
        or (w == "go" and c == "going")
        or (w == "have" and c == "having")
    )
    # Exclude adjective/noun derivations that look like -ing/-ed only if they are actually finite verbs in tense
    if nonfinite_cues:
        # Check if it's passive finite verb (e.g. allows->is allowed, allowed->was allowed, will be ... deepen->deepened)
        if re.match(r"^(is|are|was|were|be|been|will be|have been|has been|had been)\b", c) and not w.startswith("be "):
            return "时态语态"
        if w == "deepen" and c == "deepened" and ("will [be]" in stem_marked.lower() or "will be" in stem_l):
            return "时态语态"
        # Check if it's active past vs passive/tense
        if w in ("went", "gone") and c in ("gone", "went"):
            return "时态语态"
        return "非谓语动词"

    # 5. 倒装与连词平行结构 (checked BEFORE 时态语态 so `did she find` / `had he` are not shadowed by `^did\b`)
    if (
        w in ("but", "so", "and", "or", "if", "whether", "although", "though", "because", "unless", "until", "before", "when", "while", "since", "as", "that", "what", "however", "whatever", "therefore", "moreover", "otherwise", "neither", "either", "nor", "than")
        and c in ("but", "so", "and", "or", "if", "whether", "although", "though", "because", "unless", "until", "before", "when", "while", "since", "as", "that", "what", "however", "whatever", "therefore", "删掉", "去掉", "yet", "nor", "than", "when", "where")
    ) or (
        c in ("did she find", "had he", "can you", "did she complain", "had i", "did he", "did we", "would you")
        or (w == "it's" and c == "is it")
        or (w == "did" and c == "do")
        or (w == "are they" and c == "they are")
        or (w == "is he" and c == "he is")
        or (w == "will he" and c == "he will")
        or (w == "can you" and c == "you can")
        or (w == "you can" and c == "can you")
        or (w == "so" and c == "such")
        or (w == "such" and c == "so")
        or (w == "neither" and c == "nor")
        or (w == "both" and c == "either")
        or (w == "as" and c == "than")
        or (w == "than" and c == "then")
        or (w == "then" and c == "when")
        or (w == "what" and c == "that")
    ):
        return "连词与平行结构"

    # 6. 时态语态
    if (
        re.search(r"^(was|were|is|are|will|has|have|had|did|does|doesn't|didn't)\b", c)
        or re.search(r"^(was|were|will|has|have|had|did|mustn't|won't|didn't)\b", w)
        or (w == "go" and c == "went")
        or (w == "goes" and c == "went")
        or (w == "begin" and c == "began")
        or (w == "come" and c == "came")
        or (w == "has come" and c == "came")
        or (w == "became" and c == "become")
        or (w == "took" and c == "has taken")
        or (w == "finish" and c == "finished" and ("before" in stem_l or "yesterday" in stem_l or "last " in stem_l or "when" in stem_l))
        or (w == "spend" and c == "spent")
        or (w == "reach" and c == "reached")
        or (w == "was" and c == "is")
        or (w == "is" and c == "was")
        or (w == "had" and c == "have")
        or (w == "worked" and c == "have worked")
    ):
        return "时态语态"

    # 7. 代词与名词单复数
    pron_noun_words = {
        "i", "me", "my", "mine", "myself",
        "you", "your", "yours", "yourself", "yourselves",
        "he", "him", "his", "himself",
        "she", "her", "hers", "herself",
        "it", "its", "itself", "it's",
        "we", "us", "our", "ours", "ourselves",
        "they", "them", "their", "theirs", "themselves",
        "a", "an", "the",
        "this", "that", "these", "those",
        "other", "another", "others", "the other", "any other student",
        "one", "ones", "none", "neither", "either", "both", "all",
        "few", "a few", "little", "a little", "much", "many",
        "people", "a person", "person",
        "wood", "woods", "equipment", "equipments", "experience", "experiences",
        "information", "informations", "advice", "advices", "news", "furniture",
        "luggage", "baggage", "progress", "knowledge", "work", "works",
        "homework", "weather", "traffic", "wealth", "health", "trouble",
        "hundred", "hundreds", "thousand", "thousands", "million", "millions",
        "foot", "feet", "tooth", "teeth", "child", "children", "man", "men", "woman", "women",
        "life", "lives", "knife", "knives", "leaf", "leaves",
        "the girls'100-metre", "the girls'",
        "acceptance", "accept", "significance", "significant",
        "suggestion", "suggestions", "chance", "chances", "way", "ways",
        "difference", "differences", "reason", "reasons", "problem", "problems",
        "time", "times", "year", "years", "day", "days", "hour", "hours",
        "month", "months", "week", "weeks", "minute", "minutes",
        "student", "students", "teacher", "teachers", "friend", "friends",
        "book", "books", "word", "words", "thing", "things", "place", "places",
        "hand", "hands", "eye", "eyes", "foot", "step", "steps",
    }
    if w in pron_noun_words or c in pron_noun_words or (w.rstrip("s") == c or c.rstrip("s") == w):
        return "代词与名词单复数"

    # 8. 固定搭配 (catch-all for prepositions, phrasal verbs, adj/adv, lexical collocations)
    return "固定搭配"


# =============================================================================
# 5. English Parser (eng_2010.md .. eng_2026.md -> 1,537 items)
# =============================================================================

def _strip_directions_lines(lines: list[str]) -> list[str]:
    """Remove single-line and multi-line wrapped Directions: instruction blocks."""
    out: list[str] = []
    in_dir = False
    end_pat = re.compile(
        r"(?:Answer\s+Sheet\.?(?:\s*\([^)]*\)|\s*\()?|A\s*for\s+True\s+and\s+B\s+for\s+False\.?(?:\s*\([^)]*\))?|more\s+than\s+one\.?)\s*$",
        re.I,
    )
    for raw in lines:
        s = raw.strip()
        if not in_dir:
            if re.match(r"^Directions\s*:", s, re.I):
                in_dir = True
                if end_pat.search(s):
                    in_dir = False
                continue
            out.append(raw)
            continue

        if not s:
            in_dir = False
            out.append(raw)
            continue
        if (
            re.search(r"[\u4e00-\u9fff]", s)
            or re.match(r"^(?:#{2,4}\s*)?Pa+s+a*ge\b", s, re.I)
            or re.match(r"^(?:\(\s*)?\d{1,2}(?:\)|\.|．)", s)
            or re.match(r"^Dialogue\s+", s, re.I)
        ):
            in_dir = False
            out.append(raw)
            continue
        if end_pat.search(s):
            in_dir = False
        continue
    return out


def _pre_normalize_eng_mc_lines(
    lines: list[str],
    expected_nums: list[int],
    allow_no_dot_q: bool,
    is_cloze: bool = False,
) -> list[str]:
    lines = _strip_directions_lines(lines)
    expected_set = set(expected_nums)
    out: list[str] = []
    cur_num: int | None = None
    has_opts = False
    next_idx = 0

    for raw in lines:
        s = raw.strip()
        if not s:
            out.append("")
            continue
        # Fullwidth period -> ASCII period
        s = s.replace("．", ".")
        # 2015 Q15: I5. -> 15.
        s = re.sub(r"^I(\d)\.", r"1\1.", s)
        # 2010 Q75: `75 .The` -> `75. The`
        s = re.sub(r"^(\d{1,2})\s+\.", r"\1.", s)
        # 2014 Q27: `27 In` -> `27. In` (only in standalone MC, never inside reading/cloze passages!)
        if allow_no_dot_q:
            m_no_dot = re.match(r'^(\d{1,2})\s+([A-Za-z“"\(\[])', s)
            if m_no_dot and int(m_no_dot.group(1)) in expected_set:
                s = f"{m_no_dot.group(1)}. {s[m_no_dot.start(2):]}"

        m_q = re.match(r"^(\d{1,2})\.(.*)$", s)
        if m_q and next_idx < len(expected_nums) and int(m_q.group(1)) == expected_nums[next_idx]:
            rest_q = m_q.group(2).strip()
            if not (is_cloze and rest_q and not re.match(r"^[A-D]\.", rest_q)):
                cur_num = expected_nums[next_idx]
                next_idx += 1
                has_opts = False

        if cur_num is not None:
            # 2015 Q33: bare `in` right after Q33 stem with no A. yet
            if cur_num == 33 and 33 in expected_set and not has_opts and s == "in":
                s = "A. in"

            # 2014 Q42: `A while` -> `A. while`
            s = re.sub(r"^A\s+while\b", "A. while", s)
            # 2014 Q39 / 2014 Q75 D / 2015 Q14 C: `C, rushed`, `D .encouraging`
            s = re.sub(r"^([A-D])\s*[,\.]\s*", r"\1. ", s)
            # 2026 Q08: `B. B.She...` / `C. C.She...` / `D. D.She...`
            s = re.sub(r"^([A-D])\.\s*\1\.\s*", r"\1. ", s)

            if re.match(r"^[A-D]\.", s):
                has_opts = True

            # Split inline multi-options ONLY when line genuinely starts with `(N. )?A.` and has ` B. <text>`
            if re.match(r"^(?:\d{1,2}\.\s*)?A\.", s) and re.search(r"[\s\u3000]+B\.\s*\S", s):
                parts = re.split(r"(?=(?:^|[\s\u3000])[A-D]\.\s*\S)", s)
                for p in parts:
                    ps = p.strip()
                    if ps:
                        out.append(ps)
                continue

        out.append(s)
    return out


def _parse_eng_mc_block(
    lines: list[str],
    expected_nums: list[int],
    allow_passage_before_first: bool,
    is_cloze: bool = False,
) -> tuple[str, dict[int, dict[str, Any]]]:
    norm_lines = _pre_normalize_eng_mc_lines(
        lines,
        expected_nums,
        allow_no_dot_q=not allow_passage_before_first,
        is_cloze=is_cloze,
    )

    passage_lines: list[str] = []
    questions: dict[int, dict[str, Any]] = {}
    cur_num: int | None = None
    last_opt: str | None = None
    started_q = False
    next_idx = 0

    q_re = re.compile(r"^(\d{1,2})\.(.*)$")
    opt_re = re.compile(r"^([A-D])\.(.*)$")

    for s in norm_lines:
        if not s:
            if not started_q and allow_passage_before_first and passage_lines:
                passage_lines.append("")
            continue
        if s.startswith("Directions:"):
            continue

        m_q = q_re.match(s)
        if m_q and next_idx < len(expected_nums) and int(m_q.group(1)) == expected_nums[next_idx]:
            num = expected_nums[next_idx]
            rest = m_q.group(2).strip()
            # In cloze passages, ensure we don't accidentally split on a passage-embedded `21.` unless rest is empty or starts with `A.`
            if is_cloze and rest and not re.match(r"^[A-D]\.", rest):
                if not started_q:
                    passage_lines.append(s)
                    continue
            next_idx += 1
            started_q = True
            cur_num = num
            last_opt = None
            questions[num] = {"stem_parts": [], "opts": {}}
            if rest:
                if re.match(r"^[A-D]\.", rest):
                    m_o = opt_re.match(rest)
                    if m_o:
                        questions[num]["opts"][m_o.group(1)] = m_o.group(2).strip()
                        last_opt = m_o.group(1)
                else:
                    questions[num]["stem_parts"].append(rest)
            continue

        if not started_q:
            if allow_passage_before_first:
                passage_lines.append(s)
            continue

        assert cur_num is not None
        m_o = opt_re.match(s)
        if m_o:
            letter = m_o.group(1)
            questions[cur_num]["opts"][letter] = m_o.group(2).strip()
            last_opt = letter
            continue

        if last_opt is not None:
            prev = questions[cur_num]["opts"][last_opt]
            questions[cur_num]["opts"][last_opt] = (prev + " " + s).strip() if prev else s
        else:
            questions[cur_num]["stem_parts"].append(s)

    if sorted(questions.keys()) != sorted(expected_nums):
        raise ValueError(
            f"MC question keys mismatch: got {sorted(questions.keys())}, expected {sorted(expected_nums)}"
        )

    for num, qobj in questions.items():
        if sorted(qobj["opts"].keys()) != ["A", "B", "C", "D"]:
            raise ValueError(f"Q{num} options incomplete: {qobj['opts']}")
        stem = " ".join(qobj["stem_parts"]).strip()
        if not stem and is_cloze:
            stem = f"第 {num} 题（完形填空空白处 [{num}]）"
        if not stem:
            raise ValueError(f"Q{num} empty stem")
        qobj["stem"] = stem

    passage = "\n".join(passage_lines).strip()
    return passage, questions


def _parse_eng_tf_block(lines: list[str], expected_nums: list[int]) -> tuple[str, dict[int, str]]:
    passage_lines: list[str] = []
    stems: dict[int, str] = {}
    cur_num: int | None = None
    expected_set = set(expected_nums)

    tf_re = re.compile(r"^(?:\(\s*\)\s*|\()?(4[1-5])(?:\)|\.|．|\s)\s*(.*)$")

    for raw in _strip_directions_lines(lines):
        s = raw.strip()
        if not s:
            continue
        m = tf_re.match(s)
        if m and int(m.group(1)) in expected_set:
            cur_num = int(m.group(1))
            rest = m.group(2).strip()
            stems[cur_num] = rest
            continue
        if cur_num is None:
            passage_lines.append(s)
        else:
            stems[cur_num] = (stems[cur_num] + " " + s).strip()

    if sorted(stems.keys()) != sorted(expected_nums):
        raise ValueError(f"TF keys mismatch: {sorted(stems.keys())} vs {expected_nums}")

    return "\n".join(passage_lines).strip(), stems


def _parse_eng_banked_cloze_block(year: int, lines: list[str]) -> tuple[str, list[str]]:
    zh_lines: list[str] = []
    en_lines: list[str] = []
    opt_lines: list[str] = []

    in_opts = False
    for raw in _strip_directions_lines(lines):
        s = raw.strip()
        if not s:
            continue
        if re.match(r"^A[\.．\s]", s) or in_opts:
            in_opts = True
            # Split multi-options on same line
            parts = re.split(r"(?=(?:^|[\s\u3000])[A-J][\.．])", s)
            for p in parts:
                ps = p.strip().replace("．", ".")
                if ps:
                    opt_lines.append(ps)
            continue
        if re.search(r"[\u4e00-\u9fff]", s) and not re.search(r"\b5[1-5]\b", s):
            zh_lines.append(s)
        else:
            en_lines.append(s)

    zh_text = "\n".join(zh_lines).strip()
    en_text = "\n".join(en_lines).strip()
    en_text = re.sub(r"(?:___|<u>)\s*(5[1-5])\s*(?:___|</u>)", r"[\1]", en_text)
    en_text = re.sub(r"(?<!\[)\b(5[1-5])\b(?!\])", r"[\1]", en_text)

    for n in range(51, 56):
        if f"[{n}]" not in en_text:
            raise ValueError(f"eng_{year} banked_cloze missing [{n}] in English passage: {en_text[:200]}")

    opts_dict: dict[str, str] = {}
    for ol in opt_lines:
        m = re.match(r"^([A-J])\.?\s*(.+)$", ol)
        if m:
            opts_dict[m.group(1)] = m.group(2).strip()
    if sorted(opts_dict.keys()) != list("ABCDEFGHIJ"):
        raise ValueError(f"eng_{year} banked_cloze options mismatch: {opts_dict}")

    options = [f"{k}. {opts_dict[k]}" for k in "ABCDEFGHIJ"]
    passage = f"【中文原文】\n{zh_text}\n\n【英文选词】\n{en_text}"
    return passage, options


def _align_format4_ec(stem: str, opts: dict[str, str]) -> tuple[str, list[str]]:
    """Strict ordered non-overlapping subsequence alignment for Format-4 EC."""
    matches_per_letter: dict[str, list[tuple[int, int, str]]] = {}
    for letter in ("A", "B", "C", "D"):
        phrase = opts[letter].strip()
        # Word-boundary-aware exact match
        pat = re.compile(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)")
        found = [(m.start(), m.end(), m.group(0)) for m in pat.finditer(stem)]
        if not found:
            # Retry case-insensitive
            found = [(m.start(), m.end(), m.group(0)) for m in re.compile(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", re.I).finditer(stem)]
        if not found:
            raise ValueError(f"Format-4 EC alignment failed for {letter}={phrase!r} in {stem!r}")
        matches_per_letter[letter] = found

    valid: list[tuple[tuple[int, int, str], ...]] = []
    for a in matches_per_letter["A"]:
        for b in matches_per_letter["B"]:
            if a[1] > b[0]:
                continue
            for c in matches_per_letter["C"]:
                if b[1] > c[0]:
                    continue
                for d in matches_per_letter["D"]:
                    if c[1] > d[0]:
                        continue
                    valid.append((a, b, c, d))

    if len(valid) != 1:
        raise ValueError(f"Format-4 EC alignment non-unique ({len(valid)}) in {stem!r} opts={opts}")

    chosen = valid[0]
    parts: list[str] = []
    pos = 0
    clean_opts: list[str] = []
    for letter, (s_idx, e_idx, matched_text) in zip(("A", "B", "C", "D"), chosen):
        parts.append(stem[pos:s_idx])
        parts.append(f"[{matched_text}] ({letter})")
        clean_opts.append(f"{letter}. {matched_text}")
        pos = e_idx
    parts.append(stem[pos:])
    return "".join(parts), clean_opts


def _parse_eng_ec_questions(year: int, lines: list[str], expected_nums: list[int]) -> dict[int, dict[str, Any]]:
    expected_set = set(expected_nums)
    items: dict[int, dict[str, Any]] = {}
    cur_num: int | None = None

    q_re = re.compile(r"^(\d{2,3})[\.．]\s*(.*)$")
    opt_re = re.compile(r"^([A-D])[\.．]\s*(.+)$")

    raw_blocks: dict[int, dict[str, Any]] = {}
    for raw in _strip_directions_lines(lines):
        s = raw.strip()
        if not s:
            continue
        m_q = q_re.match(s)
        if m_q and int(m_q.group(1)) in expected_set:
            cur_num = int(m_q.group(1))
            raw_blocks[cur_num] = {"lines": [m_q.group(2).strip()] if m_q.group(2).strip() else [], "opts": {}}
            continue
        if cur_num is None:
            continue
        m_o = opt_re.match(s)
        if m_o:
            raw_blocks[cur_num]["opts"][m_o.group(1)] = m_o.group(2).strip()
        else:
            raw_blocks[cur_num]["lines"].append(s)

    if sorted(raw_blocks.keys()) != sorted(expected_nums):
        raise ValueError(f"eng_{year} EC keys mismatch: {sorted(raw_blocks.keys())} vs {expected_nums}")

    for num in expected_nums:
        blk = raw_blocks[num]
        stem = " ".join(blk["lines"]).strip()
        opts_map = blk["opts"]

        # Format 1: [word] (A)
        if re.search(r"\[[^\]]+\]\s*\([A-D]\)", stem):
            spans: list[str] = []
            def _clean_f1(m: re.Match[str]) -> str:
                phrase = m.group(1)
                letter = m.group(2)
                trail = ""
                if phrase.endswith((",", ".")) and len(phrase) > 1:
                    trail = phrase[-1]
                    phrase = phrase[:-1]
                spans.append(f"{letter}. {phrase}")
                return f"[{phrase}] ({letter}){trail}"

            stem_norm = re.sub(r"\[([^\]]+)\]\s*\(([A-D])\)", _clean_f1, stem)
            items[num] = {"stem": stem_norm, "options": spans}
            continue

        # Format 2: <u>word</u>(A)
        if "<u>" in stem:
            spans = []
            def _clean_f2(m: re.Match[str]) -> str:
                phrase = m.group(1).strip()
                letter = m.group(2)
                spans.append(f"{letter}. {phrase}")
                return f"[{phrase}] ({letter})"

            stem_norm = re.sub(r"<u>([^<]+)</u>\s*\(([A-D])\)", _clean_f2, stem)
            items[num] = {"stem": stem_norm, "options": spans}
            continue

        # Format 3: [A. word]
        if re.search(r"\[[A-D]\.\s*[^\]]+\]", stem):
            spans = []
            def _clean_f3(m: re.Match[str]) -> str:
                letter = m.group(1)
                phrase = m.group(2).strip()
                spans.append(f"{letter}. {phrase}")
                return f"[{phrase}] ({letter})"

            stem_norm = re.sub(r"\[([A-D])\.\s*([^\]]+)\]", _clean_f3, stem)
            items[num] = {"stem": stem_norm, "options": spans}
            continue

        # Format 4: plain sentence + A-D lines
        if sorted(opts_map.keys()) != ["A", "B", "C", "D"]:
            raise ValueError(f"eng_{year} EC Q{num} missing A-D options: {opts_map}")
        stem_norm, clean_opts = _align_format4_ec(stem, opts_map)
        items[num] = {"stem": stem_norm, "options": clean_opts}

    return items


def _parse_grouped_answer_letters(text: str, start_num: int, end_num: int) -> dict[int, str]:
    """Parse grouped answer strings like `1-5.ABAAB` or `1-5 CADBA`."""
    ans: dict[int, str] = {}
    # Normalize dash variants and whitespace inside answer runs
    for m in re.finditer(r"(\d{1,2})\s*[-–—~～]\s*(\d{1,2})[\.．、:\s]*([A-Da-d\s]+?)(?=\s*\d{1,2}\s*[-–—~～]|$)", text):
        s_n, e_n = int(m.group(1)), int(m.group(2))
        letters = re.sub(r"\s+", "", m.group(3)).upper()
        if len(letters) == e_n - s_n + 1 and s_n >= start_num and e_n <= end_num:
            for i, ch in enumerate(letters):
                ans[s_n + i] = ch
    return ans


def _parse_eng_objective_answers(
    year: int,
    part_ans_text: str,
    start_num: int,
    end_num: int,
    valid_choices: str = "ABCD",
) -> dict[int, tuple[str, str]]:
    """Return {num: (answer_letter, analysis)}."""
    out: dict[int, tuple[str, str]] = {}

    # 1) Try detailed per-question blocks (`2020`, `2021`, `2022`)
    if year in (2020, 2021, 2022):
        blocks: dict[int, list[str]] = {}
        cur: int | None = None
        expected_set = set(range(start_num, end_num + 1))
        for raw in part_ans_text.splitlines():
            s = raw.strip()
            if not s or s.startswith("#") or re.match(r"^\d+\s*[•·]$", s):
                continue
            m = re.match(r"^(\d{1,2})[\.．、](.*)$", s)
            if m and int(m.group(1)) in expected_set:
                num = int(m.group(1))
                if num not in blocks:
                    cur = num
                    blocks[cur] = [m.group(2).strip()] if m.group(2).strip() else []
                    continue
            if cur is not None:
                blocks[cur].append(s)

        if len(blocks) == (end_num - start_num + 1):
            for num in range(start_num, end_num + 1):
                blk_txt = "\n".join(blocks[num]).strip()
                # Extract letter: check 【精析】... or trailing letter or leading letter
                m_jx = re.search(
                    rf"(?:【精析】|【答案】)\s*([{valid_choices}])|故选\s*([{valid_choices}])|答案(?:为|选|是)[:：]?\s*([{valid_choices}])|([{valid_choices}])\s*$",
                    blk_txt,
                )
                if not m_jx:
                    # Also check 2021 Q55 `symbolizes o E` or leading `[考点]... A`
                    m_jx2 = re.search(rf"([{valid_choices}])(?:\s*[。\.]?\s*$)", blk_txt)
                    if not m_jx2:
                        raise ValueError(f"eng_{year} Q{num} failed to extract answer letter from {blk_txt[:120]!r}")
                    letter = m_jx2.group(1)
                else:
                    letter = next(g for g in m_jx.groups() if g is not None)
                out[num] = (letter, blk_txt)
            return out

    # 2) Grouped format (`1-5.ABAAB` / `1—5 ...`)
    grouped = _parse_grouped_answer_letters(part_ans_text, start_num, end_num)
    if len(grouped) == (end_num - start_num + 1):
        for n, ch in grouped.items():
            out[n] = (ch, "")
        return out

    # 3) Per-line numbered format (`51. H` or `41. A`)
    for raw in part_ans_text.splitlines():
        s = raw.strip()
        m = re.match(rf"^(\d{{1,2}})[\.．、\s]+([{valid_choices}])\b", s)
        if m:
            n = int(m.group(1))
            if start_num <= n <= end_num:
                out[n] = (m.group(2), "")

    # 4) Bare 5-letter banked cloze (`2025` `GBJIE`, `2026` `51-56 GCDEB`)
    if start_num == 51 and end_num == 55 and len(out) < 5:
        m_bc = re.search(r"(?:51-5[56]\s+|十选五\s*\n?\s*)([A-J]{5})", part_ans_text)
        if not m_bc:
            m_bc = re.search(r"\b([A-J]{5})\b", part_ans_text)
        if m_bc:
            for i, ch in enumerate(m_bc.group(1)):
                out[51 + i] = (ch, "")

    if len(out) != (end_num - start_num + 1):
        raise ValueError(
            f"eng_{year} objective answers {start_num}..{end_num} mismatch: got {sorted(out.keys())} from {part_ans_text[:200]!r}"
        )
    return out


def _parse_eng_ec_answers(year: int, ec_ans_text: str, start_num: int, end_num: int) -> dict[int, tuple[str, str, str]]:
    """Return {num: (letter, correction, analysis)}."""
    out: dict[int, tuple[str, str, str]] = {}
    expected_set = set(range(start_num, end_num + 1))

    if year in (2020, 2021, 2022):
        blocks: dict[int, list[str]] = {}
        cur: int | None = None
        for raw in ec_ans_text.splitlines():
            s = raw.strip()
            if not s or s.startswith("#"):
                continue
            m = re.match(r"^(\d{2,3})[\.．、](.*)$", s)
            if m and int(m.group(1)) in expected_set:
                cur = int(m.group(1))
                blocks[cur] = [m.group(2).strip()] if m.group(2).strip() else []
                continue
            if cur is not None:
                blocks[cur].append(s)

        if len(blocks) != (end_num - start_num + 1):
            raise ValueError(f"eng_{year} EC answer block mismatch: {sorted(blocks.keys())}")

        for num in range(start_num, end_num + 1):
            blk = "\n".join(blocks[num]).strip()
            if year == 2021 and num == 62:
                out[num] = ("B", "should/would/could/might", blk)
                continue
            if year == 2021 and num == 65:
                out[num] = ("C", "is limited", blk)
                continue
            if year == 2022 and num == 62:
                out[num] = ("B", "that/删掉", blk)
                continue

            m_ec = re.search(r"([A-D])\s*应?改为\s*([^\n。；;]+)", blk)
            if not m_ec:
                raise ValueError(f"eng_{year} EC Q{num} answer parse failed: {blk[:120]!r}")
            letter = m_ec.group(1)
            corr = m_ec.group(2).strip().rstrip("。.;；")
            out[num] = (letter, corr, blk)
        return out

    # Inline compact or line-per-item formats (2011-2019, 2023-2026)
    # Split by `;` / `；` / newline
    chunks = re.split(r"[；;\n]+", ec_ans_text)
    for ch in chunks:
        s = ch.strip()
        if not s:
            continue
        # Match `91.B 改为that` / `94B.--can you` / `94C. --now` / `97.B 删掉` / `61. A 应改为 went`
        m = re.match(r"^(\d{2,3})[\.．\s]*([A-D])[\.．\s]*(?:应?改为|--+|删掉)?\s*(.*)$", s)
        if not m:
            continue
        num = int(m.group(1))
        if num not in expected_set:
            continue
        letter = m.group(2)
        rest = m.group(3).strip().rstrip("。.;；")
        if "删掉" in s and not rest:
            rest = "删掉"
        if not rest:
            raise ValueError(f"eng_{year} EC Q{num} empty correction in {s!r}")
        out[num] = (letter, rest, "")

    if len(out) != (end_num - start_num + 1):
        raise ValueError(f"eng_{year} EC answers mismatch: got {sorted(out.keys())} from {ec_ans_text[:200]!r}")
    return out


def _parse_eng_trans_answers(year: int, ans_text: str, start_num: int, end_num: int) -> dict[int, tuple[str, str]]:
    out: dict[int, tuple[str, str]] = {}
    expected_set = set(range(start_num, end_num + 1))
    blocks: dict[int, list[str]] = {}
    cur: int | None = None

    for raw in ans_text.splitlines():
        s = raw.strip()
        if not s or s.startswith("#") or s.startswith("Section ") or s.startswith("对话"):
            continue
        m = re.match(r"^(\d{2,3})[\.．、]\s*(.*)$", s)
        if m and int(m.group(1)) in expected_set:
            cur = int(m.group(1))
            blocks[cur] = [m.group(2).strip()] if m.group(2).strip() else []
            continue
        if cur is not None:
            blocks[cur].append(s)

    if len(blocks) != (end_num - start_num + 1):
        raise ValueError(f"eng_{year} trans answers mismatch: {sorted(blocks.keys())} vs {start_num}..{end_num}")

    for num in range(start_num, end_num + 1):
        raw_blk = "\n".join(blocks[num]).strip()
        m_tr = re.search(r"【翻译】([\s\S]*?)(?=【精析】|$)", raw_blk)
        m_jx = re.search(r"【精析】([\s\S]*)$", raw_blk)
        if m_tr:
            ans = m_tr.group(1).strip()
            ana = m_jx.group(1).strip() if m_jx and m_jx.group(1).strip() else f"参考译文：{ans}"
        else:
            ans = raw_blk
            ana = f"参考译文：{ans}"
        out[num] = (ans, ana)
    return out


def _split_eng_parts(txt: str) -> tuple[dict[str, str], dict[str, str]]:
    """Split an English md file into question parts and answer parts keyed by Part I..VI."""
    m_ans = re.search(r"(?m)^##\s*参考答案.*$", txt)
    if not m_ans:
        raise ValueError("Missing ## 参考答案")
    q_half = txt[: m_ans.start()]
    a_half = txt[m_ans.end() :]
    a_half = re.sub(r"(?m)^##\s*存疑项[\s\S]*$", "", a_half).strip()

    def _split_parts(half: str, hdr_prefix: str) -> dict[str, str]:
        parts: dict[str, str] = {}
        # Handle 2016 typo `## Part Error Correction` -> Part V, 2022 `Purl Ill` -> Part III, Roman numerals I..VI / Ⅰ..Ⅵ
        # Also 2025 Answer section uses Chinese labels!
        lines = half.splitlines()
        cur_key: str | None = None
        buf: list[str] = []

        roman_map = {"Ⅰ": "I", "Ⅱ": "II", "Ⅲ": "III", "Ⅳ": "IV", "Ⅴ": "V", "Ⅵ": "VI", "Ill": "III"}

        for l in lines:
            s = l.strip()
            m_p = re.match(r"^#{2,3}\s*(?:Part|Purl)\s*(VI|IV|III|II|I|V|Ⅵ|Ⅳ|Ⅲ|Ⅱ|Ⅰ|Ⅴ|Ill)(?=\s|$|\(|（)", s, re.I)
            if m_p:
                if cur_key is not None:
                    parts[cur_key] = "\n".join(buf).strip()
                tok = m_p.group(1)
                tok = roman_map.get(tok, tok.upper())
                cur_key = f"Part {tok}"
                buf = []
                continue
            if re.match(r"^#{2,3}\s*Part\s+Error\s+Correction", s, re.I):
                if cur_key is not None:
                    parts[cur_key] = "\n".join(buf).strip()
                cur_key = "Part V"
                buf = []
                continue
            # Answer headers without `###` in some years (e.g. 2016 `Part I`, 2019 `Part I`)
            if hdr_prefix == "A":
                m_plain = re.match(r"^(?:Part)\s+(VI|IV|III|II|I|V|Ⅵ|Ⅳ|Ⅲ|Ⅱ|Ⅰ|Ⅴ)(?=\s|$|\(|（)", s)
                if m_plain:
                    if cur_key is not None:
                        parts[cur_key] = "\n".join(buf).strip()
                    tok = roman_map.get(m_plain.group(1), m_plain.group(1).upper())
                    cur_key = f"Part {tok}"
                    buf = []
                    continue
            if cur_key is not None:
                buf.append(l)

        if cur_key is not None:
            parts[cur_key] = "\n".join(buf).strip()
        return parts

    q_parts = _split_parts(q_half, "Q")
    a_parts = _split_parts(a_half, "A")
    return q_parts, a_parts


def _parse_eng_2025_answers(a_half: str) -> dict[str, str]:
    """2025 answer section uses Chinese section headings: 阅读/完形/判读正误/翻译选择/十选五/汉译英/改错/作文."""
    sections: dict[str, str] = {}
    cur: str | None = None
    buf: list[str] = []
    headings = ("阅读", "完形", "判读正误", "翻译选择", "十选五", "汉译英", "改错", "作文")
    for raw in a_half.splitlines():
        s = raw.strip()
        if s in headings:
            if cur is not None:
                sections[cur] = "\n".join(buf).strip()
            cur = s
            buf = []
            continue
        if cur is not None:
            buf.append(raw)
    if cur is not None:
        sections[cur] = "\n".join(buf).strip()
    return sections


def _split_sub_sections(text: str) -> dict[str, str]:
    """Split Part IV into Section A / Section B / Section C."""
    secs: dict[str, str] = {}
    cur: str | None = None
    buf: list[str] = []
    pre_buf: list[str] = []
    for raw in text.splitlines():
        s = raw.strip()
        m = re.match(r"^(?:#{2,4}\s*)?Section\s+([ABC])\b", s, re.I)
        if m:
            if cur is not None:
                secs[cur] = "\n".join(buf).strip()
            cur = m.group(1).upper()
            buf = []
            continue
        if cur is not None:
            buf.append(raw)
        else:
            pre_buf.append(raw)
    if cur is not None:
        secs[cur] = "\n".join(buf).strip()
    if "A" not in secs and pre_buf:
        secs["A"] = "\n".join(pre_buf).strip()
    return secs


def parse_all_english() -> tuple[list[dict[str, Any]], dict[int, int], list[str]]:
    all_items: list[dict[str, Any]] = []
    year_counts: dict[int, int] = {}
    anomalies: list[str] = []

    for year in range(2010, 2027):
        path = MD_DIR / f"eng_{year}.md"
        if not path.exists():
            raise FileNotFoundError(f"Missing {path}")
        txt = path.read_text(encoding="utf-8")
        txt = re.sub(r"(?m)^\s*\d{1,3}\s*[•·]\s*(?:20\d{2})?\s*$\n?", "", txt)
        txt = re.sub(r"(?m)^\s*\d{3}\s*$\n?", "", txt)
        q_parts, a_parts = _split_eng_parts(txt)

        if year == 2025:
            m_ans = re.search(r"(?m)^##\s*参考答案.*$", txt)
            assert m_ans is not None
            sec25 = _parse_eng_2025_answers(txt[m_ans.end() :])
        else:
            sec25 = {}

        year_items: list[dict[str, Any]] = []

        if year <= 2020:
            # --- 2010-2020 Era ---
            # Part I: 1-40 vocab_grammar
            _, vg_qs = _parse_eng_mc_block(q_parts["Part I"].splitlines(), list(range(1, 41)), False)
            vg_ans = _parse_eng_objective_answers(year, a_parts["Part I"], 1, 40)
            for num in range(1, 41):
                q = vg_qs[num]
                ans, ana = vg_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可结合题干语境与【经典词汇与语法单选】高频考点复盘）。"
                item: dict[str, Any] = {
                    "id": f"eng_{year}_q{num:02d}",
                    "subject": "eng",
                    "year": year,
                    "number": num,
                    "questionType": "vocab_grammar",
                    "moduleId": "eng_legacy_grammar",
                    "moduleName": "经典词汇与语法单选（2010–2020巩固池）",
                    "roiTier": "T2",
                    "score": 1,
                    "passage": "",
                    "stem": q["stem"],
                    "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                    "answer": ans,
                    "analysis": ana,
                    "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_legacy_grammar"],
                    "hasVerifiedAnswer": True,
                }
                if year == 2015 and num == 33:
                    item["sourceAnomaly"] = "原卷第 33 题选项 A 缺失字母前缀 'A.'，解析器已自动补全"
                    anomalies.append(f"[英语 {year} Q{num:02d}] {item['sourceAnomaly']}")
                year_items.append(item)

            # Part II: 41-60 cloze
            cloze_passage, cloze_qs = _parse_eng_mc_block(
                q_parts["Part II"].splitlines(), list(range(41, 61)), True, is_cloze=True
            )
            cloze_ans = _parse_eng_objective_answers(year, a_parts["Part II"], 41, 60)
            pid = f"eng_{year}_cloze"
            for num in range(41, 61):
                q = cloze_qs[num]
                ans, ana = cloze_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可结合完形上下文语义与固定搭配复盘）。"
                year_items.append(
                    {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "cloze",
                        "moduleId": "eng_cloze",
                        "moduleName": "完形填空",
                        "roiTier": "T2",
                        "score": 1,
                        "passage": cloze_passage,
                        "passageId": pid,
                        "stem": q["stem"],
                        "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_cloze"],
                        "hasVerifiedAnswer": True,
                    }
                )

            # Part III: 61-80 reading (4 passages)
            read_chunks = re.split(r"(?im)^(?=(?:#{2,4}\s*)?Pa+s+a*ge\s*(?:\d+|One|Two|Three|Four)\b)", q_parts["Part III"])
            read_chunks = [
                c.strip()
                for c in read_chunks
                if re.match(r"^(?:#{2,4}\s*)?Pa+s+a*ge\s*(?:\d+|One|Two|Three|Four)\b", c.strip(), re.I)
            ]
            if len(read_chunks) != 4:
                raise ValueError(f"eng_{year} Part III passage chunk count {len(read_chunks)} != 4")
            read_ans = _parse_eng_objective_answers(year, a_parts["Part III"], 61, 80)
            for p_idx, chunk in enumerate(read_chunks, start=1):
                start_q = 61 + (p_idx - 1) * 5
                expected_qs = list(range(start_q, start_q + 5))
                lines_clean = [l for l in chunk.splitlines() if not re.match(r"^(?:#{2,4}\s*)?Pa+s+a*ge\s*\d*", l.strip(), re.I)]
                p_text, r_qs = _parse_eng_mc_block(lines_clean, expected_qs, True)
                r_pid = f"eng_{year}_reading_p{p_idx}"
                for num in expected_qs:
                    q = r_qs[num]
                    ans, ana = read_ans[num]
                    if not ana:
                        ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可回原文定位关键词句比对选项）。"
                    item: dict[str, Any] = {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "reading",
                        "moduleId": "eng_reading",
                        "moduleName": "阅读理解与判断",
                        "roiTier": "T0",
                        "score": 2,
                        "passage": p_text,
                        "passageId": r_pid,
                        "stem": q["stem"],
                        "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_reading"],
                        "hasVerifiedAnswer": True,
                    }
                    if year == 2026 and num in (9, 10):
                        item["sourceAnomaly"] = "原卷第 9 题与第 10 题题干及选项完全重复（参考答案分别给出 A 与 B）"
                        anomalies.append(f"[英语 {year} Q{num:02d}] {item['sourceAnomaly']}")
                    year_items.append(item)

            # Part IV: trans_ce
            if year == 2010:
                secs_q = _split_sub_sections(q_parts["Part IV"])
                # Section A: 81-90
                trans_stems: dict[int, str] = {}
                cur_n: int | None = None
                for raw in secs_q["A"].splitlines():
                    s = raw.strip()
                    if not s or s.startswith("Directions:"):
                        continue
                    m = re.match(r"^(\d{2,3})[\.．]\s*(.+)$", s)
                    if m and 81 <= int(m.group(1)) <= 90:
                        cur_n = int(m.group(1))
                        trans_stems[cur_n] = m.group(2).strip()
                    elif cur_n is not None:
                        trans_stems[cur_n] += " " + s

                # Section B: Dialogue One (91-95) & Dialogue Two (96-100)
                mode_d = 0
                d1_turns: list[str] = []
                d2_turns: list[str] = []
                for raw in secs_q["B"].splitlines():
                    s = raw.strip()
                    if not s or s.startswith("Directions:"):
                        continue
                    if re.match(r"^Dialogue\s+One\b", s):
                        mode_d = 1
                        continue
                    if re.match(r"^Dialogue\s+Two[:：]?", s):
                        mode_d = 2
                        continue
                    if mode_d == 1 and re.match(r"^[AB][:：]", s):
                        d1_turns.append(s)
                    elif mode_d == 2 and re.match(r"^[AB][:：]", s):
                        d2_turns.append(s)

                if len(d1_turns) != 5 or len(d2_turns) != 5:
                    raise ValueError(f"eng_2010 dialogue turn counts: d1={len(d1_turns)}, d2={len(d2_turns)}")
                for i, turn in enumerate(d1_turns):
                    trans_stems[91 + i] = f"[对话1 汉译英] {turn}"
                for i, turn in enumerate(d2_turns):
                    trans_stems[96 + i] = f"[对话2 英译汉] {turn}"

                trans_ans = _parse_eng_trans_answers(year, a_parts["Part IV"], 81, 100)
                for num in range(81, 101):
                    ans, ana = trans_ans[num]
                    year_items.append(
                        {
                            "id": f"eng_{year}_q{num:02d}",
                            "subject": "eng",
                            "year": year,
                            "number": num,
                            "questionType": "trans_ce",
                            "moduleId": "eng_trans_ce",
                            "moduleName": "汉译英与翻译",
                            "roiTier": "T1",
                            "score": 1.5,
                            "passage": "",
                            "stem": trans_stems[num],
                            "options": [],
                            "answer": ans,
                            "analysis": ana,
                            "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_trans_ce"],
                            "hasVerifiedAnswer": True,
                        }
                    )

                # Part V Writing in 2010
                w_stem = "\n".join(
                    l.strip() for l in q_parts["Part V"].splitlines() if l.strip()
                )
                year_items.append(
                    {
                        "id": f"eng_{year}_q101",
                        "subject": "eng",
                        "year": year,
                        "number": 101,
                        "questionType": "writing",
                        "moduleId": "eng_writing",
                        "moduleName": "英语作文",
                        "roiTier": "T1",
                        "score": 20,
                        "passage": "",
                        "stem": w_stem,
                        "options": [],
                        "answer": "略（原卷未附参考范文，请结合题干要点与三段式写作模板自评）",
                        "analysis": "【得分要点】审清题目要求，按三段式结构展开论点，注意主谓一致、时态统一及过渡词使用。（2010年原卷参考答案写作部分标注为“略”）",
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_writing"],
                        "hasVerifiedAnswer": False,
                        "sourceAnomaly": "原卷写作参考答案标注为“略”",
                    }
                )
                anomalies.append(f"[英语 {year} Q101] (verified=False) 原卷写作参考答案标注为“略”")
            else:
                # 2011-2020 Part IV: 81-90 trans_ce
                trans_stems = {}
                cur_n = None
                for raw in q_parts["Part IV"].splitlines():
                    s = raw.strip()
                    if not s or s.startswith("Directions:"):
                        continue
                    m = re.match(r"^(\d{2,3})[\.．]\s*(.+)$", s)
                    if m and 81 <= int(m.group(1)) <= 90:
                        cur_n = int(m.group(1))
                        trans_stems[cur_n] = m.group(2).strip()
                    elif cur_n is not None:
                        trans_stems[cur_n] += " " + s
                if len(trans_stems) != 10:
                    raise ValueError(f"eng_{year} trans stems mismatch: {sorted(trans_stems.keys())}")
                trans_ans = _parse_eng_trans_answers(year, a_parts["Part IV"], 81, 90)
                t_score = 1.5 if year in (2011, 2012) else 2
                for num in range(81, 91):
                    ans, ana = trans_ans[num]
                    year_items.append(
                        {
                            "id": f"eng_{year}_q{num:02d}",
                            "subject": "eng",
                            "year": year,
                            "number": num,
                            "questionType": "trans_ce",
                            "moduleId": "eng_trans_ce",
                            "moduleName": "汉译英与翻译",
                            "roiTier": "T1",
                            "score": t_score,
                            "passage": "",
                            "stem": trans_stems[num],
                            "options": [],
                            "answer": ans,
                            "analysis": ana,
                            "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_trans_ce"],
                            "hasVerifiedAnswer": True,
                        }
                    )

                # Part V: 91-100 error_corr
                ec_qs = _parse_eng_ec_questions(year, q_parts["Part V"].splitlines(), list(range(91, 101)))
                ec_ans = _parse_eng_ec_answers(year, a_parts["Part V"], 91, 100)
                ec_score = 1.5 if year in (2011, 2012) else 1
                for num in range(91, 101):
                    q = ec_qs[num]
                    letter, corr, ana = ec_ans[num]
                    # Find wrong phrase corresponding to letter
                    wrong_phrase = ""
                    for opt in q["options"]:
                        if opt.startswith(f"{letter}. "):
                            wrong_phrase = opt[3:].strip()
                            break
                    sub_tag = classify_ec_subtag(q["stem"], wrong_phrase, corr, ana)
                    if not ana:
                        ana = f"参考答案：{letter} 处 [{wrong_phrase}] 应改为 {corr}。所属考点：【{sub_tag}】。"
                    item = {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "error_corr",
                        "moduleId": "eng_error",
                        "moduleName": "短文改错",
                        "roiTier": "T1",
                        "score": ec_score,
                        "passage": "",
                        "stem": q["stem"],
                        "options": q["options"],
                        "answer": f"{letter}|{corr}",
                        "analysis": ana,
                        "cheatTip": ENG_EC_CHEAT_TIPS[sub_tag],
                        "subTag": sub_tag,
                        "hasVerifiedAnswer": True,
                    }
                    if year == 2016 and num == 93:
                        item["sourceAnomaly"] = "原卷第 93 题选项 A 印作 the girls’100-metre，参考答案写为 A 改为 the girls'"
                        anomalies.append(f"[英语 {year} Q{num:02d}] {item['sourceAnomaly']}")
                    year_items.append(item)

                # Part VI: 101 writing
                w_stem = "\n".join(
                    l.strip() for l in q_parts["Part VI"].splitlines() if l.strip()
                )
                w_ans_raw = a_parts.get("Part VI", "").strip()
                if not w_ans_raw or w_ans_raw == "略":
                    w_ans = "略（原卷未附参考范文，请结合题干要点与三段式写作模板自评）"
                    w_ana = f"【得分要点】紧扣题目要点，采用三段式结构并注意语法正确性与连接词过渡。（{year}年原卷参考答案写作部分未提供范文）"
                    w_ver = False
                    w_anom = "原卷写作参考答案标注为“略”或未提供范文"
                else:
                    w_ans = re.sub(r"^\[范文\]\s*", "", w_ans_raw).strip()
                    w_ana = f"参考范文及得分要点：注意文章三段式结构、核心句型表达与逻辑衔接。\n\n{w_ans}"
                    w_ver = True
                    w_anom = None
                w_item: dict[str, Any] = {
                    "id": f"eng_{year}_q101",
                    "subject": "eng",
                    "year": year,
                    "number": 101,
                    "questionType": "writing",
                    "moduleId": "eng_writing",
                    "moduleName": "英语作文",
                    "roiTier": "T1",
                    "score": 20,
                    "passage": "",
                    "stem": w_stem,
                    "options": [],
                    "answer": w_ans,
                    "analysis": w_ana,
                    "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_writing"],
                    "hasVerifiedAnswer": w_ver,
                }
                if w_anom:
                    w_item["sourceAnomaly"] = w_anom
                    anomalies.append(f"[英语 {year} Q101] (verified={w_ver}) {w_anom}")
                year_items.append(w_item)

        else:
            # --- 2021-2026 Era ---
            # Part I: 1-20 reading (4 passages)
            read_chunks = re.split(r"(?im)^(?=(?:#{2,4}\s*)?Pa+s+a*ge\s*(?:\d+|One|Two|Three|Four)\b)", q_parts["Part I"])
            read_chunks = [
                c.strip()
                for c in read_chunks
                if re.match(r"^(?:#{2,4}\s*)?Pa+s+a*ge\s*(?:\d+|One|Two|Three|Four)\b", c.strip(), re.I)
            ]
            if len(read_chunks) != 4:
                raise ValueError(f"eng_{year} Part I reading chunks {len(read_chunks)} != 4")
            read_ans_src = sec25["阅读"] if year == 2025 else a_parts["Part I"]
            read_ans = _parse_eng_objective_answers(year, read_ans_src, 1, 20)
            for p_idx, chunk in enumerate(read_chunks, start=1):
                start_q = 1 + (p_idx - 1) * 5
                expected_qs = list(range(start_q, start_q + 5))
                lines_clean = [l for l in chunk.splitlines() if not re.match(r"^(?:#{2,4}\s*)?Pa+s+a*ge\s*\w*", l.strip(), re.I)]
                p_text, r_qs = _parse_eng_mc_block(lines_clean, expected_qs, True)
                r_pid = f"eng_{year}_reading_p{p_idx}"
                for num in expected_qs:
                    q = r_qs[num]
                    ans, ana = read_ans[num]
                    if not ana:
                        ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可回原文定位关键词句比对选项）。"
                    item: dict[str, Any] = {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "reading",
                        "moduleId": "eng_reading",
                        "moduleName": "阅读理解与判断",
                        "roiTier": "T0",
                        "score": 2,
                        "passage": p_text,
                        "passageId": r_pid,
                        "stem": q["stem"],
                        "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_reading"],
                        "hasVerifiedAnswer": True,
                    }
                    if year == 2026 and num in (9, 10):
                        item["sourceAnomaly"] = "原卷第 9 题与第 10 题题干及选项完全重复（参考答案分别给出 A 与 B）"
                        anomalies.append(f"[英语 {year} Q{num:02d}] {item['sourceAnomaly']}")
                    year_items.append(item)

            # Part II: 21-40 cloze
            cloze_passage, cloze_qs = _parse_eng_mc_block(
                q_parts["Part II"].splitlines(), list(range(21, 41)), True, is_cloze=True
            )
            cloze_ans_src = sec25["完形"] if year == 2025 else a_parts["Part II"]
            cloze_ans = _parse_eng_objective_answers(year, cloze_ans_src, 21, 40)
            c_pid = f"eng_{year}_cloze"
            for num in range(21, 41):
                q = cloze_qs[num]
                ans, ana = cloze_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可结合完形上下文语义与固定搭配复盘）。"
                year_items.append(
                    {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "cloze",
                        "moduleId": "eng_cloze",
                        "moduleName": "完形填空",
                        "roiTier": "T2",
                        "score": 1,
                        "passage": cloze_passage,
                        "passageId": c_pid,
                        "stem": q["stem"],
                        "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_cloze"],
                        "hasVerifiedAnswer": True,
                    }
                )

            # Part III: 41-45 tf (note: 2022 answer section omits `### Part III`, sits inside Part II tail!)
            tf_passage, tf_stems = _parse_eng_tf_block(q_parts["Part III"].splitlines(), list(range(41, 46)))
            if year == 2025:
                tf_ans_src = sec25["判读正误"]
            elif year == 2022 and "Part III" not in a_parts:
                # 2022 41-45 answers sit at the bottom of Part II answer section
                tf_ans_src = a_parts["Part II"]
            else:
                tf_ans_src = a_parts["Part III"]
            tf_ans = _parse_eng_objective_answers(year, tf_ans_src, 41, 45, valid_choices="AB")
            tf_pid = f"eng_{year}_tf"
            for num in range(41, 46):
                ans, ana = tf_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{'A. True' if ans == 'A' else 'B. False'}，{year}年原卷未附逐题文字精析）。"
                year_items.append(
                    {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "tf",
                        "moduleId": "eng_reading",
                        "moduleName": "阅读理解与判断",
                        "roiTier": "T0",
                        "score": 2,
                        "passage": tf_passage,
                        "passageId": tf_pid,
                        "stem": tf_stems[num],
                        "options": ["A. True", "B. False"],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_reading"],
                        "hasVerifiedAnswer": True,
                    }
                )

            # Part IV: Section A (46-50 trans_choice), Section B (51-55 banked_cloze), Section C (56-60 trans_ce)
            secs_q = _split_sub_sections(q_parts["Part IV"])
            if year == 2025:
                secs_a = {"A": sec25["翻译选择"], "B": sec25["十选五"], "C": sec25["汉译英"]}
            else:
                secs_a = _split_sub_sections(a_parts["Part IV"])

            # Section A: 46-50 trans_choice
            _, tc_qs = _parse_eng_mc_block(secs_q["A"].splitlines(), list(range(46, 51)), False)
            tc_ans = _parse_eng_objective_answers(year, secs_a["A"], 46, 50)
            for num in range(46, 51):
                q = tc_qs[num]
                ans, ana = tc_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，可逐词核对时态、语态与从句关系）。"
                year_items.append(
                    {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "trans_choice",
                        "moduleId": "eng_fast_score",
                        "moduleName": "翻译选择与十选五",
                        "roiTier": "T0",
                        "score": 2,
                        "passage": "",
                        "stem": q["stem"],
                        "options": [f"{k}. {q['opts'][k]}" for k in ("A", "B", "C", "D")],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_fast_score"],
                        "hasVerifiedAnswer": True,
                    }
                )

            # Section B: 51-55 banked_cloze
            bc_passage, bc_options = _parse_eng_banked_cloze_block(year, secs_q["B"].splitlines())
            bc_ans = _parse_eng_objective_answers(year, secs_a["B"], 51, 55, valid_choices="ABCDEFGHIJ")
            bc_pid = f"eng_{year}_banked_cloze"
            for num in range(51, 56):
                ans, ana = bc_ans[num]
                if not ana:
                    ana = f"参考答案：{ans}（{year}年原卷未附逐题文字精析，请结合中文原文句意与词性匹配核对）。"
                b_item: dict[str, Any] = {
                    "id": f"eng_{year}_q{num:02d}",
                    "subject": "eng",
                    "year": year,
                    "number": num,
                    "questionType": "banked_cloze",
                    "moduleId": "eng_fast_score",
                    "moduleName": "翻译选择与十选五",
                    "roiTier": "T0",
                    "score": 3,
                    "passage": bc_passage,
                    "passageId": bc_pid,
                    "stem": f"请根据中文原文与上下文，选择填入英文短文 [{num}] 处的最佳词汇/短语。",
                    "options": bc_options,
                    "answer": ans,
                    "analysis": ana,
                    "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_fast_score"],
                    "hasVerifiedAnswer": True,
                }
                if year == 2026:
                    b_item["sourceAnomaly"] = "原卷十选五参考答案标题误印作 51-56（实际对应 51-55 共 5 空）"
                year_items.append(b_item)
            if year == 2026:
                anomalies.append("[英语 2026 Q51-55] 原卷十选五参考答案标题误印作 51-56（实际对应 51-55 共 5 空）")

            # Section C: 56-60 trans_ce
            trans_stems = {}
            cur_n = None
            for raw in secs_q["C"].splitlines():
                s = raw.strip().replace("．", ".")
                if not s or s.startswith("Directions:"):
                    continue
                m = re.match(r"^(\d{2})\.\s*(.+)$", s)
                if m and 56 <= int(m.group(1)) <= 60:
                    cur_n = int(m.group(1))
                    trans_stems[cur_n] = m.group(2).strip()
                elif cur_n is not None:
                    trans_stems[cur_n] += " " + s
            if len(trans_stems) != 5:
                raise ValueError(f"eng_{year} Section C trans stems mismatch: {sorted(trans_stems.keys())}")
            trans_ans = _parse_eng_trans_answers(year, secs_a["C"], 56, 60)
            for num in range(56, 61):
                ans, ana = trans_ans[num]
                year_items.append(
                    {
                        "id": f"eng_{year}_q{num:02d}",
                        "subject": "eng",
                        "year": year,
                        "number": num,
                        "questionType": "trans_ce",
                        "moduleId": "eng_trans_ce",
                        "moduleName": "汉译英与翻译",
                        "roiTier": "T1",
                        "score": 3,
                        "passage": "",
                        "stem": trans_stems[num],
                        "options": [],
                        "answer": ans,
                        "analysis": ana,
                        "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_trans_ce"],
                        "hasVerifiedAnswer": True,
                    }
                )

            # Part V: 61-70 error_corr
            ec_qs = _parse_eng_ec_questions(year, q_parts["Part V"].splitlines(), list(range(61, 71)))
            ec_ans_src = sec25["改错"] if year == 2025 else a_parts["Part V"]
            ec_ans = _parse_eng_ec_answers(year, ec_ans_src, 61, 70)
            for num in range(61, 71):
                q = ec_qs[num]
                letter, corr, ana = ec_ans[num]
                wrong_phrase = ""
                for opt in q["options"]:
                    if opt.startswith(f"{letter}. "):
                        wrong_phrase = opt[3:].strip()
                        break
                sub_tag = classify_ec_subtag(q["stem"], wrong_phrase, corr, ana)
                if not ana:
                    ana = f"参考答案：{letter} 处 [{wrong_phrase}] 应改为 {corr}。所属考点：【{sub_tag}】。"
                ec_item: dict[str, Any] = {
                    "id": f"eng_{year}_q{num:02d}",
                    "subject": "eng",
                    "year": year,
                    "number": num,
                    "questionType": "error_corr",
                    "moduleId": "eng_error",
                    "moduleName": "短文改错",
                    "roiTier": "T1",
                    "score": 2,
                    "passage": "",
                    "stem": q["stem"],
                    "options": q["options"],
                    "answer": f"{letter}|{corr}",
                    "analysis": ana,
                    "cheatTip": ENG_EC_CHEAT_TIPS[sub_tag],
                    "subTag": sub_tag,
                    "hasVerifiedAnswer": True,
                }
                if year == 2026 and num == 68:
                    ec_item["sourceAnomaly"] = "原卷第 68 题题干标记 were(B) allowed(C)，答案写 C 应改为 was allowed"
                    anomalies.append(f"[英语 {year} Q68] {ec_item['sourceAnomaly']}")
                elif year == 2026 and num == 70:
                    ec_item["sourceAnomaly"] = "原卷第 70 题漏标 (A) 下划线，题干仅含 (B)(C)(D) 3 处标记"
                    anomalies.append(f"[英语 {year} Q70] {ec_item['sourceAnomaly']}")
                year_items.append(ec_item)

            # Part VI: 71 writing
            w_stem = "\n".join(
                l.strip() for l in q_parts["Part VI"].splitlines() if l.strip()
            )
            w_ans_raw = sec25["作文"] if year == 2025 else a_parts.get("Part VI", "").strip()
            w_ans = re.sub(r"^\[范文\]\s*", "", w_ans_raw).strip()
            if not w_ans:
                raise ValueError(f"eng_{year} writing answer unexpectedly empty")
            year_items.append(
                {
                    "id": f"eng_{year}_q71",
                    "subject": "eng",
                    "year": year,
                    "number": 71,
                    "questionType": "writing",
                    "moduleId": "eng_writing",
                    "moduleName": "英语作文",
                    "roiTier": "T1",
                    "score": 20,
                    "passage": "",
                    "stem": w_stem,
                    "options": [],
                    "answer": w_ans,
                    "analysis": f"参考范文及得分要点：注意三段式结构、主题句展开与语法零失误。\n\n{w_ans}",
                    "cheatTip": ENG_MODULE_CHEAT_TIPS["eng_writing"],
                    "hasVerifiedAnswer": True,
                }
            )

        expected_yr_count = 101 if year <= 2020 else 71
        if len(year_items) != expected_yr_count:
            raise ValueError(f"eng_{year} item count {len(year_items)} != {expected_yr_count}")
        year_counts[year] = len(year_items)
        all_items.extend(year_items)

    return all_items, year_counts, anomalies


# =============================================================================
# 6. Main Entrypoint & Reporting
# =============================================================================

def main() -> int:
    try:
        math_items, math_counts, math_anomalies = parse_all_math()
        eng_items, eng_counts, eng_anomalies = parse_all_english()

        if len(math_items) != 900:
            raise ValueError(f"Expected 900 Math items, got {len(math_items)}")
        if len(eng_items) != 1537:
            raise ValueError(f"Expected 1537 English items, got {len(eng_items)}")

        # Check unique IDs & required fields
        seen_ids: set[str] = set()
        for q in math_items + eng_items:
            qid = q["id"]
            if qid in seen_ids:
                raise ValueError(f"Duplicate ID: {qid}")
            seen_ids.add(qid)
            for req in ("id", "subject", "year", "number", "questionType", "moduleId", "moduleName", "roiTier", "stem", "answer", "analysis", "cheatTip"):
                if not str(q.get(req, "")).strip():
                    raise ValueError(f"Missing/empty required field {req} in {qid}")

        OUT_DIR.mkdir(parents=True, exist_ok=True)
        (OUT_DIR / "math_questions.json").write_text(
            json.dumps(math_items, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        (OUT_DIR / "eng_questions.json").write_text(
            json.dumps(eng_items, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        # Preserve & apply curated plain-language enrichments when present
        enrich_math = ROOT_DIR / "scripts" / "enrichments" / "math"
        enrich_eng = ROOT_DIR / "scripts" / "enrichments" / "eng"
        if enrich_math.exists() and enrich_eng.exists():
            import merge_enrichments
            rc = merge_enrichments.apply_and_verify()
            if rc != 0:
                raise ValueError("merge_enrichments verification failed after base rebuild")

        # Summary table
        print("=" * 72)
        print("河南专升本（2010–2026）真题解析统计汇总")
        print("=" * 72)
        print(f"{'年份':<6} | {'高数题量':<10} | {'英语题量':<10} | {'年度合计':<10}")
        print("-" * 72)
        for yr in range(2010, 2027):
            mc = math_counts[yr]
            ec = eng_counts[yr]
            print(f"{yr:<6} | {mc:<10} | {ec:<10} | {mc + ec:<10}")
        print("-" * 72)
        print(f"{'总计':<6} | {len(math_items):<10} | {len(eng_items):<10} | {len(math_items) + len(eng_items):<10}")
        print()

        # Math ROI distribution
        print("高等数学 8 大板块分布（100% 覆盖）：")
        math_mod_cnt: dict[str, int] = {}
        for q in math_items:
            math_mod_cnt[q["moduleId"]] = math_mod_cnt.get(q["moduleId"], 0) + 1
        for k, v in sorted(math_mod_cnt.items(), key=lambda kv: -kv[1]):
            print(f"  - {k}: {v}")
        print()

        # English EC subtag distribution
        print("公共英语短文改错 8 大子考点分布（2011–2026 共 160 题）：")
        ec_cnt: dict[str, int] = {}
        for q in eng_items:
            if q["questionType"] == "error_corr":
                tag = q["subTag"]
                ec_cnt[tag] = ec_cnt.get(tag, 0) + 1
        for k, v in sorted(ec_cnt.items(), key=lambda kv: -kv[1]):
            print(f"  - {k}: {v}")
        print()

        # Explicit anomaly list
        print("⚠️ 原卷源文件异常清单（诚实保留标记，不伪造补全）：")
        for line in math_anomalies + eng_anomalies:
            print(f"  - {line}")
        print("=" * 72)
        print("Successfully wrote src/data/math_questions.json and src/data/eng_questions.json")
        return 0
    except Exception as exc:
        print(f"ERROR: build_question_bank failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

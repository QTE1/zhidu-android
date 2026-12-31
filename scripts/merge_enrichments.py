#!/usr/bin/env python3
"""
Merge validated Math (900) and English (1,537) enrichments into src/data/math_questions.json
and src/data/eng_questions.json, verifying 100% coverage, zero placeholders, and zero KaTeX errors.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "src" / "data"
ENRICH_DIR = ROOT / "scripts" / "enrichments"
KATEX_CHECK = ROOT / "scripts" / "check_katex.mjs"

MATH_ROUTINE_IDS = {
    "math_limit_domain",
    "math_limit_rational",
    "math_limit_equiv",
    "math_limit_one_inf",
    "math_limit_cont_disc",
    "math_limit_asymptote",
    "math_deriv_def",
    "math_deriv_composite",
    "math_deriv_tangent",
    "math_deriv_extrema",
    "math_deriv_lhopital",
    "math_int_subst",
    "math_int_parts_trig",
    "math_int_def_sym",
    "math_int_var_limit",
    "math_int_geom",
    "math_ode_first",
    "math_ode_second",
    "math_multi_partial",
    "math_multi_double",
    "math_vec_ops",
    "math_vec_geom",
    "math_series_conv",
    "math_series_power",
    "math_proof_mvt",
    "math_curve_green",
}

ENG_ROUTINE_IDS = {
    "eng_grammar_clause",
    "eng_grammar_nonfinite",
    "eng_grammar_tense_subj",
    "eng_grammar_inversion_emph",
    "eng_vocab_collocation",
    "eng_reading_detail",
    "eng_reading_infer_main",
    "eng_reading_attitude",
    "eng_cloze_context",
    "eng_cloze_collocation",
    "eng_banked_cloze",
    "eng_trans_choice",
    "eng_ec_collocation",
    "eng_ec_nonfinite",
    "eng_ec_pronoun_noun",
    "eng_ec_conj_parallel",
    "eng_ec_tense_voice",
    "eng_ec_clause_agree_subj",
    "eng_trans_ce_clause",
    "eng_trans_ce_pattern",
    "eng_writing_argument",
    "eng_writing_letter",
}


def load_enrichment_map(subject: str, allowed_routines: set[str]) -> tuple[dict[str, dict[str, Any]], list[str]]:
    sub_dir = ENRICH_DIR / subject
    merged: dict[str, dict[str, Any]] = {}
    issues: list[str] = []

    if not sub_dir.exists():
        return merged, [f"Missing directory {sub_dir}"]

    for err_file in sorted(sub_dir.glob("*.err.json")):
        issues.append(f"Batch error file present: {err_file.name}")

    for fp in sorted(sub_dir.glob("*.json")):
        if fp.name.endswith(".err.json"):
            continue
        rows = json.loads(fp.read_text(encoding="utf-8"))
        for row in rows:
            qid = row["id"]
            rid = row.get("routineId", "")
            if rid not in allowed_routines:
                issues.append(f"{qid} in {fp.name}: invalid routineId={rid!r}")
                continue
            merged[qid] = row

    return merged, issues


def apply_and_verify() -> int:
    math_qs = json.loads((DATA_DIR / "math_questions.json").read_text(encoding="utf-8"))
    eng_qs = json.loads((DATA_DIR / "eng_questions.json").read_text(encoding="utf-8"))

    math_map, math_issues = load_enrichment_map("math", MATH_ROUTINE_IDS)
    eng_map, eng_issues = load_enrichment_map("eng", ENG_ROUTINE_IDS)

    missing_math = [q["id"] for q in math_qs if q["id"] not in math_map]
    missing_eng = [q["id"] for q in eng_qs if q["id"] not in eng_map]

    if math_issues or eng_issues or missing_math or missing_eng:
        print(f"Math issues ({len(math_issues)}):", math_issues[:10])
        print(f"Missing math IDs ({len(missing_math)}):", missing_math[:20])
        print(f"Eng issues ({len(eng_issues)}):", eng_issues[:10])
        print(f"Missing eng IDs ({len(missing_eng)}):", missing_eng[:20])
        return 1

    # Merge Math
    for q in math_qs:
        e = math_map[q["id"]]
        q["routineId"] = e["routineId"]
        q["analysis"] = e["analysis"]
        q["cheatTip"] = e["cheatTip"]

    # Validate KaTeX across all 900 Math items
    proc = subprocess.run(
        ["node", str(KATEX_CHECK)],
        input=json.dumps(
            [{"id": q["id"], "analysis": q["analysis"], "cheatTip": q["cheatTip"]} for q in math_qs],
            ensure_ascii=False,
        ),
        text=True,
        encoding="utf-8",
        capture_output=True,
        cwd=str(ROOT),
        check=True,
    )
    katex_errs = json.loads(proc.stdout or "[]")
    if katex_errs:
        print(f"KaTeX errors ({len(katex_errs)}):", katex_errs[:10])
        return 1

    # Merge English
    for q in eng_qs:
        e = eng_map[q["id"]]
        q["routineId"] = e["routineId"]
        q["analysis"] = e["analysis"]
        q["cheatTip"] = e["cheatTip"]
        if q["id"] == "eng_2018_q101":
            q["stem"] = q["stem"].replace("supposed 10 write", "supposed to write")

    # Sanity check placeholders across both
    forbidden = ("暂未附", "未附逐题", "IEt4LsJjiJfJ", "标注为“略”")
    bad_hits = []
    for q in math_qs + eng_qs:
        for pat in forbidden:
            if pat in q["analysis"] or pat in q["cheatTip"]:
                bad_hits.append((q["id"], pat))
    if bad_hits:
        print("Placeholder remnants found:", bad_hits[:10])
        return 1

    (DATA_DIR / "math_questions.json").write_text(
        json.dumps(math_qs, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (DATA_DIR / "eng_questions.json").write_text(
        json.dumps(eng_qs, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(
        f"Merged 900 Math ({len({q['routineId'] for q in math_qs})} unique routines) "
        f"and 1,537 English ({len({q['routineId'] for q in eng_qs})} unique routines) cleanly! KaTeX errors: 0."
    )
    return 0


if __name__ == "__main__":
    sys.exit(apply_and_verify())

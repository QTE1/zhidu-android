#!/usr/bin/env python3
"""Prepare clean, deduplicated question batches for LLM enrichment (Math 900 + Eng 1537)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "src" / "data"
BATCH_DIR = ROOT / "scripts" / "enrichment_batches"

MATH_ROUTINE_IDS = [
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
]

ENG_ROUTINE_IDS = [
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
]


def build_math_batches() -> list[dict[str, Any]]:
    math_qs = json.loads((DATA_DIR / "math_questions.json").read_text(encoding="utf-8"))
    by_year: dict[int, list[dict[str, Any]]] = {}
    for q in math_qs:
        by_year.setdefault(q["year"], []).append(q)

    batches: list[dict[str, Any]] = []
    for yr in sorted(by_year.keys()):
        qs = sorted(by_year[yr], key=lambda x: x["number"])
        mid = len(qs) // 2
        for part_idx, chunk in enumerate((qs[:mid], qs[mid:]), start=1):
            batches.append(
                {
                    "batchId": f"math_{yr}_p{part_idx}",
                    "subject": "math",
                    "year": yr,
                    "count": len(chunk),
                    "items": [
                        {
                            "id": q["id"],
                            "questionType": q["questionType"],
                            "moduleId": q["moduleId"],
                            "moduleName": q["moduleName"],
                            "stem": q["stem"],
                            "options": q["options"],
                            "answer": q["answer"],
                            "hasVerifiedAnswer": q.get("hasVerifiedAnswer", True),
                            "sourceAnomaly": q.get("sourceAnomaly", ""),
                            "existingAnalysis": q["analysis"],
                        }
                        for q in chunk
                    ],
                }
            )
    return batches


def build_eng_batches() -> list[dict[str, Any]]:
    eng_qs = json.loads((DATA_DIR / "eng_questions.json").read_text(encoding="utf-8"))
    by_year: dict[int, list[dict[str, Any]]] = {}
    for q in eng_qs:
        by_year.setdefault(q["year"], []).append(q)

    batches: list[dict[str, Any]] = []
    for yr in sorted(by_year.keys()):
        qs = sorted(by_year[yr], key=lambda x: x["number"])
        # Pack into clean chunks (~20-26 items max) without splitting shared passages!
        groups: list[list[dict[str, Any]]] = []
        i = 0
        while i < len(qs):
            pid = qs[i].get("passageId")
            if pid:
                grp = [qs[i]]
                i += 1
                while i < len(qs) and qs[i].get("passageId") == pid:
                    grp.append(qs[i])
                    i += 1
                groups.append(grp)
            else:
                qtype = qs[i]["questionType"]
                grp = [qs[i]]
                i += 1
                while (
                    i < len(qs)
                    and not qs[i].get("passageId")
                    and qs[i]["questionType"] == qtype
                    and len(grp) < 20
                ):
                    grp.append(qs[i])
                    i += 1
                groups.append(grp)

        # Merge small consecutive groups up to ~25 items per batch
        packed: list[list[dict[str, Any]]] = []
        cur: list[dict[str, Any]] = []
        for grp in groups:
            if cur and len(cur) + len(grp) > 25:
                packed.append(cur)
                cur = list(grp)
            else:
                cur.extend(grp)
        if cur:
            packed.append(cur)

        for idx, chunk in enumerate(packed, start=1):
            passages: dict[str, str] = {}
            items_out = []
            for q in chunk:
                pid = q.get("passageId") or ""
                if pid and q.get("passage") and pid not in passages:
                    passages[pid] = q["passage"]
                items_out.append(
                    {
                        "id": q["id"],
                        "questionType": q["questionType"],
                        "moduleId": q["moduleId"],
                        "subTag": q.get("subTag", ""),
                        "passageId": pid,
                        "stem": q["stem"],
                        "options": q["options"],
                        "answer": q["answer"],
                        "hasVerifiedAnswer": q.get("hasVerifiedAnswer", True),
                        "sourceAnomaly": q.get("sourceAnomaly", ""),
                        "existingAnalysis": q["analysis"],
                    }
                )
            batches.append(
                {
                    "batchId": f"eng_{yr}_p{idx}",
                    "subject": "eng",
                    "year": yr,
                    "count": len(items_out),
                    "passages": passages,
                    "items": items_out,
                }
            )
    return batches


def main() -> None:
    BATCH_DIR.mkdir(parents=True, exist_ok=True)
    math_batches = build_math_batches()
    eng_batches = build_eng_batches()

    (BATCH_DIR / "math_batches.json").write_text(
        json.dumps(math_batches, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (BATCH_DIR / "eng_batches.json").write_text(
        json.dumps(eng_batches, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"Prepared {len(math_batches)} math batches ({sum(b['count'] for b in math_batches)} items) "
        f"and {len(eng_batches)} eng batches ({sum(b['count'] for b in eng_batches)} items)."
    )


if __name__ == "__main__":
    main()

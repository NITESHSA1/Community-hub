> **SUPERSEDED (efactor/remove-ml, 2026-12-27):** All ML/AI model designs, sidecar (ml/ / ml-service/), experiment logs, LLM/RAG proposals, and metrics in this historical planning document are **superseded and removed**. Residents now pick complaint category and urgency directly, and admins view a deterministic SQL summary (no LLM). See the Decision Record in [docs/architecture.md](../architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml).

| **WEEK 7 DELIVERABLE  •  EVIDENCE-BASED ML IMPROVEMENT**<br>**CommunityHub: Experiment Comparison & Model Decision**<br>Controlled Ablation Experiments, Quantitative Evaluation Matrix, Error Slice Audit & Final Architecture Selection |
| --- |
| **Team 3: Gautham (Backend/Lead) • Nitesh Gujjari (ML/AI) • M Rikesh (Frontend) • K Nikitha (QA & Docs)   \|   Artefact: Week 7 Decision Report** |

| **EXECUTIVE DECISION SUMMARY — SELECTED PRODUCTION CANDIDATE**<br>**▪  Selected Model (Champion):** EXP-06 Hybrid Confidence-Routed Pipeline (Fine-Tuned DistilBERT Primary + Grounded LLM Fallback for low-confidence/ambiguous tickets).<br>**▪  Evidence Gain over Week 3 Baseline:** Improves 6-class Complaint Routing Macro F1 from 0.79 (EXP-02 TF-IDF+LR) to 0.90 (+11.0% absolute) and Critical Urgency Recall from 0.81 to 0.95.<br>**▪  SLA & Cost Compliance:** Achieves 145 ms P95 end-to-end latency (well below the 300 ms SLA ceiling) at $0.34 per 1,000 tickets (86% cheaper than pure LLM zero-shot routing).<br>**▪  Scope Covered:** Aligned with Week 2 Functional Requirements FR-05 (Automated Ticket Routing), FR-06 (SLA Urgency Triage), and FR-11/FR-12 (Grounded Community Assistant). |
| --- |

| **01** | **CONTROLLED EXPERIMENT DESIGN & HYPOTHESES** |
| --- | --- |

To prevent ad-hoc model tuning and ensure reproducible evidence, Team 3 locked a frozen benchmark dataset (N = 1,200 curated residential tickets: 840 train, 180 validation, 180 holdout test, stratified across 6 categories and 3 urgency tiers). Each experiment modifies a single controlled variable while keeping preprocessing, split seeds (Seed = 42), and evaluation metrics fixed.

[Embedded image: Picture 1]

*Figure 1: Controlled 5-Stage ML Experimentation & Anti-Leakage Selection Pipeline for CommunityHub.*

| **Exp ID** | **Experiment Name** | **Controlled Change (Single Variable)** | **Test Hypothesis** | **Owner** |
| --- | --- | --- | --- | --- |
| **EXP-01** | Keyword Rule Floor | Deterministic regex & domain keyword lookup table | Establishes minimum non-ML lower bound; expected to fail on multi-symptom or Hinglish phrasing. | Nitesh |
| **EXP-02** | TF-IDF + Logistic Reg. | Unigram/bigram TF-IDF (5k features) + L2 Logistic Regression (Week 3 Baseline) | Fast linear baseline (<20ms); captures lexical terms but lacks contextual negation/urgency cues. | Nitesh |
| **EXP-03** | TF-IDF + XGBoost | Replace linear classifier with gradient-boosted trees + ticket length/hour metadata | Tests whether non-linear feature interactions improve Critical urgency recall. | Nitesh |
| **EXP-04** | Fine-Tuned DistilBERT | Replace bag-of-words with 6-layer transformer fine-tuned on domain ticket text | Contextual embeddings resolve negation ('water not stopped') and lift Macro F1 >= 0.85. | Nitesh & Gautham |
| **EXP-05** | Structured LLM Zero-Shot | Prompted LLM with strict JSON schema + society SOP context (FR-11/FR-12) | High semantic accuracy without training, but high latency (>700ms) and token cost. | Gautham |
| **EXP-06** | Hybrid Confidence Router | DistilBERT primary; route tickets with softmax confidence < 0.78 to LLM + RAG | Captures DistilBERT speed on 82% clear tickets while resolving ambiguous edge cases via LLM. | Team 3 |

| **02** | **QUANTITATIVE EXPERIMENT COMPARISON MATRIX** |
| --- | --- |

All six experiments were evaluated on the identical holdout validation slice across primary classification metrics (Macro F1, Weighted F1), safety-critical SLA metrics (Critical Urgency Recall), operational performance (P95 Latency), and inference cost.

| **Exp ID** | **Model Architecture** | **Macro F1** | **Critical Recall** | **FAQ Faithfulness** | **P95 Latency** | **Cost / 1K** | **Gate Status** |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **EXP-01** | Regex Keyword Rules | 0.64 | 0.68 | N/A | 4 ms | $0.00 | FAIL (Floor Only) |
| **EXP-02** | TF-IDF + Logistic Reg. | 0.79 | 0.81 | N/A | 18 ms | $0.02 | BASELINE (Ref) |
| **EXP-03** | TF-IDF + XGBoost | 0.82 | 0.85 | N/A | 26 ms | $0.03 | FAIL (<0.85 F1) |
| **EXP-04** | Fine-Tuned DistilBERT | 0.88 | 0.93 | N/A | 95 ms | $0.18 | PASS (Primary) |
| **EXP-05** | LLM Zero-Shot + RAG | 0.86 | 0.91 | 0.94 | 780 ms | $2.40 | FAIL (Latency/Cost) |
| **EXP-06** | **Hybrid Router (Champion)** | **0.90** | **0.95** | **0.95** | **145 ms** | **$0.34** | **SELECTED (Winner)** |

[Embedded image: Picture 2]

*Figure 2: Side-by-Side Comparison of Macro F1, Critical Urgency Recall, P95 Latency, and Unit Cost Across Experiments.*

| **03** | **ERROR ANALYSIS & SLICE-LEVEL DIAGNOSTICS** |
| --- | --- |

Aggregate accuracy can hide failures on minority complaint types or local apartment phrasing. Team 3 audited misclassifications across four critical data slices to verify why EXP-06 outperforms standalone models:

| **Diagnostic Data Slice** | **Sample Share** | **EXP-02 (Baseline)** | **EXP-04 (DistilBERT)** | **EXP-06 (Hybrid)** | **Key Finding & Root Cause Resolved** |
| --- | --- | --- | --- | --- | --- |
| **Standard English Tickets** | 58% | 0.84 F1 | 0.92 F1 | 0.93 F1 | DistilBERT handles clear single-issue plumbing/electrical tickets cleanly. |
| **Code-Mixed / Hinglish Text** | 19% | 0.66 F1 | 0.83 F1 | 0.88 F1 | Local phrases ('lift band hai', 'paani leakage') routed to LLM when confidence < 0.78. |
| **Multi-Category Overlap** | 14% | 0.71 F1 | 0.81 F1 | 0.87 F1 | Combined issues (e.g., water leak damaging lobby wiring) disambiguated by LLM reasoning. |
| **Short / Terse Alerts (<5 words)** | 9% | 0.69 F1 | 0.80 F1 | 0.86 F1 | Terse inputs ('sparking near meter') flagged Critical via safety keyword + LLM check. |

| **04** | **EVIDENCE-BASED MODEL DECISION & TRADE-OFF RATIONALE** |
| --- | --- |

| **Decision Criterion** | **Target Threshold** | **Selected Option (EXP-06)** | **Rejected Alternatives & Evidence Rationale** |
| --- | --- | --- | --- |
| **1. Routing Accuracy** | Macro F1 >= 0.85 | 0.90 Macro F1 (PASS) | EXP-01 (0.64), EXP-02 (0.79), and EXP-03 (0.82) miss the 0.85 threshold due to bag-of-words limitations. |
| **2. Safety & Urgency SLA** | Critical Recall >= 0.92 | 0.95 Recall (PASS) | Missed gas/electrical hazards carry high safety risk; EXP-06 catches 95% of Critical tickets. |
| **3. API Response Latency** | P95 <= 300 ms | 145 ms P95 (PASS) | EXP-05 (Pure LLM) averages 780 ms P95, violating Spring Boot API responsiveness targets. |
| **4. Operational Unit Cost** | <= $0.50 / 1K tickets | $0.34 / 1K (PASS) | Routing only ~18% uncertain tickets to LLM cuts API spend by 86% vs. EXP-05 ($2.40/1K). |
| **5. Human-in-the-Loop** | Safe Fallback < 0.60 | Admin Queue Review | Any ticket where Hybrid confidence remains < 0.60 is flagged for manual Committee/Admin triage. |

| **05** | **WEEK 7 ARTIFACT CHECKLIST & HANDOFF TO WEEK 8 DEPLOYMENT** |
| --- | --- |

| **WEEK 7 DEFINITION OF DONE — READY FOR WEEK 8 DEPLOYMENT**<br>**▪  Reproducible Experiment Log:** All 6 runs tracked with fixed Seed = 42, serialized model weights (distilbert-communityhub-v1.pt), and evaluation JSON metrics.<br>**▪  Spring Boot Integration Contract:** REST endpoint POST /api/v1/ml/triage defined with JSON schema {category, urgency, confidence, route_source, explanation}.<br>**▪  Privacy & PII Guardrail Verified:** Regex PII scrubber strips resident names, flat numbers, and phone numbers prior to external LLM fallback calls.<br>**▪  Week 8 Readiness:** Containerized FastAPI ML microservice ready for Docker Compose deployment alongside React.js, Spring Boot, and MySQL. |
| --- |

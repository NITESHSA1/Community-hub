> **SUPERSEDED (efactor/remove-ml, 2026-12-27):** All ML/AI model designs, sidecar (ml/ / ml-service/), experiment logs, LLM/RAG proposals, and metrics in this historical planning document are **superseded and removed**. Residents now pick complaint category and urgency directly, and admins view a deterministic SQL summary (no LLM). See the Decision Record in [docs/architecture.md](../architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml).

| **TEAM-03  •  WEEK 3 DELIVERABLE: DATA & ML FORMULATION**<br>**CommunityHub: Data & ML Plan + Baseline**<br>Smart Apartment & Residential Community Management Platform  \|  Target Definition, Data Inspection, Leakage Prevention & Baseline Evaluation |
| --- |

| **Project Name** | CommunityHub (React.js + Java Spring Boot + MySQL + LLM/ML) | **ML Lead** | Nitesh Gujjari |
| --- | --- | --- | --- |
| **Team Members** | Gautham (Arch), Nitesh Gujjari (ML), M Rikesh (Data/BE), K Nikitha (QA) | **Aligned Reqs** | FR-05, FR-06, FR-11, FR-12 |

| **01  \|  WEEK 3 OBJECTIVE & PROBLEM FORMULATION** |
| --- |

Building upon Week 1 (Team Charter) and Week 2 (Requirements FR-01 to FR-12 & Evaluation Metrics), Week 3 formalizes the Machine Learning and AI assistance layer for CommunityHub. Rather than applying AI indiscriminately, Team 3 scopes ML/LLM tasks to high-value administrative bottlenecks while keeping final operational approvals strictly with authorized human roles.

| **Core ML Formulation Principle: Human-in-the-Loop Decision Support**<br>All ML predictions (complaint routing, priority flags) and LLM generations (FAQ replies, announcement drafts) act strictly as pre-filled recommendations. Authorized Admins, Maintenance Staff, and Security Guards review, edit, or override AI outputs before state changes are committed to MySQL. |
| --- |

[Embedded image: image2.png]

| **02  \|  TARGET & LABEL DEFINITIONS (FR-11)** |
| --- |

CommunityHub formulates three well-defined AI tasks mapped directly to database entities (complaints, announcements, and community_docs). Each task specifies explicit input features, output label schemas, and fallback behaviors.

| **ML Task ID & Name** | **Task Type** | **Input Features (Pre-Action)** | **Target / Label Definition** | **Operational Action** |
| --- | --- | --- | --- | --- |
| **ML-01: Complaint Category Routing** | Multi-Class Classification (6 Classes) | complaint_title, description_text, location_zone (Flat/Common Area), attachment_flag | y_cat ∈ {Plumbing, Electrical, Security, Cleanliness, Amenities, Billing_Admin} | Auto-suggests department queue for Admin/Staff assignment (FR-05). |
| **ML-02: Urgency & SLA Triage** | Ordinal Classification (3 Levels) | complaint_title, description_text, predicted_category, submission_hour | y_urg ∈ {Low (72h SLA), Medium (24h SLA), High_Emergency (4h SLA)} | Flags critical safety/utility hazards (e.g., water leak, power outage) at top of dashboard. |
| **ML-03: Grounded Community FAQ** | Retrieval-Augmented QA (RAG) | resident_query_text + top-k chunks from approved bylaws, notices, & amenity rules | Grounded text answer + source_doc_id citation + refusal flag if out-of-scope | Answers resident policy questions without exposing private flat/visitor records. |

| **03  \|  DATA INSPECTION & SYNTHETIC CORPUS STRATEGY** |
| --- |

Per Week 2 privacy constraints, real resident PII cannot be used during prototype development. Team 3 constructed a realistic synthetic dataset (N = 1,000 complaint tickets and 120 FAQ pairs) modeled on authentic apartment society workflows, incorporating noisy text, typos, bilingual Hinglish/Telugu-English phrasing, and natural class imbalance.

[Embedded image: image1.png]

| **Inspection Dimension** | **Observed Finding in Raw / Synthetic Data** | **Mitigation & Preprocessing Action** |
| --- | --- | --- |
| **Class Imbalance** | Plumbing (24%) and Electrical (21%) dominate tickets, while Amenities (11%) and Billing (11%) are minority classes. | Use stratified train/val/test splits (70/15/15) and evaluate with Macro F1-Score alongside per-class recall. |
| **Text Noise & Slang** | Short descriptions ('tap leaking b-402', 'lift stuck urgent'), spelling errors, and local apartment terminology. | Apply lowercase normalization, custom apartment domain stopword retention, and subword/TF-IDF n-grams (1,2). |
| **Multi-Issue Tickets** | ~8% of complaints mention two issues (e.g., 'water seepage damaged corridor light'). | Label primary root-cause category via clear annotation guidelines; log secondary tags for future multi-label expansion. |
| **Missing / Sparse Fields** | Optional description_text is blank in ~5% of tickets where only complaint_title is entered. | Concatenate '[TITLE] + [SEP] + [DESCRIPTION]' so the model always receives non-empty signal. |

| **04  \|  DATA QUALITY & LEAKAGE RISK AUDIT** |
| --- |

Data leakage occurs when information unavailable at prediction time inadvertently enters training features, inflating offline metrics while failing in production. Team 3 audited all MySQL tables to enforce strict feature-cutoff boundaries.

| **Risk Category** | **Specific Leakage / Quality Hazard** | **Severity** | **Preventive Guardrail Implemented** |
| --- | --- | --- | --- |
| **Target / Post-Event Leakage** | Including assigned_staff_role, resolution_notes, or parts_used from the complaints table as model inputs. | Critical | Strict schema allow-list: only fields populated at HTTP POST /api/complaints creation are permitted. |
| **Template / Resident Leakage** | Same synthetic resident or prompt template generating near-duplicate tickets across train and test splits. | High | Group-aware splitting by resident_id and MinHash deduplication (similarity threshold > 0.85). |
| **Preprocessing Leakage** | Fitting TF-IDF vectorizers or vocabulary encoders on the full dataset before splitting. | High | Encapsulate vectorizer + classifier inside scikit-learn Pipeline; fit() strictly on training fold only. |
| **RAG Cross-Tenant PII Leak** | LLM retriever indexing private visitor logs or unpaid maintenance bills alongside public society rules. | Critical | Isolate vector/keyword index strictly to approved documents where visibility = 'PUBLIC_RESIDENT'. |

| **05  \|  BASELINE MODELS & EVALUATION PROTOCOL** |
| --- |

To establish a verifiable Week 3 benchmark before complex model tuning in later weeks, Team 3 implements a three-tier baseline ladder evaluated on a locked 15% test set (n = 150 complaints, 30 FAQ queries).

| **Baseline Tier** | **Algorithm / Approach** | **Target Macro F1** | **Max Latency** | **Role in Week 3 Evaluation** |
| --- | --- | --- | --- | --- |
| **Tier 0: Heuristic Floor** | Deterministic Keyword & Regex Dictionary (e.g., 'pipe/leak' -> Plumbing) | >= 0.55 | < 5 ms | Sanity check floor; ensures ML beats simple SQL LIKE rules. |
| **Tier 1: Classical ML Baseline** | TF-IDF (1–2 n-grams) + Class-Weighted Logistic Regression (scikit-learn) | >= 0.78 | < 25 ms | Fast, deterministic, offline-capable primary baseline with calibrated probabilities. |
| **Tier 2: LLM API Baseline** | Structured JSON Zero/Few-Shot Prompting with schema validation | >= 0.84 | < 1,500 ms | Handles complex/ambiguous complaints & powers grounded FAQ responses (FR-11). |

| **Week 3 Definition of Done & Handover to Week 4**<br>✓ Target taxonomy (6 categories, 3 urgency tiers) and RAG scope locked and approved by Team 3.<br>✓ Synthetic dataset (1,000 tickets + 120 FAQs) inspected, deduplicated, and split (70/15/15) with zero leakage.<br>✓ Tier 0, Tier 1, and Tier 2 baseline scripts executed with confusion matrices logged for Week 4 API integration. |
| --- |

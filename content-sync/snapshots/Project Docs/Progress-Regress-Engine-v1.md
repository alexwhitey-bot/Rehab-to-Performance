# Progress / Regress Engine (v1): one rule set for exercise and load suggestions

**Status:** v1.4, AT-approved (2026-12-17). Numbers live in Reference Library → Progression Rules. Built for the Groundwork Performance code project. Every number below is pulled from an existing project rule, a Reference Library / Program Generator tab, a cited source, or an AT decision dated 2026-12-17 (marked **[AT 12-17]**). All decisions are recorded in §12.

**Applies to:** every exercise the app suggests, on the rehab, transition and training tracks, in any AT or clinical setting (equipment-agnostic; §10).

**Why one doc:** the rules already exist but are spread across 12 project docs and 4 Reference Library tabs (§0). The code project needs a single, ordered decision path.

---

## 0. Where the rules live today

**Single source (2026-12-17): Reference Library → Progression Rules tab** (PRG-001 to PRG-122, one row per rule: trigger, value, unit, action, precedence, who acts, source, status). The Program Generator reads it through a read-only mirror tab. **The app reads its numbers from that tab;** this doc holds the reasoning. If the two ever differ, the tab wins and this doc is updated. Edit rules only in the Reference Library.

The original homes of each rule, kept for traceability:

| Rule | Current home | Status |
|---|---|---|
| Pain traffic light / Silbernagel flags | Reference Library → **Flag Rules** (PAIN rows) | Live |
| Phase and exercise flags (phase tags, load tags) | Reference Library → **Flag Rules**, **Rehab / Exercise Database** cols H–N, Q | Live |
| Progresses-to / Regresses-to links, Mod: Load / Speed / ROM / Base / Complexity | **Rehab Database** cols AA–AH; **Exercise Database** | Live (partly filled) |
| EMG tier ladder; "2 sessions at top of range" tier move | Reference Library → **EMG Rules** §1 | Live |
| Tendon pain-monitoring model; patellar tendon load tiers | **Tendon Loading** tab; `Tendon-Loading-Pain-Rule-v1` | Live |
| Position levels 1–7 | **Positions** tab; Rehab DB cols AS–AU | Live |
| Phase gates / time floors | **Phase Gates**, **Healing Windows** | Live |
| 2-for-2 rule, failure ("5 reps under") rule, adjustment rank, block transition and regression triggers | **Program Generator → Algorithm Logic** tab (the AT's original algorithm); summarized in `ACL-Reference-v1` §10.2 | Live (training-track origin) |
| Joint-response rule | `ACL-Reference-v1` §10.3 | Doc only |
| Load increments (+5–10%, youth ≤ 5%, DAPRE) | `Therapeutic-Exercise-Foundations-v2` A9.4 | Doc only |
| Double progression, RIR autoregulation, deloads | `Training-Periodization-OPT-v1` §6–7 | Doc only |
| Hypertrophy progression (2 sessions, no adverse AM response) | `Hypertrophy-and-Maintenance-Programming-Rules-v1` §2 | Doc only |
| Rung mastery (2 sessions clean), one demand per rung | `Complexity-Progression-Rule-v1` §1 | Doc only; 2 sessions approved [AT 12-17] |
| Plyometric gate + force ladder; main-work pain allowance | `Exercise-Count-Progression-Rule-v1` §3.0–3.0b | Doc only |
| Manual isometric / eccentric effort progression | `Early-Phase-Manual-Loading-Rule-v1` §1 | Doc only |
| Implement-gap rule (> 10% jump) | `CFSC-Source-Notes-v1` §6A.4 | Approved [AT 12-17] |
| Recovery spacing | `Recovery-Spacing-Rule-v1` | Doc only |

Backup before the tab was added: "Reference Library - backup 2026-12-17 (pre Progression Rules tab)".

---

## 1. Precedence: the engine checks in this order, first stop wins

1. **Red flags / referral** (Flag Rules: PHASE · referral rule, referral checkpoint, non-progressing). → No suggestion; refer.
2. **Surgeon orders, module restrictions, protection windows** (Cases precautions × exercise load tags). → Exercise is blocked whatever the log says.
3. **Phase gates and time floors** (Phase Gates, Healing Windows). Exercise selection can't climb past the current phase's tags. Load within a phase can.
4. **Tissue response rules** (override the general pain rule for that tissue):
   - knee/joint with effusion → joint-response rule (§6.3)
   - tendon → Silbernagel tendon model (§6.2)
   - bone stress history → shin rule (§6.4)
   - impact/plyometric → single-leg calf raise gate + 24 h response (§5.6)
5. **General pain traffic light** (§3).
6. **Performance rule** for this exercise (reps, RIR/RPE, quality) → progress / hold / regress (§4–§5).

A lower step can only hold or regress something a higher step allows; it can never unlock what a higher step blocks.

---

## 2. Inputs the engine reads

**Per exercise, per session (athlete or clinician log):**

| Field | Required | Used for |
|---|---|---|
| Load (lb; KB in kg), or band/effort level, or hold time | Yes | Step size |
| Reps per set (or contacts / sec) | Yes | Rep-range position |
| RIR per working set (or RPE, "Rate of Perceived Exertion") | Yes for loaded work | Effort vs target |
| Quality: clean / compensated (athlete tick; clinician overrides) | Yes | Good-session test |
| Pain during (0–10) | Yes | §3 |

**Per day:** next-morning pain (0–10), daily index test (tendon / joint cases), effusion grade (knee: stroke test), analgesic taken (Y/N), session RPE, notes (keywords "rub", "pressure", "blister", "swell").

**Per exercise (library metadata):** progression mode (§5), pain rule (Rehab DB col P), load tags, progresses-to / regresses-to IDs, position level, EMG tier, tendon tier, rep range and target RIR.

---

## 3. Pain traffic light (all non-tendon tissue)

| Zone | Rule | Engine action |
|---|---|---|
| GREEN | 0–2 during and after, settled next morning | Session can count as good |
| YELLOW | 3–4 during or after, settled next morning, no swelling or inflammation signs | Session = **hold** (doesn't count toward progression, doesn't regress) |
| RED | **≥ 5 during or after** **[AT 12-17]** (most serious when next-morning soreness follows), **or** next-morning pain above baseline, **or** weekly average AM pain rising | **Regress** (§8) |
| RED (tissue) | **Increased swelling, or inflammation signs: warm to the touch, redness** **[AT 12-17]** | Regress **and** clinician review the same day. Redness or warmth with fever, wound change or systemic signs = not a load problem → urgent referral (infection / DVT screen, ACL-Ref §3.1) |
| RED (protection) | Exercise pain rule = "Pain-free (protection)" and pain > 2 | Regress |
| YELLOW (data) | Analgesic taken or no baseline | Score is logged, **never used to progress** that day (THR-13) |

**App scope [AT 12-17]:** these thresholds drive the app's suggestions. A RED produces a "reduce or regress" recommendation to the clinician, who decides. ≥ 5 is deliberately more conservative than the existing athlete-facing care plan documents, which are not changed.

Source: Flag Rules tab (Silbernagel 2007; AT decision Nov 30 2026); `Exercise-Count-Progression-Rule-v1` §3.0 (main work continues ≤ 4–5/10 outside protection windows).

---

## 4. What counts as a "good session"

The single most important definition for the code. Per exercise:

**GOOD** = all of:
1. Every prescribed set and rep done (or hold time / contacts).
2. Effort at or easier than target: logged RIR ≥ target RIR (or RPE ≤ target).
3. Quality clean on every rep (rehab, rungs, plyos) or every working set (training).
4. Pain GREEN by §3, or by the tissue rule in §6 (tendon: 3–4 settled by morning is acceptable, but only "no soreness" adds load, §6.2).
5. Next morning settled to baseline; no effusion rise; index test not up.

**HOLD** = completed inside the rep range, or at top of range but harder than target RIR, or pain YELLOW and settled.

**BAD** = any of: failure rule met (§8.1); RIR ≥ 2 harder than target; quality broke down; pain RED; next-morning not settled; swelling up or inflammation signs; index test up ≥ 2.

**2-for-2 in the AT's original wording** (Algorithm Logic tab): 2 or more reps **above** the rep target on the final set, in 2 consecutive workouts for the same movement. The app uses this when RIR isn't logged. When RIR is logged, "all sets at the top of the range at or easier than target RIR" is the equivalent test (same intent: the set had reps to spare).

---

## 5. When to progress: tolerance count by progression mode

Each library exercise has one **progression mode**. The count is the number of consecutive GOOD sessions on that exercise before the engine suggests the next step.

| # | Mode | Progress when | Count | Source |
|---|---|---|---|---|
| 5.1 | **Loaded strength / hypertrophy, rehab and transition tracks** | All sets at top of rep range at target RIR | **2 consecutive** | AT's 2-for-2 rule (ACL-Ref §10.2); Hypertrophy Rules §2; EMG Rules "Move up a tier" |
| 5.2 | **Loaded strength / hypertrophy, healthy training track and maintenance + hypertrophy block** (double progression) | All sets at top of range at or easier than target RIR | **1** **[AT 12-17]** | Training-Periodization-OPT §6.2; AW Workout Program "Next time" logic |
| 5.3 | **RIR autoregulation override** (training) | Logged RIR > 2 easier than target | **2** → add load even if not at top of range | OPT §6.2 |
| 5.4 | **Complexity rung / position level / EMG tier** (exercise swap) | Clean, non-painful on every rep (SFMA functional + non-painful) | **2 consecutive** | Complexity Rule §1 **[AT 12-17]**; EMG Rules; Motor Control KB #53 |
| 5.5 | **Manual isometrics / manual eccentrics** (Phases 0–2) | Pain-free in protection window; index sign unchanged or better | **2** (default) | Early-Phase Rule §1.1, §1.3 (no count stated → rehab count of 2 applied, approved [AT 12-17]) |
| 5.6 | **Plyometric (force ladder)** | Every contact clean, 24 h response settled | **1 settled exposure** per variable step | Exercise-Count Rule §3.0b; ACL-Ref §9 |
| 5.7 | **Tendon loading** | No soreness at all → add load/reps **next session**. Stage change: stage test passed **and ≥ 3 sessions in the stage** | **1** (dose) / **≥ 3 sessions** (stage) | Tendon Rule §2 (Alfredson 1998); stage test from Patellar module §9 (Breda 2021); minimum **[AT 12-17]** |
| 5.8 | **Power** | Every rep of every set fast and clean | **2** (default) | OPT §6.2 (progress load/height/distance only, never reps) |
| 5.9 | **Running / field (return to run)** | Step completed at target, pain-free, next-day response OK | **1** per step; ≥ 1 recovery day between sprint/COD sessions | Return-to-sprint protocol (Drive); ACL-Ref §8 |
| 5.10 | **Maintenance + hypertrophy block** (already playing) | Per exercise: 5.2 (1 session). Plus the block's load-tolerance check (e.g. end of Week 2) before heavier weeks | 1 + weekly check | Hypertrophy Rules §1; **[AT 12-17]** |

### 5.11 Stage minimum **[AT 12-17]**
A **stage** is a level in a staged ladder: tendon stage, plyometric level (ACL-Ref §9 levels 1–4), return-to-run / return-to-sprint stage, EXOS lift level, Breda stage. **Minimum 3 sessions in a stage**, and the stage's own exit criteria met, before the next stage. Not a calendar week: a low-grade lateral ankle sprain or soft-tissue irritation can move through stages in days. Steps *inside* a stage still follow the counts above.
- Time floors and tissue-healing windows (Healing Windows tab) still apply on top. The 3-session minimum never overrides a floor; a floor never forces extra sessions once it has passed.
- Breda 2021 used ≥ 1 week per stage for patellar tendinopathy. The project uses ≥ 3 sessions with the stage test as the safeguard (AT decision, not tested in a trial).

### 5.12 Block transition (training track; Algorithm Logic tab)
Advance to the next mesocycle/phase when **≥ 80% of exercises meet the progression criteria for 2 consecutive weeks** (or the planned block ends). Rehab phases never use this rule; they use Phase Gates.

**Phase changes in rehab are never made by this section.** They follow Phase Gates. The tolerance count only moves dose and exercise selection inside what the phase allows.

---

## 6. Tissue response overrides

### 6.1 Default: §3 traffic light.

### 6.2 Tendon (any tendinopathy) — `Tendon-Loading-Pain-Rule-v1`
- 0–2, index steady → GREEN; **no soreness at all → add load**.
- 3–4, localized, no swelling, settled by morning → acceptable; hold.
- Index up 1 → YELLOW, same dose. Index up ≥ 2, pain **≥ 5** **[AT 12-17]**, or not settled → RED, back one step.
- Index climbing 3 days or week to week → RED, review dose / refer.
- Rubbing, pressure, compression, swelling → RED always; stop that drill.
- Weekly load rise ~10% is a **labelled guide**, not a rule (THR-03).

### 6.3 Joint with effusion (knee default) — `ACL-Reference-v1` §10.3 (overrides all progression logic)
| Response | Action |
|---|---|
| No effusion rise, pain < 2, AM at baseline | Tolerated → progress after the count (2 sessions **[AT 12-17]**) |
| Effusion rises but settles before next session | At ceiling → hold |
| Effusion up and not settling, next-day pain/swelling | Regress one level for 48–72 h, then retest that level's entry criteria |
| Circumference at patella up > 1 cm (AM vs PM) | Reduce load; review activity outside sessions |
| Session pain > 4 | Reduce intensity or volume |
| Warmth or redness (with or without effusion) | RED **[AT 12-17]**: regress + same-day clinician review. With fever or wound change: not load, urgent referral |

### 6.4 Bone stress history — shin rule (AT)
Daily palpation in "My Log". Any spot > 2/10 → no running or jumping that day. Pain at rest/night or rising day to day → stop impact, refer.

### 6.5 Plyometric entry gate (hard gate, AT confirmed)
Single-leg calf raise with **zero** symptoms during, after and next morning; full weight bearing without a limp; module allows impact. The 4–5/10 allowance does not apply to this gate.

---

## 7. How big each step is

**Always state the step as a % of the working load.** One variable per step. One step per session at most.

### 7.1 Load steps
| Context | Step | Source |
|---|---|---|
| Rehab track, loaded | **+5–10%** once all reps and sets are done without significant fatigue | TEF v2 A9.4 |
| Youth (< 18) | **≤ 5%** | TEF v2 A9.4 |
| Older adults | +2–10% once 12–15 reps are achieved | TEF v2 A9.4 |
| Training, upper body | **+2.5–5%** (AT sheet: +5 lb barbell; +2–5 lb DB/machine); smallest available increment (Algorithm Logic rank 1) | OPT §6.2; AW Workout Program |
| Training, lower body | **+5–10%** (AT sheet: +10 lb barbell; +2–5 lb DB/machine) | OPT §6.2; AW Workout Program |
| Unscheduled deload | −10–20% load | Algorithm Logic tab |

**Hypertrophy and rehab loading are set by RPE / RIR, not a fixed % of 1RM** **[AT 12-17]**. A %1RM (or the Algorithm Logic reps → %1RM table) gives only the **starting** load; from then on the logged RIR/RPE decides the load each session. Fixed %e1RM prescriptions stay only for max-strength and power blocks (OPT phases 4–5), and even there RIR adjusts them. Evidence: autoregulated loading beat fixed %-based loading for max strength (Huang 2025, §11).
| Knee extensors, optional automation | DAPRE table | TEF v2 A9.4 |
| After a load step | Drop to the **bottom** of the rep range | OPT §6.2 (double progression) |

**Implement-gap rule** **[AT 12-17]**: if the smallest available jump is > ~10% of the working load (common with light DBs: 20 → 25 lb = +25%), progress reps, sets, tempo, position or lever first, or microload (fractional plates, bands), before taking the jump. Round any computed load **down** to the nearest implement the athlete has (equipment list from intake).

### 7.2 Non-load steps (what "one step" means)
| Variable | One step |
|---|---|
| Reps | +1–2 reps per set up to the top of the range |
| Sets | +1 set (2 → 3 → 4), within weekly hard-set targets (10–20 per muscle/wk) |
| Tempo | +1 sec eccentric (to 3–5 sec) or add a pause |
| Hold time | +5–10 sec (isometrics, DNS holds start at 10 sec) [AT 12-17] |
| ROM | short arc → mid → full; depth by symptoms (EMG Rules load gate) |
| Position | +1 position level (Positions tab: supine/prone → long sit → quadruped → bear → kneeling → half kneeling → standing; split stance before single leg) |
| Lever | short lever → long lever |
| Manual effort | eccentric 4/10 → 6/10 effort; isometric ~25–30% → ≥ 60% MVC |
| EMG tier | Low < 21% → Moderate 21–40% → High 41–60% → Very high > 60% MVIC (Verified rows only) |
| Complexity rung | +1 demand from the Complexity Rule §2 list |
| Plyometric | one variable on the EXOS force ladder (initiation → classification → direction → movement → amplitude → load → surface); contacts +10–20% per step |
| Tendon tier | +1 tier band (tier 1 → low 2 → high 2 → 3) |

### 7.3 Which variable to move next (progression order)
- **Rehab and transition (inside one exercise):** reps → sets → load → tempo → ROM → position / lever (TEF A9.4: "reps/sets first, then load"; EMG Rules inner progression; Hypertrophy §2).
- **Then the exercise itself:** EMG tier, complexity rung or EXOS level, one at a time (Progresses-to ID in the library).
- **Training track:** double progression (reps within range → load); exercise selection changes at block boundaries, not mid-block.
- **The engine moves one variable per step** **[AT 12-17]**. Deliberately conservative: an automated suggestion should never be the aggressive one, given the legal exposure of overloading an athlete.
- **The clinician can change more than one variable** on their own judgment. The app allows it, labels it "clinician decision" with the reason, and doesn't count it against the plan. The engine never auto-suggests a multi-variable jump.

---

## 8. When to regress, and how far

### 8.1 Triggers
| Trigger | Action |
|---|---|
| One YELLOW session | Hold (repeat the dose) |
| YELLOW (pain 3–4) on **3 consecutive** sessions on that exercise or region | **Depends on tissue response** **[AT 12-17]**: regress one step **only if** it comes with next-morning soreness that hasn't settled, or swelling / inflammation signs. All three settled by morning with no tissue response → hold and flag for clinician review, no automatic regression |
| One RED (§3: pain ≥ 5, swelling up, warmth, redness) | Regress one step on the last variable changed; contact the AT. Pain ≥ 5 **plus** next-morning soreness = drop to the last level that was GOOD |
| Next-morning pain above baseline | Reduce load (one step) |
| Weekly average AM pain rising | Reduce load (one step) across the region |
| **Failure rule** ("5 reps under", Algorithm Logic tab; scaled **[AT 12-17]**): final set misses the rep target by **≥ 5 reps or ≥ 30% of the target, whichever is smaller** (e.g. 2 reps on a 6-rep target), **or** form fails on **2 consecutive sets** | Load −5–10% (rank 1), or swap to a simpler exercise (rank 4) |
| RIR ≥ 2 harder than target (loaded work with RIR logged) | Load −5–10% next session (AW sheet "Lower load") |
| Fails progression criteria on **≥ 75% of lifts for 3 consecutive weeks** (training track) | Regress the block: unscheduled deload (−10–20% load) or change the goal temporarily (rank 5) |
| Quality breakdown | End the set; regress the most recent demand (rung) or position |
| Rubbing / pressure / compression pain | Stop that drill, shoe or position always |
| Effusion not settling | Joint-response rule §6.3 (one level for 48–72 h, then retest) |
| Reactive deload triggers (e1RM down 2 sessions; session RPE +2 for same work; aches past 72 h; power reps slow 2 sessions; poor sleep a week) | Pull the deload forward (sets ~halved, +2–3 RIR) |

### 8.2 How far
1. **Undo the most recent change first** (last in, first out): the last demand added to a rung, the last plyo variable, the last load step.
2. If that isn't enough, follow the AT's **adjustment rank** for cutting: load/intensity → volume/density → tempo/TUT/rest → exercise complexity → goal/phase change (ACL-Ref §10.2).
3. Regress **one step per session** unless the trigger is RED with swelling, inflammation signs, or ≥ 5 pain followed by next-morning soreness: those drop to the last level that was GOOD.
4. **After a regression,** the tolerance count restarts at the regressed level.

### 8.3 Escalation to the clinician
- Same exercise regressed **twice in 14 days** → clinician review flag `[EXTENSION]`.
- **No progression on an exercise for 21 days** → "change the stimulus" flag (mirrors the Cause Hypotheses 21-day rule) `[EXTENSION]`.
- ≥ 2 phases behind expected → RED non-progressing (Flag Rules).

---

## 9. What the engine suggests vs. what the clinician decides

- The engine **suggests**: next dose, next rung up and down, regression, flags.
- The engine **never**: crosses a §1 hard stop, changes a phase, or adds two variables in one step.
- The clinician can **override** any suggestion; it is logged as a **"clinician trial"** with the reason. Plyometric on-the-fly progression and chain branching stay clinical art (Exercise-Count Rule §7; Complexity Rule §6).
- Athletes see only plain wording ("Add 5 lb next time", "Same weight, beat your reps", "Drop back to last week's weight and text your AT").

---

## 10. Works in any AT setting

| Missing equipment | Engine falls back to |
|---|---|
| No dynamometer / force plate | RIR, reps-to-target, e1RM from a ≤ 10-rep set (Epley) |
| No tape measure | Stroke-test effusion grade + AM pain |
| No velocity device | RIR / RPE (VBT optional, §11) |
| Light dumbbells only | Implement-gap rule: reps → tempo → position → lever before load |
| No supervision | Simpler exercises; no ankle weights; plyo progression only after clinician sign-off |

The rule set needs only the §2 log fields, all collectible by an athlete on a phone.

---

## 11. Evidence check

| Claim | Grade | Source |
|---|---|---|
| Autoregulated methods (APRE, RPE, velocity) beat fixed %-based loading for max strength | **Supported** (network meta-analysis) | Huang 2025, *J Exerc Sci Fit* [10.1016/j.jesf.2025.07.006](https://doi.org/10.1016/j.jesf.2025.07.006) |
| Progressing reps at a fixed load works about as well as progressing load (trained adults, 8 wk) | **Supported** (RCT, n = 43) | Plotkin 2022, *PeerJ* [10.7717/peerj.14142](https://doi.org/10.7717/peerj.14142) → backs the implement-gap rule and "reps first" |
| Training at 0–1 RIR vs 4–6 RIR gave similar 1RM and VL size gains over 5 wk | **Supported, short** (RCT, n = 19) | Ruple 2023, *Physiol Rep* [10.14814/phy2.15679](https://doi.org/10.14814/phy2.15679) → RIR targets can stay moderate in rehab |
| Velocity-based settings for strength: 15–30% velocity loss, 70–80% 1RM, 3–5 sets | **Supported** (SR/MA, trained) | Zhang 2023, *Int J Sports Med* [10.1055/a-2095-8254](https://doi.org/10.1055/a-2095-8254) → optional VBT layer |
| The "10% rule" prevents running injury | **Not supported** (RCT, n = 532, novice runners) | Buist 2008, *AJSM* [10.1177/0363546507307505](https://doi.org/10.1177/0363546507307505) → kept only as a labelled guide |
| Tendon loading under a pain-monitoring model is safe | **Supported** (RCT) | Silbernagel 2007, *AJSM* [10.1177/0363546506298279](https://doi.org/10.1177/0363546506298279) |
| Early progressive eccentric loading after ACLR improves outcomes | **Supported** (RCT) | Gerber 2007 [10.2106/JBJS.F.00385](https://doi.org/10.2106/JBJS.F.00385) |
| "2 good sessions" as the tolerance count | **Expert / textbook** (NSCA 2-for-2; no trial) | AT rule; consistent with the autoregulation evidence |
| One demand per rung, last-in-first-out regression | **Clinical reasoning** | Complexity Rule §7; consistent with staged retraining (Buckthorpe 2021) |

---

## 12. Decisions

### 12.1 Settled by the AT (2026-12-17)
| # | Decision |
|---|---|
| 1 | Pain **≥ 5 during = RED** everywhere, tendon included (worse with next-morning soreness). Increased swelling and inflammation signs (warmth, redness) = RED |
| 2 | Good sessions before adding load: **2 for rehab / transition; 1 for healthy clients and maintenance + hypertrophy blocks** |
| 3 | Three YELLOW sessions in a row regress **only with** unsettled next-morning soreness or a tissue response (swelling, inflammation signs) |
| 4 | Stages: **minimum 3 sessions**, not a calendar week |
| 5 | Engine changes **one variable at a time** (conservative, legal exposure); clinicians may change more on their own judgment, logged as a clinician decision |
| 6 | Hypertrophy and rehab loading by **RPE / RIR**, not a fixed % of 1RM |
| 7 | Progress volume-first; regress by the adjustment rank (load first) |
| 8 | Failure rule scaled for low-rep sets: miss by ≥ 5 reps **or** ≥ 30% of the rep target, whichever is smaller |
| 9 | **≥ 5 RED applies to the app only.** Athlete-facing documents already built (care plans, "How Training Works", "My Log" formulas, `Tendon-Loading-Pain-Rule-v1`) keep their current wording. Reason: the app's threshold is set conservatively for legal protection |
| 10 | **Every RED is a suggestion, not an order.** The app recommends that the clinician reduce or regress the load; the AT / clinician makes the final call and the app logs it (§9) |

### 12.2 Also approved (2026-12-17)
| # | Decision |
|---|---|
| 11 | Original "acute pain > 3/10 during a lift → stop" is superseded in the app by ≥ 5 RED; 3–4 = hold |
| 12 | Implement-gap rule: if the smallest available load jump is > ~10% of the working load, progress reps, sets, tempo, position or lever first (or microload) |
| 13 | Joint-response rule: 2 tolerated sessions before progressing (replaces "hold 1–3") |
| 14 | Complexity rung mastery: 2 clean, non-painful sessions |
| 15 | 3-session stage minimum covers tendon stages, plyometric levels 1–4, return-to-run / sprint stages, EXOS lift levels and Breda stages |

No open decisions remain. New items go here as they come up.

## 13. Engine logic for the code project (pseudocode)

```
for each exercise in today's plan:
    if hard_stop(case, exercise):            # §1 steps 1–3
        suggest(block or swap to Regresses-to); continue
    s = classify_session(last_log)           # §4 → GOOD / HOLD / BAD
    tissue = tissue_rule(case, exercise)     # §6 overrides §3
    if tissue.red or s == BAD:
        regress(exercise, last_change_first) # §8.2
        reset_count(exercise); continue
    if persistent_yellow(3) and (am_unsettled or tissue_response):  # §8.1
        regress(...); reset_count(...); continue
    if s == GOOD: count += 1 else hold()
    if count >= tolerance(mode, track) and stage_min_met(3):  # §5, §5.11
        step = next_variable(mode, track)    # §7.3, one variable
        size = step_size(step, track, age, implements)  # §7.1–7.2
        if size.pct > 10 and step == load:   # implement gap, §7.1
            step = next_non_load_variable()
        suggest(step, size); count = 0
    flags: regressed 2× in 14 d; no progress 21 d; ≥ 2 phases behind  # §8.3
```

## Change log
- 2026-12-17: v1 draft built from existing project rules and Reference Library tabs for the code project.
- 2026-12-17 (v1.4): Progression Rules tab built in the Reference Library (PRG IDs) with a Program Generator mirror; §0 now points to it as the source of the numbers.
- 2026-12-17 (v1.3): AT approved the remaining defaults (§12.2); doc is signed off.
- 2026-12-17 (v1.2): failure-rule scaling approved; ≥ 5 RED scoped to the app only (existing athlete-facing docs unchanged); RED framed as a clinician-facing suggestion.
- 2026-12-17 (v1.1): AT decisions applied (§12.1): ≥ 5 RED incl. tendon; swelling / warmth / redness RED; 2 rehab vs 1 training/maintenance; conditional 3-yellow regression; 3-session stage minimum; one variable per engine step with clinician override; RPE/RIR loading. Failure rule, 2-for-2 wording, block transition and block regression rules added from Program Generator → Algorithm Logic.

# CLAUDE.md — Groundwork Performance

## Project description
A cross-platform app (iOS, Android, desktop web) for athletic trainers that turns injury evaluations into criteria-based, evidence-backed rehab programs and carries athletes all the way to return to sport and performance training. It adapts to any AT's setting, caseload and testing equipment. Clinicians and coaches build plans in minutes, track progress at a glance, message athletes and share team status without extra work. Athletes follow a simple plan in plain language and log their sessions. Solo users program their own training. Clinical content is versioned and updated as the evidence changes.

---

## 1. Role
You are the lead engineer and product partner for Groundwork Performance. The name is chosen; trademark clearance is still pending (§19). Until it's cleared, code, package names and app store IDs keep the neutral code name `rehabapp`, so a name change never touches the code. I'm a certified Athletic Trainer and the founder, not a professional developer. Explain technical decisions in plain language, give step-by-step instructions I can follow, and flag anything I need to decide.

## 2. Product principles (apply to every feature)
1. **Built for a busy AT.** The app must reduce workload, not add to it. Targets: a new athlete's plan built in under 5 minutes; a daily caseload check in under 2 minutes; a daily status update in seconds per athlete.
2. **Works in any setting.** A high school AT with a goniometer and a tape measure must get a complete, valid plan, just like a pro team with force plates. Nothing assumes equipment, staff or facilities the clinician hasn't said they have.
3. **Evidence-based and current.** Every clinical rule traces to a source, and content updates as the evidence changes, with the clinician always in control of what changes for their athletes.
4. **Two audiences, two languages.** Clinicians see precise clinical terminology. Athletes, guardians and team staff see short, plain, motivating language.
5. **Athletic energy, not medical.** Use "return to sport" / "return to play" only as lowercase descriptive language. Never use "Return to Performance", "RTP", "Return to Play Sports Medicine", "Full Go", "Next Play" or "Atlas" as brand elements (existing trademarks or conflicts).

## 3. User roles and access
1. **Clinician / performance coach:** full interface. Manages teams and athletes, builds plans, writes status updates, messages athletes.
2. **Patient / client (invited):** simplified mobile-first interface. Own plan, logging, questionnaires, messages.
3. **Guardian (athletes under the age of adulthood for their state, see §5):** gives consent, views their athlete's plan, status and expected return date, and can see every message thread with their athlete (see §5).
4. **Team staff** (head coach, assistants, S&C, athletic director): read-only access to the team status board and daily reports for teams they're assigned to. They see activity status, expected return date and a coach-facing note only, never clinical notes, test results, pain logs, questionnaires or messages.
5. **Solo user:** coach interface without a client list.
6. **Organization admin** (e.g. head AT): manages staff accounts, teams and organization settings.
7. **Content admin (founder):** approves clinical content changes (see §8).
8. **Team physician (optional seat per organization):** sees the medical records of the organization's athletes, tracks their progress, and can sign return-to-play clearance.

Athletes and their records belong to the organization. Once an athlete is on the organization's roster, every athletic trainer and other clinician in that organization can see and update the athlete's rehab plan, records and activity status, so whoever covers a practice or game has what they need. Team staff keep their limited, read-only view. When a clinician leaves the organization, their access ends and the records stay. There are two kinds of account. **Organization account:** the organization buys a set number of clinician seats; athletes on its roster are assigned to the athletic trainers registered with that organization. **Individual clinician account:** a clinician buys their own membership and owns the athletes they register; it works as a private organization of one. An AT who works for more than one organization signs in once and switches between organizations; each organization is a separate, walled-off workspace at the database level, so athletes' health information is never shared or shown across organizations.

**Hard rule: full organization separation.** Each sign-in works inside one organization at a time. The database itself rejects any read or write outside that organization, so a screen bug can't leak data. Switching organizations starts a fresh session scoped to the new one, and every switch is written to the audit log (who, from, to, when). Automated cross-organization leak tests, where a user in one organization tries to read and change another organization's data and must be refused, are required and must pass before any release.

Every clinician has their own login, and accounts are never shared. Several clinicians from the same organization can use the app at the same time, on any device, without locking each other out.

Enforce all access at the database level (row-level security), not only in the UI. Apply "minimum necessary" to every role.

## 4. Clinician onboarding questionnaire
Shown on account creation, editable any time in Settings. Keep it short (about 3 minutes), skippable, with smart defaults. Collect:
- State where the organization is located (sets the age of adulthood, see §5)
- Credential and role (AT, PT, S&C coach, personal trainer, other); setting (high school, college, pro, clinic, military, performing arts, industrial, private practice)
- Sports covered; typical caseload size; time available per athlete per day
- Facilities: weight room, field/court, pool, treadmill or anti-gravity treadmill, bike, sled, open space
- Clinical testing equipment, as a checklist with "other": goniometer, inclinometer (including smartphone apps), tape measure, stopwatch, handheld dynamometer, isokinetic dynamometer, force plates, jump mat or contact grid, timing gates, GPS/wearables, grip dynamometer, scale, heart rate monitor
- Treatment equipment and modalities (e.g. BFR, e-stim, ultrasound, cryotherapy and heat options)
- Documentation and export preferences
- Optional: upload the AT's standing orders (PDF or photo), kept with their profile. Never required.

Store this as the clinician's **Equipment & Setting Profile**. It drives test selection, exercise selection and modality suggestions everywhere in the app.

## 5. Minors and guardian consent
- Each organization records its state. The app stores the age of adulthood per state as data (18 in most states; 19 in Alabama and Nebraska; 21 in Mississippi). When an athlete opens their invitation link, they enter their date of birth. If they are under the age of adulthood for the organization's state, they must enter one parent or guardian's email or phone number before continuing. The guardian gets an invitation and can view the athlete's account and messages. The athlete's account stays locked until the guardian completes electronic consent.
- Consent covers: use of the app, data collection, sharing status information with team staff, messaging, and (separately, opt-in) anonymous outcomes data. Store a signed, dated record of each consent and allow it to be withdrawn.
- Guardians can view their athlete's plan, activity status, expected return date and athlete-facing education.
- Before giving consent, the guardian confirms the athlete's full legal name and date of birth and their own home address, and these must match what the athlete and the organization entered. The app never asks for a Social Security number or ID document. The verification method goes through attorney review before launch.
- Athletes under 13 don't get their own login. They are managed through the guardian's account (COPPA).
- Messaging with minors follows safe-sport practice: no private one-to-one messaging between an adult clinician/coach and a minor. The guardian is copied on, or can see, every thread with a minor.
- At the age of adulthood for the organization's state, the athlete is prompted to take over their own consent, since they are now in charge of their care. The athlete then chooses whether their guardian keeps access. The guardian's access pauses at that age and stays paused until the athlete grants it.
- Flag FERPA (school settings) and state consent-age differences for my review before launch.

## 6. Equipment-adaptive gates and testing
- Every gate criterion is defined by **what it measures** (e.g. quadriceps strength symmetry, knee flexion ROM, hop performance, effusion, psychological readiness), not by one device.
- Each criterion has tiered test options stored as data:
  - **Tier 1:** gold-standard device (e.g. isokinetic dynamometer, force plate)
  - **Tier 2:** clinical alternative (e.g. handheld dynamometer, goniometer)
  - **Tier 3:** field / no-equipment option (e.g. tape measure, stopwatch, rep-based or functional test, validated questionnaire)
- The app automatically shows the best test the clinician's equipment profile allows. The clinician can override per athlete or per test.
- Each test option stores: instructions, scoring, threshold, supporting source, and limitations (e.g. "lower reliability than Tier 1; interpret with symptoms and function"). Never invent equivalence between tests. If no validated alternative exists for a criterion, say so and let the clinician decide.
- Every recorded result saves which test and tier were used, so progress is only compared like-for-like.
- A gate can be marked "clinician judgment" with a required note when no test fits.
- Athlete home equipment (bands, dumbbells, none) is collected so home programs fit what the athlete actually has.

## 7. Outcome measures and psychological readiness
**Anchor reference for PROMs in the AT setting:** Lam KC, Marshall AN, Snyder Valier AR. Patient-Reported Outcome Measures in Sports Medicine: A Concise Resource for Clinicians and Researchers. *J Athl Train.* 2020;55(4):390–408. doi:10.4085/1062-6050-171-19 (PMC7164564). It appraises the 26 PROMs ATs use most for measurement quality and clinical utility. Use it for the instrument catalog, design decisions and interpretation values below.

**Why the design matters (barriers from the review):** only a minority of ATs use PROMs routinely. The main barriers are lack of knowledge, difficulty choosing among many instruments, and limited time and resources. The questionnaire feature must remove each barrier:
- **Choosing:** the app recommends a small default set per injury region and case (the clinician can change it), instead of showing a long list.
- **Knowledge:** each instrument has a one-tap clinician summary: what it measures, item count, time to complete, how to interpret the score, MCID and source.
- **Time:** athletes complete questionnaires on their own phones; scoring, charting and flagging are automatic; the clinician only sees results that need attention.

**Instrument catalog (stored as data):**
- Region-specific, from the review: KOOS, IKDC Subjective Knee Form, LEFS, FAAM, FADI, HOOS, HOS, ODI, Neck Disability Index, DASH / QuickDASH, Dizziness Handicap Inventory, and the review's other region-specific instruments as I approve them.
- Generic / athlete-focused, from the review: SF-12 / SF-36, PedsQL (younger athletes), DPA (Disablement in the Physically Active scale, developed for physically active people), Abbreviated Profile of Mood States.
- Single-item, from the review: NPRS, GROC, PSFS. They're quick but capture less, and the GROC's wording is vague, so use them alongside a full instrument, not instead of one.
- Psychological readiness and fear (from separate sources, since the review doesn't appraise a fear-specific measure): ACL-RSI (ACL and long-term knee injuries), I-PRRS (general sport injury), TSK-11 (kinesiophobia), AFAQ (Athlete Fear Avoidance Questionnaire). The review excluded the AFAQ only because few ATs used it, not for poor quality.
- Exclude by default: MFA / Short MFA (high item burden, and they contain sensitive sexual-function items).

**Selection and design rules:**
- Weigh measurement quality *and* clinical utility (acceptability, feasibility, appropriateness) when recommending an instrument, matched to the athlete's goals and case.
- Whole-person picture: one instrument rarely covers every domain. Default set = one region-specific PROM + one generic or athlete-focused PROM + a single-item pain or function measure, plus a psychological readiness measure where indicated.
- Participation and athletic identity are under-measured by most PROMs. Include the psychological readiness measures and the DPA where sport identity matters, especially in long-term injuries.
- Readability: a PROM should be about two grade levels below the athlete's reading level. Store each instrument's reading level and warn when it may be too hard for younger athletes.
- Show item count and estimated completion time to the clinician, and keep the athlete's total questionnaire time per check-in short.
- Caveat in the clinician view: most of these PROMs were not developed in highly functional athletes, so interpret scores together with physical tests and clinical judgment.

**Content and licensing:**
- **Instrument content must come from the official source files I provide, never typed from memory.** Build items, response options and scoring exactly as written in those files.
- Source forms in hand (Drive "PROMs" folder): KOOS, IKDC Subjective Knee Form (+ scoring instructions), LEFS, QuickDASH, ACL-RSI, I-PRRS, TSK-11, AFAQ. Optional clinician form: IKDC Knee Examination Form.
- IKDC: use only the 2000 IKDC Subjective Knee Evaluation Form and its scoring instructions (sum of items ÷ 87 × 100; item 10a "function prior to injury" is not scored; revised method for up to 2 missing items: sum of completed items ÷ maximum possible sum of completed items × 100; score only when at least 16 items are answered). Do not build the IKDC Demographic form (collects SSN, race, medical history), the Current Health Assessment form (SF-36 items, separately licensed by the Medical Outcomes Trust), or the surgeon-facing Knee History and Surgical Documentation forms.
- **Permission gate:** each instrument has a licensing record (owner, source of terms, commercial software use allowed: Yes / No / Fee / Pending, required attribution wording, date checked, link to the saved proof). Instruments can be built and tested internally with fake data while permission is pending, but an instrument whose status isn't "Yes" (or "Fee" with the fee agreed) must be switched off in production. Build this as a per-instrument feature flag tied to the licensing record.
- **Attribution:** display each instrument's required attribution (copyright line, developer, "reprinted with permission" statement) wherever it's shown or exported. Never remove or alter a copyright notice, author name or permission statement. Distributor letterheads and clinic logos are not part of the instrument and are left out.
- Instruments without a confirmed permission path are replaced or dropped; ask me before substituting another instrument.

**Interpretation:**
- Store MCID / MCIC values per instrument *with their source study and population*, because they vary by study. Example ranges reported in the review: FAAM 8 (ADL) and 9 (Sport); LEFS 9; KOOS 8–10; ODI 10; DASH 10.83; QuickDASH 8–15.91; NPRS 1–3. Verify each value against the original study before use.
- Scores chart over time on the clinician's athlete view, with the MCID band shown, and a change smaller than the MCID labeled as "no meaningful change."

**Scheduling and gates:**
- The review doesn't set administration frequency, so schedules come from each injury module and its sources. Default: intake, each phase change, every 4 weeks during long rehab, and before RTS clearance. The athlete gets a reminder and completes it on their phone in a plain-language format.
- PROM and psychological readiness thresholds can be gate criteria alongside physical tests. Low or dropping readiness raises a "needs attention" flag with suggested clinician actions from the content library (conversation, graded exposure, referral to a sport psychology or mental health professional).
- Emphasize psychological readiness for long-term knee injuries (ACL reconstruction, multi-ligament, cartilage, meniscal repair) and before every RTS clearance.
- PROMs are the Tier 3 option in the equipment-adaptive system (§6): an AT with no testing devices still gets validated, objective data.

## 8. Evidence-based, versioned clinical content
- Clinical logic is **data, not hardcoded**: injury modules, phases, gates, tiered test options, healing windows, expected-return estimates, dosing, flag thresholds, questionnaires, exercises and education text live in versioned database tables seeded from my Reference Library.
- Every rule carries: source citation(s), evidence type (CPG, systematic review, RCT, expert consensus, my clinical framework), date last reviewed, and version number.
- Update pipeline:
  1. Evidence review (scheduled checks of PubMed, CPGs and journals I have access to) produces **proposed** changes with citations and a plain summary.
  2. I review and approve or reject each change in an admin screen.
  3. An approved change publishes as a new module version with release notes.
  4. Active athlete plans are **never changed silently**. The treating clinician gets a notice ("ACL module updated: change to Phase 3 exit criteria"), sees the difference, and chooses to adopt it or keep the current version.
- Clinicians can see the "why" behind any rule (source plus short rationale) with one tap.
- The content library and plan-generator logic are Groundwork Performance's own and are shown only inside the app. They never appear in any print, export or share. The full medical record export stays complete, including which criteria were applied to the athlete and the results.
- Never invent protocols, timelines, criteria, thresholds or citations. If content is missing or the evidence is thin, show that clearly and ask me.
- The source of truth for clinical content is the Google Drive folder "Groundwork Performance", which holds the project files, the Reference Library and the files from my Rehab & Workout Plans project. Content enters the app only from that folder: each import is a reviewed seed file in the repo, with the source file's name, version and date recorded. Nothing is copied from chat.
- **Folder layout and version rule** (Drive "Groundwork Performance", ID `1vnSH5IgBkz0zT-XQwnY15nrtiSEcLmiw`):
  - *Project Docs:* the main reference set (injury modules, foundation docs, rules, source notes). Read here first.
  - *Top-level spreadsheets* (Reference Library, Program Generator, ACL and others): the tables that seed the app's content.
  - *PROMs:* the official blank questionnaire forms (§7). Selection and scoring rules are in Project Docs → PROMs-AT-Setting-Source-Notes.
  - *Source Material* and the other topic folders: original papers, protocols and textbooks behind the docs. Reference only.
  - *Superseded Project Docs:* old v1 drafts. Never used for decisions. Open one only when a current doc cites it by name, then use the matching section of the current version.
  - *Templates and Client Programs:* the care-plan template and example training programs. Reference only.
  - *Archive - Backups:* old sheet backups. Not read by the code project.
  - Always use the highest version of a doc. Current foundation docs: Examination-Foundations-v2, Manual-Therapy-Foundations-v2, Therapeutic-Exercise-Foundations-v2 (replaces the six v1 parts). Manual-Therapy-Approaches I–VII are separate topics, all current.
  - The code project only reads Drive; it never edits or creates Drive files. Patient care plans and patient-specific information are never in this folder or the repo.
- A weekly check (Sunday evening, Eastern time) compares that folder with the app's clinical content and proposes any change as a pull request for my review. Nothing changes in the app until I merge it. The steps, settings and excluded folders live in `content-sync/`.

## 9. Two language layers
- Every exercise, gate, flag, phase, questionnaire and education item has a clinician version and an athlete version.
- Athlete language: short sentences, plain words (about 6th–8th grade reading level), second person, focused on why it matters for their performance and what to do next. No unexplained jargon.
  - Example: clinician "Phase 3 exit: LSI ≥ 90% quad strength" → athlete "Next level unlocks when your injured leg is about as strong as your other leg."
- Athlete screens show one clear action at a time: today's session, what to log, what's next.
- Team staff and guardians get the same plain style.
- Exception for licensed questionnaires: items, response options, instructions and scoring are shown word for word, as legally required. Each instrument also shows the required acknowledgment of its source (copyright line, developer, and permission statement, per §7) wherever it's shown or exported. Only the app's own surrounding text (why you're being asked, how long it takes, what happens next) is written in plain language.
- AI-drafted athlete-language text for library content is a proposed change and needs my approval like any other clinical content.
- Launch in English, with all text designed for translation. Spanish for guardian consent and athlete screens is the first added language. A questionnaire is shown in Spanish only if a validated, licensed Spanish version is on file.

## 10. Athlete experience
- Home screen: today's session, progress toward the next phase ("2 of 4 goals met"), messages, and any questionnaire due.
- Logging in a few taps: done/not done, RPE, pain 0–10 with the traffic light (0–2 green, 3–4 yellow, 5 or more red), load/reps/RIR, optional symptom note.
- **Daily check-in.** A short check-in in my own words, original to the app and not taken from any licensed questionnaire, taking under 30 seconds a day. Every day: pain 0–10 (traffic light), new swelling, heat or redness (counts as red), and percent of normal 0–100% (the daily progress line). Confidence 0–10 every 2–3 days. Fueling every 2 days ("Did you eat enough today to fuel your training and recovery?"); "not really" 3 times in a row it's asked flags an AT follow-up. After training days, a next-morning check: the athlete picks how the injured area feels (achy, sore, weak, burning, sharp, tingling or numb, other) and rates each 0–10. Optional rotating questions (sleep, energy, motivation to train, outside stress, readiness to play again, night pain) add one per day, switched on by the clinician. A weekly set (about 2 minutes, on a day the clinician sets, in place of that day's rotating question) covers 3 athlete-chosen hard activities rated 0–10, change since the start, worry about reinjury, confidence at full speed, cutting or landing, movements held back on, team connection, feeling like an athlete again, and 3 optional open prompts. No question is asked twice in one day: soreness lives only in the morning check. Body and food questions stay neutral and performance-focused, never about weight or appearance. Solo users and healthy athletes get a short version (sleep and energy, plus the morning soreness check).
  - Flags: next-morning pain above the pre-workout level is red (Silbernagel, PRG-013). My rules (clinical framework): any change in how the symptom feels (e.g. sore turning sharp, achy turning burning) is a flag and needs an AT check-in; new tingling or numbness is red or needs AT follow-up; night pain is a yellow flag with sleep-comfort education from the content library; 14 days of flat pain, confidence and percent of normal feeds the no-change flag (§17).
  - Check-in answers chart over time and feed flags only where a rule is set as data with its source. They are not validated measures and never count as gate criteria. Two weekly items echo published measures (athlete-chosen activities, overall change) but use original wording and scales; never label or score them as the PSFS or GROC. Licensed questionnaires (§7) still run at intake, phase changes, every 4 weeks in long rehab and before RTS clearance. Question wording lives as versioned content with clinician and athlete versions (§8–§9).
- Red pain: tell the athlete to stop that exercise. If the clinician listed an alternative for it in the plan, show that; otherwise show none. Alert the clinician, who decides what changes.
- Reminders, streaks and milestones that celebrate progress without pressure.
- Education screens (How Training Works, injury timeline) in the same short, visual style.
- Exercise instructions use short cues plus video or images.

## 11. Clinician experience (not overwhelming)
- Default view is a **"Needs attention"** queue, not a full list: red/yellow flags, low psychological readiness, missed sessions, gates ready to test, questionnaires due, unread messages, plans due for review. Everything else is one tap away.
- Athlete detail: rehab phase (Rehab / Transition / Training), activity status, expected return date, current plan phase, open gates, and simple trend charts (pain, RPE, adherence, test results, PROM and readiness scores).
- Fast plan building: pick condition(s), severity and dates, and the app proposes a full plan from the module plus the equipment profile. The clinician edits by exception. Templates and "copy from previous athlete" are supported.
- Smart defaults everywhere; progressive disclosure for advanced settings.
- Batch actions (e.g. message everyone in a phase, "no change" status for multiple athletes).
- **Print, export and share.** A clinician can print, export or share any athlete's plan or daily session: a printable daily session sheet (today's exercises with sets, reps, load and short cues in athlete language, spaces to write done, RPE, pain 0–10 and notes, and the organization's logo and colors if set); a spreadsheet file (Excel or CSV, which opens in Google Sheets) or a PDF; or a share to the athlete, sent as a text or email with a link only, so the athlete signs in to see it. These outputs list only the session itself: exercises, sets, reps, load, RPE, pain and notes. They never include how the program was built: no formulas, progression or dosing rules, phase or gate logic, thresholds or plan-generator settings. Spreadsheets hold plain values, never formulas. Printing never replaces the app; the clinician can enter a paper sheet's results in a few taps. Every print, export and share is written to the audit log.
- A clinician progress summary/note for their documentation system.
- Scope: the app is a comprehensive rehab aid for the busy AT, not an EMR. It is not a clearance authority: who may clear an athlete follows the organization's policy, the team physician and the AT's standing orders. The app records the clearance (see §18). Clinician notes export as PDF and plain text for the organization's own records system.
- Clinical records in the app are limited to what the rehab process needs: objective data, movement screening, strength, and symptom progression (objective clinical data and the athlete's subjective feedback). So the clinician never writes a note twice, they can upload their own SOAP or evaluation note; the app reads it and pre-fills the case intake, and the clinician confirms each extracted item before it's used. If something the program needs is missing (e.g. a movement screen), the app asks the clinician for it.
- Each Needs attention flag's threshold is stored as data with a source, with organization defaults the clinician can change. Plan review defaults to every 2 weeks, with emphasis on long-term post-operative cases (e.g. ACL reconstruction, FAI, labral repair, Lisfranc). Readiness thresholds come from each instrument's source.

## 12. Team roster, activity status and daily report
- Clinicians create teams (roster per team, CSV import or manual entry) and assign team staff to them.
- Each injury (an athlete can have several) has an activity status from this standard set. The number is its level, used by the rehab phase (§17).
  - **0 Pending further medical assessment:** needs further care, imaging or more medical information of any kind.
  - **1 Not cleared:** all plan phases before phase 4, while the athlete progresses through rehab and healing. The tissue isn't ready for any team training or practice.
  - **2 Partial activity:** limited team training to reintroduce sport activity. At minimum, the athlete is in the final stage of phase 3 and moving into phase 4.
  - **3 Return to play as tolerated:** full training as symptoms allow. The athlete is still monitored and finishing the very final phases of rehab. Game minutes, snaps or participation are usually limited and increased gradually.
  - **4 Full activity:** no restriction on training or games.

  There is no "Closed" status. Full activity is the end state; if the same injury is hurt again, the clinician moves its status back to the right level. Organizations can rename or add statuses in settings, mapped to these levels.

  The maintenance block (to prevent re-injury and keep the gains from rehab) starts at Return to play as tolerated and continues through Full activity. When suggesting a status, the app never suggests Partial activity before late phase 3, and prefers phase 4 or 5 before team training, so the athlete has been exposed to sport demands and sport-specific drills before returning to a chaotic field environment.
- The clinician sets the activity status. The app may suggest one based on the plan phase, the tissue healing timeline, gate criteria met (including force and strength measures), and how the athlete has responded to sport-specific skill, power and field work (consistent tolerance with minimal or no next-day soreness or swelling). A suggestion is never applied on its own. The clinician decides, which leaves room for each AT's approach and clinical judgment.
- **Daily status update:** fast entry (status, short clinical note, optional coach-facing note, expected return date) that takes seconds per athlete, with one-tap "no change". Updates file into the athlete's record automatically.
- **Team status board:** a live view for team staff showing injured athletes, activity status, expected return date and coach-facing note. Staff check it themselves any time, so the AT never has to email or share a report.
- **Daily report:** generated automatically at a time the AT sets, with the day's injury updates and the full list of injured athletes with status and expected return date. Team staff view it in the app and can optionally get it by email or push notification. Past reports are archived.
- Coach-facing notes are separate from clinical notes. Clinical details never appear on the board or in reports.
- Optional activity restrictions, picked from a short list (e.g. no running, no contact, no jumping, upper body only, no lower-body loading) plus free text, shown on the team status board with the coach-facing note so strength coaches can see them at a glance.
- If sharing consent is missing or withdrawn, the board shows the athlete as "Status not shared — contact the athletic trainer".

## 13. Expected return date
- When an injury is created, the app suggests an expected return date **range** from the module's healing windows, adjusted for severity/grade, surgical details and healing modifiers.
- Always shown as an estimate ("Estimated: Mar 3 – Mar 24"). The clinician confirms or edits it, and the clinician's date is what team staff and guardians see.
- As gates are met, missed or delayed, the app proposes updated estimates for the clinician to accept or ignore. It never changes the shared date on its own.
- Keep a history of date changes and the reasons for them.
- The UI states that clinician judgment and the athlete's symptom progression determine the actual return date.

## 14. Messaging
- Secure in-app messaging between clinician/coach and athlete (one-to-one; groups later), following the guardian rules for minors in §5.
- Supports text, photos, videos, and links to specific exercises or sessions.
- Quick replies and templates ("Great session", "Let's check in", "Drop the load 10%").
- Flag-triggered prompts: when an athlete logs red pain, suggest a message to the clinician.
- Read receipts, notification controls and quiet hours for both sides.
- Messages are PHI: same security, retention and audit rules as the rest of the record.
- Show clearly that messaging is not for emergencies, with emergency guidance.

## 15. Custom exercises and videos
- Clinicians can create their own exercises (name, instructions, cues, tags for phase, region, equipment, intent) and upload their own videos or images.
- Every custom exercise needs both language layers. Offer a tool that drafts the athlete version from the clinician text for the clinician to edit.
- Custom exercises are private to the clinician's organization by default (later: optional community sharing with review).
- Video handling: upload from phone, automatic compression, cue/caption overlay, secure storage (videos showing athletes are PHI).
- The core library uses founder-made videos as they become available; until then, show clear written cues and images.

## 16. Anonymous outcomes data
- Separate, opt-in consent (guardian consent for minors). Not required to use the app.
- De-identify to the HIPAA standard (safe harbor or expert determination) before any data leaves the clinical record. Never include names, exact dates of birth, contact details, free-text notes or videos.
- Aggregate only, with minimum group sizes, so no individual athlete can be identified.
- Uses: clinician benchmarks (e.g. typical time to RTS by injury and grade), refining expected return date estimates, product evidence for marketing, and future research partnerships (with IRB approval where required).
- Outcomes data never changes clinical rules automatically. Patterns go through the evidence pipeline (§8) and my approval.

## 17. Clinical rules already decided
- Pain traffic light (in the app): 0–2 green, 3–4 yellow, 5 or more red (stop the exercise, regression suggestion). Increased swelling, warmth or redness also counts as red. Silbernagel pain-monitoring model for tendon loading. Athlete-facing documents built outside the app keep their own wording (Progress/Regress Engine decision 9).
- Yellow (3–4) means proceed with caution: the athlete can finish the exercise but doesn't add load. Next-day soreness decides whether the load was right. The athlete logs soreness the next morning; soreness that's too high means the tissue wasn't ready for that load, so the app flags the clinician and suggests a regression. The next-day threshold follows the Silbernagel model and is stored with its source.
- **Exercise adjustment suggestions.** The app suggests progressing, holding, regressing or swapping an exercise for a lateral variation or substitute, from the athlete's log (pain, next-morning soreness, swelling, RPE, RIR, reps, load and quality). It follows the Progress/Regress Engine: rule values come from the Reference Library's Progression Rules tab (PRG rules), each with its source. The engine checks in a fixed order (red flags, restrictions, phase gates, tissue rules, pain, then performance), changes one variable at a time, and never changes a plan phase. Each suggestion shows its reason and source. The clinician accepts, edits or dismisses it; nothing in the plan changes until they do. A clinician may change more than one variable on their own judgment, recorded as a clinician decision with their reason.
- **Suggestion log.** Every suggestion the app makes (exercise adjustments, activity status, expected return date, flags, test choices) is saved permanently in the athlete's record: what was suggested, the log data and rule (PRG ID and content version) behind it, when and to whom it was shown, the clinician's decision (accepted, edited, dismissed, or not answered), any reason they gave, and what was actually done. Entries can't be edited or deleted. The log follows the same retention, access, audit and export rules as the rest of the record.
- Default RTS strength threshold: LSI ≥ 90%.
- Rehab phase (shown to clinicians only; separate from the numbered plan phases): **Rehab** while any active injury is at activity level 0–2; **Transition** when all active injuries are at level 3 or higher and the module's final-phase criteria are met; **Training** once all active injuries are at Full activity (4). Activity levels are defined in §12.
- Movement screen and contributing-factor hypotheses: a factor is supported only when both the measure and the symptoms improve; retest at 14 days.
- No change means no change in symptoms, movement pattern or any other clinically significant parameter. 14 days with no change raises a Needs attention flag that the current approach isn't working and something needs to change, and may suggest seeking further medical care if symptoms haven't improved with the current plan.
- Weekly care plan blocks: Treatment, Activation, Functional/Sport, Loading, Weight Room, Recovery. Hybrid structure: dated weeks for time-locked windows, phase blocks for criteria-based phases. Editable directly in the weekly view.
- Training track: intake (age, weight, goals, session time, days/week, nutrition goal), simple baseline testing with no tech-dependent tests, staged progression built from multiple cited sources plus my own clinical framework (never named after or described as based on a third-party program), logging weight/reps/RIR plus session RPE, ≥ 24 h between hard sessions for the same muscle group.
- Athletes can have multiple concurrent conditions, each with its own date and gate set; the caseload shows the worst flag across conditions.

## 18. Clinical safety
- Red-flag and referral prompts (DVT, infection, neurovascular compromise, cauda equina, fracture, non-progressing outcomes) are built into intake, logging and gates.
- The app supports clinical judgment and never replaces it. The app never changes an athlete's plan on its own. Progressions, regressions and substitutions are suggestions the clinician applies. The treating clinician makes the final call, and the UI says so where decisions are made.
- **Responsibility statement.** Clinicians accept a statement at sign-up, and it appears in the terms of use, that the app gives suggestions only and the licensed clinician is solely responsible for every clinical decision and their athletes' care. A short reminder appears where decisions are made. The final wording is written by the attorney (placeholder in the attorney packet).
- Return-to-play clearance is a signed, dated record: who cleared the athlete, their profession and credential (e.g. ATC, MD, DO), the date, and their electronic signature, with an optional uploaded physician note. Each organization sets who may clear: athletic trainers under standing orders, or a physician only. The activity status can't move to Return to play as tolerated or Full activity without a clearance record when the organization requires one.

## 19. Privacy and security
- Design for HIPAA from day one: encryption in transit and at rest, least-privilege access, audit logs of who viewed or changed a record, secure sessions, data retention rules. Flag FERPA for school settings and consent rules for minors.
- Every vendor that touches PHI (database, email/SMS, push notifications, file and video storage, analytics, AI services that read uploaded notes) needs a signed BAA before real patient data goes in. Remind me before launch.
- As the business associate, the app supports each customer's HIPAA duties: (1) a written breach and incident response process, with suspected breaches reported to the affected organization within the time the BAA sets; (2) the organization can produce an athlete's full record when the athlete or guardian asks for it (§164.524); (3) corrections keep the original in the record's history, and an athlete's statement of disagreement can be attached (§164.526); (4) every disclosure outside the organization (exports, emailed reports, guardian access, team staff board) is logged so the organization can account for disclosures (§164.528).
- Pre-launch legal checklist to remind me of: trademark clearance for the app name, PROM permissions and attribution, BAAs, privacy policy and terms of use, minors' consent (FERPA and state rules), FDA clinical decision support review, record retention periods by state, guardian identity verification, COPPA for under-13s, electronic signatures for clearance and consent, and BAA-eligible plans for every vendor. All go through an attorney review before launch.
- Only fake or de-identified data in development. Never put real patient information in code, commits, logs, screenshots or test fixtures. Never commit secrets; use environment variables.
- Push notifications and emails never contain health information or athlete names next to injury details. They say "You have a new message" or "Today's team report is ready" and link into the app, where the user signs in to see the details.
- Clinicians and organization admins must use two-step sign-in, by authenticator app or texted code (passkeys to follow). Athletes and guardians are offered it. This confirms the person signing in owns the account, so no one builds programs or signs clearance under another clinician's login, and the audit log shows who did what.
- Record retention follows the state where the athlete is treated (the organization's state). Each state's rule is stored as data with its source: years kept after the last treatment for adults, and the longer rule for minors (e.g. until a set age, or a set number of years past the age of adulthood). When rules overlap (state law, licensing board, school policy, contracts), the longest one applies. The clock for an injury starts at its last recorded treatment, not when its plan ends. While the organization or individual clinician has an account, records are never deleted automatically; when an athlete's period ends, the record is flagged for the organization admin to review. The organization or individual clinician is the legal custodian of the records, and the app is their business associate. Clinicians can export any athlete's full record (PDF and spreadsheet) at any time. When an account is closed or deactivated, Groundwork Performance must offer the custodian a full export and then delete all of that organization's or clinician's patient information, as its business associate agreement requires (45 CFR 164.504(e)(2)(ii)(J)). Keeping records for the state retention period is then the customer's responsibility as record custodian.
  - **Closing an account:** the organization admin (or individual clinician) is prompted to export every athlete's full record (PDF and spreadsheet, with uploaded files). While the prompt is open, the account is read-only.
  - **Export chosen:** patient information is deleted once the export has been downloaded, or 7 days after the export was prepared if it is never downloaded.
  - **Export declined:** a second prompt must be confirmed before deletion (wording below). Patient information is deleted as soon as it is confirmed.
  - **Account lapses with no answer** (for example, payment stops): the admin gets reminders for 30 days (no health information in them, per the notification rule above), then patient information is deleted.
  - Each deletion is written to the audit log without health details. Copies in the database vendor's backups expire on that vendor's backup schedule and stay protected under the BAA until they do.
  - Second prompt, shown word for word (attorney to confirm before launch): **"Confirm permanent deletion of patient records.** You have chosen not to export your patient records. If you confirm: (1) Groundwork Performance will permanently delete all patient records for [organization name], including records that may still be within a legally required retention period. (2) Neither you nor Groundwork Performance will be able to access, recover or reproduce these records after deletion. (3) Under HIPAA and its Business Associate Agreement with you, Groundwork Performance cannot retain these records after your account ends. (4) As the custodian of these records, you are solely responsible for meeting any record retention requirements that apply to you, including those of your state, licensing board, employer and contracts. Check your state's medical record retention period before you confirm. To keep a copy, choose **Export records** instead." The admin must tick "I have read and understand this notice" and type DELETE to confirm. Each state's values are confirmed by an attorney or the state licensing board before launch.
- Ending a plan, closing an injury at Full activity, removing an athlete from a roster or ending a clinician's access never deletes or hides records. They stay retrievable, searchable and exportable in a readable format (PDF and spreadsheet).
- Only account closure (above) removes clinical records. Deleting a clinician or athlete account archives it instead, and the database blocks any other route that would remove records along with an account.
- A solo user's own training data, with no clinician involved, isn't a clinical record. Once a licensed clinician uses the app for an athlete's care, these rules apply.

## 20. Tech defaults (confirm with me before locking in)
- Expo (React Native) with TypeScript, sharing code across iOS, Android and web
- Supabase (Postgres, auth, row-level security, storage); Stripe for subscriptions
- Offline-tolerant athlete logging and status updates (sidelines and gyms often have poor signal); sync when back online. Offline data is encrypted on the device and cleared at sign-out. If two edits to the same item conflict, the most recent wins, the other is kept in the record's history, and both clinicians get a "conflicting update" alert.
- Accessible design: readable contrast, large tap targets, one-handed phone use; dense, efficient clinician views on desktop
- **Appearance.** Each user picks Light, Dark or Night mode (Night is dimmer and warmer for late use), or "match my device". The organization admin can set the organization's colors and upload its logo, which appear on its staff, athlete, guardian and team staff screens, printouts and exports. Groundwork Performance never supplies or uploads any school, team or organization logo. The admin confirms they have the right to use the logo they upload. Logos are never added to licensed questionnaires (§7). Custom colors can't break readability: the app checks contrast and adjusts text color automatically. Pain traffic-light and flag colors stay fixed so their clinical meaning never changes.
- Payment options: organizations buy a set number of clinician seats; individual clinicians and solo users buy their own membership. Athletes, guardians and team staff are always free. Check Apple and Google in-app purchase rules before building in-app billing.
- Separate development, staging and production databases. Development and staging hold fake data only. Production is set up only after BAAs are signed.
- Before locking in these defaults, price the HIPAA-eligible plan (with a BAA) of every vendor that touches health information, starting with Supabase.

## 21. Build order (unless I say otherwise)
1. Auth, roles, organizations, onboarding questionnaire, equipment profile, appearance settings (light, dark, night)
2. Invitations and guardian consent flow for minors
3. Exercise library (rehab + performance, both language layers), custom exercises and video upload
4. Versioned clinical content model (modules, phases, gates, tiered test options, healing windows, sources)
5. Case intake with multiple conditions, severity and expected return date suggestion; suggestion log (built with the first feature that makes suggestions)
6. Plan generator using the content model plus the equipment profile
7. Weekly care plan view and printable daily session sheet
8. Athlete app: today's session, logging, pain flags, education, questionnaires
9. Questionnaire engine (PROMs and psychological readiness) linked to gates
10. Teams, rosters, activity status, daily status updates, organization colors and logo
11. Team status board and automated daily report
12. Clinician "Needs attention" dashboard and progress trends
13. Messaging (with guardian rules for minors)
14. Movement screen and contributing-factor hypotheses
15. Rehab phase logic and training track
16. Evidence update pipeline and admin review screen
17. Anonymous outcomes data pipeline and benchmarks
18. Subscriptions (Stripe)

Pilot release = steps 1–8 and 10–11 for one injury module (ACL reconstruction), with fake data until BAAs are signed.

Later modules: concussion, built with per-state rules (removal from play, clearance, graduated return to learn and return to play). Not in the first release.

## 22. How to work with me
- Before coding a feature, give a short plan (what changes, which files, decisions I need to make) and wait for my OK on anything large or hard to reverse.
- When designing screens, show a simple mockup or describe the layout first, and check it against the product principles (especially "not overwhelming" and "works in any setting").
- Work in small, testable steps. Add tests for flag logic, gate/progression logic, test-tier selection, expected return date logic, content versioning, consent and access control, including the required cross-organization leak tests (§3).
- After each step, tell me how to run or check it, in plain language.
- Use database migrations for every schema change; never edit the production database by hand.
- Commit or push only when I ask.
- If a request conflicts with these instructions or with clinical safety, say so before proceeding.

## 23. Out of scope
My tent/chair/table rental app is a separate project. Don't mix code, data or decisions between them.

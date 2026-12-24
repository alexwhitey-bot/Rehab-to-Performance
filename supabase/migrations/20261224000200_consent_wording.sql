-- Build step 2: consent wording, version 1.
--
-- Word for word from "Draft: consent text" in the founder's attorney review
-- packet (Dec 16, 2026), except the anonymous data choice, which the
-- founder reworded on Dec 24, 2026. The adult wording follows the packet's instruction:
-- the guardian text written to the athlete ("you" instead of "your athlete").
-- DRAFT: attorney_approved stays false until the attorney signs off (§19).
-- The app fills in the words in [brackets].

insert into public.consent_documents (audience, version, title, sections, items, closing, source) values
('guardian', 1, 'Guardian consent',
 '[
 {
  "heading": "What Groundwork Performance is",
  "body": "[Organization name]''s athletic trainers use this app to build and track your athlete''s rehab and training plan. It helps their care. It does not replace their judgment or your athlete''s doctor."
 },
 {
  "heading": "What we collect",
  "body": "Your athlete''s name, date of birth and contact details; their injury; test results like strength and range of motion; the sessions, pain and soreness they log; questionnaires they fill out; messages; and any photos or videos shared in the app."
 },
 {
  "heading": "Who can see it",
  "bullets": [
   "Athletic trainers and other clinicians at [Organization name], so whoever is covering practice or a game has what they need.",
   "The team physician, if [Organization name] has one in the app.",
   "You. You can see your athlete''s plan, status, expected return date and every message with their clinicians.",
   "Coaches and team staff see only whether your athlete can practice or play, any activity restrictions, the expected return date and a short coach note. They never see medical details. (Only if you check the box below.)"
  ],
  "body": "We never sell your athlete''s information. It is never shared with another organization."
 }
]',
 '[
 {
  "kind": "app_use",
  "required": true,
  "label": "Use of the app (required).",
  "text": "I agree to let my athlete use Groundwork Performance and to the collection and use of their information as described above."
 },
 {
  "kind": "messaging",
  "required": false,
  "label": "Messaging (required to use messaging).",
  "text": "I agree to let my athlete message their clinicians in the app. I understand I can see every message, and that clinicians never message my athlete privately. Messaging is not for emergencies. In an emergency, call 911."
 },
 {
  "kind": "status_sharing",
  "required": false,
  "label": "Sharing status with coaches.",
  "text": "I agree to let [Organization name] share my athlete''s activity status, restrictions, expected return date and coach note with their coaches and team staff. If I don''t check this, coaches will see \"Status not shared — contact the athletic trainer.\""
 },
 {
  "kind": "outcomes_data",
  "required": false,
  "label": "Anonymous research and marketing data (optional).",
  "text": "I agree to let Groundwork Performance use my athlete''s information anonymously for research and marketing purposes. All identifying and personal information will be removed before any data is shared. This information will be used to improve rehab protocols and track return timelines. This does not affect any portion or quality of my athlete''s care."
 }
]',
 '[
 {
  "heading": "Changing your mind",
  "body": "You can withdraw any of these choices at any time in Settings. Withdrawing doesn''t erase records already made; [Organization name] must keep them for the time required by your state''s law."
 },
 {
  "heading": "Signing electronically",
  "body": "By typing your name below, you agree to sign this electronically and to get records of it electronically. You can download a copy at any time."
 }
]',
 'Attorney review packet draft, 2026-12-16 (not yet reviewed by an attorney)'),
('athlete_minor', 1, 'Athlete agreement',
 '[
 {
  "body": "Your athletic trainer will use this app to build your plan and track how you''re doing. You''ll log your sessions, your pain and how you feel. Your parent or guardian can see your plan and your messages. Coaches only see whether you can practice or play, never your medical details. Messaging isn''t for emergencies. In an emergency, call 911."
 }
]',
 '[
 {
  "kind": "athlete_agreement",
  "required": true,
  "label": "",
  "text": "I understand and agree to use the app."
 }
]',
 '[]',
 'Attorney review packet draft, 2026-12-16 (not yet reviewed by an attorney)'),
('athlete_adult', 1, 'Your consent',
 '[
 {
  "heading": "What Groundwork Performance is",
  "body": "[Organization name]''s athletic trainers use this app to build and track your rehab and training plan. It helps your care. It does not replace their judgment or your doctor."
 },
 {
  "heading": "What we collect",
  "body": "Your name, date of birth and contact details; your injury; test results like strength and range of motion; the sessions, pain and soreness you log; questionnaires you fill out; messages; and any photos or videos shared in the app."
 },
 {
  "heading": "Who can see it",
  "body": "We never sell your information. It is never shared with another organization.",
  "bullets": [
   "Athletic trainers and other clinicians at [Organization name], so whoever is covering practice or a game has what they need.",
   "The team physician, if [Organization name] has one in the app.",
   "Coaches and team staff see only whether you can practice or play, any activity restrictions, the expected return date and a short coach note. They never see medical details. (Only if you check the box below.)"
  ]
 }
]',
 '[
 {
  "kind": "app_use",
  "required": true,
  "label": "Use of the app (required).",
  "text": "I agree to use Groundwork Performance and to the collection and use of my information as described above."
 },
 {
  "kind": "messaging",
  "required": false,
  "label": "Messaging (required to use messaging).",
  "text": "I agree to message my clinicians in the app. Messaging is not for emergencies. In an emergency, call 911."
 },
 {
  "kind": "status_sharing",
  "required": false,
  "label": "Sharing status with coaches.",
  "text": "I agree to let [Organization name] share my activity status, restrictions, expected return date and coach note with my coaches and team staff. If I don''t check this, coaches will see \"Status not shared — contact the athletic trainer.\""
 },
 {
  "kind": "outcomes_data",
  "required": false,
  "label": "Anonymous research and marketing data (optional).",
  "text": "I agree to let Groundwork Performance use my information anonymously for research and marketing purposes. All identifying and personal information will be removed before any data is shared. This information will be used to improve rehab protocols and track return timelines. This does not affect any portion or quality of my care."
 }
]',
 '[
 {
  "heading": "Changing your mind",
  "body": "You can withdraw any of these choices at any time in Settings. Withdrawing doesn''t erase records already made; [Organization name] must keep them for the time required by your state''s law."
 },
 {
  "heading": "Signing electronically",
  "body": "By typing your name below, you agree to sign this electronically and to get records of it electronically. You can download a copy at any time."
 }
]',
 'Attorney review packet draft, 2026-12-16 (not yet reviewed by an attorney)'),
('takeover', 1, 'Take over your own consent',
 '[
 {
  "body": "You''re now [age], which makes you an adult in [State], so you''re in charge of your own care. Please review your choices below and sign to take over your consent."
 },
 {
  "heading": "What Groundwork Performance is",
  "body": "[Organization name]''s athletic trainers use this app to build and track your rehab and training plan. It helps your care. It does not replace their judgment or your doctor."
 },
 {
  "heading": "What we collect",
  "body": "Your name, date of birth and contact details; your injury; test results like strength and range of motion; the sessions, pain and soreness you log; questionnaires you fill out; messages; and any photos or videos shared in the app."
 },
 {
  "heading": "Who can see it",
  "body": "We never sell your information. It is never shared with another organization.",
  "bullets": [
   "Athletic trainers and other clinicians at [Organization name], so whoever is covering practice or a game has what they need.",
   "The team physician, if [Organization name] has one in the app.",
   "Coaches and team staff see only whether you can practice or play, any activity restrictions, the expected return date and a short coach note. They never see medical details. (Only if you check the box below.)"
  ]
 }
]',
 '[
 {
  "kind": "guardian_access",
  "required": false,
  "label": "Keep my parent or guardian''s access.",
  "text": "If you check this, [Guardian name] can still see your plan, status and messages. You can turn this off any time."
 },
 {
  "kind": "app_use",
  "required": true,
  "label": "Use of the app (required).",
  "text": "I agree to use Groundwork Performance and to the collection and use of my information as described above."
 },
 {
  "kind": "messaging",
  "required": false,
  "label": "Messaging (required to use messaging).",
  "text": "I agree to message my clinicians in the app. Messaging is not for emergencies. In an emergency, call 911."
 },
 {
  "kind": "status_sharing",
  "required": false,
  "label": "Sharing status with coaches.",
  "text": "I agree to let [Organization name] share my activity status, restrictions, expected return date and coach note with my coaches and team staff. If I don''t check this, coaches will see \"Status not shared — contact the athletic trainer.\""
 },
 {
  "kind": "outcomes_data",
  "required": false,
  "label": "Anonymous research and marketing data (optional).",
  "text": "I agree to let Groundwork Performance use my information anonymously for research and marketing purposes. All identifying and personal information will be removed before any data is shared. This information will be used to improve rehab protocols and track return timelines. This does not affect any portion or quality of my care."
 }
]',
 '[
 {
  "heading": "Changing your mind",
  "body": "You can withdraw any of these choices at any time in Settings. Withdrawing doesn''t erase records already made; [Organization name] must keep them for the time required by your state''s law."
 },
 {
  "heading": "Signing electronically",
  "body": "By typing your name below, you agree to sign this electronically and to get records of it electronically. You can download a copy at any time."
 }
]',
 'Attorney review packet draft, 2026-12-16 (not yet reviewed by an attorney)');

-- Demo review items for building and testing the inbox and review screen.
--
-- Local development only. Adds four review items to the demo school (the
-- organisation that owns the "TM PPL EASA rev6" manual), plus one completed
-- EASA check so Home leaves the first-run checklist:
--   1. High risk, strong match, draft ready          (FCL.210.A flight hours)
--   2. Low confidence match, draft ready             (progress checks)
--   3. No matching manual section, draft ready       (Part-MED)
--   4. Still being drafted, no draft yet             (Part-ORA)
--
-- Safe to run more than once: fixed ids, ON CONFLICT DO NOTHING.
-- To remove:  delete from proposed_updates where id::text like '5eed0000-%';
--             delete from reg_changes      where id::text like '5eed0000-%';
--             delete from ai_findings      where id::text like '5eed0000-%';
--             delete from rss_items        where id::text like '5eed0000-%';
--             delete from reg_documents    where id::text like '5eed0000-%';
--             delete from pipeline_runs    where id::text like '5eed0000-%';

do $$
declare
  v_org uuid;
  v_book uuid;
  v_hours uuid;
  v_checks uuid;
begin
  select f.organization_id, f.id into v_org, v_book
  from flightbooks f
  where f.name ilike 'TM PPL EASA rev6%'
  order by f.created_at
  limit 1;

  if v_org is null then
    raise notice 'Demo manual "TM PPL EASA rev6" not found; no demo review items added.';
    return;
  end if;

  select id into v_hours from flightbook_sections
  where flightbook_id = v_book and body ilike '%at least 45 hours of flight instruction%' limit 1;
  select id into v_checks from flightbook_sections
  where flightbook_id = v_book and body ilike '%A progress check is done twice per course%' limit 1;

  -- EASA documents
  insert into reg_documents (id, organization_id, title, reg_number, part, url) values
    ('5eed0000-0000-4000-8000-0000000000d1', v_org, 'Part-FCL Subpart C: PPL(A)', 'FCL.210.A', 'Part-FCL', 'https://www.easa.europa.eu/en/document-library/easy-access-rules/easy-access-rules-aircrew-regulation-eu-no-11782011'),
    ('5eed0000-0000-4000-8000-0000000000d2', v_org, 'Part-ORA Subpart ATO', 'ORA.ATO.130', 'Part-ORA', 'https://www.easa.europa.eu/en/document-library/easy-access-rules/easy-access-rules-aircrew-regulation-eu-no-11782011'),
    ('5eed0000-0000-4000-8000-0000000000d3', v_org, 'Part-MED Subpart B', 'MED.B.001', 'Part-MED', 'https://www.easa.europa.eu/en/document-library/easy-access-rules/easy-access-rules-medical-requirements-air-crew')
  on conflict (id) do nothing;

  -- What EASA published
  insert into rss_items (id, organization_id, external_id, title, summary, link, category, published_at) values
    ('5eed0000-0000-4000-8000-0000000000a1', v_org, 'seed-fcl-210', 'Amendment to FCL.210.A: PPL(A) experience requirements',
     'EASA amends FCL.210.A. At least 3 of the 10 hours of supervised solo flight time must now be flown in the 90 days before the skill test.',
     'https://www.easa.europa.eu/en/newsroom-and-events/news', 'Aircrew', now() - interval '2 days'),
    ('5eed0000-0000-4000-8000-0000000000a2', v_org, 'seed-ora-130', 'ORA.ATO.130 guidance on progress checks updated',
     'New AMC to ORA.ATO.130 describes how ATOs record progress checks, including who may conduct them.',
     'https://www.easa.europa.eu/en/newsroom-and-events/news', 'Training', now() - interval '4 days'),
    ('5eed0000-0000-4000-8000-0000000000a3', v_org, 'seed-med-b-001', 'Part-MED: LAPL and Class 2 medical validity clarified',
     'EASA clarifies how long a Class 2 medical certificate stays valid for applicants over 40.',
     'https://www.easa.europa.eu/en/newsroom-and-events/news', 'Medical', now() - interval '6 days'),
    ('5eed0000-0000-4000-8000-0000000000a4', v_org, 'seed-ora-ato-safety', 'ORA.ATO.210 safety management for ATOs',
     'Updated AMC on safety management systems for small approved training organisations.',
     'https://www.easa.europa.eu/en/newsroom-and-events/news', 'Safety', now() - interval '1 day')
  on conflict (id) do nothing;

  -- What the AI made of it
  insert into ai_findings (id, organization_id, rss_item_id, impact, confidence, mapped_section, status, category, summary) values
    ('5eed0000-0000-4000-8000-0000000000f1', v_org, '5eed0000-0000-4000-8000-0000000000a1', 'High', 'High', 'B:2 Course entry and experience requirements', 'Ready', 'aircrew',
     'Solo hours now have a recency rule. Your manual lists the 10 solo hours but says nothing about when they must be flown.'),
    ('5eed0000-0000-4000-8000-0000000000f2', v_org, '5eed0000-0000-4000-8000-0000000000a2', 'Medium', 'Low', '(A) Progress checks', 'Ready', 'training',
     'The new guidance may change who can sign a progress check. The match to your manual is uncertain.'),
    ('5eed0000-0000-4000-8000-0000000000f3', v_org, '5eed0000-0000-4000-8000-0000000000a3', 'Medium', 'Medium', 'General', 'Ready', 'medical',
     'Medical validity is clarified. Your training manual has no section on medical certificates.'),
    ('5eed0000-0000-4000-8000-0000000000f4', v_org, '5eed0000-0000-4000-8000-0000000000a4', 'Low', 'Medium', 'Safety routines', 'Analyzed', 'safety',
     'Safety management guidance for small ATOs.')
  on conflict (id) do nothing;

  insert into reg_changes (id, organization_id, reg_document_id, section_ref, change_type, diff_text, ai_finding_id, reg_part) values
    ('5eed0000-0000-4000-8000-0000000000c1', v_org, '5eed0000-0000-4000-8000-0000000000d1', 'FCL.210.A(a)(2)', 'amended',
     'FCL.210.A(a)(2) now requires at least 3 of the 10 hours of supervised solo flight time to be completed within the 90 days before the skill test.',
     '5eed0000-0000-4000-8000-0000000000f1', 'Part-FCL'),
    ('5eed0000-0000-4000-8000-0000000000c2', v_org, '5eed0000-0000-4000-8000-0000000000d2', 'AMC1 ORA.ATO.130', 'new_guidance',
     'Progress checks must be conducted by an instructor who did not give the student most of their dual instruction in that phase.',
     '5eed0000-0000-4000-8000-0000000000f2', 'Part-ORA'),
    ('5eed0000-0000-4000-8000-0000000000c3', v_org, '5eed0000-0000-4000-8000-0000000000d3', 'MED.A.045', 'clarification',
     'Class 2 medical certificates for pilots aged 40 or over are valid for 24 months, and for 12 months from age 50.',
     '5eed0000-0000-4000-8000-0000000000f3', 'Part-MED'),
    ('5eed0000-0000-4000-8000-0000000000c4', v_org, '5eed0000-0000-4000-8000-0000000000d2', 'AMC1 ORA.ATO.210', 'new_guidance',
     'Small ATOs may run a simplified safety management system.',
     '5eed0000-0000-4000-8000-0000000000f4', 'Part-ORA')
  on conflict (id) do nothing;

  -- Review items
  insert into proposed_updates (id, organization_id, reg_change_id, flightbook_section_id, classification, risk_level, ai_rationale, ai_suggested_text, confidence_score, status, ai_generated_at)
  select '5eed0000-0000-4000-8000-0000000000e1'::uuid, v_org, '5eed0000-0000-4000-8000-0000000000c1'::uuid, v_hours, 'mandatory', 'high',
    'This section copies the FCL.210.A experience requirements word for word, including the 10 hours of supervised solo flight time that the amendment changes.',
    replace(body,
      '(2)10 hours of supervised solo flight time, including',
      '(2)10 hours of supervised solo flight time, at least 3 of which shall have been completed within the 90 days preceding the skill test, including'),
    88, 'pending', now() - interval '2 days'
  from flightbook_sections where id = v_hours
  on conflict (id) do nothing;

  insert into proposed_updates (id, organization_id, reg_change_id, flightbook_section_id, classification, risk_level, ai_rationale, ai_suggested_text, confidence_score, status, ai_generated_at)
  select '5eed0000-0000-4000-8000-0000000000e2'::uuid, v_org, '5eed0000-0000-4000-8000-0000000000c2'::uuid, v_checks, 'recommended', 'medium',
    'This section says who completes progress checks. The new guidance may restrict that, but it is guidance rather than a rule, so the match is uncertain.',
    replace(body,
      'completed by HT, CFI or designee.',
      'completed by HT, CFI or designee. The person conducting the progress check shall not be the instructor who gave the student most of their dual instruction in that phase.'),
    34, 'pending', now() - interval '4 days'
  from flightbook_sections where id = v_checks
  on conflict (id) do nothing;

  insert into proposed_updates (id, organization_id, reg_change_id, flightbook_section_id, classification, risk_level, ai_rationale, ai_suggested_text, confidence_score, status, ai_generated_at, created_at)
  values ('5eed0000-0000-4000-8000-0000000000e3', v_org, '5eed0000-0000-4000-8000-0000000000c3', null, 'watchlist', 'medium',
    'Medical certificate validity affects when students can fly solo, but your training manual has no section about medical certificates.',
    'Medical certificates
Students shall hold a valid Class 2 or LAPL medical certificate before their first solo flight. A Class 2 certificate is valid for 60 months until age 40, 24 months from age 40, and 12 months from age 50.',
    52, 'pending', now() - interval '6 days', now() - interval '6 days')
  on conflict (id) do nothing;

  insert into proposed_updates (id, organization_id, reg_change_id, flightbook_section_id, classification, risk_level, ai_rationale, ai_suggested_text, confidence_score, status)
  values ('5eed0000-0000-4000-8000-0000000000e4', v_org, '5eed0000-0000-4000-8000-0000000000c4', null, 'watchlist', 'low',
    'Safety management guidance for small ATOs.', null, 60, 'pending')
  on conflict (id) do nothing;

  -- One finished EASA check, so Home shows the working view instead of first run.
  insert into pipeline_runs (id, organization_id, started_at, finished_at, status, items_processed, changes_found)
  values ('5eed0000-0000-4000-8000-0000000000b1', v_org, now() - interval '3 hours', now() - interval '3 hours' + interval '2 minutes', 'completed', 4, 4)
  on conflict (id) do nothing;
end $$;

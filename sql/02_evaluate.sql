-- 02_evaluate.sql : score the cleaning step against the hidden answer key (eval.answer_key)

WITH expected AS (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'duplicate_ticket'),
     found    AS (SELECT ticket_no FROM cleaned.duplicate_tickets)
SELECT 'duplicate tickets' AS check_name,
       (SELECT count(*) FROM expected) AS planted,
       (SELECT count(*) FROM found) AS detected,
       (SELECT count(*) FROM found WHERE ticket_no IN (SELECT ticket_no FROM expected)) AS correct,
       round(100.0 * (SELECT count(*) FROM found WHERE ticket_no IN (SELECT ticket_no FROM expected)) / NULLIF((SELECT count(*) FROM found),0), 1) AS precision_pct,
       round(100.0 * (SELECT count(*) FROM found WHERE ticket_no IN (SELECT ticket_no FROM expected)) / NULLIF((SELECT count(*) FROM expected),0), 1) AS recall_pct
UNION ALL
SELECT 'plate typos corrected',
       (SELECT count(*) FROM eval.answer_key WHERE fault_type = 'plate_typo'),
       (SELECT count(*) FROM cleaned.tickets_flagged WHERE plate_match_method IN ('normalised','fuzzy')),
       (SELECT count(*) FROM cleaned.tickets_flagged t WHERE plate_match_method IN ('normalised','fuzzy')
          AND t.ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'plate_typo')),
       round(100.0 * (SELECT count(*) FROM cleaned.tickets_flagged t WHERE plate_match_method IN ('normalised','fuzzy')
          AND t.ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'plate_typo'))
          / NULLIF((SELECT count(*) FROM cleaned.tickets_flagged WHERE plate_match_method IN ('normalised','fuzzy')),0), 1),
       round(100.0 * (SELECT count(*) FROM cleaned.tickets_flagged t WHERE plate_match_method IN ('normalised','fuzzy')
          AND t.ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'plate_typo'))
          / NULLIF((SELECT count(*) FROM eval.answer_key WHERE fault_type = 'plate_typo'),0), 1)
UNION ALL
SELECT 'late tickets flagged',
       (SELECT count(*) FROM eval.answer_key WHERE fault_type = 'late_ticket'),
       (SELECT count(*) FROM cleaned.tickets_flagged WHERE is_late),
       (SELECT count(*) FROM cleaned.tickets_flagged WHERE is_late AND ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'late_ticket')),
       round(100.0 * (SELECT count(*) FROM cleaned.tickets_flagged WHERE is_late AND ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'late_ticket')) / NULLIF((SELECT count(*) FROM cleaned.tickets_flagged WHERE is_late),0), 1),
       round(100.0 * (SELECT count(*) FROM cleaned.tickets_flagged WHERE is_late AND ticket_no IN (SELECT ticket_no FROM eval.answer_key WHERE fault_type = 'late_ticket')) / NULLIF((SELECT count(*) FROM eval.answer_key WHERE fault_type = 'late_ticket'),0), 1);

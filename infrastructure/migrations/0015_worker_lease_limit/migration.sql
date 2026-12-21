-- Preserve one current lease and return surplus work from older releases to the bounded queue.
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY worker_id ORDER BY expires DESC NULLS LAST, created_at,id
  ) AS position FROM worker_review WHERE state='RUNNING'
)
UPDATE worker_review r
SET state=CASE WHEN attempt>=3 THEN 'FAILED' ELSE 'QUEUED' END,lease=null,expires=null
FROM ranked WHERE r.id=ranked.id AND ranked.position>1;

CREATE UNIQUE INDEX worker_single_running_review ON worker_review(worker_id) WHERE state='RUNNING';

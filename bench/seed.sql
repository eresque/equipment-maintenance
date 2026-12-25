-- This guard is only present in the disposable benchmark database.
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
SELECT count(*) FROM pg_stat_statements;
BEGIN;
DO $$ BEGIN
 IF (SELECT count(*) FROM requests) <> 1 OR NOT EXISTS(SELECT 1 FROM requests WHERE id=107 AND status='new')
 THEN RAISE EXCEPTION 'Expected a fresh benchmark project'; END IF;
END $$;
INSERT INTO accounts (login,name,role,password_hash,site_id)
 SELECT 'bench'||n,'Диспетчер '||n,'dispatcher',password_hash,1
 FROM accounts CROSS JOIN generate_series(1,20) n WHERE id=31;
INSERT INTO requests(id,equipment_id,author_id,status,description,priority,technician_id,category_id,due_at,version,created_at)
SELECT n,CASE n%3 WHEN 0 THEN 7 WHEN 1 THEN 8 ELSE 9 END,
 CASE WHEN n%3=2 THEN 12 ELSE 11 END,
 (ARRAY['new','assigned','working','working','review','closed','closed','closed','closed','cancelled'])[n%10+1],
 'Проверить привод и крепления узла '||n,
 CASE WHEN n%10 BETWEEN 1 AND 8 THEN (ARRAY['low','medium','high'])[n%3+1] END,
 CASE WHEN n%10 BETWEEN 1 AND 8 THEN 21+n%2 END,
 CASE WHEN n%10 BETWEEN 1 AND 8 THEN 3 END,
 CASE WHEN n%10 BETWEEN 1 AND 8 THEN
 (CASE WHEN n%7=0 THEN '2020-01-01' ELSE '2037-01-01' END)::timestamptz+interval '1 minute'*(n%1000) END,
 (ARRAY[1,2,3,3,4,5,5,5,5,2])[n%10+1],
 '2019-12-01 06:00:00+00'::timestamptz+interval '1 minute'*n
FROM generate_series(1001,10999) n;
INSERT INTO request_events(request_id,actor_id,action,previous_status,next_status,occurred_at,version,reason)
SELECT id,CASE WHEN v=1 OR status='cancelled' THEN author_id WHEN v IN (3,4) THEN technician_id ELSE 31 END,
 CASE WHEN status='cancelled' AND v=2 THEN 'cancel' ELSE (ARRAY['create','assign','start','submit','accept'])[v] END,
 (ARRAY[NULL,'new','assigned','working','review'])[v],
 CASE WHEN status='cancelled' AND v=2 THEN 'cancelled' ELSE (ARRAY['new','assigned','working','review','closed'])[v] END,
 created_at+(v-1)*interval '1 hour',v,CASE WHEN status='cancelled' AND v=2 THEN 'Дубль' END
FROM requests CROSS JOIN LATERAL generate_series(1,version) v WHERE id>=1001;
INSERT INTO work_log(request_id,author_id,version,created_at,kind,text)
SELECT request_id,actor_id,version,occurred_at,'result','Крепление проверено'
FROM request_events WHERE action='submit';
SELECT setval('requests_id_seq',max(id)) FROM requests;
COMMIT;
VACUUM ANALYZE requests;
VACUUM ANALYZE request_events;
VACUUM ANALYZE work_log;
SELECT status,count(*) FROM requests GROUP BY status ORDER BY status;

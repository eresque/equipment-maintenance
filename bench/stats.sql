SELECT calls, rows, round(mean_exec_time::numeric,4) AS mean_ms,
       shared_blks_hit, shared_blks_read, regexp_replace(query,'[[:space:]]+',' ','g') AS sql
FROM pg_stat_statements
WHERE (query ILIKE 'select%' OR query ILIKE 'with%') AND calls>100
ORDER BY calls DESC;

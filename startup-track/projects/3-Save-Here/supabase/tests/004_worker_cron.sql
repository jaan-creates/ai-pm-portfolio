begin;
select plan(11);
select ok(exists(select 1 from pg_extension where extname='pg_cron'), 'Cron extension installed');
select ok(exists(select 1 from pg_extension where extname='pg_net'), 'HTTP extension installed');
select ok(to_regprocedure('save_here_private.invoke_enrichment_worker()') is not null, 'Scheduler entry point exists');
select ok(not has_function_privilege('anon','save_here_private.invoke_enrichment_worker()','EXECUTE'), 'Anon cannot invoke scheduler');
select ok(not has_function_privilege('authenticated','save_here_private.invoke_enrichment_worker()','EXECUTE'), 'Users cannot invoke scheduler');
select throws_ok('select save_here_private.invoke_enrichment_worker()', '55000', 'Worker scheduler is not configured', 'Missing Vault config prevents outbound request');
select is((select schedule from cron.job where jobname='save-here-enrichment'), '*/5 * * * *', 'Five minute schedule');
select is((select active from cron.job where jobname='save-here-enrichment'), false, 'Scheduler starts disabled pending deployed-worker verification');
select ok(position('https://save-here.vercel.app/api/jobs/process' in pg_get_functiondef('save_here_private.invoke_enrichment_worker()'::regprocedure)) > 0, 'Scheduler only accepts the canonical production endpoint');
select ok(position('Bearer ' in pg_get_functiondef('save_here_private.invoke_enrichment_worker()'::regprocedure)) > 0, 'Canonical scheduler retains bearer authentication');
do $$ begin
  perform vault.create_secret(repeat('s',32), 'save_here_worker_secret');
  perform vault.create_secret('https://example.invalid/api/jobs/process', 'save_here_worker_url');
end $$;
select throws_ok('select save_here_private.invoke_enrichment_worker()', '55000', 'Worker scheduler is not configured', 'Arbitrary worker destinations are rejected before any request');
select * from finish();
rollback;

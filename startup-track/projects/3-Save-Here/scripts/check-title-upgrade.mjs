import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

// This regression can reach only the explicitly named local Docker container.
const config = readFileSync("supabase/config.toml", "utf8");
if (!config.includes('project_id = "save-recall"')) throw new Error("Unexpected local test project");
function cli(args) {
  const result = spawnSync(process.platform === "win32" ? "supabase.exe" : "supabase", args, { stdio: "inherit", shell: false });
  if (result.status !== 0) throw new Error(`Local migration command failed: ${args[0]} ${args[1]}`);
}
function sql(query) {
  const result = spawnSync("docker", ["exec", "-i", "supabase_db_save-recall", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { input: query, encoding: "utf8", shell: false });
  if (result.status !== 0) { console.error(result.stderr); throw new Error("Local legacy-title assertion failed"); }
}
cli(["db", "reset", "--version", "20261203111746", "--no-seed"]);
sql(`
insert into public.user_invites(email) values ('legacy-title@example.invalid');
insert into auth.users(id,email,raw_app_meta_data) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','legacy-title@example.invalid','{"provider":"google"}');
insert into public.items(id,owner_id,input_type,title,title_source,ai_metadata) values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','url',repeat('legacyword ',35),'source','{}'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','url',repeat('editedword ',35),'user','{"original_title":"First original"}');
`);
cli(["migration", "up"]);
sql(`do $$ begin
if (select title from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3') <> public.compact_saved_title(repeat('legacyword ',35)) then raise exception 'Title was not compacted'; end if;
if (select ai_metadata->>'original_title' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3') <> repeat('legacyword ',35) then raise exception 'Original lost'; end if;
if (select title_source from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4') <> 'user' then raise exception 'User provenance changed'; end if;
if (select ai_metadata->>'original_title' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4') <> 'First original' then raise exception 'Earlier original overwritten'; end if;
if (select ai_metadata->>'title_before_compaction' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4') <> repeat('editedword ',35) then raise exception 'Current legacy title lost'; end if;
end $$;`);
console.log("Legacy source/user title migration and original preservation passed.");

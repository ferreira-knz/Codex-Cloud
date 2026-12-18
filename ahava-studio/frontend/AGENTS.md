<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- SKILL.md is the operating guide and docs/ESTRUTURA.md the source of canonical names (tables, buckets, functions, routes); read them before backend or page work. Why: the owner's spec package defines the build order and invariants.
- The owner's Supabase project is the live database and is managed outside Lovable: never run SQL, migrations or bucket changes from here, and never reapply db/schemas.sql (an outdated copy, kept for column names only). Never invent tables or columns. Why: the owner installed and hardened the schema separately.
- Automation backend (Telegram, AI editing, Imoview, cron) is always Supabase Edge Functions, never TanStack server functions or /api routes; TanStack Start serves the UI only. Why: owner's decision, per SKILL.md.
- Auth is Supabase Auth, invite-only: no sign-up UI, magic link with shouldCreateUser:false. Sign-in is /login; links finish in /auth/callback (also handled at /), then /definir-senha for invite and recovery. Why: PRS/SKILL.md.
- Protected pages live under src/routes/_authenticated/ and need a session AND a row in public.profiles (src/lib/auth/access.ts); the role is read from that row, never from user_metadata. The UI never creates or changes profiles. Why: access is granted only by the owner in Supabase.
- supabase-js runs with detectSessionInUrl:false; only AuthCallback consumes URL tokens, and only one onAuthStateChange listener exists (in __root.tsx). Why: one controlled, testable entry for links.
- Supabase access in the browser goes through src/lib/supabase.ts (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY). Why: single client for the owner's Supabase project.
- UI copy is Brazilian Portuguese. Why: SKILL.md.
- Editing-standard writes use only the owner's save_editing_standard and activate_editing_standard RPCs, with server authorization and atomic immutability enforced by Codex; no direct table-write fallback or AI calls. Why: the owner keeps rule approval separate from processing and billing.

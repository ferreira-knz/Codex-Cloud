import { createHandler } from './handler.mjs';
Deno.serve(createHandler({
 secret:Deno.env.get('TELEGRAM_WEBHOOK_SECRET'),
 url:Deno.env.get('SUPABASE_URL'),
 serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
}));

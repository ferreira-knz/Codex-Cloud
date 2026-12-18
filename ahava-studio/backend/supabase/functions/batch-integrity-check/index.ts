import {Image} from 'npm:imagescript@4.4.2';
import {createHandler} from './handler.mjs';
Deno.serve(createHandler({url:Deno.env.get('SUPABASE_URL'),serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')},(bytes,options)=>Image.decode(bytes,options)));

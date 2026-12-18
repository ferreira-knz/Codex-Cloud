// Registration completed. Operational bootstrap capability retired.
Deno.serve(() => Response.json({ok:false,code:'RETIRED'},{status:410,headers:{'cache-control':'no-store'}}));

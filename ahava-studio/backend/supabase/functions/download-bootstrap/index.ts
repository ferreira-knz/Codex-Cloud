// Operational installation finished. No capability or credential access remains.
Deno.serve(() => Response.json({ok:false,code:'RETIRED'}, {
  status:410, headers:{'cache-control':'no-store'},
}));

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler as closer} from '../supabase/functions/batch-closer/handler.mjs';
import {createHandler as dispatcher} from '../supabase/functions/job-dispatcher/handler.mjs';
const config={url:'https://example.com',serviceKey:'test'};
const req=(body='{}',auth='Bearer test',method='POST')=>new Request('https://example.com',{method,headers:{authorization:auth},...(method==='POST'?{body}:{})});
test('automation guards and errors',async()=>{for(const make of [closer,dispatcher]){const h=make(config,async()=>{throw Error()});assert.equal((await h(req('{}','','GET'))).status,405);assert.equal((await h(req('{}','bad'))).status,401);assert.equal((await make({})(req())).status,503);assert.equal((await h(req('x'.repeat(1025)))).status,413);assert.equal((await h(req())).status,503);}});
test('closer sanitizes and dispatcher stops on idle',async()=>{assert.equal((await(await closer(config,async()=>Response.json({closed:3,secret:'never'}))(req())).json()).closed,3);let count=0;const h=dispatcher(config,async()=>{count++;return Response.json(count===2?{idle:true}:{ok:true});});assert.equal((await(await h(req())).json()).completed,2);assert.equal(count,3);});
test('dispatcher bounds and errors',async()=>{assert.equal((await(await dispatcher(config,async()=>Response.json({ok:true}))(req())).json()).attempted,3);assert.equal((await(await dispatcher(config,async()=>new Response('',{status:500}))(req())).json()).failed,3);assert.equal((await closer(config,async()=>new Response('',{status:500}))(req())).status,503);});

test("dispatcher visits all stages even when download idle",async()=>{const urls=[];await dispatcher(config,async u=>{urls.push(u);return Response.json({idle:true})})(req());assert.deepEqual(urls.map(u=>u.split("/").pop()),["photo-downloader","batch-integrity-check","batch-zip-builder"]);});

import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile} from 'node:fs/promises';import worker from '../dist/server/index.js';
import {cumulativeMatrix,deleteGate,fareOverrides,mergeProject,normalizeProject,parseCapture,parsePermalink,populateWmeSegments,STATION_FILE} from '../assets/core.js';
const db=new DatabaseSync(':memory:');for(const f of ['0000_community.sql','0001_google_sessions.sql','0002_google_nonce.sql','0003_price_history.sql'])db.exec(await readFile('drizzle/'+f,'utf8'));
const mockD1={
 prepare(sql){
  function chain(args){
   return {
    bind(...values){return chain(values)},
    async first(){return db.prepare(sql).get(...args)||null},
    async all(){return {results:db.prepare(sql).all(...args)}},
    async run(){return {meta:{changes:db.prepare(sql).run(...args).changes}}},
   };
  }
  return chain([]);
 },
 async batch(statements){
  db.exec('BEGIN');
  try{
   const results=[];
   for(const statement of statements)results.push(await statement.run());
   db.exec('COMMIT');
   return results;
  }catch(error){db.exec('ROLLBACK');throw error}
 },
};
const env={ADMIN_EMAIL:'owner@gmail.com',GOOGLE_CLIENT_ID:'mock-client.apps.googleusercontent.com',DB:mockD1};
assert.deepEqual(cumulativeMatrix([[0],[1000],[3500],[null],[3500]]),[
 [0,1000,3500,null,3500],
 [1000,0,2500,null,2500],
 [3500,2500,0,null,0],
 [null,null,null,0,null],
 [3500,2500,0,null,0],
]);
const overrideGates=['start','a','b','c'].map(id=>({id,name:id,segments:[]}));
const overrides=[['a','b',3100],['b','a',3100],['start','b',7000]];
const corrected=cumulativeMatrix([[0],[1000],[3500],[4000]],fareOverrides(overrideGates,overrides));
assert.deepEqual(corrected,[
 [0,1000,3500,4000],
 [1000,0,3100,3000],
 [3500,3100,0,500],
 [4000,3000,500,0],
]);
const correctedGroup=normalizeProject({version:1,groups:[{
 id:'route',rule:'entry_exit_price',gates:overrideGates,matrix:corrected,
 fareMode:'cumulative',fareOverrides:overrides,
}]}).groups[0];
assert.equal(correctedGroup.fareOverrides.length,2);
deleteGate(correctedGroup,1);
assert.equal(correctedGroup.fareOverrides,undefined);
assert.equal(correctedGroup.matrix[1][2],500);
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);Object.assign(jwk,{kid:'testkey',alg:'RS256',use:'sig'});
const originalFetch=globalThis.fetch;globalThis.fetch=async(url,opts)=>url==='https://www.googleapis.com/oauth2/v3/certs'?new Response(JSON.stringify({keys:[jwk]}),{headers:{'Content-Type':'application/json'}}):originalFetch(url,opts);
const b64=v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url');
async function jwt(sub,email,nonce,extra={}){const now=Math.floor(Date.now()/1000);const head=b64({alg:'RS256',kid:'testkey'});const body=b64({sub,email,email_verified:true,iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,iat:now,exp:now+600,nonce,...extra});const data=head+'.'+body;const sig=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(data))).toString('base64url');return data+'.'+sig}
async function request(path,method='GET',cookie='',data=null,origin='https://example.test',moreHeaders={}){const h={...moreHeaders};if(cookie)h.cookie=cookie;if(method!=='GET'){h.origin=origin;h['content-type']='application/json'}return worker.fetch(new Request('https://example.test'+path,{method,headers:h,...(data!==null?{body:JSON.stringify(data)}:{})}),env)}
async function login(sub,email){const req=await request('/register');assert.equal(req.status,200);const nonce=req.headers.getSetCookie().find(s=>s.startsWith('__Host-waze_nonce=')).split(';')[0];const credential=await jwt(sub,email,nonce.split('=')[1]);const r=await request('/api/google-login','POST',nonce,{credential});assert.equal(r.status,200);return r.headers.getSetCookie().find(s=>s.startsWith('__Host-waze_session=')).split(';')[0]}
assert.equal((await request('/api/project')).status,403);assert.equal((await request('/api/project','GET','',null,'https://example.test',{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@gmail.com'})).status,403);
const prereq=await request('/register');const nonce=prereq.headers.getSetCookie()[0].split(';')[0];assert.equal((await request('/api/google-login','POST',nonce,{credential:await jwt('owner','owner@gmail.com','wrong')})).status,400);
assert.equal((await request('/api/google-login','POST',nonce,{credential:await jwt('owner','owner@gmail.com',nonce.split('=')[1],{aud:'bad'})})).status,400);
const replay={credential:await jwt('replay','replay@example.test',nonce.split('=')[1])};
assert.equal((await request('/api/google-login','POST',nonce,replay)).status,200);
assert.equal((await request('/api/google-login','POST',nonce,replay)).status,400);
const owner=await login('owner','owner@gmail.com'),visitor=await login('visitor','visitor@gmail.com');
assert.equal((await request('/api/project','GET',visitor)).status,403);assert.equal((await request('/api/register','POST',visitor,{})).status,200);assert.equal((await request('/api/project','GET',visitor)).status,403);assert.equal((await request('/api/members','GET',visitor)).status,403);
assert.equal((await request('/api/members','POST',visitor,{id:'google:visitor',status:'editor'})).status,403);assert.equal((await request('/api/members','POST',owner,{id:'google:visitor',status:'editor'},'https://evil.test')).status,403);
assert.equal((await request('/api/members','POST',owner,{id:'google:visitor',status:'editor'})).status,200);
const p=await (await request('/api/project','GET',visitor)).json();assert.equal(p.revision,0);assert.equal(p.role,'editor');assert(p.project.groups.length>100);
const base=normalizeProject(p.project);
assert(base.groups.every(g=>!g.polyline&&g.gates.every(s=>s.segments.length===0)), 'Public seed must not contain WME geometry or segments');
const ref=await (await request('/vetc.json','GET',visitor)).json();
const fares=[...ref.r.flatMap(r=>Object.values(r.p)),...ref.o.flatMap(o=>o.t.map(pair=>pair[1]))];
assert(fares.every(f=>Object.keys(f).every(k=>k==='L'&&f[k].length===1)),'Only class 1 single-trip fares belong in the reference');
p.project.groups[0].matrix[1][0]=12345;
const station=p.project.groups.find(g=>g.rule==='pay_per_section').gates[0];
station.price=13579;
const permalink='https://www.waze.com/editor?lon=105&lat=21&segments=101';
const captureHeader='Name\tLon\tLat\tSegmentID\tFromNode\tToNode\tForward\tPermalink';
const captureOutbound=['Trạm thử',105,21,101,201,202,1,permalink,'venue-id'].join('\t');
const captureInbound=['Trạm thử',105,21,101,202,201,0,permalink].join('\t');
const captured=parseCapture([captureHeader,captureOutbound,'',captureInbound,''].join('\r\n'));
assert.deepEqual(captured.map(row=>[row.segment.id,row.segment.fromNode,row.segment.toNode,row.segment.forwards]),[
 [101,201,202,true],
 [101,202,201,false],
]);
assert.equal(parseCapture('TOLL\tSECTION\tPRICE\t'+captureOutbound)[0].segment.permalink,permalink);
assert.equal(parseCapture('Trạm thử\t105\t21\t101\t201\t202\t1\t')[0].segment.permalink,'');
assert.throws(()=>parseCapture(captureOutbound+'\n\nDòng sai'),/Dòng 3/);
const knownSegments=[{gates:[{segments:captured.map(row=>row.segment)}]}];
const segmentRequest=parsePermalink(permalink).segments;
assert.deepEqual(populateWmeSegments(knownSegments,segmentRequest).map(s=>[s.fromNode,s.toNode,s.forwards]),[
 [201,202,true],
 [202,201,false],
]);
const foreignSegment=parsePermalink(permalink+'&env=usa').segments;
assert.deepEqual(populateWmeSegments(knownSegments,foreignSegment),foreignSegment);
const conflictSegments=[...knownSegments,{gates:[{segments:[{...captured[0].segment,toNode:203}]}]}];
assert.deepEqual(populateWmeSegments(conflictSegments,segmentRequest).map(s=>s.forwards),[false]);
station.segments=parsePermalink(permalink).segments;
const remote=structuredClone(base);
remote.groups[1].name='Mẫu sửa bởi thành viên khác';
const merged=mergeProject(base,normalizeProject(p.project),remote);
assert.equal(merged.groups[0].matrix[1][0],12345);
assert.equal(merged.groups[1].name,remote.groups[1].name);
remote.groups[0].matrix[1][0]=500;
assert.equal(mergeProject(base,normalizeProject(p.project),remote),null);
station.segments[0].permalink='https://user:password@www.waze.com/editor?segments=101';
assert.equal((await request('/api/project','PUT',visitor,{revision:0,project:p.project})).status,400);
station.segments[0].permalink=permalink;
assert.equal((await request('/api/project','PUT',visitor,{revision:0,project:p.project})).status,200);
const live=await (await request('/live/'+encodeURIComponent(p.project.groups[0].file)+'.json','GET',visitor)).json();assert.equal(live.tolls[0].entry_exit_matrix[0].matrix_prices[0][1],12345);
const legacyFile=structuredClone(p.project);
legacyFile.groups.find(g=>g.rule==='pay_per_section').file='old-station-name';
assert.equal(normalizeProject(legacyFile).groups.find(g=>g.rule==='pay_per_section').file,STATION_FILE);
const stationFile=await request('/live/tram-le.json','GET',visitor);
assert.equal(stationFile.status,200);
const allStations=(await stationFile.json()).tolls;
assert.equal(allStations.length,p.project.groups.filter(g=>g.rule==='pay_per_section').length);
assert(allStations.every(t=>t.rules[0]==='pay_per_section'));
assert.equal(allStations[0].sections[0].prices[0].price,13579);
assert.equal((await request('/live/tram-le.json')).status,403);
assert.equal((await request('/live/all.json')).status,403);
assert.equal((await request('/seed.json')).status,403);
const shared=await (await request('/api/project','GET',owner)).json();
const sharedStation=shared.project.groups.find(g=>g.rule==='pay_per_section').gates[0];
assert.equal(sharedStation.price,13579);
assert.equal(sharedStation.segments[0].permalink,permalink);
assert.equal((await (await request('/api/revision','GET',owner)).json()).revision,1);
assert.equal((await request('/api/project','PUT',visitor,{revision:0,project:p.project})).status,409);
const firstHistory=await (await request('/api/history','GET',owner)).json();
assert.equal(firstHistory[0].has_price_history,1);
assert.equal(firstHistory[0].actor,'visitor@gmail.com');
const details=await (await request('/api/history/1','GET',owner)).json();
assert.deepEqual(details[0].edits,[[0,1,base.groups[0].matrix[1][0],12345]]);
assert.equal(details[1].edits[0][0],null);
assert.equal(details[1].edits[0][3],13579);
assert.equal((await request('/api/history/1','GET',visitor)).status,403);
assert.equal((await request('/api/history/2','GET',owner)).status,404);
const editedGroup=shared.project.groups[0];
const removed=editedGroup.gates[1].name;
deleteGate(editedGroup,1);
assert.equal((await request('/api/project','PUT',visitor,{revision:1,project:shared.project})).status,200);
const deletion=await (await request('/api/history/2','GET',owner)).json();
assert.deepEqual(deletion[0].removed,[removed]);
assert(deletion[0].edits.some(([, ,before,after])=>before===12345&&after===null));
assert(deletion[0].edits.every(([, ,before,after])=>before!==null&&after===null));
assert.equal((await request('/api/members','POST',owner,{id:'google:visitor',status:'revoked'})).status,200);
assert.equal((await request('/api/project','PUT',visitor,{revision:1,project:p.project})).status,403);
assert.equal((await request('/api/project','GET',visitor)).status,403);
assert.equal((await request('/api/history','GET',owner)).status,200);
assert.equal((await request('/api/logout','POST',owner,{})).status,200);assert.equal((await request('/api/project','GET',owner)).status,403);
console.log('Passed: Google signed tokens and sessions, CSRF, member moderation, data persistence, revisions, live JSON, revocation, signout.');

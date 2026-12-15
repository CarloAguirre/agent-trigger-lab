import test from 'node:test';
import assert from 'node:assert/strict';
import {createClaudeProgress,createClaudeStream,assistantLogMessages} from '../apps/mcp/dist/modules/claude/progress.mjs';
test('Fragmented stream delivers real tool events before final result without revealing payload or thinking',()=>{
 const events=[],s=createClaudeStream(m=>events.push(m),['src/a.ts']);
 const rows=[{type:'system',subtype:'init',session_id:'secret-id'},{type:'assistant',message:{content:[{type:'thinking',thinking:'private-thought'},{type:'text',text:'Revisaré el endpoint antes de modificarlo.'},{type:'text',text:'token: secret-message'},{type:'tool_use',id:'x',name:'Edit',input:{file_path:'C:\\repo\\src\\a.ts',new_string:'secret-code'}}]}},{type:'user',message:{content:[{type:'tool_result',tool_use_id:'x',content:'secret-file',is_error:false}]}}];
 const raw=Buffer.from(rows.map(r=>JSON.stringify(r)).join('\n')+'\n');for(let i=0;i<raw.length;i+=7)s.write(raw.subarray(i,i+7));
 assert.ok(events.includes('[Claude] Revisaré el endpoint antes de modificarlo.'));assert.ok(events.some(e=>e.includes('Mensaje omitido')));
 assert.ok(events.includes('[Claude] Editar archivo · src/a.ts'));assert.ok(events.includes('[Claude] Editar archivo · respuesta recibida'));assert.ok(!events.join(' ').includes('secret'));assert.ok(!events.join(' ').includes('private-thought'));
 const result={type:'result',subtype:'success',is_error:false,result:'ok',structured_output:{activities:[]}};
 s.write(Buffer.from(JSON.stringify(result)));assert.deepEqual(s.finish(),result);
});
test('Final result is mandatory and duplicated or malformed stream fails closed',()=>{
 for(const value of ['{"type":"assistant"}\n','bad\n{"type":"result"}','{"type":"result"}\n{"type":"result"}']){const s=createClaudeStream(()=>{});s.write(Buffer.from(value));assert.throws(()=>s.finish(),/final result/)}
});
test('Bounded feed returns ordered batches, no cross-launch entries, and ignores stale emitters',()=>{
 const p=createClaudeProgress(()=>1),a=p.begin('a');for(let i=0;i<350;i++)a('[ACC] '+i);
 const first=p.read('a',0);assert.equal(first.events.length,100);assert.equal(first.events[0].seq,51);assert.equal(first.cursor,150);
 const second=p.read('a',first.cursor);assert.equal(second.events[0].seq,151);
 const b=p.begin('b');a('stale');b('[ACC] new');assert.equal(p.read('a',0).events.length,0);assert.deepEqual(p.read('b',0).events.map(e=>e.message),['[ACC] new']);
});

test('Pstack document request is labeled only with an exact catalog path and progress is task scoped',()=>{const p=createClaudeProgress(()=>1),emit=p.begin('a'),s=createClaudeStream(m=>emit(m,'activity-1'));s.write(Buffer.from(JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',id:'1',name:'mcp__acc_pstack__get_pstack_document_v83',input:{path:'skills/tdd/SKILL.md'}},{type:'tool_use',id:'2',name:'mcp__acc_pstack__get_pstack_document_v83',input:{path:'private-secret'}}]}})+'\n'));const events=p.read('a',0).events;assert.ok(events.some(e=>e.message.includes('skills/tdd/SKILL.md')));assert.ok(events.every(e=>e.activityId==='activity-1'));assert.ok(!JSON.stringify(events).includes('private-secret'));});

test('Public assistant text is bounded, ordered, readable and filtered before journal transport',()=>{
 const normal='Voy a comprobar el endpoint.\nDespués ejecutaré la validación.';
 assert.deepEqual(assistantLogMessages(normal),['[Claude] Voy a comprobar el endpoint. Después ejecutaré la validación.']);
 for(const input of ['Authorization: Bearer abcdef123456','password=super-sensitive','sk-ant-abcdef123456','a'.repeat(64),'postgres://alice:password@localhost/db','-----BEGIN PRIVATE KEY-----','{"contextHash":"abc"}',`\`\`\`ts\nconst secret=1;\n\`\`\``]){
  const output=assistantLogMessages(input);assert.equal(output.length,1);assert.match(output[0],/Mensaje omitido/);
 }
 const long=('Revisando el comportamiento observable. ').repeat(100);
 const chunks=assistantLogMessages(long);assert.ok(chunks.length>1&&chunks.length<=7);assert.ok(chunks.every(m=>m.startsWith('[Claude] ')&&m.length<=400&&!/[\x00-\x1f\x7f]/.test(m)));assert.match(chunks.at(-1),/abreviado/);
});

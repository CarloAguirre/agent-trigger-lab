import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../src/widget.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function harness({reject=false}={}){
  const elements=new Map(), messages=[], timers=new Map();let seq=0, report=null;
  const document={getElementById(id){if(!elements.has(id)) elements.set(id,{}); return elements.get(id);}};
  const window={openai:{toolOutput:{report:null},callTool:async()=>({structuredContent:{report}}),sendFollowUpMessage:async msg=>{messages.push(msg.prompt);if(reject)throw Error('Denied');}},addEventListener(){}};
  vm.runInNewContext(js,{document,window,Date,setTimeout(fn){timers.set(++seq,fn);return seq;},clearTimeout(id){timers.delete(id);}});
  return {elements,messages,timers,setReport(value){report=value;},async click(id){await elements.get(id).onclick();},async tick(){const [id,fn]=timers.entries().next().value;timers.delete(id);await fn();}};
}
const sample={id:'ac060acf-3eaf-4f02-8785-0bb348f0b8ab',source:'synthetic',status:'FAIL'};
test('explicit arm, new synthetic event, at most one follow-up',async()=>{
  const h=harness();h.setReport(sample);await h.click('arm');await h.tick();assert.equal(h.messages.length,0);h.setReport({...sample,id:'dc060acf-3eaf-4f02-8785-0bb348f0b8ab'});await h.tick();assert.equal(h.messages.length,1);assert.match(h.messages[0],/ACK dc060acf/);assert.equal(h.timers.size,0);await h.click('manual');assert.equal(h.messages.length,1);
});
test('host refusal stops without retry',async()=>{const h=harness({reject:true});await h.click('arm');h.setReport(sample);await h.tick();assert.equal(h.messages.length,1);assert.equal(h.timers.size,0);assert.match(h.elements.get('status').textContent,/rechazó/);});
test('cancel disarms and sends nothing',async()=>{const h=harness();await h.click('arm');await h.click('stop');assert.equal(h.timers.size,0);assert.equal(h.messages.length,0);});

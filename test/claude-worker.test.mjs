import test from 'node:test';
import assert from 'node:assert/strict';
import {claudeArguments,parseClaudeOutput,createClaudeCli} from '../apps/mcp/dist/modules/claude/cli.mjs';
import {changedPaths,repositoryFromOrigin,validClaudeActivity} from '../apps/mcp/dist/modules/claude/worker.mjs';
import {userEnvironment,validationEnvironment,runCommand} from '../apps/mcp/dist/modules/claude/process.mjs';
test('Claude local invocation uses standard permissions, scoped write tools and Pstack-only MCP configuration',async()=>{
 const args=claudeArguments(['src/a.ts','test/a.test.ts'],false),plan=claudeArguments([],true);
 assert.ok(!args.join(' ').includes('bypassPermissions'));assert.ok(!args.join(' ').includes('dangerously-skip'));
 assert.equal(args[args.indexOf('--tools')+1],'Read,Glob,Grep,Edit,Write');
 assert.equal(plan[plan.indexOf('--tools')+1],'Read,Glob,Grep');assert.ok(plan.includes('--json-schema'));
 assert.match(args[args.indexOf('--allowedTools')+1],/Edit\(\/?\.\/src\/a\.ts\)/);
 assert.throws(()=>claudeArguments(['../secret'],false));
 const config=JSON.parse(args[args.indexOf('--mcp-config')+1]);assert.deepEqual(Object.keys(config.mcpServers),['acc_pstack']);
 const run=createClaudeCli('/fake/claude',async(file,argv,o)=>{assert.equal(file,'/fake/claude');assert.ok(!argv.includes('activity payload'));assert.match(o.input,/activity payload/);assert.match(o.input,/Pstack Full/);return {code:0,stdout:JSON.stringify({type:'result',subtype:'success',is_error:false,result:'done'}),stderr:''}});
 assert.equal(await run({cwd:process.cwd(),paths:['src/a.ts'],prompt:'activity payload',signal:new AbortController().signal,deadline:Date.now()+30000}),'done');
});
test('Claude result parser rejects denied tools, failures, and unstructured planning output',()=>{
 const success={type:'result',subtype:'success',is_error:false,result:'{}'};
 assert.deepEqual(parseClaudeOutput(JSON.stringify({...success,structured_output:{activities:[]}}),true),{activities:[]});
 for(const value of [{...success,is_error:true},{...success,permission_denials:[{tool_name:'Edit'}]},{...success,result:'not JSON'},{}])assert.throws(()=>parseClaudeOutput(JSON.stringify(value),true));
});
test('Exact local git scope rejects changed unauthorized files, rename and malformed status',()=>{
 assert.deepEqual(changedPaths(' M src/a.ts\0?? test/a.test.ts\0',['src/a.ts','test/a.test.ts']),['src/a.ts','test/a.test.ts']);
 for(const status of [' M .github/workflows/ci.yml\0','R  src/a.ts\0src/b.ts\0',' M src/a.ts','?? src/../secret\0'])assert.throws(()=>changedPaths(status,['src/a.ts']));
 assert.equal(repositoryFromOrigin('https://github.com/Example/sandbox.git'),'Example/sandbox');
 assert.equal(repositoryFromOrigin('https://token@github.com/Example/sandbox.git'),null);
 assert.equal(repositoryFromOrigin('https://other.test/Example/sandbox.git'),null);
 assert.equal(validClaudeActivity({}),false);
});
test('Local execution environments do not inherit ACC keys or database credentials and actual process is bounded',async()=>{
 const env={PATH:process.env.PATH,ACC_UNIFIED_BRIDGE_KEY:'x',DATABASE_URL:'x',ANTHROPIC_API_KEY:'auth'};
 assert.equal(userEnvironment(env).ACC_UNIFIED_BRIDGE_KEY,undefined);assert.equal(userEnvironment(env).DATABASE_URL,undefined);
 assert.equal(validationEnvironment('/tmp',env).ANTHROPIC_API_KEY,undefined);
 const controller=new AbortController();
 const result=await runCommand(process.execPath,['-e','process.stdin.pipe(process.stdout)'],{cwd:process.cwd(),env:process.env,signal:controller.signal,timeout:5000,input:'actual stdin'});
 assert.equal(result.stdout,'actual stdin');assert.equal(result.code,0);
 controller.abort();await assert.rejects(runCommand(process.execPath,['-e',''],{cwd:process.cwd(),env:process.env,signal:controller.signal,timeout:5000}));
});

test('Claude worker uses the linked developer working tree, no managed clone or destructive cleanup',async()=>{const {readFile}=await import('node:fs/promises');const code=await readFile('apps/mcp/src/modules/claude/worker.mts','utf8');assert.match(code,/const root=await realpath\(folder\),directory=root/);assert.match(code,/Local workspace contains uncommitted changes/);assert.match(code,/Local HEAD does not match authorized SHA/);assert.match(code,/\['switch','-c',branch,sha\]/);assert.doesNotMatch(code,/\['clone'|\['worktree'|\['reset'|\['stash'|\['clean'/);assert.ok(code.indexOf('publishEvidence({')<code.indexOf("await git(['push'"));});

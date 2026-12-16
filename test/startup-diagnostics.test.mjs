import test from 'node:test';
import assert from 'node:assert/strict';
import {startupHint} from '../apps/api/dist/config/startup-diagnostics.js';
test('startup diagnostic classifies known failures without exposing raw error data',()=>{
 assert.match(startupHint({code:'ECONNREFUSED',message:'postgres://secret'}),/Connection refused/);
 assert.match(startupHint(new Error('Pending database migrations')),/npm run db:migrate/);
 assert.match(startupHint({cause:{code:'28P01',message:'secret'}}),/authentication failed/);
 assert.match(startupHint({errors:[{code:'EADDRINUSE'}]}),/port already in use/);
 assert.doesNotMatch(startupHint(new Error('password=secret postgres://user:secret@host')),/secret|postgres:\/\//);
 assert.match(startupHint(new Error('Another ACC runtime or offline operation owns PostgreSQL')),/Another ACC runtime/);
});

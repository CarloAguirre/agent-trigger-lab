import {randomBytes,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {WEB_ORIGIN} from '@agent/contracts';

export interface SecurityDenial {status:401|403;error:string}
export class LocalSecurityPolicy {
 readonly token:string;
 readonly origin:string;
 private readonly host:string;
 private readonly allowed:Set<string>;
 constructor(port:number,webOrigin:string|null,token=randomBytes(32).toString('hex')){
  if(!/^[a-f0-9]{64}$/.test(token)||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid control configuration');
  if(webOrigin!==null&&webOrigin!==WEB_ORIGIN)throw Error('Invalid web origin');
  this.token=token;
  this.host='127.0.0.1:'+port;
  this.origin='http://'+this.host;
  this.allowed=new Set([this.origin,...(webOrigin?[webOrigin]:[])]);
 }
 headers(res:ServerResponse){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
 }
 check(req:IncomingMessage,forceApi=false):SecurityDenial|null {
  const origin=req.headers.origin;
  if(req.headers.host!==this.host||(origin!==undefined&&!this.allowed.has(origin)))return {status:403,error:'Local origin required'};
  if(!forceApi&&!req.url?.startsWith('/api/'))return null;
  const actual=req.headers.authorization,expected='Bearer '+this.token;
  if(typeof actual!=='string'||Buffer.byteLength(actual)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return {status:401,error:'Local session required'};
  if(req.method==='POST'&&(origin===undefined||!this.allowed.has(origin)))return {status:403,error:'Same-origin action required'};
  return null;
 }
}

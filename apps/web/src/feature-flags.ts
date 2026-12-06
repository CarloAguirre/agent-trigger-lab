// Presentation-only compatibility flag. Not an authorization or security boundary.
export const WEB_COMPATIBILITY_KEY='agent-feature-chatgpt-web';
type FeatureStorage=Pick<Storage,'getItem'>;
export interface ClientFeatures {readonly chatgptWeb:boolean}
export interface ChatLaunchHelp {tool:'open_taskflow_runner_v6102'|'open_project_workspace_v74';desktop:boolean;webFallback:boolean}
export function readClientFeatures(storage?:FeatureStorage|null):ClientFeatures{
 try{return Object.freeze({chatgptWeb:storage?.getItem(WEB_COMPATIBILITY_KEY)==='true'})}
 catch{return Object.freeze({chatgptWeb:false})}
}
function localFeatures(){
 try{return readClientFeatures(globalThis.localStorage)}catch{return readClientFeatures()}
}
export const clientFeatures=localFeatures();
export function chatLaunchHelp({generic=true,web=false}: {generic?:boolean;web?:boolean}={}):ChatLaunchHelp{
 if(!generic)return {tool:'open_taskflow_runner_v6102',desktop:false,webFallback:false};
 return {tool:'open_project_workspace_v74',desktop:true,webFallback:web===true};
}

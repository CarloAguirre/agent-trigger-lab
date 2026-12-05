// Presentation-only compatibility flag. Not an authorization or security boundary.
export const WEB_COMPATIBILITY_KEY='agent-feature-chatgpt-web';
export function readClientFeatures(storage){
 try{return Object.freeze({chatgptWeb:storage?.getItem(WEB_COMPATIBILITY_KEY)==='true'})}
 catch{return Object.freeze({chatgptWeb:false})}
}
function localFeatures(){
 try{return readClientFeatures(globalThis.localStorage)}catch{return readClientFeatures()}
}
export const clientFeatures=localFeatures();
export function chatLaunchHelp({generic=true,web=false}={}){
 if(!generic)return {tool:'open_taskflow_runner_v6102',desktop:false,webFallback:false};
 return {tool:'open_project_conversation_panel_v72',desktop:true,webFallback:web===true};
}

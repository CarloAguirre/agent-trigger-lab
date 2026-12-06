// Preloaded only by test commands; do not load operational API credentials.
import {readApiEnvironment} from './api-config.js';
for(const [key,value] of Object.entries(readApiEnvironment('test')))if(process.env[key]===undefined)process.env[key]=value;

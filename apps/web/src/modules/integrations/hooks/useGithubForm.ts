import {useEffect,useState} from 'react';
import type {RepositoryList,RepositoryOptions} from '@agent/contracts';
import type {GithubFormProps} from '../types';
import {listRepositories,getRepositoryOptions,saveGithub} from '../services/integrations.service';
import {defaultGithubSelection,githubSelectionRequest} from '../domain/integration-view';
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useGithubForm(base:GithubFormProps['base'],config:GithubFormProps['config'],onClose:GithubFormProps['onClose'],onSaved:GithubFormProps['onSaved']){
 const [repos,setRepos]=useState<RepositoryList|null>(null),[repo,setRepo]=useState(config?.repository||''),[opts,setOpts]=useState<RepositoryOptions|null>(null),[branch,setBranch]=useState(''),[workflow,setWorkflow]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){setBusy(true);setError('');try{setRepos(await listRepositories(base))}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 useEffect(()=>{load()},[]);
 async function inspect(){setBusy(true);setError('');setOpts(null);try{const o=await getRepositoryOptions(base,repo.trim());setOpts(o);const selected=defaultGithubSelection(o,config);setBranch(selected.branch);setWorkflow(selected.workflow)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 async function save(){const selection=githubSelectionRequest(opts,branch,workflow);if(!selection){setError('Selecciona una rama y workflow disponibles');return;}setBusy(true);setError('');try{onSaved(await saveGithub(base,selection));onClose()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 return {repos,repo,setRepo,opts,setOpts,branch,setBranch,workflow,setWorkflow,busy,error,load,inspect,save};
}

import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './app/App';
import {SessionGate} from './modules/auth';
const mount=document.getElementById('root');
if(!mount)throw Error('Application root missing');
createRoot(mount).render(<SessionGate><App/></SessionGate>);

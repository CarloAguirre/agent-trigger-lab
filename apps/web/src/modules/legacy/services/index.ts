import {api} from '../../../shared/services/http-client';
import type {LegacyTaskSummary} from '../types';
export const listLegacyTasks=()=>api<{tasks:LegacyTaskSummary[]}>('tasks');

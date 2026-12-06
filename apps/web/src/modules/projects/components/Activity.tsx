import React from 'react';
import type {Activity as ProjectActivity} from '@agent/contracts';
import type {ActivityExecutionProjection} from '../../../runner-view';
import {modeLabel} from '../../../plan-view';
import {hh} from '../../../shared/utils/format-hours';
import {Badge,Icon} from '../../../shared/components';
export function Activity({a,onOpen,planning}:{a:ProjectActivity;onOpen:(activity:ProjectActivity)=>void;planning:ActivityExecutionProjection}){return <div className="activity-row"><div><code>{a.wbs}</code><span className="activity-row-id">Fila {a.row}</span></div><div><button className="task-link" onClick={()=>onOpen(a)}>{a.title}</button><small>{[a.module,a.submodule].filter(Boolean).join(' / ')}</small></div><div>{a.role}<small>{a.team}</small></div><div className="roadmap-activity-status"><Badge>{planning.status}</Badge>{planning.plan&&<small>{modeLabel[planning.plan.mode]} · Secuencia {planning.sequence}</small>}</div><div className="activity-hours">{hh(a.hours)} HH</div><button className="quiet" aria-label="Ver detalle" onClick={()=>onOpen(a)}><Icon name="arrow" size={14}/></button></div>}

import React from 'react';
import type {Activity as ProjectActivity} from '@agent/contracts';
import type {ActivityExecutionProjection} from '../../orchestration';
import {modeLabel} from '../../planning';
import {hh} from '../../../shared/utils/format-hours';
import type {ActivityHours} from '../domain/activity-hours';
import {Badge,Icon} from '../../../shared/components';
export function Activity({a,onOpen,planning,hours}:{a:ProjectActivity;onOpen:(activity:ProjectActivity)=>void;planning:ActivityExecutionProjection;hours?:ActivityHours}){
 const actual=hours?.actual??null,real=actual===null?'':hh(actual),estimated=hh(a.hours);
 const tooltip=actual===null?'Estimado EDT: '+estimated+' HH. Tiempo real no registrado.':'Real: '+(hours?.partial?'al menos ':'')+real+' h · Estimado EDT: '+estimated+' HH'+(hours?.partial?' · Registro parcial; pueden faltar intentos.':' · Desviación: '+(actual>a.hours?'+':'')+hh(actual-a.hours)+' h')+'. Tiempo transcurrido de ACC (desarrollo y validación); no suma agentes ni periodos detenidos.';
 return <div className="activity-row"><div><code>{a.wbs}</code><span className="activity-row-id">Fila {a.row}</span></div><div><button className="task-link" onClick={()=>onOpen(a)}>{a.title}</button><small>{[a.module,a.submodule].filter(Boolean).join(' / ')}</small></div><div>{a.role}<small>{a.team}</small></div><div className="roadmap-activity-status"><Badge>{planning.status}</Badge>{planning.plan&&<small>{modeLabel[planning.plan.mode]} · Secuencia {planning.sequence}</small>}</div><div className="activity-hours" title={tooltip} aria-label={tooltip}>{actual===null?<>{estimated} HH</>:<><strong className={hours?.tone}>{hours?.partial?'≥':''}{real}</strong><span className="muted"> / {estimated} HH</span></>}</div><button className="quiet" aria-label="Ver detalle" onClick={()=>onOpen(a)}><Icon name="arrow" size={14}/></button></div>}

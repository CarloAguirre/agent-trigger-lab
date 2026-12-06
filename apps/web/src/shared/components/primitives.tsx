import React,{type ReactNode} from 'react';
export interface PanelProps {title:ReactNode;extra?:ReactNode;children?:ReactNode}
export interface MetricProps {label:ReactNode;value:ReactNode;caption?:ReactNode}
export interface EmptyProps {title:ReactNode;children?:ReactNode}
export interface HeadingProps {title:ReactNode;subtitle?:ReactNode;children?:ReactNode}
export interface BadgeProps {children?:ReactNode;tone?:string}
export interface FieldProps {label:ReactNode;children?:ReactNode}
export interface KVProps {rows:ReadonlyArray<readonly [string,ReactNode]>}
export function Panel({title,extra,children}:PanelProps){return <section className="panel"><div className="panel-head"><h2>{title}</h2>{extra}</div>{children}</section>}
export function Metric({label,value,caption}:MetricProps){return <div className="metric"><label>{label}</label><strong>{value}</strong><small>{caption}</small></div>}
export function Empty({title,children}:EmptyProps){return <div className="empty"><strong>{title}</strong>{children}</div>}
export function Heading({title,subtitle,children}:HeadingProps){return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div><div className="actions">{children}</div></div>}
export function Badge({children,tone=''}:BadgeProps){return <span className={'badge '+tone}>{children}</span>}
export function Field({label,children}:FieldProps){return <label className="field">{label}{children}</label>}
export function KV({rows}:KVProps){return <dl className="kv">{rows.map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v??'—'}</dd></React.Fragment>)}</dl>}

import React,{useEffect,useRef,type ReactNode} from 'react';
const paths={overview:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,folder:<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>,tasks:<><rect x="5" y="4" width="15" height="17" rx="2"/><path d="M9 9h7m-7 4h7m-7 4h5"/></>,plug:<path d="M8 3v5m8-5v5M6 8h12v4a6 6 0 0 1-6 6v4m0-4a6 6 0 0 1-6-6Z"/>,github:<><circle cx="12" cy="12" r="9"/><path d="M8 17v-3c-3-1-3-5-1-6V5l3 2h4l3-2v3c2 1 2 5-1 6v3"/></>,chat:<path d="M21 11a9 9 0 0 1-9 9H4l1.5-4A9 9 0 1 1 21 11Z"/>,book:<><path d="M12 6v15M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/></>,arrow:<path d="M7 17 17 7M7 7h10v10"/>,refresh:<path d="M20 11a8 8 0 1 0-2 6m2-13v7h-7"/>,moon:<path d="M20 15a9 9 0 0 1-11-11A9 9 0 1 0 20 15Z"/>,chevron:<path d="m9 5 7 7-7 7"/>,check:<path d="m5 12 4 4L19 6"/>,play:<path d="m8 5 12 7-12 7Z"/>,stop:<rect x="6" y="6" width="12" height="12" rx="1"/>,copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/></>};
export type IconName=keyof typeof paths;
export interface IconProps {name:IconName;size?:number}
export interface PanelProps {title:ReactNode;extra?:ReactNode;children?:ReactNode}
export interface MetricProps {label:ReactNode;value:ReactNode;caption?:ReactNode}
export interface EmptyProps {title:ReactNode;children?:ReactNode}
export interface HeadingProps {title:ReactNode;subtitle?:ReactNode;children?:ReactNode}
export interface BadgeProps {children?:ReactNode;tone?:string}
export interface ModalProps {title:string;children?:ReactNode;onClose:()=>void;closeDisabled?:boolean;closeLabel?:string;eyebrow?:string}
export interface FieldProps {label:ReactNode;children?:ReactNode}
export interface KVProps {rows:ReadonlyArray<readonly [string,ReactNode]>}

export function Icon({name,size=18}:IconProps){return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]||paths.folder}</svg>}
export function Panel({title,extra,children}:PanelProps){return <section className="panel"><div className="panel-head"><h2>{title}</h2>{extra}</div>{children}</section>}
export function Metric({label,value,caption}:MetricProps){return <div className="metric"><label>{label}</label><strong>{value}</strong><small>{caption}</small></div>}
export function Empty({title,children}:EmptyProps){return <div className="empty"><strong>{title}</strong>{children}</div>}
export function Heading({title,subtitle,children}:HeadingProps){return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div><div className="actions">{children}</div></div>}
export function Badge({children,tone=''}:BadgeProps){return <span className={'badge '+tone}>{children}</span>}
export function Modal({title,children,onClose,closeDisabled=false,closeLabel='Cerrar',eyebrow='WORKSPACE LOCAL'}:ModalProps){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const dialog=ref.current;if(!dialog)return;dialog.showModal();return()=>{dialog.close()}},[]);return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!closeDisabled)onClose()}} aria-label={title} className="react-modal"><div className="modal-head"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div><button className="quiet" onClick={onClose} disabled={closeDisabled} aria-label={closeLabel}>×</button></div>{children}</dialog>}
export function Field({label,children}:FieldProps){return <label className="field">{label}{children}</label>}
export function KV({rows}:KVProps){return <dl className="kv">{rows.map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v??'—'}</dd></React.Fragment>)}</dl>}

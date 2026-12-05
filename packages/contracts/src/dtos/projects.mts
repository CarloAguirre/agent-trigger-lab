import type { ActivityScope, EdtImportStatus } from '../enums/project.mjs';

export interface ProjectImportRequest {name:string;filename:string;base64:string}
export interface ProjectSource {filename:string;sha256:string;sheet:string;headerRow:number}
export interface Activity {id:string;row:number;wbs:string;stage:string;phase:string;module:string;submodule:string;title:string;source:string;role:string;team:string;hours:number;roleHours:number;description:string;scope:`${ActivityScope}`;status:`${EdtImportStatus}`}
export interface Stage {code:string;title:string;start:number|null;end:number|null;deliverable:string}
export interface ProjectSummary {id:string;name:string;status:`${EdtImportStatus}`;createdAt:string;source:ProjectSource;metrics:{activities:number;development:number;external:number;hours:number;developmentHours:number;weeks:number;teams:{team:string;count:number;hours:number}[]}}
export interface ProjectDetail extends Omit<ProjectSummary,'metrics'> {activities:Activity[];stages:Stage[];assumptions:{type:string;source:string;condition:string}[];weekly:{week:string;development:number;phases:string}[];warnings:string[];headerRow:number}

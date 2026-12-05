import type {DataSourceOptions} from 'typeorm';
import {ProjectEntity} from '../modules/projects/entities/project.entity.js';
import {EdtImportEntity} from '../modules/projects/entities/edt-import.entity.js';
import {EdtStageEntity} from '../modules/projects/entities/edt-stage.entity.js';
import {EdtActivityEntity} from '../modules/projects/entities/edt-activity.entity.js';
import {CreateProjectEdt1796428800000} from './migrations/1796428800000-create-project-edt.js';

export const databaseEntities=[ProjectEntity,EdtImportEntity,EdtStageEntity,EdtActivityEntity];
export function databaseOptions(url:string|undefined,schema='public'):Extract<DataSourceOptions,{type:'postgres'}>{
 if(!url)throw Error('ACC_DATABASE_URL is required');
 let parsed:URL;
 try{parsed=new URL(url);}catch{throw Error('Invalid PostgreSQL connection URL');}
 if(!['postgres:','postgresql:'].includes(parsed.protocol)||!parsed.hostname||parsed.pathname.length<=1)throw Error('Invalid PostgreSQL connection URL');
 if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid database schema');
 return {
  type:'postgres',url,schema,entities:databaseEntities,
  migrations:[CreateProjectEdt1796428800000],migrationsTableName:'acc_migrations',
  synchronize:false,dropSchema:false,migrationsRun:false,logging:false,
  migrationsTransactionMode:'all',
  extra:{connectionTimeoutMillis:5000},
 };
}

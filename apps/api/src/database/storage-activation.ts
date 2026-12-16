import type {DataSource} from 'typeorm';
import {StorageActivationEntity} from './entities/storage-activation.entity.js';
import {readActivation} from './activation-marker.js';
export {readActivation,persistActivation,activationFilename,type ActivationMarker} from './activation-marker.js';

export async function assertActivated(db:DataSource,root:string){
 const local=readActivation(root),row=await db.manager.findOneBy(StorageActivationEntity,{id:1});
 if(!local||!row||local.activationId!==row.activationId||local.sourceDigest!==row.sourceDigest)throw Error('PostgreSQL activation missing or does not match this database');
}

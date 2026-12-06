import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import type {UnifiedLaunchPhase} from '@agent/contracts';
import {ProjectEntity} from '../../projects/entities/project.entity.js';
@Entity('acc_unified_launches')
export class UnifiedLaunchEntity {
 @PrimaryColumn('uuid') id!:string;
 @Column('uuid',{name:'project_id'}) projectId!:string;
 @ManyToOne(()=>ProjectEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'project_id'}) project?:ProjectEntity;
 @Column('integer') version!:number;
 @Column('varchar',{length:20}) phase!:UnifiedLaunchPhase;
 @Column('varchar',{name:'record_hash',length:64}) recordHash!:string;
 @Column('text',{name:'record_json'}) recordJson!:string;
}
@Entity('acc_unified_launch_events')
export class UnifiedLaunchEventEntity {
 @PrimaryColumn('uuid',{name:'launch_id'}) launchId!:string;
 @PrimaryColumn('integer') version!:number;
 @ManyToOne(()=>UnifiedLaunchEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'launch_id'}) launch?:UnifiedLaunchEntity;
 @Column('varchar',{length:20}) phase!:UnifiedLaunchPhase;
 @Column('varchar',{name:'proposal_hash',length:64,nullable:true}) proposalHash!:string|null;
 @Column('timestamptz') at!:Date;
}

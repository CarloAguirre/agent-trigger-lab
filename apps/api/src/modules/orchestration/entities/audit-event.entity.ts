import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ExecutionSnapshotEntity} from './execution-snapshot.entity.js';
import {RunnerPhase} from '@agent/contracts';

@Entity('acc_execution_audit_events')
export class AuditEventEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @PrimaryColumn('integer') position!:number;
 @ManyToOne(()=>ExecutionSnapshotEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'snapshot_hash',referencedColumnName:'snapshotHash'}])
 snapshot?:ExecutionSnapshotEntity;
 @Column({type:'enum',enum:RunnerPhase,enumName:'acc_runner_phase'}) phase!:RunnerPhase;
 @Column('timestamptz') at!:Date;
}

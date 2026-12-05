import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ExecutionSnapshotEntity} from './execution-snapshot.entity.js';

@Entity('acc_verification_runs')
export class VerificationRunEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @PrimaryColumn('integer') position!:number;
 @ManyToOne(()=>ExecutionSnapshotEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'snapshot_hash',referencedColumnName:'snapshotHash'}])
 snapshot?:ExecutionSnapshotEntity;
 @PrimaryColumn('varchar',{length:12}) origin!:'history'|'repair'|'current';
 @Column('text',{name:'activity_id'}) activityId!:string;
 @Column('varchar',{length:40}) commit!:string;
 @Column('text',{name:'run_id',nullable:true}) runId!:string|null;
 @Column('text',{nullable:true}) conclusion!:string|null;
 @Column('timestamptz',{nullable:true}) at!:Date|null;
}

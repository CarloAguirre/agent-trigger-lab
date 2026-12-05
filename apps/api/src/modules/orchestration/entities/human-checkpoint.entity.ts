import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ExecutionSnapshotEntity} from './execution-snapshot.entity.js';

@Entity('acc_human_checkpoints')
export class HumanCheckpointEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @PrimaryColumn('integer') position!:number;
 @ManyToOne(()=>ExecutionSnapshotEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'snapshot_hash',referencedColumnName:'snapshotHash'}])
 snapshot?:ExecutionSnapshotEntity;
 @PrimaryColumn('varchar',{length:20}) kind!:'acceptance'|'blocker_resolution'|'dependency_review';
 @Column('text',{name:'activity_id'}) activityId!:string;
 @Column('text') evidence!:string;
 @Column('timestamptz') at!:Date;
}

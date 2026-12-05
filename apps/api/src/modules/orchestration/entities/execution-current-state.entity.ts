import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ExecutionSnapshotEntity} from './execution-snapshot.entity.js';

@Entity('acc_execution_current_state')
export class ExecutionCurrentStateEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('smallint',{name:'engine_schema'}) engineSchema!:number;
 @Column('integer') version!:number;
 @Column('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @ManyToOne(()=>ExecutionSnapshotEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'engine_schema',referencedColumnName:'engineSchema'},{name:'snapshot_hash',referencedColumnName:'snapshotHash'}])
 snapshot?:ExecutionSnapshotEntity;
}

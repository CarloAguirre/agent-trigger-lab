import {Column,Entity,PrimaryColumn} from 'typeorm';
@Entity('acc_multi_execution_snapshots')
export class MultiExecutionSnapshotEntity{
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('integer') version!:number;
 @Column('uuid',{name:'execution_id'}) executionId!:string;
 @Column('varchar',{name:'revision_hash',length:64}) revisionHash!:string;
 @Column('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @Column('text',{name:'state_json'}) stateJson!:string;
}
@Entity('acc_multi_execution_current')
export class MultiExecutionCurrentEntity{
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @Column('integer') version!:number;
}

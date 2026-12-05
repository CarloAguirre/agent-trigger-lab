import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {RunnerPhase} from '@agent/contracts';
import {PlanRevisionEntity} from '../../planning/entities/plan-revision.entity.js';

@Entity('acc_execution_snapshots')
@Index('acc_execution_id_idx',['projectId','executionId'])
export class ExecutionSnapshotEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('varchar',{name:'snapshot_hash',length:64}) snapshotHash!:string;
 @Column('varchar',{name:'revision_hash',length:64}) revisionHash!:string;
 @ManyToOne(()=>PlanRevisionEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_execution_plan_fk'},{name:'revision_hash',referencedColumnName:'revisionHash',foreignKeyConstraintName:'acc_execution_plan_fk'}])
 revision?:PlanRevisionEntity;
 @Column('uuid',{name:'execution_id'}) executionId!:string;
 @Column('smallint',{name:'engine_schema'}) engineSchema!:number;
 @Column({type:'enum',enum:RunnerPhase,enumName:'acc_runner_phase'}) phase!:RunnerPhase;
 @Column('text') repository!:string;
 @Column('text') branch!:string;
 @Column('varchar',{length:40}) base!:string;
 @Column('bigint',{name:'workflow_id'}) workflowId!:string;
 @Column('varchar',{name:'proposal_hash',length:64}) proposalHash!:string;
 @Column('text',{name:'state_json'}) stateJson!:string;
}

import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {PlanningPhase} from '@agent/contracts';
import {ProjectEntity} from '../../projects/entities/project.entity.js';

@Entity('acc_plan_revisions')
@Index('acc_plan_proposal_idx',['projectId','proposalHash'])
export class PlanRevisionEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @PrimaryColumn('varchar',{name:'revision_hash',length:64})
 revisionHash!:string;
 @ManyToOne(()=>ProjectEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'project_id',foreignKeyConstraintName:'acc_plan_project_fk'})
 project?:ProjectEntity;
 @Column('varchar',{name:'context_hash',length:64})
 contextHash!:string;
 @Column('varchar',{name:'proposal_hash',length:64,nullable:true})
 proposalHash!:string|null;
 @Column({type:'enum',enum:PlanningPhase,enumName:'acc_planning_phase'})
 phase!:PlanningPhase;
 @Column('timestamptz',{name:'created_at'})
 createdAt!:Date;
 @Column('timestamptz',{name:'reviewed_at',nullable:true})
 reviewedAt!:Date|null;
 // JSON text preserves property order for existing JSON.stringify-based hashes.
 // No new approval is inferred from this historical record.
 @Column('text',{name:'state_json'})
 stateJson!:string;
}

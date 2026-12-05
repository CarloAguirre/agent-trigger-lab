import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ExecutionMode} from '@agent/contracts';
import {PlanRevisionEntity} from './plan-revision.entity.js';
import {EdtActivityEntity} from '../../projects/entities/edt-activity.entity.js';

@Entity('acc_planned_activities')
@Index('acc_planned_position_uq',['projectId','revisionHash','position'],{unique:true})
export class PlannedActivityEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @PrimaryColumn('varchar',{name:'revision_hash',length:64})
 revisionHash!:string;
 @PrimaryColumn('text',{name:'activity_id'})
 activityId!:string;
 @ManyToOne(()=>PlanRevisionEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_planned_revision_fk'},{name:'revision_hash',referencedColumnName:'revisionHash',foreignKeyConstraintName:'acc_planned_revision_fk'}])
 revision?:PlanRevisionEntity;
 @ManyToOne(()=>EdtActivityEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_planned_source_fk'},{name:'activity_id',referencedColumnName:'id',foreignKeyConstraintName:'acc_planned_source_fk'}])
 activity?:EdtActivityEntity;
 @Column('integer')
 position!:number;
 @Column({type:'enum',enum:ExecutionMode,enumName:'acc_execution_mode'})
 mode!:ExecutionMode;
 @Column('text')
 objective!:string;
 @Column('text')
 validation!:string;
 @Column('jsonb')
 acceptance!:string[];
 @Column('jsonb')
 blockers!:string[];
 @Column('jsonb')
 principles!:string[];
 @Column('jsonb',{nullable:true})
 paths!:string[]|null;
}

import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {PlannedActivityEntity} from './planned-activity.entity.js';

@Entity('acc_activity_dependencies')
@Index('acc_dependency_position_uq',['projectId','revisionHash','activityId','position'],{unique:true})
export class ActivityDependencyEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @PrimaryColumn('varchar',{name:'revision_hash',length:64})
 revisionHash!:string;
 @PrimaryColumn('text',{name:'activity_id'})
 activityId!:string;
 @PrimaryColumn('text',{name:'depends_on_id'})
 dependsOnId!:string;
 @Column('integer')
 position!:number;
 @ManyToOne(()=>PlannedActivityEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_dependency_activity_fk'},{name:'revision_hash',referencedColumnName:'revisionHash',foreignKeyConstraintName:'acc_dependency_activity_fk'},{name:'activity_id',referencedColumnName:'activityId',foreignKeyConstraintName:'acc_dependency_activity_fk'}])
 activity?:PlannedActivityEntity;
 @ManyToOne(()=>PlannedActivityEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_dependency_target_fk'},{name:'revision_hash',referencedColumnName:'revisionHash',foreignKeyConstraintName:'acc_dependency_target_fk'},{name:'depends_on_id',referencedColumnName:'activityId',foreignKeyConstraintName:'acc_dependency_target_fk'}])
 dependency?:PlannedActivityEntity;
}

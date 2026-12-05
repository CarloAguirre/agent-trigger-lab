import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ProjectEntity} from './project.entity.js';
import {IntegrationRevisionEntity} from '../../integrations/entities/integration-revision.entity.js';
import {PlanRevisionEntity} from '../../planning/entities/plan-revision.entity.js';

@Entity('acc_project_current_state')
export class ProjectCurrentStateEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @ManyToOne(()=>ProjectEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'project_id'}) project?:ProjectEntity;
 @Column('integer') version!:number;
 @Column('uuid',{name:'integration_revision_id'}) integrationRevisionId!:string;
 @ManyToOne(()=>IntegrationRevisionEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'integration_revision_id',referencedColumnName:'revisionId'}])
 integrationRevision?:IntegrationRevisionEntity;
 @Column('varchar',{name:'plan_revision_hash',length:64,nullable:true}) planRevisionHash!:string|null;
 @ManyToOne(()=>PlanRevisionEntity,{nullable:true,onDelete:'RESTRICT'})
 @JoinColumn([{name:'project_id',referencedColumnName:'projectId'},{name:'plan_revision_hash',referencedColumnName:'revisionHash'}])
 planRevision?:PlanRevisionEntity;
}

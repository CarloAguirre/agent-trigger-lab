import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import type {Integrations} from '@agent/contracts';
import {ProjectEntity} from '../../projects/entities/project.entity.js';

// Configuration snapshot, not credentials or a live authorization.
@Entity('acc_project_integrations')
export class ProjectIntegrationEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @ManyToOne(()=>ProjectEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'project_id',foreignKeyConstraintName:'acc_integration_project_fk'})
 project?:ProjectEntity;
 @Column('jsonb',{nullable:true})
 github!:NonNullable<Integrations['github']>|null;
 @Column('jsonb',{nullable:true})
 chat!:NonNullable<Integrations['chat']>|null;
 @Column('jsonb',{nullable:true})
 pstack!:NonNullable<Integrations['pstack']>|null;
}

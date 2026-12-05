import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import type {Integrations} from '@agent/contracts';
import {ProjectEntity} from '../../projects/entities/project.entity.js';

@Entity('acc_integration_revisions')
export class IntegrationRevisionEntity {
 @PrimaryColumn('uuid',{name:'project_id'}) projectId!:string;
 @PrimaryColumn('uuid',{name:'revision_id'}) revisionId!:string;
 @ManyToOne(()=>ProjectEntity,{nullable:false,onDelete:'RESTRICT'})
 @JoinColumn({name:'project_id'}) project?:ProjectEntity;
 @Column('jsonb') configuration!:Integrations;
}

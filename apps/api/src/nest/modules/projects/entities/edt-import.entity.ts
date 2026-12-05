import {Column,Entity,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ProjectImportConstraints,type ProjectDetail} from '@agent/contracts';
import {ProjectEntity} from './project.entity.js';

// One immutable EDT snapshot per project for compatibility with v7.
// Future revisions must be modeled separately, not overwrite this import.
@Entity('acc_edt_imports')
export class EdtImportEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @ManyToOne(()=>ProjectEntity,{onDelete:'RESTRICT',nullable:false})
 @JoinColumn({name:'project_id',foreignKeyConstraintName:'acc_edt_import_project_fk'})
 project?:ProjectEntity;
 @Column('varchar',{length:ProjectImportConstraints.filename.maxLength})
 filename!:string;
 @Column('varchar',{length:64})
 sha256!:string;
 @Column('text')
 sheet!:string;
 @Column('integer',{name:'header_row'})
 headerRow!:number;
 @Column('jsonb')
 assumptions!:ProjectDetail['assumptions'];
 @Column('jsonb')
 weekly!:ProjectDetail['weekly'];
 @Column('jsonb')
 warnings!:string[];
}

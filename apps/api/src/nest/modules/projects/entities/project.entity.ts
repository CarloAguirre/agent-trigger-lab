import {Column,Entity,Index,PrimaryColumn} from 'typeorm';
import {EdtImportStatus,ProjectImportConstraints} from '@agent/contracts';

@Entity('acc_projects')
@Index('acc_projects_created_at_idx',['createdAt'])
export class ProjectEntity {
 @PrimaryColumn('uuid')
 id!:string;
 @Column('varchar',{length:ProjectImportConstraints.name.maxLength})
 name!:string;
 @Column({type:'enum',enum:EdtImportStatus,enumName:'acc_edt_import_status'})
 status!:EdtImportStatus;
 @Column('timestamptz',{name:'created_at'})
 createdAt!:Date;
}

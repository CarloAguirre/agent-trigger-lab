import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {EdtImportEntity} from './edt-import.entity.js';

@Entity('acc_edt_stages')
@Index('acc_edt_stage_order_uq',['projectId','position'],{unique:true})
export class EdtStageEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 @PrimaryColumn('varchar',{length:120})
 code!:string;
 @ManyToOne(()=>EdtImportEntity,{onDelete:'RESTRICT',nullable:false})
 @JoinColumn({name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_edt_stage_import_fk'})
 edtImport?:EdtImportEntity;
 @Column('integer')
 position!:number;
 @Column('text')
 title!:string;
 @Column('integer',{name:'start_week',nullable:true})
 start!:number|null;
 @Column('integer',{name:'end_week',nullable:true})
 end!:number|null;
 @Column('text')
 deliverable!:string;
}

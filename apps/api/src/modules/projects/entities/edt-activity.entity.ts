import {Column,Entity,Index,JoinColumn,ManyToOne,PrimaryColumn} from 'typeorm';
import {ActivityScope,EdtImportStatus} from '@agent/contracts';
import {EdtStageEntity} from './edt-stage.entity.js';

@Entity('acc_edt_activities')
@Index('acc_edt_activity_order_uq',['projectId','position'],{unique:true})
@Index('acc_edt_activity_row_uq',['projectId','row'],{unique:true})
@Index('acc_edt_activity_stage_idx',['projectId','stage'])
export class EdtActivityEntity {
 @PrimaryColumn('uuid',{name:'project_id'})
 projectId!:string;
 // Original digest-row identifier is scoped by project; WBS is not unique.
 @PrimaryColumn('text')
 id!:string;
 @Column('integer')
 position!:number;
 @Column('integer',{name:'source_row'})
 row!:number;
 @Column('varchar',{length:120})
 wbs!:string;
 @Column('varchar',{length:120})
 stage!:string;
 @ManyToOne(()=>EdtStageEntity,{onDelete:'RESTRICT',nullable:false})
 @JoinColumn([
  {name:'project_id',referencedColumnName:'projectId',foreignKeyConstraintName:'acc_edt_activity_stage_fk'},
  {name:'stage',referencedColumnName:'code',foreignKeyConstraintName:'acc_edt_activity_stage_fk'},
 ])
 edtStage?:EdtStageEntity;
 @Column('text')
 phase!:string;
 @Column('text')
 module!:string;
 @Column('text')
 submodule!:string;
 @Column('text')
 title!:string;
 @Column('text')
 source!:string;
 @Column('varchar',{length:120})
 role!:string;
 @Column('varchar',{length:120})
 team!:string;
 @Column('double precision')
 hours!:number;
 @Column('double precision',{name:'role_hours'})
 roleHours!:number;
 @Column('text')
 description!:string;
 @Column({type:'enum',enum:ActivityScope,enumName:'acc_activity_scope'})
 scope!:ActivityScope;
 @Column({type:'enum',enum:EdtImportStatus,enumName:'acc_edt_import_status'})
 status!:EdtImportStatus;
}

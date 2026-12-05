import {Column,Entity,PrimaryColumn} from 'typeorm';

@Entity('acc_storage_activation')
export class StorageActivationEntity{
 @PrimaryColumn('smallint') id!:number;
 @Column('uuid',{name:'activation_id'}) activationId!:string;
 @Column('varchar',{name:'source_digest',length:64}) sourceDigest!:string;
 @Column('timestamptz',{name:'activated_at'}) activatedAt!:Date;
}

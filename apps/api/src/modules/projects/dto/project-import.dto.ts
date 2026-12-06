import {ApiProperty} from '@nestjs/swagger';
import {ProjectImportConstraints, type ProjectImportRequest} from '@agent/contracts';
import {IsString, Matches, MaxLength} from 'class-validator';

export class ProjectImportDto implements ProjectImportRequest {
 @IsString()
 @Matches(/\S/)
 @MaxLength(ProjectImportConstraints.name.maxLength)
 @ApiProperty({type:String,maxLength:ProjectImportConstraints.name.maxLength,description:'Nonblank project name'})
 name!:string;

 @IsString()
 @MaxLength(ProjectImportConstraints.filename.maxLength)
 @Matches(/^[^\\/]*\.xlsx$/i)
 @ApiProperty({type:String,maxLength:ProjectImportConstraints.filename.maxLength,description:'XLSX filename without directory separators'})
 filename!:string;

 @IsString()
 @Matches(/^[A-Za-z0-9+/]+={0,2}$/)
 @ApiProperty({type:String,format:'byte',description:'Base64 XLSX; decoded maximum 8 MiB'})
 base64!:string;
}

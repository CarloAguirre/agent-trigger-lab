import {ProjectImportConstraints, type ProjectImportRequest} from '@agent/contracts';
import {IsString, Matches, MaxLength} from 'class-validator';

export class ProjectImportDto implements ProjectImportRequest {
 @IsString()
 @Matches(/\S/)
 @MaxLength(ProjectImportConstraints.name.maxLength)
 name!:string;

 @IsString()
 @MaxLength(ProjectImportConstraints.filename.maxLength)
 @Matches(/^[^\\/]*\.xlsx$/i)
 filename!:string;

 @IsString()
 @Matches(/^[A-Za-z0-9+/]+={0,2}$/)
 base64!:string;
}

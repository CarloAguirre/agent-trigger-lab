import type {GithubConfigRequest,ChatConfigRequest,PstackConfigRequest,RepositoryOptionsRequest} from '@agent/contracts';
import {IsString,IsInt,Min,Max} from 'class-validator';

export class GithubConfigDto implements GithubConfigRequest {
 @IsString()
 repository!:string;

 @IsString()
 branch!:string;

 @IsInt()
 @Min(1)
 @Max(Number.MAX_SAFE_INTEGER)
 workflowId!:number;
}

export class ChatConfigDto implements ChatConfigRequest {
 @IsString()
 url!:string;
}

export class PstackConfigDto implements PstackConfigRequest {
 @IsString()
 repository!:string;

 @IsString()
 ref!:string;
}

export class RepositoryOptionsDto implements RepositoryOptionsRequest {
 @IsString()
 repository!:string;
}

import {ApiProperty} from '@nestjs/swagger';
import type {GithubConfigRequest,ChatConfigRequest,PstackConfigRequest,RepositoryOptionsRequest} from '@agent/contracts';
import {IsString,IsInt,Min,Max} from 'class-validator';

export class GithubConfigDto implements GithubConfigRequest {
 @IsString()
 @ApiProperty({type:String,description:'GitHub owner/repository'})
 repository!:string;

 @IsString()
 @ApiProperty({type:String})
 branch!:string;

 @IsInt()
 @Min(1)
 @Max(Number.MAX_SAFE_INTEGER)
 @ApiProperty({type:Number,minimum:1,maximum:Number.MAX_SAFE_INTEGER})
 workflowId!:number;
}

export class ChatConfigDto implements ChatConfigRequest {
 @IsString()
 @ApiProperty({type:String,description:'Optional ChatGPT conversation association; not authentication'})
 url!:string;
}

export class PstackConfigDto implements PstackConfigRequest {
 @IsString()
 @ApiProperty({type:String,description:'GitHub owner/repository'})
 repository!:string;

 @IsString()
 @ApiProperty({type:String})
 ref!:string;
}

export class RepositoryOptionsDto implements RepositoryOptionsRequest {
 @IsString()
 @ApiProperty({type:String,description:'GitHub owner/repository'})
 repository!:string;
}

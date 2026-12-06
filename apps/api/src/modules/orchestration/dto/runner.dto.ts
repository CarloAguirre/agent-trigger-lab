import {ApiProperty} from '@nestjs/swagger';
import type {ResolveHumanRequest,ReviewDependenciesRequest,DependencyReviewSelection} from '@agent/contracts';
import {Type} from 'class-transformer';
import {IsArray,ArrayMinSize,ArrayMaxSize,IsInt,Max,IsString,Matches,MaxLength,ValidateNested} from 'class-validator';

export class EmptyRunnerDto {}

export class ResolveHumanDto implements ResolveHumanRequest {
 @Matches(/^[a-f0-9]{64}$/)
 @ApiProperty({type:String,pattern:'^[a-f0-9]{64}$'})
 proposalHash!:string;
 @IsString()
 @ApiProperty({type:String})
 activityId!:string;
 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 @ApiProperty({type:String,maxLength:2000})
 evidence!:string;
}

export class DependencyReviewSelectionDto implements DependencyReviewSelection {
 @IsString()
 @ApiProperty({type:String})
 activityId!:string;
 @IsInt()
 @Max(Number.MAX_SAFE_INTEGER)
 @ApiProperty({type:Number,maximum:Number.MAX_SAFE_INTEGER})
 index!:number;
 @IsString()
 @ApiProperty({type:String})
 text!:string;
}

export class ReviewDependenciesDto implements ReviewDependenciesRequest {
 @Matches(/^[a-f0-9]{64}$/)
 @ApiProperty({type:String,pattern:'^[a-f0-9]{64}$'})
 proposalHash!:string;
 @IsArray()
 @ArrayMinSize(1)
 @ArrayMaxSize(72)
 @ValidateNested({each:true})
 @Type(()=>DependencyReviewSelectionDto)
 @ApiProperty({type:()=>[DependencyReviewSelectionDto],minItems:1,maxItems:72})
 selections!:DependencyReviewSelectionDto[];
}

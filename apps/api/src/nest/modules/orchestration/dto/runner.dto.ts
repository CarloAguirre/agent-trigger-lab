import type {ResolveHumanRequest,ReviewDependenciesRequest,DependencyReviewSelection} from '@agent/contracts';
import {Type} from 'class-transformer';
import {IsArray,ArrayMinSize,ArrayMaxSize,IsInt,Max,IsString,Matches,MaxLength,ValidateNested} from 'class-validator';

export class EmptyRunnerDto {}

export class ResolveHumanDto implements ResolveHumanRequest {
 @Matches(/^[a-f0-9]{64}$/)
 proposalHash!:string;
 @IsString()
 activityId!:string;
 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 evidence!:string;
}

export class DependencyReviewSelectionDto implements DependencyReviewSelection {
 @IsString()
 activityId!:string;
 @IsInt()
 @Max(Number.MAX_SAFE_INTEGER)
 index!:number;
 @IsString()
 text!:string;
}

export class ReviewDependenciesDto implements ReviewDependenciesRequest {
 @Matches(/^[a-f0-9]{64}$/)
 proposalHash!:string;
 @IsArray()
 @ArrayMinSize(1)
 @ArrayMaxSize(72)
 @ValidateNested({each:true})
 @Type(()=>DependencyReviewSelectionDto)
 selections!:DependencyReviewSelectionDto[];
}

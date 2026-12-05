import {ExecutionMode,type PlannedActivity,type PlanProposal,type PlanReview} from '@agent/contracts';
import {Type} from 'class-transformer';
import {ArrayMaxSize,ArrayMinSize,ArrayUnique,IsArray,IsEnum,IsString,Matches,MaxLength,ValidateIf,ValidateNested} from 'class-validator';

export class EmptyPlanningDto {}

export class PlannedActivityDto implements PlannedActivity {
 @IsString()
 id!:string;

 @IsEnum(ExecutionMode)
 mode!:PlannedActivity['mode'];

 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 objective!:string;

 @IsArray()
 @ArrayMaxSize(100)
 @ArrayUnique()
 @IsString({each:true})
 dependencies!:string[];

 @IsArray()
 @ArrayMinSize(1)
 @ArrayMaxSize(12)
 @IsString({each:true})
 @Matches(/\S/,{each:true})
 @MaxLength(2000,{each:true})
 acceptance!:string[];

 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 validation!:string;

 @IsArray()
 @ArrayMaxSize(12)
 @IsString({each:true})
 @Matches(/\S/,{each:true})
 @MaxLength(2000,{each:true})
 blockers!:string[];

 @IsArray()
 @ArrayMinSize(1)
 @ArrayUnique()
 @IsString({each:true})
 principles!:string[];

 @ValidateIf((_object,value)=>value!==undefined)
 @IsArray()
 @ArrayMaxSize(40)
 @ArrayUnique()
 @IsString({each:true})
 paths?:string[];
}

export class PlanProposalDto implements PlanProposal {
 @Matches(/^[a-f0-9]{64}$/)
 contextHash!:string;

 @IsArray()
 @ArrayMaxSize(100)
 @ValidateNested({each:true})
 @Type(()=>PlannedActivityDto)
 activities!:PlannedActivityDto[];
}

export class PlanReviewDto implements PlanReview {
 @Matches(/^[a-f0-9]{64}$/)
 proposalHash!:string;
}

import {ApiProperty,ApiPropertyOptional} from '@nestjs/swagger';
import {ExecutionMode,type PlannedActivity,type PlanProposal,type PlanReview} from '@agent/contracts';
import {Type} from 'class-transformer';
import {ArrayMaxSize,ArrayMinSize,ArrayUnique,IsArray,IsEnum,IsString,Matches,MaxLength,ValidateIf,ValidateNested} from 'class-validator';

export class EmptyPlanningDto {}

export class PlannedActivityDto implements PlannedActivity {
 @IsString()
 @ApiProperty({type:String,description:'Original EDT activity identifier'})
 id!:string;

 @IsEnum(ExecutionMode)
 @ApiProperty({enum:ExecutionMode})
 mode!:PlannedActivity['mode'];

 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 @ApiProperty({type:String,maxLength:2000})
 objective!:string;

 @IsArray()
 @ArrayMaxSize(100)
 @ArrayUnique()
 @IsString({each:true})
 @ApiProperty({type:[String],maxItems:100,uniqueItems:true})
 dependencies!:string[];

 @IsArray()
 @ArrayMinSize(1)
 @ArrayMaxSize(12)
 @IsString({each:true})
 @Matches(/\S/,{each:true})
 @MaxLength(2000,{each:true})
 @ApiProperty({type:[String],minItems:1,maxItems:12})
 acceptance!:string[];

 @IsString()
 @Matches(/\S/)
 @MaxLength(2000)
 @ApiProperty({type:String,maxLength:2000})
 validation!:string;

 @IsArray()
 @ArrayMaxSize(12)
 @IsString({each:true})
 @Matches(/\S/,{each:true})
 @MaxLength(2000,{each:true})
 @ApiProperty({type:[String],maxItems:12})
 blockers!:string[];

 @IsArray()
 @ArrayMinSize(1)
 @ArrayUnique()
 @IsString({each:true})
 @ApiProperty({type:[String],minItems:1,uniqueItems:true})
 principles!:string[];

 @ValidateIf((_object,value)=>value!==undefined)
 @IsArray()
 @ArrayMaxSize(40)
 @ArrayUnique()
 @IsString({each:true})
 @ApiPropertyOptional({type:[String],maxItems:40,uniqueItems:true,description:'Required in schema 2; only AGENT may declare exact paths'})
 paths?:string[];
}

export class PlanProposalDto implements PlanProposal {
 @Matches(/^[a-f0-9]{64}$/)
 @ApiProperty({type:String,pattern:'^[a-f0-9]{64}$'})
 contextHash!:string;

 @IsArray()
 @ArrayMaxSize(100)
 @ValidateNested({each:true})
 @Type(()=>PlannedActivityDto)
 @ApiProperty({type:()=>[PlannedActivityDto],maxItems:100})
 activities!:PlannedActivityDto[];
}

export class PlanReviewDto implements PlanReview {
 @Matches(/^[a-f0-9]{64}$/)
 @ApiProperty({type:String,pattern:'^[a-f0-9]{64}$'})
 proposalHash!:string;
}

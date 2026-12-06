import {ApiTags,ApiUnauthorizedResponse,ApiForbiddenResponse,ApiBadRequestResponse} from '@nestjs/swagger';
import {Body,Controller,Get,HttpCode,Param,Post,Req} from '@nestjs/common';
import type {PlanProposal,ScopedPlanProposal} from '@agent/contracts';
import {EmptyPlanningDto,PlanProposalDto,PlanReviewDto} from './dto/planning.dto.js';
import {PlanningService} from './planning.service.js';

@ApiTags('Planning')
@ApiUnauthorizedResponse({description:'Local session required'})
@ApiForbiddenResponse({description:'Local origin required'})
@ApiBadRequestResponse({description:'Invalid request or unmet execution precondition'})
@Controller('api/projects/:id')
export class PlanningController {
 constructor(private readonly planning:PlanningService){}
 @Get('planner')
 get(@Param('id') id:string){return this.planning.get(id);}
 @Post('planner/context')
 @HttpCode(200)
 prepare(@Param('id') id:string,@Body() _data:EmptyPlanningDto){return this.planning.prepare(id);}
 @Post('planner/proposal')
 @HttpCode(200)
 propose(@Param('id') id:string,@Body() _validated:PlanProposalDto,@Req() req:{body:PlanProposal|ScopedPlanProposal}){
  // The raw body passed exact-shape and DTO checks. Preserve JSON property order:
  // validatePlan hashes the original proposal, not a class-transformer reconstruction.
  return this.planning.propose(id,req.body);
 }
 @Post('planner/approve')
 @HttpCode(200)
 approve(@Param('id') id:string,@Body() data:PlanReviewDto){return this.planning.approve(id,data);}
 @Post('planning-channel/dispatch')
 @HttpCode(200)
 dispatch(@Param('id') id:string,@Body() _data:EmptyPlanningDto){return this.planning.dispatch(id);}
 @Post('planning-channel/sync')
 @HttpCode(200)
 sync(@Param('id') id:string,@Body() _data:EmptyPlanningDto){return this.planning.sync(id);}
 @Post('planning-channel/cancel')
 @HttpCode(200)
 cancel(@Param('id') id:string,@Body() _data:EmptyPlanningDto){return this.planning.cancel(id);}
}

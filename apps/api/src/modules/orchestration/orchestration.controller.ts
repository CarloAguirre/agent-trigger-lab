import {ApiTags,ApiUnauthorizedResponse,ApiForbiddenResponse,ApiBadRequestResponse} from '@nestjs/swagger';
import {Body,Controller,Get,HttpCode,Param,Post} from '@nestjs/common';
import {EmptyRunnerDto,ResolveHumanDto,ReviewDependenciesDto} from './dto/runner.dto.js';
import {OrchestrationService} from './orchestration.service.js';

@ApiTags('Orchestration')
@ApiUnauthorizedResponse({description:'Local session required'})
@ApiForbiddenResponse({description:'Local origin required'})
@ApiBadRequestResponse({description:'Invalid request or unmet execution precondition'})
@Controller('api/projects/:id/runner')
export class OrchestrationController {
 constructor(private readonly orchestration:OrchestrationService){}
 @Get()
 get(@Param('id') id:string){return this.orchestration.get(id);}
 @Get('visual/:artifact/:scenario/:width/:kind')
 visualImage(@Param('id') id:string,@Param('artifact') artifact:string,@Param('scenario') scenario:string,@Param('width') width:string,@Param('kind') kind:string){return this.orchestration.visualImage(id,artifact,scenario,width,kind);}
 @Post('start')
 @HttpCode(200)
 start(@Param('id') id:string,@Body() _data:EmptyRunnerDto){return this.orchestration.start(id);}
 @Post('resume')
 @HttpCode(200)
 resume(@Param('id') id:string,@Body() _data:EmptyRunnerDto){return this.orchestration.resume(id);}
 @Post('stop')
 @HttpCode(200)
 stop(@Param('id') id:string,@Body() _data:EmptyRunnerDto){return this.orchestration.stop(id);}
 @Post('repair')
 @HttpCode(200)
 repair(@Param('id') id:string,@Body() _data:EmptyRunnerDto){return this.orchestration.repair(id);}
 @Post('resolve-human')
 @HttpCode(200)
 resolveHuman(@Param('id') id:string,@Body() data:ResolveHumanDto){return this.orchestration.resolveHuman(id,data);}
 @Post('review-dependencies')
 @HttpCode(200)
 reviewDependencies(@Param('id') id:string,@Body() data:ReviewDependenciesDto){return this.orchestration.reviewDependencies(id,data);}
}

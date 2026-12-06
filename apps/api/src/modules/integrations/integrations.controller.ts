import {ApiTags,ApiUnauthorizedResponse,ApiForbiddenResponse,ApiBadRequestResponse} from '@nestjs/swagger';
import {Body,Controller,Get,HttpCode,Param,Post} from '@nestjs/common';
import {GithubConfigDto,ChatConfigDto,PstackConfigDto,RepositoryOptionsDto} from './dto/integration.dto.js';
import {IntegrationsService} from './integrations.service.js';

@ApiTags('Integrations')
@ApiUnauthorizedResponse({description:'Local session required'})
@ApiForbiddenResponse({description:'Local origin required'})
@ApiBadRequestResponse({description:'Invalid request or unmet execution precondition'})
@Controller('api/projects/:id/integrations')
export class IntegrationsController {
 constructor(private readonly integrations:IntegrationsService){}
 @Get()
 get(@Param('id') id:string){return this.integrations.get(id);}
 @Get('repositories')
 repositories(@Param('id') id:string){return this.integrations.repositories(id);}
 @Get('health')
 health(@Param('id') id:string){return this.integrations.health(id);}
 @Post('options')
 @HttpCode(200)
 options(@Param('id') id:string,@Body() data:RepositoryOptionsDto){return this.integrations.options(id,data);}
 @Post('github')
 @HttpCode(200)
 configureGithub(@Param('id') id:string,@Body() data:GithubConfigDto){return this.integrations.configureGithub(id,data);}
 @Post('chat')
 @HttpCode(200)
 configureChat(@Param('id') id:string,@Body() data:ChatConfigDto){return this.integrations.configureChat(id,data);}
 @Post('pstack')
 @HttpCode(200)
 configurePstack(@Param('id') id:string,@Body() data:PstackConfigDto){return this.integrations.configurePstack(id,data);}
}

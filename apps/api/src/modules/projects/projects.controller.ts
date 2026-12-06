import {ApiTags,ApiUnauthorizedResponse,ApiForbiddenResponse,ApiBadRequestResponse} from '@nestjs/swagger';
import {Body,Controller,Get,Param,Post} from '@nestjs/common';
import {ProjectImportDto} from './dto/project-import.dto.js';
import {ProjectsService} from './projects.service.js';

@ApiTags('Projects')
@ApiUnauthorizedResponse({description:'Local session required'})
@ApiForbiddenResponse({description:'Local origin required'})
@ApiBadRequestResponse({description:'Invalid request or unmet execution precondition'})
@Controller('api/projects')
export class ProjectsController {
 constructor(private readonly projects:ProjectsService){}
 @Get()
 list(){return this.projects.list();}
 @Get(':id')
 get(@Param('id') id:string){return this.projects.get(id);}
 @Post('import')
 importWorkbook(@Body() data:ProjectImportDto){return this.projects.importWorkbook(data);}
}

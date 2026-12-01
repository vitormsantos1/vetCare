import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { VaccinationsService } from './vaccinations.service';
import { CreateVaccinationDto } from './dto/create-vaccination.dto';
import { UpdateVaccinationDto } from './dto/update-vaccination.dto';
import { PaginationQueryDto } from 'src/medical-records/dto/pagination-query.dto';
import { JwtAuthGuard } from 'src/auth/guards/auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard'; 
import { Roles } from 'src/auth/decorator/roles.decorator';
import type { AuthenticatedReq } from 'src/auth/interfaces/authenticated-request.interface';

@ApiTags('Vacinação')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class VaccinationsController {
  constructor(private readonly vaccinationsService: VaccinationsService) {}

  @Post('pets/:petId/vaccinations')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Registrar vacinação de um animal',
    description: 'O veterinário responsável é o usuário logado. Animais inativos não podem ser vacinados.',
  })
  @ApiResponse({ status: 201, description: 'Vacinação registrada' })
  @ApiResponse({ status: 400, description: 'Datas inválidas ou consulta de outro animal, cancelada ou não paga' })
  @ApiResponse({ status: 403, description: 'Apenas o perfil veterinário' })
  @ApiResponse({ status: 404, description: 'Animal ou consulta não encontrados' })
  create(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Body() dto: CreateVaccinationDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.vaccinationsService.create(petId, dto, req.user);
  }

  @Get('pets/:petId/vaccinations')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({
    summary: 'Vacinas de um animal',
    description: 'Lista paginada, da mais recente para a mais antiga. Funciona também para animais inativos.',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada: { data, meta }' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Animal não encontrado' })
  findByPet(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.vaccinationsService.findByPet(petId, query.page, query.limit);
  }

  @Get('vaccinations/:id')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({ summary: 'Buscar vacinação por ID' })
  @ApiResponse({ status: 200, description: 'Registro de vacinação' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Registro não encontrado' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.vaccinationsService.findOne(id);
  }

  @Patch('vaccinations/:id')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Corrigir registro de vacinação',
    description: 'Só o veterinário autor. Registros de vacinação não são excluídos.',
  })
  @ApiResponse({ status: 200, description: 'Registro atualizado' })
  @ApiResponse({ status: 400, description: 'Datas inválidas' })
  @ApiResponse({ status: 403, description: 'Usuário não é o autor do registro' })
  @ApiResponse({ status: 404, description: 'Registro não encontrado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVaccinationDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.vaccinationsService.update(id, dto, req.user);
  }
}
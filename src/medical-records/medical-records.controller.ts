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
import { MedicalRecordsService } from './medical-records.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { UpdateMedicalRecordDto } from './dto/update-medical-record.dto';
import { JwtAuthGuard } from 'src/auth/guards/auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard'; 
import { Roles } from 'src/auth/decorator/roles.decorator';
import type { AuthenticatedReq } from 'src/auth/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from './dto/pagination-query.dto';

@ApiTags('Prontuários')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class MedicalRecordsController {
  constructor(private readonly medicalRecordsService: MedicalRecordsService) {}

  @Post('appointments/:appointmentId/medical-record')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Registrar o atendimento de uma consulta',
    description:
      'Só o veterinário da consulta, e só para consultas pagas (SCHEDULED). ' +
      'Grava o prontuário e conclui a consulta (COMPLETED) na mesma operação.',
  })
  @ApiResponse({ status: 201, description: 'Atendimento registrado' })
  @ApiResponse({ status: 400, description: 'Consulta cancelada ou ainda não paga' })
  @ApiResponse({ status: 403, description: 'Usuário não é o veterinário da consulta' })
  @ApiResponse({ status: 404, description: 'Consulta não encontrada' })
  @ApiResponse({ status: 409, description: 'A consulta já possui atendimento' })
  create(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: CreateMedicalRecordDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.medicalRecordsService.create(appointmentId, dto, req.user);
  }

  @Get('pets/:petId/medical-records')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({
    summary: 'Histórico clínico do animal',
    description: 'Lista paginada, do mais recente para o mais antigo. Funciona também para animais inativos.',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada: { data, meta }' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Animal não encontrado' })
  findByPet(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.medicalRecordsService.findByPet(petId, query.page, query.limit);
  }

  @Get('medical-records/:id')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({ summary: 'Buscar registro de atendimento por ID' })
  @ApiResponse({ status: 200, description: 'Registro de atendimento' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Registro não encontrado' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.medicalRecordsService.findOne(id);
  }

  @Patch('medical-records/:id')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Corrigir registro de atendimento',
    description: 'Só o veterinário autor. A alteração não mantém histórico da versão anterior.',
  })
  @ApiResponse({ status: 200, description: 'Registro atualizado' })
  @ApiResponse({ status: 403, description: 'Usuário não é o autor do registro' })
  @ApiResponse({ status: 404, description: 'Registro não encontrado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMedicalRecordDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.medicalRecordsService.update(id, dto, req.user);
  }
}
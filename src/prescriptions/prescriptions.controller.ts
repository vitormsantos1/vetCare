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
import { PrescriptionsService } from './prescriptions.service';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';
import { UpdatePrescriptionDto } from './dto/update-prescription.dto';
import { JwtAuthGuard } from 'src/auth/guards/auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard'; // ajuste ao caminho real
import { Roles } from 'src/auth/decorator/roles.decorator';
import type { AuthenticatedReq } from 'src/auth/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from 'src/medical-records/dto/pagination-query.dto';

@ApiTags('Prescrições')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class PrescriptionsController {
  constructor(private readonly prescriptionsService: PrescriptionsService) {}

  @Post('appointments/:appointmentId/prescriptions')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Emitir prescrição para uma consulta',
    description: 'Só o veterinário da consulta, e só para consultas pagas e não canceladas.',
  })
  @ApiResponse({ status: 201, description: 'Prescrição emitida' })
  @ApiResponse({ status: 400, description: 'Consulta não paga, cancelada ou data de validade inválida' })
  @ApiResponse({ status: 403, description: 'Usuário não é o veterinário da consulta' })
  @ApiResponse({ status: 404, description: 'Consulta não encontrada' })
  create(
    @Param('appointmentId', ParseUUIDPipe) appointmentId: string,
    @Body() dto: CreatePrescriptionDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.prescriptionsService.create(appointmentId, dto, req.user);
  }

  @Get('appointments/:appointmentId/prescriptions')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({ summary: 'Prescrições de uma consulta' })
  @ApiResponse({ status: 200, description: 'Lista de prescrições' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Consulta não encontrada' })
  findByAppointment(@Param('appointmentId', ParseUUIDPipe) appointmentId: string) {
    return this.prescriptionsService.findByAppointment(appointmentId);
  }

  @Get('pets/:petId/prescriptions')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({
    summary: 'Prescrições de um animal',
    description: 'Lista paginada, da mais recente para a mais antiga. Funciona também para animais inativos.',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada: { data, meta }' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Animal não encontrado' })
  findByPet(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.prescriptionsService.findByPet(petId, query.page, query.limit);
  }

  @Get('prescriptions/:id')
  @Roles(Role.ADMIN, Role.VET)
  @ApiOperation({ summary: 'Buscar prescrição por ID' })
  @ApiResponse({ status: 200, description: 'Prescrição' })
  @ApiResponse({ status: 403, description: 'Perfil sem permissão' })
  @ApiResponse({ status: 404, description: 'Prescrição não encontrada' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.prescriptionsService.findOne(id);
  }

  @Patch('prescriptions/:id')
  @Roles(Role.VET)
  @ApiOperation({
    summary: 'Corrigir prescrição',
    description: 'Só o veterinário autor. Prescrições não são excluídas.',
  })
  @ApiResponse({ status: 200, description: 'Prescrição atualizada' })
  @ApiResponse({ status: 403, description: 'Usuário não é o autor da prescrição' })
  @ApiResponse({ status: 404, description: 'Prescrição não encontrada' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePrescriptionDto,
    @Req() req: AuthenticatedReq,
  ) {
    return this.prescriptionsService.update(id, dto, req.user);
  }
}
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AnexarEvidenciaDto } from './dto/anexar-evidencia.dto';
import { ComplementarChamadoDto } from './dto/complementar-chamado.dto';
import { CriarChamadoTriagemDto } from './dto/criar-chamado-triagem.dto';
import { RevisarChamadoDto } from './dto/revisar-chamado.dto';
import { TriagemService } from './triagem.service';

@Controller('chamados/triagem')
export class TriagemController {
  constructor(private readonly triagem: TriagemService) {}

  @Get()
  listar() {
    return this.triagem.listar();
  }

  @Get(':id')
  buscarPorId(@Param('id', ParseUUIDPipe) id: string) {
    return this.triagem.buscarPorId(id);
  }

  @Post()
  @HttpCode(201)
  criar(@Body() dto: CriarChamadoTriagemDto) {
    return this.triagem.criar(dto.texto);
  }

  @Post(':id/complementar')
  @HttpCode(200)
  complementar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComplementarChamadoDto,
  ) {
    return this.triagem.complementar(id, dto.complemento);
  }

  @Post(':id/anexo')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('arquivo', {
      storage: memoryStorage(),
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
      },
    }),
  )
  anexar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnexarEvidenciaDto,
    @UploadedFile() arquivo?: Express.Multer.File,
  ) {
    return this.triagem.anexarEvidencia(id, arquivo, dto.observacao);
  }

  @Post(':id/revisao')
  @HttpCode(200)
  revisar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevisarChamadoDto,
  ) {
    return this.triagem.revisar(id, dto);
  }
}

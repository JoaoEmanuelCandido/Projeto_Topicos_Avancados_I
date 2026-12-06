import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AnexarEvidenciaDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}

import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class InformacaoAusenteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  informacao!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(400)
  motivo!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(400)
  pergunta!: string;
}

export class RevisarChamadoDto {
  @IsIn(['CONFIRMAR', 'CORRIGIR'])
  acao!: 'CONFIRMAR' | 'CORRIGIR';

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  revisor!: string;

  @IsOptional()
  @IsBoolean()
  suficientes?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InformacaoAusenteDto)
  informacoesAusentes?: InformacaoAusenteDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observacao?: string;
}

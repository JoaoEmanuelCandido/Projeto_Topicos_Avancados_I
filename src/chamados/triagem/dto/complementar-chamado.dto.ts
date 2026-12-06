import { IsString, MaxLength, MinLength } from 'class-validator';

export class ComplementarChamadoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  complemento!: string;
}

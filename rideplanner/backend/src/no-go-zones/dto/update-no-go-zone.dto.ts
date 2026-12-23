import { IsOptional, IsString } from 'class-validator'

export class UpdateNoGoZoneDto {
  @IsOptional()
  @IsString()
  name?: string
}

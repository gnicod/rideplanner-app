import { IsOptional, IsString, Length, Matches } from 'class-validator'

const rideIdPattern = /^ride-\d{10,16}-[a-z0-9]{1,10}$/

export class StravaUploadDto {
  @IsOptional()
  @IsString()
  @Length(1, 2100)
  previewedDescription?: string

  @Matches(rideIdPattern)
  rideId: string
}

export class StravaAccountExchangeDto {
  @IsString()
  @Length(1, 200)
  code: string

  @IsString()
  @Length(1, 400)
  state: string

  @IsString()
  @Length(1, 200)
  scope: string
}

export class StravaExchangeDto extends StravaAccountExchangeDto {
  @Matches(rideIdPattern)
  rideId: string
}

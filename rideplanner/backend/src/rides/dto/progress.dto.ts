import { PHOTO_KEY, PROGRESS_KEY } from '../../shared/progress'
import { BadRequestException } from '@nestjs/common'
import { IsInt, IsObject, Min } from 'class-validator'

export class ProgressDto {
  @IsInt()
  @Min(0)
  revision: number

  @IsObject()
  entries: Record<string, string>
}

export function checkProgress(section: string, entries: Record<string, string>) {
  const photos = section === 'photos'
  if (!photos && section !== 'progress') throw new BadRequestException('Unknown progress section')
  const valid = photos ? PHOTO_KEY : PROGRESS_KEY
  if (Buffer.byteLength(JSON.stringify(entries)) > (photos ? 16 : 5) * 1024 * 1024)
    throw new BadRequestException('Progress is too large')
  for (const [key, value] of Object.entries(entries)) {
    if (key.length > 200 || !valid.test(key) || typeof value !== 'string' ||
      (photos && (value.length > 90000 || !/^\/9j\/[a-zA-Z0-9+/]+=*$/.test(value))))
      throw new BadRequestException('Invalid progress entry')
  }
}

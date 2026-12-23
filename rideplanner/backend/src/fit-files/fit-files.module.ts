import { Module } from '@nestjs/common'
import { FitParserService } from './fit-parser.service'
import { FitWriterService } from './fit-writer.service'
import { GpxWriterService } from './gpx-writer.service'

@Module({
  providers: [FitParserService, FitWriterService, GpxWriterService],
  exports: [FitParserService, FitWriterService, GpxWriterService],
})
export class FitFilesModule {}

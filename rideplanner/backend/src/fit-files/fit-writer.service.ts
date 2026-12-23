import { Injectable } from '@nestjs/common'
import { FitWriter } from './fit-writer'
export * from './fit-writer'

@Injectable()
export class FitWriterService extends FitWriter {
  override createFitFileWithCoursePoints(...args: Parameters<FitWriter['createFitFileWithCoursePoints']>): Buffer {
    return Buffer.from(super.createFitFileWithCoursePoints(...args))
  }
}

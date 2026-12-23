import { Injectable } from '@nestjs/common'
import { GpxWriter } from './gpx-writer'
export * from './gpx-writer'

@Injectable()
export class GpxWriterService extends GpxWriter {}

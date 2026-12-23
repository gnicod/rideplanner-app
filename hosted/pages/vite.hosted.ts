import { mergeConfig } from 'vite'
import base from './vite.config'
import { aboutPages } from './about/vite-plugin'
import { racePages } from './races/vite-plugin'

export default mergeConfig(base, { plugins: [aboutPages(), racePages()] })

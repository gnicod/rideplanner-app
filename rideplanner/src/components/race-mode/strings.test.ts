import { expect, it } from 'vitest'
import i18n from '../../i18n'
import { registerRaceStrings } from './strings'

it('formats first place in French finish captions and race radio', () => {
  registerRaceStrings()
  const t = i18n.getFixedT('fr')
  expect(t('raceMode.yourPlace', { position: 1, field: 40 })).toBe('Vous finissez 1er sur 40.')
  expect(t('raceMode.yourPlace', { position: 11, field: 40 })).toBe('Vous finissez 11e sur 40.')
  expect(t('raceMode.radio.finish_1', { position: 1 })).toContain('1re position')
  expect(t('raceMode.radio.sprintYou_0', { position: '1', km: 5 })).toContain('1er')
  expect(i18n.getFixedT('en')('raceMode.yourPlace', { position: 1, field: 40 })).toBe('You finished 1 of 40.')
  expect(i18n.getFixedT('es')('raceMode.yourPlace', { position: 1, field: 40 })).toBe('Terminas 1.º de 40.')
})

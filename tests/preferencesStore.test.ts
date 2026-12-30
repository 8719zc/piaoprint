import { describe, expect, it } from 'vitest'
import {
  PREFERENCES_SCHEMA_VERSION,
  createDefaultPersistedPreferences,
  sanitizePreferences,
} from '@/core/preferencesStore'

describe('preferencesStore.sanitizePreferences', () => {
  it('preserves valid custom layout, view and print preferences across restarts', () => {
    const saved = sanitizePreferences({
      schemaVersion: 1,
      updatedAt: 1735542000000,
      layout: {
        presetId: 'wps_4up_a4',
        paperSize: 'A4',
        orientation: 'landscape',
        perPage: 4,
        autoTrim: false,
        bindingMarginMm: 14,
        colorMode: 'grayscale',
        includeSummaryCover: false,
        coverDepartment: '财务部',
        coverApplicant: '李明',
        headerTitle: '季度差旅报销单',
      },
      view: {
        zoom: 1.15,
        viewMode: 'single',
      },
      print: {
        deviceName: 'HP LaserJet Pro',
        copies: 2,
        color: false,
        silent: true,
      },
    })

    expect(saved.schemaVersion).toBe(PREFERENCES_SCHEMA_VERSION)
    expect(saved.layout.presetId).toBe('wps_4up_a4')
    expect(saved.layout.orientation).toBe('landscape')
    expect(saved.layout.perPage).toBe(4)
    expect(saved.layout.autoTrim).toBe(false)
    expect(saved.layout.bindingMarginMm).toBe(14)
    expect(saved.layout.colorMode).toBe('grayscale')
    expect(saved.layout.includeSummaryCover).toBe(false)
    expect(saved.layout.coverDepartment).toBe('财务部')
    expect(saved.layout.coverApplicant).toBe('李明')
    expect(saved.layout.headerTitle).toBe('季度差旅报销单')

    expect(saved.view).toEqual({ zoom: 1.15, viewMode: 'single' })
    expect(saved.print).toEqual({
      deviceName: 'HP LaserJet Pro',
      copies: 2,
      color: false,
      silent: true,
    })
  })

  it('safely falls back and clamps invalid or corrupted persisted data', () => {
    const defaults = createDefaultPersistedPreferences()
    const cleaned = sanitizePreferences({
      layout: {
        paperSize: 'B3',
        perPage: 9,
        bindingMarginMm: 999,
        marginTopMm: -5,
        colorMode: 'neon',
      },
      view: {
        zoom: 5,
        viewMode: 'invalid',
      },
      print: {
        copies: 0,
        silent: 'yes',
      },
    })

    expect(cleaned.layout.paperSize).toBe(defaults.layout.paperSize)
    expect(cleaned.layout.perPage).toBe(defaults.layout.perPage)
    expect(cleaned.layout.bindingMarginMm).toBe(30)
    expect(cleaned.layout.marginTopMm).toBe(2)
    expect(cleaned.layout.colorMode).toBe(defaults.layout.colorMode)
    expect(cleaned.view.zoom).toBe(1.45)
    expect(cleaned.view.viewMode).toBe('scroll')
    expect(cleaned.print.copies).toBe(1)
    expect(cleaned.print.silent).toBe(false)
  })
})

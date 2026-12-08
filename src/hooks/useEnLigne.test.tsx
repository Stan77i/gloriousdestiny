import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { useEnLigne } from './useEnLigne'

describe('useEnLigne', () => {
  const original = navigator.onLine

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: original })
  })

  it('reflète les transitions online et offline du navigateur', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    const { result } = renderHook(() => useEnLigne())
    expect(result.current).toBe(true)

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    await act(async () => {
      await Promise.resolve()
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    await act(async () => {
      await Promise.resolve()
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(true)
  })
})

import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { Button, Switch } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'
import { i18n } from '@/lib/i18n'
import { PDF_FONT_SIZES, pagePdfService } from '@/services/PagePdfService'
const PdfPreview = lazy(() => import('./PdfPreview'))
const DEFAULT_MARGIN_MM = 16
const MAX_MARGIN_MM = 50
const DEFAULT_FONT_SIZE = 'medium'
const GENERATION_DEBOUNCE_MS = 200

export function PdfExportContent({ pageId, selectedIds = [], beforeGenerate }: { pageId: string; selectedIds?: string[]; beforeGenerate?: () => Promise<void> }) {
  const batch = selectedIds.length > 1
  const [includePageTitle, setIncludePageTitle] = useState(true)
  const [styleMentions, setStyleMentions] = useState(true)
  const [marginMm, setMarginMm] = useState(DEFAULT_MARGIN_MM)
  const [marginDraft, setMarginDraft] = useState(String(DEFAULT_MARGIN_MM))
  const [marginError, setMarginError] = useState(false)
  const [fontSize, setFontSize] = useState<typeof PDF_FONT_SIZES[number]>(DEFAULT_FONT_SIZE)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<{ blob: Blob; filename: string; key: string } | null>(null)
  const mounted = useRef(true)
  const inFlight = useRef<AbortController>(null)
  const fontSizeId = useId()
  const selection = selectedIds.join(',')
  const requestKey = JSON.stringify([pageId, selection, includePageTitle, styleMentions, marginMm, fontSize])
  const ready = file?.key === requestKey ? file : null
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const generate = useCallback(async () => {
    inFlight.current?.abort()
    setLoading(true); setError(''); setFile(null)
    if (selection.split(',').filter(Boolean).length > 50) { setLoading(false); setError(i18n('pdf.limit')); return }
    const request = new AbortController()
    inFlight.current = request
    try {
      await beforeGenerate?.()
      if (request.signal.aborted) return
      // Use the organization's light palette on the white page.
      const mentionColor = styleMentions && getComputedStyle(document.documentElement).getPropertyValue('--brand-700').trim()
      const result = await pagePdfService.generate(pageId, selection ? selection.split(',') : undefined, {
        includePageTitle,
        ...(!styleMentions && { styleMentions }),
        ...(marginMm !== DEFAULT_MARGIN_MM && { marginMm }),
        ...(fontSize !== DEFAULT_FONT_SIZE && { fontSize }),
        ...(mentionColor && { mentionColor }),
      }, request.signal)
      if (!request.signal.aborted) setFile({ ...result, key: requestKey })
    } catch {
      if (!request.signal.aborted) setError(i18n('pdf.error'))
    } finally {
      if (!request.signal.aborted) setLoading(false)
      if (inFlight.current === request) inFlight.current = null
    }
  }, [pageId, selection, includePageTitle, styleMentions, marginMm, fontSize, beforeGenerate, requestKey])
  useEffect(() => {
    setLoading(true)
    setError('')
    const timeout = window.setTimeout(generate, GENERATION_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timeout)
      inFlight.current?.abort()
    }
  }, [generate])
  const download = async () => {
    if (!ready || loading || downloading) return
    setDownloading(true); setError('')
    try {
      const url = URL.createObjectURL(ready.blob)
      const link = document.createElement('a'); link.href = url; link.download = ready.filename; document.body.append(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { if (mounted.current) setError(i18n('pdf.error')) }
    finally { if (mounted.current) setDownloading(false) }
  }
  const applyMargin = (next: number) => {
    const valid = Number.isFinite(next) && next >= 0 && next <= MAX_MARGIN_MM
    setMarginError(!valid)
    if (valid) setMarginMm(next)
  }
  const filename = ready?.filename ?? i18n('pdf.generating')
  return <section className={`flex min-h-0 flex-col ${batch ? 'h-[min(40dvh,320px)]' : 'h-full md:h-[min(78dvh,900px,calc(100dvh-7rem))] md:flex-row'}`} aria-label={i18n(batch ? 'pdf.batch' : selectedIds.length ? 'pdf.selected-page' : 'pdf.title')} aria-busy={loading || downloading}>
    <div className={`flex min-h-0 min-w-0 flex-col ${batch ? 'max-h-[65%] shrink-0 border-b' : 'max-h-[52%] shrink-0 border-b md:max-h-none md:flex-1 md:border-r md:border-b-0'} border-divider`}>
      <header className={`flex shrink-0 gap-3 px-4 pt-1 pb-3 ${batch ? 'flex-wrap items-center' : 'flex-col'}`}>
        <div className="mr-auto min-w-0 max-w-full">
          <p className="line-clamp-2 text-sm font-semibold wrap-anywhere" title={filename} data-pdf-filename>{filename}</p>
          {selectedIds.length > 0 && <p className="mt-0.5 text-xs opacity-55">{i18n('pdf.selected', { count: selectedIds.length })}</p>}
        </div>
        <Button className="gap-2" disabled={loading || downloading || marginError || !ready} onClick={() => { void download() }}>
          <Icon icon={downloading ? 'lucide:loader-circle' : 'lucide:download'} aria-hidden="true" className={`size-4 ${downloading ? 'animate-spin' : ''}`} />
          {i18n(downloading ? 'pdf.generating' : batch ? 'pdf.download-zip' : 'pdf.download')}
        </Button>
      </header>
      <div className={`flex min-h-0 flex-1 gap-4 overflow-y-auto border-t border-divider p-4 ${batch ? 'flex-wrap items-start' : 'flex-col'}`} data-pdf-settings-scroll>
        <div className="flex shrink-0 flex-col gap-3">
          <Switch aria-label={i18n('pdf.include-page-title')} label={i18n('pdf.include-page-title')} checked={includePageTitle} disabled={downloading} onCheckedChange={setIncludePageTitle} />
          <Switch aria-label={i18n('pdf.style-mentions')} label={i18n('pdf.style-mentions')} checked={styleMentions} disabled={downloading} onCheckedChange={setStyleMentions} />
        </div>
        <TextInput label={i18n('pdf.margin')} size="sm" inputClassName={batch ? 'w-24' : 'w-full'} type="number" min={0} max={MAX_MARGIN_MM} step="any"
          value={marginDraft} disabled={downloading} errorMessage={marginError ? i18n('pdf.margin-invalid', { max: MAX_MARGIN_MM }) : undefined}
          onChange={(event) => { setMarginDraft(event.currentTarget.value); setMarginError(false) }}
          onBlur={(event) => applyMargin(event.currentTarget.valueAsNumber)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          }} />
        <div className={`flex shrink-0 flex-col gap-1 ${batch ? 'w-44' : ''}`}>
          <label htmlFor={fontSizeId} className="text-sm font-medium">{i18n('pdf.font-size')}</label>
          <input id={fontSizeId} type="range" min={0} max={PDF_FONT_SIZES.length - 1} step={1}
            list={`${fontSizeId}-steps`} value={PDF_FONT_SIZES.indexOf(fontSize)} aria-valuetext={i18n(`pdf.font-size-${fontSize}`)}
            className="h-6 w-full cursor-pointer accent-primary disabled:cursor-default" disabled={downloading}
            onChange={(event) => setFontSize(PDF_FONT_SIZES[event.currentTarget.valueAsNumber] ?? DEFAULT_FONT_SIZE)} />
          <datalist id={`${fontSizeId}-steps`}>
            {PDF_FONT_SIZES.map((size, index) => <option key={size} value={index} />)}
          </datalist>
          <div className="grid grid-cols-3 text-xs" aria-hidden="true">
            {PDF_FONT_SIZES.map((size) => <span key={size} className={`text-center first:text-left last:text-right ${size === fontSize ? 'font-semibold text-primary' : 'opacity-60'}`}>{i18n(`pdf.font-size-${size}`)}</span>)}
          </div>
        </div>
      </div>
    </div>
    <div className={`min-h-0 min-w-0 flex-1 overflow-auto bg-contrast/35 p-4 ${batch ? 'grid place-content-center text-center' : 'md:w-[calc(100%-15.5rem)] md:flex-none'}`} data-pdf-scroll>
      {loading && <div role="status" className="grid h-full min-h-32 place-content-center justify-items-center gap-3 text-sm opacity-60"><Icon icon="lucide:loader-circle" className="size-6 animate-spin" />{i18n('pdf.generating')}</div>}
      {error && <div className="grid h-full min-h-32 place-content-center justify-items-center gap-3"><p role="alert" className="text-sm text-p-red">{error}</p><Button variant="outlined" onClick={() => { void generate() }}>{i18n('pdf.retry')}</Button></div>}
      {ready && (batch ? <p role="status" className="text-sm" data-pdf-batch-success>{i18n('pdf.generated', { filename: ready.filename })}</p> : <Suspense fallback={<p role="status">{i18n('pdf.rendering')}</p>}><PdfPreview file={ready.blob} /></Suspense>)}
    </div>
  </section>
}

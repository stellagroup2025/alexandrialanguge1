'use client'

import { useEffect, useState } from 'react'

/**
 * Diagnóstico temporal del espacio en blanco tras el footer en iPhone.
 * Sólo se activa con ?diag=1 en la URL; si no, no pinta nada.
 * No recoge ni envía datos: sólo muestra medidas en pantalla.
 */
type Info = {
  ua: string
  sh: number
  maxSh: number
  bodyH: number
  footerBottom: number
  y: number
  ih: number
  vvH: number
  vvTop: number
  units: string
  fixed: string[]
  under: string[]
  below: string[]
  history: string[]
}

function describe(e: Element) {
  const cs = getComputedStyle(e)
  const r = e.getBoundingClientRect()
  const cls = String((e as HTMLElement).className?.toString?.() ?? '').slice(0, 60)
  return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} .${cls} [${cs.position} top=${Math.round(r.top + scrollY)} h=${Math.round(r.height)}${cs.transform !== 'none' ? ' tf' : ''}]`
}

export default function DiagOverlay() {
  const [on, setOn] = useState(false)
  const [info, setInfo] = useState<Info | null>(null)

  useEffect(() => {
    if (!new URLSearchParams(location.search).has('diag')) return
    setOn(true)
    const t0 = performance.now()
    let maxSh = 0
    let lastSh = 0
    const history: string[] = []
    const measure = () => {
      const de = document.documentElement
      const sh = de.scrollHeight
      maxSh = Math.max(maxSh, sh)
      if (sh !== lastSh) {
        history.push(`${Math.round(performance.now() - t0)}ms: ${sh}`)
        if (history.length > 8) history.shift()
        lastSh = sh
      }
      const footers = document.querySelectorAll('footer')
      const f = footers[footers.length - 1]
      const footerBottom = f ? Math.round(f.getBoundingClientRect().bottom + scrollY) : -1
      const below: string[] = []
      document.querySelectorAll('body *').forEach((e) => {
        if ((e as HTMLElement).closest('[data-diag]')) return
        const r = e.getBoundingClientRect()
        if (r.height > 0 && r.bottom + scrollY > footerBottom + 2) below.push(describe(e))
      })
      // Lo que miden las unidades de pantalla en este navegador.
      const probe = document.createElement('div')
      probe.style.cssText = 'position:absolute;top:0;left:0;width:0;visibility:hidden;pointer-events:none'
      document.body.appendChild(probe)
      const unit = (u: string) => {
        probe.style.height = `100${u}`
        return `${u}=${Math.round(probe.getBoundingClientRect().height)}`
      }
      const units = ['vh', 'dvh', 'svh', 'lvh'].map(unit).join(' ')
      probe.remove()
      // Todo lo que esté fijo en pantalla (candidatos a alargar el scroll).
      const fixed: string[] = []
      document.querySelectorAll('body *').forEach((e) => {
        if ((e as HTMLElement).closest('[data-diag]')) return
        const cs = getComputedStyle(e)
        if (cs.position === 'fixed' && cs.display !== 'none') fixed.push(describe(e))
      })
      const vv = window.visualViewport
      const under = document
        .elementsFromPoint(innerWidth / 2, Math.max(0, innerHeight - 60))
        .filter((e) => !(e as HTMLElement).closest('[data-diag]'))
        .slice(0, 4)
        .map(describe)
      setInfo({
        ua: navigator.userAgent.replace(/Mozilla\/5\.0 /, '').slice(0, 90),
        sh,
        maxSh,
        bodyH: Math.round(document.body.getBoundingClientRect().height),
        footerBottom,
        y: Math.round(scrollY),
        ih: innerHeight,
        vvH: Math.round(vv?.height ?? 0),
        vvTop: Math.round(vv?.offsetTop ?? 0),
        units,
        fixed: fixed.slice(0, 4),
        under,
        below: below.slice(0, 6),
        history: [...history],
      })
    }
    measure()
    const id = setInterval(measure, 500)
    window.addEventListener('scroll', measure, { passive: true })
    return () => {
      clearInterval(id)
      window.removeEventListener('scroll', measure)
    }
  }, [])

  if (!on || !info) return null
  const extra = info.sh - info.footerBottom
  return (
    <div
      data-diag
      style={{
        position: 'fixed',
        left: 8,
        right: 8,
        top: 8,
        zIndex: 2147483647,
        background: 'rgba(0,0,0,0.85)',
        color: '#fff',
        font: '11px/1.35 ui-monospace, monospace',
        padding: 8,
        borderRadius: 8,
        pointerEvents: 'none',
        wordBreak: 'break-all',
      }}
    >
      <div style={{ color: extra > 2 ? '#ff8080' : '#80ff80', fontWeight: 700 }}>
        página {info.sh} · footer acaba {info.footerBottom} · sobra {extra}
      </div>
      <div>
        máx {info.maxSh} · body {info.bodyH} · bajado {info.y} · pantalla {info.ih} · vv {info.vvH}/{info.vvTop}
      </div>
      <div>
        {info.units} · cliente {document.documentElement.clientHeight}
      </div>
      <div>fijos: {info.fixed.join(' ; ') || 'ninguno'}</div>
      <div>alturas: {info.history.join(' | ')}</div>
      <div>bajo el dedo: {info.under.join(' › ') || '—'}</div>
      <div>tras el footer: {info.below.join(' ; ') || 'nada'}</div>
      <div style={{ opacity: 0.6 }}>{info.ua}</div>
    </div>
  )
}

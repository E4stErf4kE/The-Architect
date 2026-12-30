import mermaid from 'mermaid'
import type { Theme } from '../../theme'

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  limits: { maxNodes: 12, maxEdges: 48, maxSourceLength: 12000 },
  theme: 'base',
})

const colors = {
  light: {
    primaryColor: '#ffffff', primaryTextColor: '#172638',
    primaryBorderColor: '#6483a4', lineColor: '#526f8d',
  },
  dark: {
    darkMode: true, background: '#101e30',
    primaryColor: '#263f5b', primaryTextColor: '#edf5ff',
    primaryBorderColor: '#91b5d8', lineColor: '#a4c5e6',
  },
}

export async function flowchartImage(source: string, theme: Theme = 'light') {
  // Only accept top-down flowcharts, without embedded configuration directives.
  if (!/^flowchart\s+TD\b/.test(source) || /%%\s*\{/.test(source)) return null
  try {
    const { svg, width, height } = await mermaid.render('blueprint-flow', source, {
      config: { themeVariables: colors[theme] },
    })
    // An image keeps diagram links, styles and event handlers outside the app DOM.
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), width, height }
  } catch {
    return null
  }
}

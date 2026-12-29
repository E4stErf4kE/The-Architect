import mermaid from 'mermaid'

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  limits: { maxNodes: 12, maxEdges: 48, maxSourceLength: 12000 },
  theme: 'base',
  themeVariables: {
    primaryColor: '#ffffff', primaryTextColor: '#172638',
    primaryBorderColor: '#6483a4', lineColor: '#526f8d',
  },
})

export async function flowchartImage(source: string) {
  // Only accept top-down flowcharts, without embedded configuration directives.
  if (!/^flowchart\s+TD\b/.test(source) || /%%\s*\{/.test(source)) return null
  try {
    const { svg, width, height } = await mermaid.render('blueprint-flow', source)
    // An image keeps diagram links, styles and event handlers outside the app DOM.
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), width, height }
  } catch {
    return null
  }
}

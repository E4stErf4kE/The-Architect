import mermaid from 'mermaid'
import type { Theme } from '../../theme'

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  limits: { maxNodes: 12, maxEdges: 48, maxSourceLength: 12000 },
  theme: 'base',
})

const lightColors = {
  primaryColor: '#ffffff', primaryTextColor: '#172638',
  primaryBorderColor: '#6483a4', lineColor: '#526f8d',
}

function darkColors() {
  // An SVG loaded as an image cannot inherit the page's custom properties.
  const style = getComputedStyle(document.documentElement)
  const color = (name: string) => style.getPropertyValue(name).trim()
  const text = color('--text')
  return {
    darkMode: true, background: color('--surface'),
    primaryColor: color('--raised'), primaryBorderColor: color('--accent'),
    primaryTextColor: text, nodeTextColor: text, lineColor: color('--muted'),
    clusterBkg: color('--bg'), clusterBorder: color('--border'), titleColor: text,
    flowchartEdgeLabelColor: text, flowchartSymbolColor: color('--accent'),
  }
}

function applyDarkColors(svg: string, colors: ReturnType<typeof darkColors>) {
  // Mermaid emits literal paint attributes for style, classDef and linkStyle overrides.
  // Leave its themed variables, unfilled shapes and label contents intact.
  return svg.replace(/<\w+ [^>]*>/g, tag => {
    const fill = tag.startsWith('<text ') || tag.startsWith('<tspan ') ? colors.nodeTextColor
      : tag.includes('class="marker"') ? colors.lineColor : colors.primaryColor
    return tag.replace(/ fill="(?!var\(|none")[^"]+"/g, ` fill="${fill}"`)
      .replace(/ stroke="(?!var\(|none")[^"]+"/g, ` stroke="${colors.primaryBorderColor}"`)
  })
}

function checkSource(source: string) {
  if (!/^flowchart\s+TD\b/.test(source)) throw new Error('The diagram must start with flowchart TD.')
  if (/%%\s*\{/.test(source)) throw new Error('Embedded Mermaid configuration directives are disabled.')
}

export async function parseFlowchart(source: string) {
  checkSource(source)
  await mermaid.parse(source)
}

export async function flowchartImage(source: string, theme: Theme = 'light') {
  checkSource(source)
  const dark = theme === 'dark' ? darkColors() : null
  const { svg, width, height } = await mermaid.render('blueprint-' + crypto.randomUUID(), source, {
    config: { themeVariables: dark ?? lightColors },
  })
  // An image keeps diagram links, styles and event handlers outside the app DOM.
  const image = dark ? applyDarkColors(svg, dark) : svg
  return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(image), width, height }
}

// Project a small exploded building model onto the drafting grid.
function point(x: number, y: number, z: number) {
  return [210 + x - y, 272 + (x + y) * 0.48 - z].join(',')
}

function Block({ x, y, z, w, d, h, tone = 'stone' }: {
  x: number, y: number, z: number, w: number, d: number, h: number, tone?: string
}) {
  const a = point(x, y, z + h)
  const b = point(x + w, y, z + h)
  const c = point(x + w, y + d, z + h)
  const f = point(x, y + d, z + h)
  const bottom = point(x + w, y + d, z)
  return <g className={tone}>
    <polygon points={[f, c, bottom, point(x, y + d, z)].join(' ')} fill="var(--left)"/>
    <polygon points={[b, c, bottom, point(x + w, y, z)].join(' ')} fill="var(--right)"/>
    <polygon points={[a, b, c, f].join(' ')} fill="var(--top)"/>
  </g>
}

const panes = Array.from({ length: 8 }, (_, i) => i)
export function Drawing() {
  return <aside aria-hidden="true">
    <div className="plate"><span>FIG. 01</span><span>AXONOMETRIC</span></div>
    <svg viewBox="0 0 420 420" width="100%" fill="none" stroke="#355477" strokeWidth="1.15" strokeLinejoin="round">
      <g stroke="light-dark(#849eb7, var(--border))" strokeWidth=".8">
        {[-20, 0, 160, 180].map(t => <g key={t}>
          <line x1={210+t+45} y1={272+(t-45)*.48} x2={210+t-205} y2={272+(t+205)*.48}/>
          <line x1={210-t-45} y1={272+(t-45)*.48} x2={210-t+205} y2={272+(t+205)*.48}/>
        </g>)}
        <path strokeDasharray="5 4" d="M50 370V84M370 370V84M210 414V8M22 138L210 48L398 138M22 112L210 202L398 112"/>
        <path d="M30 286L190 363M26 290l8 -8M186 367l8 -8M230 363L390 286M226 359l8 8M386 282l8 8"/>
      </g>
      <g transform="translate(0 -37)">
        <Block x={0} y={0} z={0} w={160} d={160} h={8}/>
        <Block x={18} y={18} z={8} w={124} d={124} h={61} tone="glass"/>
        {panes.map(i => <g key={i}>
          <Block x={16+i*17.5} y={142} z={8} w={3} d={3} h={61}/>
          <Block x={142} y={16+i*17.5} z={8} w={3} d={3} h={61}/>
        </g>)}
        <Block x={30} y={145} z={8} w={44} d={8} h={61}/>
        <Block x={0} y={0} z={69} w={160} d={160} h={9}/>
        <path strokeDasharray="4 3" d="M50 195v-32M370 195v-32M210 272v-32"/>
        <Block x={0} y={0} z={108} w={160} d={160} h={8}/>
        <Block x={12} y={14} z={116} w={136} d={132} h={52} tone="glass"/>
        {panes.map(i => <Block key={i} x={12+i*19} y={146} z={116} w={3} d={3} h={52}/>)}
        <Block x={148} y={14} z={116} w={7} d={88} h={52}/>
        <Block x={6} y={144} z={116} w={15} d={8} h={52}/>
        <Block x={0} y={0} z={168} w={160} d={160} h={8}/>
        <path strokeDasharray="4 3" d="M50 173v-44M370 173v-44M210 250v-44"/>
        <Block x={0} y={0} z={217} w={160} d={160} h={8} tone="roof"/>
        <path stroke="light-dark(#ce501b, var(--on-accent))" d="M68 124L210 56L352 124L210 192Z M210 56v7l-135 65M210 63l135 65"/>
        <Block x={34} y={25} z={225} w={47} d={34} h={15} tone="roof"/>
      </g>
    </svg>
    <div className="plate"><span>+ &nbsp; THE ARCHITECT</span><span>1 : 100</span></div>
  </aside>
}

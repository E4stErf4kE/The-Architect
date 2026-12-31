// The second plate shows a floor plan with the circulation core highlighted.
export function PlanDrawing() {
  return <aside aria-hidden="true">
    <div className="plate"><span>Fig. 02</span><span>Floor plan</span></div>
    <svg viewBox="0 0 420 420" fill="none" width="100%" stroke="#456689" strokeLinejoin="round">
      <defs>
        <pattern id="deck" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 0V6" stroke="light-dark(#94afc9, var(--border))" strokeWidth="1.5"/>
        </pattern>
        <g id="chair" fill="light-dark(#e2edf7, var(--border))">
          <rect width="17" height="17" rx="4"/><path d="M2 4Q8 1 15 4"/>
        </g>
        <g id="plant">
          <circle r="12" fill="light-dark(#f6faff, var(--raised))"/><circle r="9" fill="light-dark(#cfdfed, var(--border))"/>
          <path d="M-6 -5Q4 0 4 8M-3 7Q0 -5 7 -3M1 -7Q-2 1 -8 3"/>
        </g>
      </defs>
      <g stroke="light-dark(#839ebc, var(--border))" strokeWidth=".85">
        {[64, 207, 267, 356].map(x => <path key={x} d={`M${x} 28V390`} strokeDasharray="10 4 2 4"/>)}
        {[78, 214, 330].map(y => <path key={y} d={`M14 ${y}H406`} strokeDasharray="10 4 2 4"/>)}
        <path d="M47 46H375M47 361H375M34 65V344M386 65V344"/>
        <path d="M59 51l10-10m282 10 10-10M29 83l10-10m-10 262 10-10M381 83l10-10m-10 146 10-10m-10 126 10-10M59 366l10-10m133 10 10-10m50 10 10-10m79 10 10-10"/>
      </g>
      <g fill="light-dark(#526f8d, var(--muted))" stroke="none" fontFamily="Consolas,monospace" fontSize="10" textAnchor="middle">
        <text x="210" y="39">12 000</text><text transform="translate(27 204) rotate(-90)">10 400</text>
        <text x="135" y="377">5 900</text><text x="237" y="377">2 450</text><text x="311" y="377">3 650</text>
        <text transform="translate(400 146) rotate(-90)">5 600</text><text transform="translate(400 272) rotate(-90)">4 800</text>
      </g>
      <path fill="light-dark(#f8fbff, var(--surface))" d="M64 78H356V330H64Z"/>
      <path fill="url(#deck)" d="M64 282H207V330H64Z"/>
      <g fill="light-dark(#dce9f6, var(--border))" strokeWidth="1.2">
        <path d="M64 78H356V330H207V282H64ZM67 81V279H210V327H353V81Z" fillRule="evenodd"/>
        <path d="M64 184h3m72-106v3m178-3v3m-190 198v3m38-3v3m146 45v3m42-65h3"/>
        <path d="M79 82h112v21H79zM79 82v21m33-21v21m45-21v21M83 87h24v10H83z"/>
        <rect x="123" y="86" width="22" height="12" rx="3" fill="light-dark(white, var(--bg))"/>
        <path d="M134 84v7M167 82v21M178 82v21"/>
        {[99, 126, 153].map(x => <g key={x}>
          <use href="#chair" x={x} y="119"/><use href="#chair" transform={`translate(${x+17} 177) rotate(180)`}/>
        </g>)}
        <rect x="94" y="133" width="81" height="30" rx="2" fill="light-dark(#edf4fb, var(--raised))"/>
        <path d="M84 201H174V262H84Z" fill="light-dark(#e9f1f9, var(--raised))" strokeDasharray="2 2"/>
        <rect x="78" y="195" width="29" height="73" rx="4"/>
        <path d="M85 196v72m0-49h22m-22 25h22"/>
        <rect x="122" y="212" width="23" height="39" rx="5" fill="light-dark(#f8fbff, var(--surface))"/>
        <rect x="179" y="201" width="10" height="61"/>
        <use href="#plant" x="83" y="305"/><use href="#plant" x="186" y="305"/>
        <use href="#plant" x="188" y="118"/>
        <path d="M352 90h-67v62h67zM330 90v62m-5-62v62"/>
        <rect x="333" y="94" width="15" height="24" rx="3" fill="light-dark(white, var(--bg))"/>
        <rect x="333" y="124" width="15" height="24" rx="3" fill="light-dark(white, var(--bg))"/>
        <path d="M271 192h81v19h-81zM298 192v19m27-19v19M352 221h-21v77h21z"/>
        <use href="#chair" transform="translate(315 268) rotate(-90)"/>
        <use href="#plant" x="285" y="311"/>
        <path fill="none" d="M269 155h29a29 29 0 0 1-29 29M269 260h28a28 28 0 0 0-28-28M257 330v-33a33 33 0 0 0-33 33"/>
      </g>
      <g stroke="light-dark(#d9571b, var(--on-accent))" strokeWidth="1.3">
        <path fill="light-dark(#ffddc4, var(--text))" d="M209 81h56v125h-56z"/>
        <path fill="light-dark(#ffb27d, var(--accent))" d="M209 109h56v97h-56z"/>
        {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M209 ${109+i*10}h56`}/>)}
        <path d="M236 110v96M240 110v96M222 192V96h31v96m-6-7 6 7 6-7" stroke="light-dark(#9f370a, var(--on-accent))" strokeWidth="1.7"/>
      </g>
      <path d="M64 116V78h143m60 0h18m54 0h17v47m0 35v75m0 50v45h-16m-52 0h-31m-33 0h-17v-48h-17m-106 0H64v-53m0-70v-12m143-69v130m60-130v77m0 29v48m0 28v70m0-116h89"
        stroke="light-dark(#355477, var(--muted))" strokeWidth="6" strokeLinejoin="miter"/>
      <path d="M234 286v-32m-6 6 6-6 6 6" stroke="light-dark(#df5618, var(--accent))" strokeWidth="2"/>
    </svg>
    <div className="plate"><span>+ &nbsp; The Architect</span><span>1 : 100</span></div>
  </aside>
}

/**
 * Crisp inline monochrome SVG modeled after W. M. Smart's *Text-Book on Spherical Astronomy*
 * (Chapter I — Spherical Trigonometry). Step-aware highlighting keeps the proof scannable.
 */
export function SmartTriangleDiagram({ activeStep }: { activeStep: 0 | 1 | 2 | 3 }) {
  const isProof = activeStep === 1;
  const isSines = activeStep === 2;
  const isRight = activeStep === 3;

  return (
    <div className="lesson-diagram" data-testid="smart-triangle-diagram" data-step={activeStep}>
      <svg
        viewBox="0 0 280 200"
        role="img"
        aria-label="Unit sphere spherical triangle ABC construction (Smart)"
        direction="ltr"
      >
        {/* Unit sphere limb & faint equatorial ellipse */}
        <circle cx="122" cy="112" r="76" fill="none" stroke="var(--border-strong)" strokeWidth="1.2" />
        <ellipse
          cx="122"
          cy="112"
          rx="76"
          ry="24"
          fill="none"
          stroke="var(--border)"
          strokeWidth="0.9"
          strokeDasharray="3 3"
        />

        {/* Sphere centre O and radii OA, OB, OC */}
        <g
          stroke={activeStep === 0 || isProof ? 'var(--text-muted)' : 'var(--border)'}
          strokeWidth={activeStep === 0 || isProof ? 1 : 0.75}
          strokeDasharray="3 2"
        >
          <line x1="122" y1="112" x2="122" y2="36" />
          <line x1="122" y1="112" x2="72" y2="140" />
          <line x1="122" y1="112" x2="180" y2="134" />
        </g>

        {/* Smart Step 1: tangents AD (to c) and AE (to b) meeting OB and OC extended at D, E */}
        {isProof && (
          <g>
            {/* Extended radii OB→D and OC→E */}
            <line x1="72" y1="140" x2="36" y2="160" stroke="var(--text-muted)" strokeWidth="1" strokeDasharray="2 2" />
            <line x1="180" y1="134" x2="236" y2="155" stroke="var(--text-muted)" strokeWidth="1" strokeDasharray="2 2" />
            {/* Tangents AD and AE perpendicular to OA at A */}
            <line x1="122" y1="36" x2="36" y2="160" stroke="var(--amber)" strokeWidth="1.5" />
            <line x1="122" y1="36" x2="236" y2="155" stroke="var(--blue)" strokeWidth="1.5" />
            {/* Chord DE closing both triangles △ADE and △ODE */}
            <line x1="36" y1="160" x2="236" y2="155" stroke="var(--text)" strokeWidth="1.3" strokeDasharray="4 2" />
            <circle cx="36" cy="160" r="2.6" fill="var(--amber)" />
            <circle cx="236" cy="155" r="2.6" fill="var(--blue)" />
            <text x="26" y="172" fontSize="11" fontWeight="600" fill="var(--amber)">D</text>
            <text x="242" y="164" fontSize="11" fontWeight="600" fill="var(--blue)">E</text>
            <text x="64" y="92" fontSize="9.5" fill="var(--amber)">tan c</text>
            <text x="184" y="88" fontSize="9.5" fill="var(--blue)">tan b</text>
          </g>
        )}

        {/* Spherical triangle ABC great-circle arcs (a = BC, b = AC, c = AB) */}
        <path
          d="M 72 140 Q 124 156 180 134"
          fill="none"
          stroke={isSines || isRight ? 'var(--amber)' : 'var(--text)'}
          strokeWidth={isSines || isRight ? 2.1 : 1.7}
        />
        <path
          d="M 122 36 Q 164 78 180 134"
          fill="none"
          stroke={isSines ? 'var(--blue)' : isRight ? 'var(--text)' : 'var(--text)'}
          strokeWidth={isSines || isRight ? 2 : 1.7}
        />
        <path
          d="M 122 36 Q 82 82 72 140"
          fill="none"
          stroke={isSines ? 'var(--green)' : 'var(--text)'}
          strokeWidth={isSines ? 2 : 1.7}
        />

        {/* Right-angle marker at C for Napier's Rules (Step 3) */}
        {isRight && (
          <g>
            <path d="M 169 138 L 166 127 L 176 124" fill="none" stroke="var(--amber)" strokeWidth="1.4" />
            <text x="188" y="122" fontSize="10" fontWeight="600" fill="var(--amber)">90°</text>
            {/* Compact 5-part Napier's circle on the right */}
            <circle cx="238" cy="64" r="30" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.1" />
            <line x1="238" y1="34" x2="238" y2="64" stroke="var(--border-strong)" strokeWidth="0.9" />
            <line x1="209" y1="54" x2="267" y2="54" stroke="var(--border-strong)" strokeWidth="0.9" />
            <line x1="238" y1="64" x2="220" y2="88" stroke="var(--border-strong)" strokeWidth="0.9" />
            <line x1="238" y1="64" x2="256" y2="88" stroke="var(--border-strong)" strokeWidth="0.9" />
            <text x="223" y="49" fontSize="8.5" textAnchor="middle">a</text>
            <text x="253" y="49" fontSize="8.5" textAnchor="middle">b</text>
            <text x="219" y="71" fontSize="7.2" textAnchor="middle">Ā</text>
            <text x="257" y="71" fontSize="7.2" textAnchor="middle">B̄</text>
            <text x="238" y="87" fontSize="7.5" textAnchor="middle">c̄</text>
          </g>
        )}

        {/* Vertices O, A, B, C */}
        <circle cx="122" cy="112" r="2.4" fill="var(--text-muted)" />
        <circle cx="122" cy="36" r="3.4" fill={isSines ? 'var(--amber)' : 'var(--text)'} />
        <circle cx="72" cy="140" r="3.4" fill={isSines ? 'var(--blue)' : 'var(--text)'} />
        <circle cx="180" cy="134" r="3.4" fill={isSines ? 'var(--green)' : isRight ? 'var(--amber)' : 'var(--text)'} />

        {/* Labels */}
        <text x="122" y="25" fontSize="11.5" fontWeight="700" textAnchor="middle">A</text>
        <text x="61" y="148" fontSize="11.5" fontWeight="700" textAnchor="end">B</text>
        <text x="188" y="142" fontSize="11.5" fontWeight="700">C</text>
        <text x="115" y="109" fontSize="10" fill="var(--text-muted)" textAnchor="end">O</text>

        <text x="126" y="159" fontSize="10.5" fontWeight="600" textAnchor="middle" fill={isSines ? 'var(--amber)' : 'var(--text-muted)'}>a</text>
        <text x="160" y="79" fontSize="10.5" fontWeight="600" fill={isSines ? 'var(--blue)' : 'var(--text-muted)'}>b</text>
        <text x="88" y="81" fontSize="10.5" fontWeight="600" fill={isSines ? 'var(--green)' : 'var(--text-muted)'}>c</text>

        {isProof && (
          <text x="122" y="189" fontSize="9.5" textAnchor="middle" fill="var(--text-muted)">
            ∠DAE = A · ∠DOE = a · OA = 1
          </text>
        )}
        {isSines && (
          <text x="122" y="189" fontSize="9.5" textAnchor="middle" fill="var(--text-muted)">
            sin a / sin A = sin b / sin B = sin c / sin C
          </text>
        )}
        {activeStep === 0 && (
          <text x="122" y="189" fontSize="9.5" textAnchor="middle" fill="var(--text-muted)">
            a = ∠BOC · b = ∠AOC · c = ∠AOB
          </text>
        )}
      </svg>
    </div>
  );
}

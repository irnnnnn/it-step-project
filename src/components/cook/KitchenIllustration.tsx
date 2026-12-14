import { useId, type ReactNode } from 'react';
import type { KitchenApplianceId } from '@/src/types/supermarket';

export const KITCHEN_VIEW = { width: 760, height: 526 };

type Position = {
  id: KitchenApplianceId;
  area: [x: number, y: number, width: number, height: number];
  badge: [x: number, y: number];
};

// Shared by the artwork and its HTML controls. The areas stay at least 44 CSS px
// wide and tall in the planner's 288 px content column on a 320 px screen.
export const KITCHEN_POSITIONS: readonly Position[] = [
  { id: 'microwave', area: [89, 65, 164, 126], badge: [241, 85] },
  { id: 'blender', area: [293, 60, 134, 131], badge: [409, 82] },
  { id: 'waffle_iron', area: [470, 65, 169, 126], badge: [624, 84] },
  { id: 'airfryer', area: [95, 224, 145, 132], badge: [222, 243] },
  { id: 'stove', area: [264, 230, 219, 131], badge: [466, 264] },
  { id: 'multicooker', area: [513, 224, 156, 132], badge: [650, 242] },
  { id: 'oven', area: [288, 365, 174, 122], badge: [445, 382] },
];

const appliances: Record<KitchenApplianceId, ReactNode> = {
  microwave: <>
    <ellipse cx="170" cy="181" rx="80" ry="8" fill="var(--k-shadow)" opacity=".46" />
    <path d="M109 164h15v15h-15zm107 0h15v15h-15z" fill="var(--k-feet)" />
    <rect className="kitchen-shell" x="98" y="95" width="144" height="79" rx="13" />
    <rect x="107" y="104" width="96" height="59" rx="9" fill="var(--k-dark)" />
    <rect x="114" y="112" width="80" height="43" rx="5" fill="var(--k-glass)" />
    <path d="m125 153 47-39h15l-47 39z" fill="var(--k-reflection)" opacity=".32" />
    <path d="M120 143h65m-65-7h65m-65-7h65" stroke="var(--k-reflection)" strokeWidth="1" opacity=".21" />
    <path d="M198 118v31" stroke="var(--k-light-edge)" strokeWidth="3" strokeLinecap="round" />
    <rect x="211" y="108" width="22" height="11" rx="3" fill="var(--k-screen)" />
    <path d="M216 114h12" stroke="var(--k-signal)" strokeWidth="2" strokeLinecap="round" />
    <circle cx="222" cy="139" r="8" fill="var(--k-knob)" stroke="var(--k-trim)" strokeWidth="1.5" />
    <path d="M222 135v3m-7 16h14" stroke="var(--k-trim)" strokeWidth="1.5" strokeLinecap="round" />
  </>,
  blender: <>
    <ellipse cx="358" cy="182" rx="42" ry="7" fill="var(--k-shadow)" opacity=".44" />
    <path d="M335 171h11v8h-11zm38 0h11v8h-11z" fill="var(--k-feet)" />
    <path d="M373 91h13a9 9 0 0 1 9 10l-3 20a10 10 0 0 1-10 9h-11"
      fill="none" stroke="var(--k-glass-edge)" strokeWidth="5" strokeLinejoin="round" />
    <path d="M335 87h41l-5 52h-26l-9-26-7-26z" fill="var(--k-jar)" stroke="var(--k-glass-edge)" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M349 134h18m-14-3 5-4 5 4m2-33h8m-8 9h7m-7 9h6m-6 9h5" stroke="var(--k-glass-edge)" strokeWidth="1.5" strokeLinecap="round" />
    <path d="m341 96 10 31" stroke="var(--k-reflection)" strokeWidth="3" opacity=".65" strokeLinecap="round" />
    <path d="M339 82h36l4 5h-47zM346 77h18v5h-18z" fill="var(--k-dark)" stroke="var(--k-dark)" strokeWidth="2" strokeLinejoin="round" />
    <path className="kitchen-shell" d="M344 139h28a10 10 0 0 1 10 8l5 16a7 7 0 0 1-7 10h-44a7 7 0 0 1-7-9l5-17a10 10 0 0 1 10-8z" />
    <circle cx="358" cy="156" r="8" fill="var(--k-knob)" stroke="var(--k-trim)" strokeWidth="1.5" />
    <path d="M358 151v4" stroke="var(--k-trim)" strokeWidth="1.5" strokeLinecap="round" />
  </>,
  waffle_iron: <>
    <ellipse cx="551" cy="181" rx="69" ry="7" fill="var(--k-shadow)" opacity=".42" />
    <path d="M494 164h102v9a6 6 0 0 1-6 6h-17l-3-4h-53l-3 4h-14a6 6 0 0 1-6-6z" fill="var(--k-dark)" />
    <path d="M499 156h94l5 11H493z" fill="var(--k-glass)" stroke="var(--k-dark)" strokeWidth="2" strokeLinejoin="round" />
    <path d="M505 160h81m-64-4-2 8m14-8-1 8m14-8v8m14-8 1 8m12-8 2 8" stroke="var(--k-reflection)" strokeWidth="1.6" opacity=".55" />
    <path className="kitchen-shell" d="M501 156v-38a19 19 0 0 1 19-19h50a20 20 0 0 1 20 20v37z" />
    <path d="M522 99v-9a5 5 0 0 1 5-5h33a5 5 0 0 1 5 5v9" fill="none" stroke="var(--k-dark)" strokeWidth="6" strokeLinecap="round" />
    <rect x="508" y="106" width="76" height="45" rx="11" fill="var(--k-dark)" />
    <path d="M516 118h60m-60 10h60m-60 10h60m-54-25v31m12-31v31m12-31v31m12-31v31m12-31v31"
      stroke="var(--k-reflection)" strokeWidth="1.8" strokeLinecap="round" opacity=".65" />
    <circle cx="586" cy="171" r="2" fill="var(--k-signal)" />
  </>,
  airfryer: <>
    <ellipse cx="163" cy="342" rx="61" ry="9" fill="var(--k-shadow)" opacity=".42" />
    <path d="M123 328h12v13h-12zm66 0h12v13h-12z" fill="var(--k-feet)" />
    <path className="kitchen-shell kitchen-tinted-shell" d="M138 233h45a25 25 0 0 1 25 23l4 60a20 20 0 0 1-20 22h-62a20 20 0 0 1-20-22l4-60a25 25 0 0 1 24-23z" />
    <path d="M118 279h87v32a20 20 0 0 1-20 20h-47a20 20 0 0 1-20-20z" fill="var(--k-dark)" />
    <path d="M129 283h65" stroke="var(--k-reflection)" strokeWidth="2.5" opacity=".45" strokeLinecap="round" />
    <rect x="148" y="282" width="26" height="10" rx="4" fill="var(--k-knob)" />
    <rect x="154" y="289" width="14" height="32" rx="6" fill="var(--k-knob)" />
    <path d="M159 296v17" stroke="var(--k-trim)" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M129 248h64" stroke="var(--k-light-edge)" strokeWidth="2" opacity=".7" strokeLinecap="round" />
    <rect x="143" y="251" width="36" height="17" rx="5" fill="var(--k-screen)" />
    <path d="M151 260h12m4 0h4" stroke="var(--k-signal)" strokeWidth="2" strokeLinecap="round" />
  </>,
  stove: <>
    <ellipse cx="374" cy="340" rx="104" ry="8" fill="var(--k-shadow)" opacity=".35" />
    <path d="M278 326h190v8a7 7 0 0 1-7 7H285a7 7 0 0 1-7-7z" fill="var(--k-dark)" />
    <path className="kitchen-shell kitchen-cooktop" d="M296 282q2-5 8-5h138q6 0 8 5l18 40q4 10-7 10H285q-11 0-7-10z" />
    <path d="M294 318h159" stroke="var(--k-reflection)" strokeWidth="1.5" opacity=".5" />
    <g fill="none" stroke="var(--k-burner)" strokeWidth="2">
      <ellipse cx="334" cy="292" rx="22" ry="8" />
      <ellipse cx="408" cy="292" rx="20" ry="8" />
      <ellipse cx="328" cy="308" rx="25" ry="8" />
      <ellipse cx="417" cy="308" rx="24" ry="8" />
      <ellipse cx="328" cy="308" rx="17" ry="4" />
      <ellipse cx="417" cy="308" rx="17" ry="4" />
    </g>
    <path d="M313 327h10m16 0h10m48 0h10m16 0h10" stroke="var(--k-burner)" strokeWidth="2" strokeLinecap="round" />
  </>,
  multicooker: <>
    <ellipse cx="585" cy="341" rx="69" ry="8" fill="var(--k-shadow)" opacity=".43" />
    <path d="M546 330h16v9h-16zm60 0h16v9h-16z" fill="var(--k-feet)" />
    <path className="kitchen-shell" d="M534 271h100v33a30 30 0 0 1-30 30h-41a29 29 0 0 1-29-29z" />
    <path d="M534 295h-5a6 6 0 1 1 0-12h5m100 12h5a6 6 0 1 0 0-12h-5" fill="var(--k-dark)" />
    <path d="M533 272a20 20 0 0 1 20-19h62a20 20 0 0 1 20 19v7H533z" fill="var(--k-dark)" />
    <path d="M565 252v-7a5 5 0 0 1 5-5h27a5 5 0 0 1 5 5v7" fill="none" stroke="var(--k-dark)" strokeWidth="5" strokeLinecap="round" />
    <path d="M544 268h80m-81 37q0 17 18 20" stroke="var(--k-reflection)" strokeWidth="2" opacity=".7" fill="none" strokeLinecap="round" />
    <rect x="559" y="288" width="50" height="28" rx="8" fill="var(--k-screen)" />
    <rect x="570" y="295" width="28" height="7" rx="2" fill="var(--k-glass)" />
    <path d="M575 299h4m3 0h4m3 0h4" stroke="var(--k-signal)" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="584" cy="310" r="2" fill="var(--k-signal)" />
  </>,
  oven: <>
    <rect className="kitchen-shell kitchen-cooktop" x="296" y="366" width="158" height="115" rx="8" />
    <path d="M300 374a4 4 0 0 1 4-4h142a4 4 0 0 1 4 4v20H300z" fill="var(--k-control-bar)" />
    <circle cx="320" cy="383" r="6" fill="var(--k-knob)" />
    <circle cx="430" cy="383" r="6" fill="var(--k-knob)" />
    <path d="M320 379v3m110-3v3" stroke="var(--k-trim)" strokeWidth="1.5" strokeLinecap="round" />
    <rect x="354" y="377" width="42" height="11" rx="3" fill="var(--k-screen)" />
    <path d="M363 383h5m4 0h5m4 0h5" stroke="var(--k-signal)" strokeWidth="1.5" strokeLinecap="round" />
    <rect x="305" y="399" width="140" height="73" rx="6" fill="var(--k-dark)" />
    <rect x="318" y="414" width="114" height="47" rx="5" fill="var(--k-oven-glass)" />
    <path d="M324 433h101m-101 16h101" stroke="var(--k-rack)" strokeWidth="2" opacity=".7" strokeLinecap="round" />
    <path d="m324 461 53-47h21l-52 47z" fill="var(--k-reflection)" opacity=".21" />
    <path d="M323 406h104" stroke="var(--k-knob)" strokeWidth="4" strokeLinecap="round" />
  </>,
};

export function KitchenIllustration({ selected }: { selected: readonly KitchenApplianceId[] }) {
  const id = useId();
  const wall = `${id}-wall`;
  const sunlight = `${id}-sunlight`;
  const outline = `${id}-outline`;
  return (
    <svg className="kitchen-art" viewBox={`0 0 ${KITCHEN_VIEW.width} ${KITCHEN_VIEW.height}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={wall} x2=".8" y2="1">
          <stop stopColor="var(--k-wall)" />
          <stop offset="1" stopColor="var(--k-wall-end)" />
        </linearGradient>
        <radialGradient id={sunlight} cx=".28" cy=".28" r=".78">
          <stop stopColor="var(--k-wall-light)" />
          <stop offset="1" stopColor="var(--k-wall-light)" stopOpacity="0" />
        </radialGradient>
        <clipPath id={outline}><rect width="760" height="526" rx="27" /></clipPath>
      </defs>
      <g clipPath={`url(#${outline})`}>
        <rect width="760" height="526" fill={`url(#${wall})`} />
        <rect width="760" height="343" fill={`url(#${sunlight})`} />
        <path d="M30 303V152a117 117 0 0 1 234 0v151" fill="var(--k-wall-light)" opacity=".25" />
        <path d="M498 298V162a108 108 0 0 1 216 0v136" fill="var(--k-wall-light)" opacity=".19" />
        <path d="M48 220h664v124H48z" fill="var(--k-tile)" opacity=".56" />
        <path d="M48 220h664m-664 36h664m-664 36h664m-664 36h664M102 220v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124m58-124v124"
          stroke="var(--k-grout)" strokeWidth="1" opacity=".65" />
        <path d="M0 492h760v34H0z" fill="var(--k-floor)" />
        <path d="M0 492h760M0 512h760m-593-20-50 34m300-34 13 34m203-34 63 34" stroke="var(--k-grout)" fill="none" opacity=".72" />
        <ellipse cx="379" cy="506" rx="365" ry="16" fill="var(--k-shadow)" opacity=".34" />

        <path d="M64 191h641v11l-33 13H94l-30-13z" fill="var(--k-shadow)" opacity=".18" />
        <path d="M84 195h13v23l-13-9zm579 0h13v14l-13 9z" fill="var(--k-wood-edge)" />
        <rect x="48" y="182" width="663" height="15" rx="5" fill="var(--k-wood)" />
        <path d="M54 192h651" stroke="var(--k-wood-edge)" strokeWidth="4" opacity=".65" strokeLinecap="round" />
        <path d="M97 189h103m213 0h31m119 0h98" stroke="var(--k-wood-grain)" strokeWidth="1.5" opacity=".62" strokeLinecap="round" />

        {/* Small pots and pantry jars on the open shelf. */}
        <path d="M69 161q-2-27-10-37m11 35q3-27 12-44m-11 42q-2-30 0-47" fill="none" stroke="var(--k-leaf)" strokeWidth="2" strokeLinecap="round" />
        <path d="M65 143q-19-3-19-18 17 2 19 18zm7-7q-11-11-6-28 13 10 6 28zm3 10q4-19 19-20-3 16-19 20z" fill="var(--k-leaf)" />
        <path d="M56 155h27l-4 26H61z" fill="var(--k-clay)" />
        <path d="M55 156h29v4H55z" fill="var(--k-clay-light)" />
        <rect x="656" y="143" width="22" height="39" rx="4" fill="var(--k-jar)" stroke="var(--k-glass-edge)" strokeWidth="1.5" />
        <rect x="657" y="165" width="20" height="16" rx="3" fill="var(--k-clay-light)" />
        <rect x="654" y="139" width="26" height="6" rx="2" fill="var(--k-wood)" />
        <rect x="684" y="154" width="17" height="28" rx="4" fill="var(--k-jar)" stroke="var(--k-glass-edge)" strokeWidth="1.5" />
        <rect x="686" y="164" width="13" height="17" rx="3" fill="var(--k-bowl)" />
        <rect x="683" y="151" width="19" height="5" rx="2" fill="var(--k-wood)" />

        {/* Cabinet run and countertop. */}
        <rect x="57" y="353" width="646" height="143" rx="7" fill="var(--k-cabinet-base)" />
        <path d="M62 478h636v15a4 4 0 0 1-4 4H66a4 4 0 0 1-4-4z" fill="var(--k-plinth)" />
        <rect x="68" y="365" width="102" height="105" rx="6" fill="var(--k-cabinet)" />
        <rect x="176" y="365" width="106" height="105" rx="6" fill="var(--k-cabinet)" />
        <rect x="469" y="365" width="102" height="105" rx="6" fill="var(--k-cabinet)" />
        <rect x="577" y="365" width="115" height="48" rx="6" fill="var(--k-cabinet)" />
        <rect x="577" y="420" width="115" height="50" rx="6" fill="var(--k-cabinet)" />
        <g fill="none" stroke="var(--k-cabinet-inset)" strokeWidth="1.8" opacity=".75">
          <rect x="77" y="374" width="84" height="88" rx="4" />
          <rect x="185" y="374" width="88" height="88" rx="4" />
          <rect x="478" y="374" width="84" height="88" rx="4" />
          <rect x="585" y="373" width="99" height="32" rx="4" />
          <rect x="585" y="429" width="99" height="33" rx="4" />
        </g>
        <path d="M148 400v20m52-20v20m348-20v20m73-31h26m-26 57h26" stroke="var(--k-knob)" strokeWidth="4" strokeLinecap="round" />
        <path d="M45 339h670a7 7 0 0 1 7 7v6H38v-6a7 7 0 0 1 7-7z" fill="var(--k-counter)" />
        <rect x="38" y="347" width="684" height="14" rx="4" fill="var(--k-counter-edge)" />
        <path d="M45 350h670" stroke="var(--k-counter)" strokeWidth="2" strokeLinecap="round" />

        {/* Quiet countertop details, outside the control areas. */}
        <path d="M48 308v-28a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v45H48z" fill="var(--k-wood)" transform="rotate(-8 65 327)" />
        <path d="M59 298v-5a6 6 0 0 1 6-6h18a6 6 0 0 1 6 6v41H59z" fill="var(--k-wood-grain)" />
        <circle cx="74" cy="295" r="2.5" fill="var(--k-wall)" />
        <path d="M688 307l-7-35m10 36 4-37m2 37 10-29" stroke="var(--k-wood-edge)" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="680" cy="272" rx="4.5" ry="7" transform="rotate(-11 680 272)" fill="var(--k-wood-edge)" />
        <path d="M693 271v-8m3 8v-8m3 10v-8" stroke="var(--k-wood-edge)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M678 302h30l-5 34h-20z" fill="var(--k-clay)" />
        <path d="M677 303h32" stroke="var(--k-clay-light)" strokeWidth="3" strokeLinecap="round" />

        {KITCHEN_POSITIONS.map(({ id: appliance, badge: [x, y] }) => (
          <g key={appliance} className="kitchen-appliance" data-selected={selected.includes(appliance)}>
            {appliances[appliance]}
            <g className="kitchen-check" transform={`translate(${x} ${y})`}>
              <circle r="13" fill="var(--k-check)" stroke="var(--k-wall-light)" strokeWidth="2" />
              <path d="m-5 0 3.5 3.5L5-4" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
}

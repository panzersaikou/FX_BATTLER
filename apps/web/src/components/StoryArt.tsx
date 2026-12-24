import { useId, useMemo } from 'react';

type Setting = 'harbor' | 'energy' | 'quake';

// Five sky stops, sunlight, two cloud layers and three water stops, from the
// horizon down. Keep the sun and foreground subject in the mobile crop.
const palettes = {
  harbor: [
    '#32375f',
    '#905579',
    '#ed6d5e',
    '#ff9952',
    '#ffce74',
    '#ffe990',
    '#694367',
    '#ffb36e',
    '#f48f62',
    '#48607a',
    '#183958',
  ],
  energy: [
    '#08182d',
    '#193453',
    '#306589',
    '#65b0cc',
    '#b6f4f2',
    '#8eeaff',
    '#204166',
    '#99dcf3',
    '#76d5ed',
    '#1e5476',
    '#0b203b',
  ],
  quake: [
    '#453865',
    '#8e658b',
    '#faa49c',
    '#ffcc99',
    '#ffe5b7',
    '#ffa783',
    '#674770',
    '#ffcccc',
    '#f1ad99',
    '#666689',
    '#251d46',
  ],
};
const ink = '#0b182a';
const shade = '#192942';
const lamp = '#ffd886';

// Each pass builds a single path instead of mounting a node per light or wave.
function marks(n: number, draw: (i: number) => string) {
  return Array.from({ length: n }, (_, i) => draw(i)).join('');
}

function Skyline({
  windows,
  near,
  length,
  fill,
}: {
  windows: string;
  near?: boolean;
  length: number;
  fill: string;
}) {
  let towers = '',
    lights = '',
    trim = '';
  for (let x = 0, i = 0; x < length; i++) {
    const w = 9 + ((i * 53 + 17) % 27);
    const h = Math.round((23 + ((i * i * 7 + 19) % 82)) * (near ? 0.82 : 1));
    towers += `M${x} 0v-${h}h3v-5h5v5h${w - 8}v${h}z`;
    if (i % 3 === 0) trim += `M${x + 7} -${h}v-18m4 18v-10`;
    if (i % 2 === 0) trim += `M${x + w - 1} -${h}v${h}`;
    lights += `M${x + 2} -${h - 4}h${w - 4}v${h - 4}h-${w - 4}z`;
    x += w + 1;
  }
  return (
    <g>
      <path d={towers} fill={fill} />
      <path d={trim} stroke={fill} />
      <path d={lights} fill={windows} opacity={near ? 0.8 : 0.45} />
    </g>
  );
}

function Crane({ accent }: { accent: string }) {
  return (
    <g fill={ink}>
      {/* Pylon, A-frame and the cargo trolley. */}
      <path
        d="M-55 0h11l31-96h26L43 0h13L26-99h14v-8H20L9-153H-9l-11 46h-18v8h13zM-8-112l6-44h5l7 44z"
        fillRule="evenodd"
      />
      <path
        d="M-55 0h11l31-96h26L43 0h13L26-99h14v-8H20L9-153H-9l-11 46h-18v8h13z"
        transform="translate(-18 -2)"
        opacity=".72"
      />
      <path d="M-43-47h78v6h-78zM-63-6h23v8h-23zM39-6h23v8H39zM-10-159h20v9h-20zM-26-114h51v15h-51z" />
      <path
        d="M-2-160v-9m-6 7 10-7m-6 14-150 45m151-45-83 44m90-44 71 45M-8-151l-45 40"
        fill="none"
        stroke={ink}
        strokeWidth="2"
      />
      <path d="M-162-111H82v5h-244zM-162-122H82v3h-244zM54-110h30v17H54zM-111-107h28v10h-28z" />
      <path
        d="M-162-121l8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12 8 12 8-12"
        fill="none"
        stroke={ink}
        strokeWidth="2"
      />
      <path
        d="M-108-99v50l8 6m13-56v50l-8 6m-4-56v53m4-53v53M-55-47h88M-36-49l53-48M29-6l-50-36"
        fill="none"
        stroke={ink}
        strokeWidth="2"
      />
      <path d="M-110-48h25v5h-25zM-99-43h4v5l3-2v4l-7 1zM25-104h27v16H25zM-16-150h-10v24h10z" />
      <path
        d="M-154-122h85m-94 2v12m141 8-15 51m-18 40 10-30M-7-155h13M-112-106h7m20 0h5m114-2h18"
        fill="none"
        stroke={accent}
        strokeWidth="1.5"
      />
      <path d="M28-102h7v4h-7zm10 0h3v4h-3zm-139 0h5v3h-5z" fill={lamp} />
      <circle cx="-2" cy="-169" r="2.2" fill="#ff5946" />
    </g>
  );
}

function Harbor() {
  return (
    <>
      <g transform="translate(305 254) scale(-.87 .87)" opacity=".83">
        <Crane accent="#ee7051" />
      </g>
      {/* Asymmetric cable-stayed bridge. */}
      <g transform="translate(453 244)" fill="#3b3551">
        <path d="M-180-14H124v5h-304zM-42-14l31-72-12-49 19 48-12 73z" />
        <path
          d={
            marks(12, (i) => `M${-20 + i} -${127 - i * 4}L${108 - i * 10} -13`) +
            'M-135-12l113-120-106 120'
          }
          stroke="#764c60"
          strokeWidth="1.2"
          fill="none"
        />
        <path d="M-10-88l-12-45 18 45-12 73" stroke="#ffc078" strokeWidth="2" fill="none" />
        <circle cx="-22" cy="-133" r="2" fill="#ffeaa4" />
      </g>
      <g transform="translate(1061 261) scale(1.08)">
        <Crane accent="#ff8661" />
      </g>
      <g transform="translate(896 270) scale(1.37)">
        <Crane accent="#ff9966" />
      </g>
      <g transform="translate(665 268)">
        {/* Loaded freighter, bridge and aerials. */}
        <path
          fill={ink}
          d="M-160-33h63v5h194v-6h38l-11 11-9 17-8 6h-247l-18-10zM-134-34v-24h9v-4h16v5h4v23zm-15-3v-13h9v13z"
        />
        <path
          d="M-137-60h34v5h-34zM-122-60v-21h2v21zm-5-14h15v2h-15zm-4 6h20v2h-20zm-20 17h10v3h-10zM109-37v-11h2v11z"
          fill={shade}
        />
        <path d="M-134-60h29m-29 12h29m-29 3h29m-29 3h29" stroke="#e97d5a" opacity=".8" />
        <path
          d="M-130-58h22m-21 7h18m-4 5h4m-22 8h7m235 6h9"
          stroke={lamp}
          strokeWidth="2"
          strokeDasharray="3 2"
        />
        <path d="M-106-30v-10h27v-12h48v12H6v-10h35v9H84v11z" fill={ink} />
        {Array.from({ length: 15 }, (_, i) => {
          const x = -98 + (i % 8) * 24;
          const y = i < 8 ? -40 : -51;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <rect
                width="23"
                height="10"
                fill={['#672d3b', '#16263a', '#a93e32', '#333957', '#223f57'][i % 5]}
              />
              <path d="M0 0h23" stroke="#ff995d" opacity=".7" />
              <path
                d="M1 5h21"
                stroke={ink}
                strokeOpacity=".32"
                strokeWidth="8"
                strokeDasharray="1 2"
              />
            </g>
          );
        })}
        <path fill="#b7433b" d="M-146-9h262l-10 9h-246z" />
        <path fill="none" stroke="#f4905d" strokeWidth="1.5" d="M-159-33h59v3h195v-4h39" />
        <path stroke="#d8855a" d="M-155 1h274m-256 4h104m120-1h42" />
      </g>
      <path d="M523 269h250l-16 5-181 5zM558 281h128l-33 3h-83z" fill={ink} opacity=".64" />
      <path
        fill="#211d31"
        d="M564 84q12-4 20 4 4-8 16-8-10 2-16 13-7-8-20-9M539 104q6-2 12 2 5-4 10-3-6 1-10 7-6-5-12-6M578 115q6-2 11 2 4-7 11-7-5 2-10 11-7-5-12-6"
      />
    </>
  );
}

function Energy() {
  return (
    <>
      {/* Steam streams out of the cooling towers and bends in the wind. */}
      <g fill="#b0def2">
        <path
          opacity=".34"
          d="M774 133q-7-35-46-35t-34-19q-38-4-48-21-40 7-49-9-68-12-90-49h145q28 9 36 27 39-2 54 23 27-5 38 10 38 8 41 74z"
        />
        <path
          opacity=".5"
          d="M777 130q-4-23-24-26-19-7-21-17-44-1-43-21-25-7-38-20-58-8-63-46h45q29 18 27 30 48 14 57 31 30-5 49 15 53 6 52 54z"
        />
        <path
          opacity=".47"
          d="M892 147q-8-36-47-43-1-19-21-23-2-14-35-28-20-2-33-22-25-8-31-31h63q22 5 24 24 22 4 29 17 34-1 43 22 47 8 45 84z"
        />
      </g>
      {[0, 1].map((i) => (
        <g key={i} transform={`translate(${797 + i * 111} ${252 + i * 2}) scale(${1 - i * 0.14})`}>
          <path d="M-52 0Q-18-74-29-123H29Q18-74 52 0Z" fill="#122b41" />
          <path d="M-50 0Q-18-74-29-123H-4Q-2-60-18 0Z" fill="#2d5371" />
          <path d="M-50 0Q-18-74-29-123H-19Q-11-75-36 0Z" fill="#5c8ba4" />
          <path d="M-47-15h93m-76-103h61m-60 7h56" stroke={ink} strokeWidth="3" />
          <path d="M-31-123h62" stroke="#9edff5" strokeWidth="3" />
        </g>
      ))}
      <g transform="translate(515 251)">
        <path d="M-17 0v-108h-3l5-8v-8l8-9 7-28 7 28 8 9v8l5 8h-3V0z" fill="#234360" />
        <path d="M-16 0v-108h26V0z" fill="#142d47" />
        <path d="M0-158v-14m-13 57v-20m26 20v-20M-20-79h40m-40 4h40" stroke={ink} strokeWidth="2" />
        <path d="M-18-109h33m-33 26h33m-33 4h33" stroke="#79bbe0" strokeOpacity=".7" />
        <circle cx="-3" cy="-96" r="10" fill={lamp} />
        <path d="M-3-101v5l7 2" fill="none" stroke={ink} strokeWidth="2" />
        <path
          d="M-15-65H8m-23 28H8m-23 28H8"
          stroke="#4e6e85"
          strokeWidth="21"
          strokeDasharray="1 4"
        />
      </g>
      <path
        fill={ink}
        d="M657 261v-28h32v-16l21-9 21 9v7h44v-12h12v-7h20v7h22v-14l30-17 22 17v25h33v-30h46v68z"
      />
      <path
        d="M696 222h24m20 9h29m23-14h21m23-14h40m-40 5h39m-196 32h70m48-3h31"
        fill="none"
        stroke="#ffbc73"
        strokeDasharray="3 2"
        strokeWidth="3"
      />
      {[388, 434, 954, 995].map((x, i) => (
        <g key={i} transform={`translate(${x} ${90 + i * 14})`}>
          <path d="M-9 154L-5 0H5L9 154Z" fill={ink} />
          <path d="M-6 7h12m-12 14h12m-12 14h12" stroke="#ab4c53" strokeWidth="7" />
          <path d="M-10 5h20m-20 33h20m-21 37h22" stroke={ink} strokeWidth="3" />
          <circle cy="-3" r="2.5" fill="#ff4a4c" />
        </g>
      ))}
      {[360, 574, 1009].map((x, i) => (
        <g key={x} transform={`translate(${x} 265) scale(${[1.36, 1, 1.5][i]})`}>
          <path
            d="M-31 0L-5-95l-5-38L0-164l10 31-5 38L31 0M-26-17l46-25-33-25 20-27-15-32 11-10M26-17l-46-25 33-25-20-27 15-32-11-10"
            stroke={ink}
            strokeWidth="3"
            fill="none"
          />
          <path
            d="M-34-133l34-7 34 7H-34zm-5 29 39-9 39 9zM-38-79l38-9 38 9z"
            fill={ink}
            stroke={ink}
          />
          <path
            d="M-34-129h68m-73 29h78m-77 25h76"
            stroke={ink}
            strokeWidth="7"
            strokeDasharray="2 64 2 100"
          />
        </g>
      ))}
      <path
        d="M0 61Q100 140 314 86Q452 163 540 132Q737 213 958 65Q1085 120 1200 78M0 102Q100 181 307 123Q456 192 535 161Q759 244 951 110Q1093 162 1200 121M313 158Q455 214 536 186Q776 268 952 147M608 132Q808 167 1060 65"
        fill="none"
        stroke={ink}
        strokeWidth="1.6"
      />
      <path
        d="M416 247h89v-4h24v6h60v7H416zM532 258h82v10h-82zM643 251h269v11H643zM470 263h259l-44 7H524z"
        fill={ink}
      />
      <path
        d="M538 272h98m51-8h82m-299-7h68m-99-5h99"
        stroke="#d4f8ff"
        strokeDasharray="4 7 22 18"
        strokeWidth="3"
      />
      <path
        d="M469 285h97l24 6h-78zM635 322h-85l24-7h71zm40-55h77l61 7h-104zM783 307h140l-46 6h-76zm-500-13h130l-10 4H255z"
        fill="#b9e6f9"
        opacity=".7"
      />
      <path
        d={marks(228, (i) => `M${(i * 71) % 1200} ${(i * i * 7 + 59 * i) % 352}l2-2`)}
        stroke="#d6f6ff"
        strokeOpacity=".64"
        strokeWidth="1.4"
      />
    </>
  );
}

function Quake() {
  return (
    <>
      <path
        d="M268 216l153-53 61-28 57-29 64-45 22-1 23 18 47 33 63 35 97 26 85 46z"
        fill="#9b6079"
      />
      <path
        d="M423 166l117-60 63-45 22-1 23 18 46 33 52 29-82-29 14 15-39-25 3 11-23-23-3 23-12-16-26 17 12-18-58 35 19-22z"
        fill="#ffdcbb"
      />
      <path
        d="M321 178l161-47 86-16-71 26 8 3 48-12-75 28-14-6-114 41zM607 108l-8 34-25 9zM722 151l51-4-89-7-49-26z"
        fill="#b97b8a"
      />
      <path
        d="M557 130h170l-17 4H544zm-83 4h42l20 4H453zM353 103h197l-16 4H380zm328 4h91l14 6-56-1z"
        fill="#f6afb0"
        opacity=".86"
      />
      <path
        d="M282 244l181-69 57-23 67 4 41 24 37 9 36-6 50-11 58-23 139 36 69 37v33H282z"
        fill="#724e6d"
      />
      <path d="M539 256l38-38 36-10 22 5 64-15 13 11 94-35 75-37 100 66v53z" fill="#503d5e" />
      {/* Broken slab edges, exposed rebar and a reconstruction crane. */}
      <path
        d="M338 259v-117h55l11 16 12-3-8 18 22-5v34h21v-63h22l19-27 3 22h11l-7 28 17 6v30l22-3 24 30v34z"
        fill="#302a46"
      />
      <path
        d="M356 156h29m-30 15h44m-44 15h33m71-35h34m-34 16h24m-24 16h18m26 28h33"
        stroke="#bd7474"
        strokeDasharray="8 3"
        strokeWidth="6"
      />
      <path
        d="M378 144v-19m4 19v-17m4 17v-14l13-6m6 27v-20m-8 32v-22m76-8v-33m6 24 4-31m6 24v-14m17 47 8-23m-3 24 9-19"
        stroke={ink}
        strokeWidth="2"
      />
      <g transform="translate(423 69)" fill={shade}>
        <path d="M-8 114V-10H8v124h-3V-7H-5v121zM-82 0h240v5H-82zm0-9h232l9 10L148-6H-82zM-69 0h25v14h-25zM5-20h19V0H5z" />
        <path
          d="M-8-11l8-36 8 36m-65 3L0-44l100 36M-82-7l14 7 14-7 14 7 14-7 14 7 14-7 14 7 14-7 14 7 14-7 14 7 14-7 14 7 14-7 14 7 14-7M-6 0L6 12-6 24 6 36-6 48 6 60-6 72"
          fill="none"
          stroke={shade}
          strokeWidth="2"
        />
        <path d="M114 5v76h6V5M116 81v9l5-3" fill="none" stroke={ink} strokeWidth="1.5" />
        <path d="M7-18h12v6H7z" fill={lamp} />
      </g>
      <g transform="translate(842 246)" fill={ink}>
        <path d="M-2-140v-61h4v61zM-6-150v-7h12v7z" />
        <path d="M-5-185H5m-10 6H5m-10 6H5m-10 6H5" stroke={ink} strokeWidth="3" />
        {Array.from({ length: 5 }, (_, i) => (
          <g key={i} transform={`translate(0 ${i * 28 - 126}) scale(${0.72 + i * 0.1})`}>
            <path d="M-67-11Q-46-4-13-26L0-33 13-26Q46-4 67-11L53 0H32v27h-64V0h-21zM-44 6h88v4h-88z" />
            <path
              d="M-67-11Q-46-4-13-26L0-33 13-26Q46-4 67-11"
              fill="none"
              stroke="#feb078"
              strokeWidth="2.6"
            />
            <path d="M-28 1H28" stroke="#e58354" strokeWidth="6" strokeDasharray="6 3" />
          </g>
        ))}
      </g>
      <path d="M721 257l74-29h30l25 11 32-16 28 6 36-34 103-19v87H721z" fill={ink} />
      <path
        d="M426 257l13-10 29-1 28-17 9 9 8 2 13-8 13 8 24 14h-9l-69 9zM638 256l15-13 12 6 16 1 14 8zM729 252h95v11h-95z"
        fill="#1c213b"
      />
      <path
        d="M506 267h20m-41-.4h22m140-3h62m90 2h35"
        stroke={ink}
        strokeWidth="3"
        strokeOpacity=".55"
      />
      <path
        d="M813 257h93m-87-2h80m-68-14h52m59-17h68m-85 11h59"
        stroke="#ad5b52"
        strokeDasharray="4 2 3 7"
        strokeWidth="3"
      />
      <g transform="translate(607 269)" fill={shade}>
        <path d="M-52-50Q0-39 52-50l-3 7-33 7h-32l-33-7zM-40-29H40v5h-80zM-30 0v-41h8V0zm52 0v-41h8V0zm-26-27v-10h8v10z" />
      </g>
      <path
        d="M0 19Q451 230 700 179Q936 132 1200 18M0 31Q452 240 700 186Q936 144 1200 32"
        fill="none"
        stroke={ink}
        strokeWidth="1.5"
      />
      <path d="M703 177l-49 75m24-65 30 13m-17-33 30 14" stroke={ink} strokeWidth="5" />
    </>
  );
}

export function StoryArt({ setting }: { setting: Setting }) {
  const id = useId().replaceAll(':', '');
  return useMemo(() => {
    const [sky1, sky2, sky3, sky4, sky5, halo, cloud, rim, surf, sea, deep] = palettes[setting];
    const winter = setting === 'energy';
    const port = setting === 'harbor';
    const sun = port ? 642 : winter ? 662 : 718;
    const sunY = port ? 165 : winter ? 92 : 134;
    const url = (name: string) => `url(#${id}-${name})`;
    const windows = url('windows');
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1200 360"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        style={{ display: 'block' }}
      >
        <defs>
          <linearGradient id={id + '-sky'} x2="0" y2="1">
            {[sky1, sky2, sky3, sky4, sky5].map((color, i) => (
              <stop key={color} offset={i / 4} stopColor={color} />
            ))}
          </linearGradient>
          <linearGradient id={id + '-sea'} x2="0" y2="1">
            <stop stopColor={surf} />
            <stop offset=".42" stopColor={sea} />
            <stop offset="1" stopColor={deep} />
          </linearGradient>
          <radialGradient id={id + '-halo'}>
            <stop stopColor={halo} stopOpacity=".95" />
            <stop offset=".52" stopColor={halo} stopOpacity=".44" />
            <stop offset="1" stopColor={halo} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id + '-sun'} x2="0" y2="1">
            <stop stopColor="#fffce0" />
            <stop offset="1" stopColor={winter ? '#c9f8ff' : '#ffcf68'} />
          </linearGradient>
          <pattern id={id + '-windows'} patternUnits="userSpaceOnUse" width="42" height="33">
            <path
              d="M1 3h8m7 0h5m5 0h13M5 9h7m3 0h5m6 0h5M3 16h5m9 0h6m11 0h4M0 23h11m8 0h2m3 0h10M2 29h12m4 0h8m2 0h12"
              stroke={lamp}
              strokeWidth="2"
              strokeDasharray="3 2"
            />
            <path
              d="M27 16h3m3 12h5M3 12h5M1 19h4m12 0h4M32 4h3"
              stroke="#92d6e5"
              strokeWidth="2"
            />
          </pattern>
        </defs>
        <path fill={url('sky')} d="M0 0H1200V260H0z" />
        <ellipse cx={sun} cy={sunY} rx="310" ry="202" fill={url('halo')} />
        <circle cx={sun} cy={sunY} r={winter ? 34 : 65} fill={url('sun')} />
        <g fill={cloud}>
          <path
            d="M0 0h487l-59 17-17 1-18 7h-51l11 7h-58l-75 19-89 9H0zM1200 0H815L781 9h-47l-48 17h40l13 6h113l-23 13h128l-20 14h263z"
            opacity=".83"
          />
          <path
            d="M1200 24l-65 34-124 13-37 21-110 4-80 28h416zM0 52l138-30h156l30 20h96l36 14h43l46 22h31l14 6H409l-28 7H0z"
            opacity=".58"
          />
          <path
            d="M0 107h390l69-13 98 12h39l28 9H415l-28 10H0zM1200 100l-168 24-81-2-33 15h-70l-84 19h436zM459 8l79-4 20 7h19l57 14h-75z"
            opacity=".43"
          />
        </g>
        <path
          d="M322 87h264l-106 6H348zM640 42h205l-99 9h-44zM557 132h102l-10 3h-80zM670 181h181l-42 5H676zM514 189h158l-4 6-164 2zM669 160h113l-25 3h-97zM774 122h191l-13 4H747zM570 28h100l-4 3h-63zM320 111h215l-26 5H302z"
          fill={rim}
          opacity=".65"
        />
        {winter && (
          <path
            d="M316 227v-23h61v-10h11v-7l5-6v-21h5v-4l14-20 16 20v6h5v16h12v37h16v-20h12l8-11h2v16h38v-3h41v-16h27v13h26v34z"
            fill="#4e7792"
          />
        )}
        <path
          d="M0 197l174-50 56 23 127-28 101 62 12-7 90 15 86 13 77-19 50 9 69-41 185-17 173-28v129H0z"
          fill={cloud}
          opacity=".55"
        />
        <g transform="translate(0 249) scale(1.08 1.08)" opacity=".62">
          <Skyline length={489} windows={windows} fill={cloud} />
        </g>
        <g transform="translate(752 247)" opacity=".72">
          <Skyline length={484} windows={windows} fill={cloud} />
        </g>
        <g transform="translate(0 252) scale(.92 1.25)">
          <Skyline length={532} near windows={windows} fill={shade} />
        </g>
        <g transform="translate(811 252)">
          <Skyline length={452} windows={windows} near fill={shade} />
        </g>
        <g transform="translate(484 251) scale(.45 .36)" opacity=".8">
          <Skyline length={720} windows={windows} near fill={cloud} />
        </g>
        <path fill={url('sea')} d="M0 250h1200V360H0z" />
        <path
          d={marks(
            162,
            (i) =>
              `M${(i * 79) % 1200} ${252 + ((i * i * 3 + i * 71) % 107)}h${5 + ((i * 31) % 93)}`,
          )}
          stroke={shade}
          strokeOpacity=".56"
          strokeWidth="2"
        />
        <path
          d={marks(
            178,
            (i) =>
              `M${(i * 113) % 1200} ${253 + ((i * i * 13 + i * 3) % 107)}h${4 + ((i * 23) % 76)}`,
          )}
          stroke={winter ? '#78ceeb' : '#f09072'}
          strokeOpacity=".48"
        />
        <path
          d={marks(
            73,
            (i) =>
              `M${sun - 106 + ((71 * i) % 175)} ${251 + ((i * 37) % 110)}h${6 + ((i * 47) % 97)}`,
          )}
          stroke={halo}
          strokeOpacity=".6"
          strokeWidth="2.2"
        />
        <path
          d={marks(
            41,
            (i) => `M${sun - 42 + ((i * 29) % 61)} ${251 + ((i * 17) % 100)}h${4 + ((i * 7) % 48)}`,
          )}
          stroke="#fff7cc"
          strokeWidth="1.4"
          opacity=".87"
        />
        {port ? <Harbor /> : winter ? <Energy /> : <Quake />}
        {/* Near shore, rim lights and mooring posts. */}
        <path
          fill={ink}
          d="M1200 233h-105v-6h-49v13h-36v-5h-34v19h-77v6h-68v8h-23v9h392zM0 236h313v-9h57v26h49v5h40v7h24v5H0z"
        />
        <path
          stroke={lamp}
          strokeWidth="2.4"
          strokeDasharray="1 7 8 4 2 3"
          d="M823 270h123m-46-13h182M265 262h162"
        />
        <path d="M334 268h124v16h-60zM843 274h178l-64 26h-99z" fill={ink} opacity=".42" />
        <path
          d="M418 277h47m353 2h29m-381-7h42m286 16h93m3 8h93m-575 17h44m469-18h125"
          stroke={rim}
          strokeDasharray="3 5 2 8 12 4"
        />
        <path
          fill={ink}
          d="M0 246h231v15h70v6h49v18h32v9h31v27h65v12h28v27H0zM1200 245h-114v13h-23v8h-37v9h-39v17h-44v16h-57v10h-21v17h-50v12h-80v13h465z"
        />
        <path
          d="M0 316h283v-38h62v18h28v15h32v23h54v12h46v14H0zM1200 267h-125v-27h-8v27h-21v37h-44v-10h-53v25h-51v13h-25v13h-53v15h380z"
          fill="#060f20"
        />
        <path
          d="M393 320v-34h12v34m-6-31h50v31m-25-31v31m333 33v-26h61v26m-31-26v26m106-38v-45h12v45m-82 21v-16h38v16m62-40v-22h17m59 11v-50h52v50"
          stroke={ink}
          strokeWidth="4"
          fill="none"
        />
        <path
          d="M395 285h9m488-14h12m-147 56h59m183-91h48m-662 53h20"
          stroke={rim}
          strokeWidth="2"
        />
        <path
          d="M920 321h38m-59 11h21m-518-5h31m31 9h9m580-54h58m-679 46h9"
          stroke={rim}
          strokeWidth="2"
        />
      </svg>
    );
  }, [id, setting]);
}

import { memo, useId } from "react";
const names = [
  "Under sail",
  "The viaduct",
  "Last light",
  "Into the pines",
  "Across the strait",
  "Open sky",
  "The turning fields",
];
const numberOf = (date: string) => Math.floor(Date.parse(date + "T00:00:00Z") / 86400000) + 730000;
export const coverName = (date: string) => names[numberOf(date) % names.length];
export const Print = memo(function Print({ date }: { date: string }) {
  const id = useId(),
    n = numberOf(date),
    scene = n % names.length;
  const [sky, haze, middle, water, ink] = [
    ["#6698b4", "#f4dac2", "#7d9bac", "#6aa6ac", "#18394a"],
    ["#eda077", "#f9d79c", "#bd7964", "#438897", "#243d55"],
    ["#7772a5", "#ffc3a5", "#876e90", "#526c8d", "#1b2b48"],
    ["#609fa6", "#f6d5aa", "#649592", "#5a8b8b", "#163d43"],
    ["#40588c", "#fbad90", "#735078", "#9384b1", "#211d47"],
    ["#007387", "#fae7cd", "#53828d", "#67a9ae", "#153b4c"],
    ["#c96560", "#ffe09e", "#d9814d", "#c28c57", "#402837"],
  ][(scene + Math.floor(n / 7)) % 7];
  const sun = scene === 2 || scene === 5 ? 635 : scene === 4 ? 375 : 406 + (n % 5) * 60;
  return (
    <svg className="print" viewBox="225 -170 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id + "sky"} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset="1" stopColor={haze} />
        </linearGradient>
        <linearGradient id={id + "sea"} x2="0" y2="1">
          <stop stopColor={water} />
          <stop offset="1" stopColor={ink} />
        </linearGradient>
      </defs>
      <rect y="-175" width="1050" height="445" fill={"url(#" + id + "sky)"} />
      <circle cx={sun} cy="126" r="79" fill="#fff3cd" />
      <path
        fill={haze}
        opacity=".35"
        d="M142 83l173-7 46 3-30 4zm473 38 134-12 167 15H563zM29 163l106-19 171 18H39z"
      />
      <path
        fill={middle}
        opacity=".55"
        d="M0 265V149l99 30 39-2 197 54 87 4 116-36 58 26 44-1 75 29 141-77 194-39v138z"
      />
      <path fill={middle} d="M0 260V196l145 22 82 13 130 27zm548 0 102-17 72-31 63-4 144-57 121-77v195z" />
      <rect y="260" width="1050" height="376" fill={"url(#" + id + "sea)"} />
      <path
        fill={ink}
        d="M0 290V170l105 38 62 32 155 32-76 9zm1050 27-209-34-72-6 69-22 35 1 101-64 76-20z"
      />
      <g stroke={haze} strokeWidth={2} opacity=".2">
        {Array.from({ length: 60 }, (_, i) => {
          const left = 184 + ((i * 193) % 650),
            y = 276 + ((i * 379) % 350);
          return <path key={i} d={"M" + left + " " + y + " h" + (16 + (i % 7) * 9)} />;
        })}
      </g>
      <g fill="#fbe8bf" opacity=".8">
        {Array.from({ length: 51 }, (_, i) => (
          <rect
            key={i}
            x={sun - 54 + Math.sin(7 * i) * 47}
            y={266 + i * 6}
            width={90 - i * 1.6}
            height={(i % 3) + 1}
            rx="2"
            opacity={1 - i / 53}
          />
        ))}
      </g>
      <g
        fill="none"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        transform={"translate(" + (n % 2 ? 325 : 656) + " 34)"}
      >
        <path d="M0 0q13-7 23 5 5-12 24-12M59 22q10-7 17 2 4-9 16-11M-22 32q7-4 13 1 4-8 12-8" />
      </g>
      {scene === 0 && (
        <g transform={"translate(" + (n % 2 ? 650 : 420) + " 227) scale(1.33)"}>
          <path d="M-66 109h125l-22 16h-88z" fill={ink} />
          <path d="M-49 104 8-11 0 99Z" fill="#fff2d6" />
          <path d="M14 12q-3 62 33 90l-38-3Z" fill={haze} />
          <path d="M-80 134h116m-60 6h50" stroke={ink} opacity=".55" strokeWidth="4" />
        </g>
      )}
      {scene === 1 && (
        <g>
          <g fill={ink}>
            {Array.from({ length: 6 }, (_, i) => (
              <path
                key={i}
                transform={"translate(" + (136 + i * 130) + " 275)"}
                d="M0 0h130v180h-18V88a47 47 0 0 0-94 0v92H0z"
              />
            ))}
            <path d="M120 262H930v9H120zM620 236h27v19h-27zM680 197h18v43h-18z" />
          </g>
          {[254, 380, 506].map((x) => (
            <g key={x} transform={"translate(" + x + " 206)"}>
              <rect width="119" height="51" rx="8" fill="#ad4330" />
              <path d="M0 0H120v8H0zM8 49H112v7H8z" fill={ink} />
              {[9, 31, 53, 75, 97].map((y) => (
                <rect key={y} x={y} y="14" width="13" height="19" fill="#ffe1a3" />
              ))}
            </g>
          ))}
          <path d="M639 257V191h31v28h47l15 38z" fill={ink} />
          <path
            fill={haze}
            opacity=".82"
            d="M688 201q-10-25-47-21c-42 6-54-47-114-40q-84 8-134-32c90 15 139-22 186 14 51 39 85 12 109 79"
          />
          <path fill={ink} d="M210 310Q410 376 505 520L830 350v295H210z" />
        </g>
      )}
      {scene === 2 && (
        <g fill={ink}>
          <path d="M192 360l55-29 129-9 70 41 45 9 78 69 151 42 150 56v107H192z" />
          <g transform="translate(397 325)">
            <path d="M-65 0v-80q0-65 65-65t65 65V0z" />
            <path d="M-74-84H74v7H-74" fill={middle} />
            <path d="M-18 0v-42q18-20 36 0V0z" fill="#ffb951" />
            <path d="M0-105l91-63 13 20-91 62zM86-172l11-8 20 33-10 6z" />
          </g>
          <ellipse
            cx={sun}
            cy="126"
            rx="129"
            ry="14"
            transform={"rotate(-21 " + sun + " 126)"}
            fill="none"
            stroke="#fff4ca"
            strokeWidth="6"
          />
          {Array.from({ length: 28 }, (_, i) => (
            <circle
              key={i}
              cx={234 + ((i * 81) % 583)}
              cy={-20 + ((i * 37) % 150)}
              r={(i % 3) + 1}
              fill="#fff3cd"
            />
          ))}
        </g>
      )}
      {scene === 3 && (
        <g>
          <path fill={middle} d="M225 378Q472 408 847 286V648H225z" />
          <path fill={ink} opacity=".7" d="M225 222L860 542v111H225z" />
          <path fill={ink} d="M221 558L883 364v291H221z" />
          {Array.from({ length: 20 }, (_, i) => (
            <path
              key={i}
              fill={ink}
              d="M-3 0v-30h-23l10-25h-6l12-28h-5l15-47 15 47h-5l12 28h-6l10 25H3V0z"
              transform={
                "translate(" +
                (220 + i * 33) +
                " " +
                (i < 8 ? 264 + i * 17 : 552 - i * 8) +
                ") scale(" +
                (i < 5 ? 2.45 - i * 0.29 : 0.5 + (i % 6) * 0.26) +
                ")"
              }
            />
          ))}
          <path fill={ink} d="M446 440v-62l46-39 49 39v62z" />
          <path fill="#fff4bb" d="M456 387h23v26h-23zM505 387h23v26h-23z" />
        </g>
      )}
      {scene === 4 && (
        <g>
          <path fill={ink} d="M837 296l-128 24-45 33-63 15-91 92-134 18-158 92v78h627z" />
          <g transform="translate(640 370)">
            <path d="M-47 0l16-219h62L47 0z" fill="#fff3cf" />
            <path d="M-41-83l6-63h70l6 63z" fill="#c14d3c" />
            <path d="M-49-220h98v-12h-14v-45l-35-29-35 29v45h-14zM-16 0v-40q16-10 32 0V0z" fill={ink} />
            <path d="M-24-269h48v33h-48zM-32-266l-229-30v98l229-45z" fill="#fff8b6" opacity=".8" />
            <path d="M-6-199h12v24H-6zM-6-126h12v22H-6z" fill={ink} />
          </g>
        </g>
      )}
      {scene === 5 && (
        <g>
          <path fill={middle} d="M200 351q260 50 360-10t284-43v356H200" />
          <path fill={ink} d="M208 398q399-82 640 159v89H208" />
          {[
            [416, 178, 1],
            [671, 274, 0.37],
            [551, 328, 0.22],
          ].map(([x, y, scale]) => (
            <g key={x} transform={"translate(" + x + " " + y + ") scale(" + scale + ")"}>
              <path d="M-14 91h28l6-38h-40z" fill="none" stroke={ink} strokeWidth="3" />
              <path d="M-17 86h34l-4 23h-26z" fill={ink} />
              <path d="M-27 68C-27 45-105 2-105-63a105 105 0 0 1 210 0C105 2 27 45 27 68z" fill="#ca5038" />
              <path d="M-15 68C-16 4-124-146 0-168 124-146 16 4 15 68z" fill="#ffeac4" />
              <path d="M0 68Q-46-129 0-168 46-129 0 68" fill={middle} />
            </g>
          ))}
        </g>
      )}
      {scene === 6 && (
        <g>
          <path d="M215 313q146-97 635 50v300H215z" fill={middle} />
          <path d="M205 468Q542 351 850 317v340H205z" fill={ink} />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={"M" + (i * 85 - 14) + " 658Q" + (400 + i * 38) + " 491 826 330"}
              fill="none"
              stroke={water}
              strokeWidth="7"
              opacity=".54"
            />
          ))}
          {[
            [391, 332, 1],
            [608, 352, 0.63],
            [715, 317, 0.38],
          ].map(([x, y, scale]) => (
            <g key={x} transform={"translate(" + x + " " + y + ") scale(" + scale + ")"}>
              <path d="M-46 2l19-171h54L46 2z" fill="#fff0bd" />
              <path d="M-40-166h80L2-204zM-12 0v-43h24V0z" fill={ink} />
              {[24, 114, 204, 294].map((a) => (
                <path
                  key={a}
                  transform={"rotate(" + a + " 0 -151)"}
                  d="M-4-150v-122h32v82H4v40z"
                  fill={ink}
                />
              ))}
              <circle cy="-151" r="13" fill={haze} />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
});

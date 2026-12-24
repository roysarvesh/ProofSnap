import React, { useId } from 'react';

export type MascotMood =
  | 'idle'
  | 'hover_smile'
  | 'open_welcome'
  | 'thinking'
  | 'thumbs_up'
  | 'rate_1'
  | 'rate_2'
  | 'rate_3'
  | 'rate_4'
  | 'rate_5';

interface ProofSnapMascotProps {
  mood: MascotMood;
  size?: number;
  className?: string;
}

/**
 * Animated ceramic-white & champagne-bronze hovering support robot ("Snap"),
 * faithfully crafted after the ProofSnap mascot concept with transparent edges,
 * glowing amber visor expressions, articulated arms (wave & thumbs-up), and
 * 5 distinct animated star-rating reactions.
 */
export const ProofSnapMascot: React.FC<ProofSnapMascotProps> = ({
  mood,
  size = 86,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');

  const motionClass =
    mood === 'rate_1'
      ? 'ps-mascot-rate-1'
      : mood === 'rate_2'
        ? 'ps-mascot-rate-2'
        : mood === 'rate_3'
          ? 'ps-mascot-rate-3'
          : mood === 'rate_4'
            ? 'ps-mascot-rate-4'
            : mood === 'rate_5'
              ? 'ps-mascot-rate-5'
              : mood === 'hover_smile'
                ? 'ps-mascot-bob'
                : 'ps-mascot-float';

  const eyeColor =
    mood === 'rate_1'
      ? '#FF8A7A'
      : mood === 'rate_2'
        ? '#FFB36B'
        : mood === 'rate_5'
          ? '#FFE299'
          : '#FFC66D';

  const antennaDroop = mood === 'rate_1' ? 10 : mood === 'rate_2' ? 5 : 0;
  const showSeal = mood === 'rate_5';
  const isThumbsUp = mood === 'thumbs_up';
  const isWaving = mood === 'open_welcome' || mood === 'hover_smile' || mood === 'rate_4';

  const renderFaceExpression = () => {
    switch (mood) {
      case 'hover_smile':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Joyful curved smiling eyes */}
            <path
              d="M 55 77 Q 63 66 71 77"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            <path
              d="M 89 77 Q 97 66 105 77"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            {/* Warm happy cheeks */}
            <ellipse cx="52" cy="83" rx="4.2" ry="2.2" fill={eyeColor} opacity="0.35" />
            <ellipse cx="108" cy="83" rx="4.2" ry="2.2" fill={eyeColor} opacity="0.35" />
            {/* Radiant smile */}
            <path
              d="M 68 86 Q 80 98 92 86"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
          </g>
        );

      case 'thumbs_up':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Happy squint eyes matching verified joy */}
            <path
              d="M 54 76 Q 63 65 72 76"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            <path
              d="M 88 76 Q 97 65 106 76"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            {/* Cheerful arched brows */}
            <path
              d="M 56 64 Q 63 60 70 64"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.85"
            />
            <path
              d="M 90 64 Q 97 60 104 64"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.85"
            />
            {/* Filled upbeat smile */}
            <path
              d="M 68 85 Q 80 97 92 85 Q 80 90 68 85 Z"
              fill={eyeColor}
              stroke={eyeColor}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        );

      case 'thinking':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Scanning equalizer bars inside visor */}
            <rect x="57" y="70" width="6" height="16" rx="3" fill={eyeColor} opacity="0.9">
              <animate attributeName="height" values="8;18;8" dur="0.9s" repeatCount="indefinite" />
              <animate attributeName="y" values="74;69;74" dur="0.9s" repeatCount="indefinite" />
            </rect>
            <rect x="69" y="67" width="6" height="22" rx="3" fill={eyeColor}>
              <animate attributeName="height" values="18;8;18" dur="0.9s" repeatCount="indefinite" />
              <animate attributeName="y" values="69;74;69" dur="0.9s" repeatCount="indefinite" />
            </rect>
            <rect x="85" y="67" width="6" height="22" rx="3" fill={eyeColor}>
              <animate attributeName="height" values="10;20;10" dur="0.9s" repeatCount="indefinite" />
              <animate attributeName="y" values="73;68;73" dur="0.9s" repeatCount="indefinite" />
            </rect>
            <rect x="97" y="70" width="6" height="16" rx="3" fill={eyeColor} opacity="0.9">
              <animate attributeName="height" values="16;7;16" dur="0.9s" repeatCount="indefinite" />
              <animate attributeName="y" values="70;75;70" dur="0.9s" repeatCount="indefinite" />
            </rect>
            <line
              x1="71"
              y1="91"
              x2="89"
              y2="91"
              stroke={eyeColor}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>
        );

      case 'rate_1':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Apologetic sad tilted brows */}
            <path
              d="M 53 69 L 69 64"
              stroke={eyeColor}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M 107 69 L 91 64"
              stroke={eyeColor}
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Droopy sad eyes */}
            <ellipse cx="63" cy="77" rx="7.5" ry="6.5" fill={eyeColor} opacity="0.9" />
            <ellipse cx="97" cy="77" rx="7.5" ry="6.5" fill={eyeColor} opacity="0.9" />
            {/* Tiny glistening tear droplet */}
            <path d="M 55 84 Q 53 89 55 91 Q 57 89 55 84 Z" fill="#93C5FD" opacity="0.9" />
            {/* Downturned sad mouth */}
            <path
              d="M 70 93 Q 80 84 90 93"
              fill="none"
              stroke={eyeColor}
              strokeWidth="3.8"
              strokeLinecap="round"
            />
          </g>
        );

      case 'rate_2':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Worried / puzzled uneven brows */}
            <path
              d="M 54 66 Q 63 63 71 67"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M 89 68 Q 97 62 106 64"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {/* Half-lidded thoughtful eyes */}
            <rect x="55" y="72" width="16" height="10" rx="5" fill={eyeColor} />
            <rect x="89" y="71" width="16" height="12" rx="6" fill={eyeColor} />
            {/* Wavy unsure mouth */}
            <path
              d="M 70 90 Q 75 87 80 90 Q 85 93 90 89"
              fill="none"
              stroke={eyeColor}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
        );

      case 'rate_3':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Calm attentive oval eyes */}
            <ellipse cx="63" cy="75" rx="8" ry="9" fill={eyeColor} />
            <ellipse cx="97" cy="75" rx="8" ry="9" fill={eyeColor} />
            {/* Polite gentle neutral-positive smile */}
            <path
              d="M 71 89 Q 80 93 89 89"
              fill="none"
              stroke={eyeColor}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>
        );

      case 'rate_4':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Left cheerful glowing eye */}
            <ellipse cx="63" cy="75" rx="8.5" ry="9.5" fill={eyeColor} />
            {/* Right playful wink arc */}
            <path
              d="M 89 76 Q 97 67 105 76"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            {/* Warm upbeat smile */}
            <path
              d="M 68 86 Q 80 96 92 86"
              fill="none"
              stroke={eyeColor}
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>
        );

      case 'rate_5':
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Sparkling 4-point star eyes */}
            <path
              d="M 63 64 L 66 72 L 74 75 L 66 78 L 63 86 L 60 78 L 52 75 L 60 72 Z"
              fill={eyeColor}
            />
            <path
              d="M 97 64 L 100 72 L 108 75 L 100 78 L 97 86 L 94 78 L 86 75 L 94 72 Z"
              fill={eyeColor}
            />
            {/* Beaming ecstatic open smile */}
            <path
              d="M 67 86 Q 80 100 93 86 Z"
              fill={eyeColor}
              stroke={eyeColor}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        );

      case 'open_welcome':
      case 'idle':
      default:
        return (
          <g filter={`url(#glow-${uid})`}>
            {/* Friendly warm glowing LED eyes with subtle blink */}
            <g className="ps-mascot-eye-blink">
              <ellipse cx="63" cy="75" rx="8.8" ry="10.2" fill={eyeColor} />
              <ellipse cx="97" cy="75" rx="8.8" ry="10.2" fill={eyeColor} />
            </g>
            {/* Subtle brows when welcoming */}
            {mood === 'open_welcome' && (
              <>
                <path
                  d="M 55 62 Q 63 58 71 62"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  opacity="0.8"
                />
                <path
                  d="M 89 62 Q 97 58 105 62"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  opacity="0.8"
                />
              </>
            )}
            {/* Gentle friendly smile */}
            <path
              d="M 71 87 Q 80 94 89 87"
              fill="none"
              stroke={eyeColor}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 176"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none overflow-visible ${className}`}
      aria-hidden="true"
    >
      <defs>
        {/* Porcelain white ceramic shell gradient */}
        <linearGradient id={`ceramic-${uid}`} x1="25%" y1="10%" x2="80%" y2="95%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#F1EEE8" />
          <stop offset="100%" stopColor="#D7D2C7" />
        </linearGradient>

        {/* Brushed champagne-bronze accent gradient */}
        <linearGradient id={`bronze-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F0D49E" />
          <stop offset="48%" stopColor="#C99D5E" />
          <stop offset="100%" stopColor="#8A6533" />
        </linearGradient>

        {/* Dark obsidian glass visor */}
        <linearGradient id={`visor-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#26252B" />
          <stop offset="32%" stopColor="#121216" />
          <stop offset="100%" stopColor="#09090B" />
        </linearGradient>

        {/* Amber core radial glow */}
        <radialGradient id={`core-${uid}`} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#FFF5D6" />
          <stop offset="45%" stopColor="#FFC86B" />
          <stop offset="100%" stopColor="#D98B2B" />
        </radialGradient>

        {/* Visor scanline pattern */}
        <pattern id={`scan-${uid}`} width="4" height="3" patternUnits="userSpaceOnUse">
          <rect width="4" height="1" fill="#000000" opacity="0.24" />
        </pattern>

        {/* Soft warm glow filter */}
        <filter id={`glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Glowing Gold Hover Ring underneath */}
      <g className="ps-mascot-ring">
        <ellipse
          cx="80"
          cy="163"
          rx="23"
          ry="4.8"
          stroke="#E5C585"
          strokeWidth="2.4"
          opacity="0.85"
          filter={`url(#glow-${uid})`}
        />
        <ellipse cx="80" cy="169" rx="18" ry="3" fill="#D6B26E" opacity="0.22" />
      </g>

      {/* Main Hovering Robot Body Group */}
      <g className={motionClass}>
        {/* Floating Verification Seal on 5-star celebration */}
        {showSeal && (
          <g className="ps-mascot-seal" transform="translate(120, 42)">
            <circle cx="16" cy="16" r="15" fill="#D6B26E" opacity="0.22" filter={`url(#glow-${uid})`} />
            <circle cx="16" cy="16" r="12" fill={`url(#core-${uid})`} stroke="#FFF4D1" strokeWidth="1.6" />
            <path
              d="M 10.5 16.5 L 14.3 20.2 L 21.8 12.2"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Dual Gold-Tipped Support Antennas */}
        <g transform={`rotate(${-antennaDroop} 36 58)`}>
          <line x1="34" y1="62" x2="29" y2="33" stroke="#7A7B85" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="29" cy="31" r="3.4" fill="#FFD37A" filter={`url(#glow-${uid})`} />
        </g>
        <g transform={`rotate(${antennaDroop} 124 58)`}>
          <line x1="126" y1="62" x2="131" y2="33" stroke="#7A7B85" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="131" cy="31" r="3.4" fill="#FFD37A" filter={`url(#glow-${uid})`} />
        </g>

        {/* Headset Top Band */}
        <path
          d="M 33 71 C 33 25, 127 25, 127 71"
          fill="none"
          stroke="#3E4452"
          strokeWidth="4.4"
          strokeLinecap="round"
        />

        {/* Torso + Neck */}
        <rect x="65" y="103" width="30" height="9" rx="4" fill="#464A56" />
        <path
          d="M 48 113 C 48 106, 112 106, 112 113 C 115 134, 104 150, 80 152 C 56 150, 45 134, 48 113 Z"
          fill={`url(#ceramic-${uid})`}
          stroke="#C7C1B5"
          strokeWidth="1.2"
        />
        {/* Brushed bronze lower hover dome */}
        <path
          d="M 59 146 Q 80 156 101 146 Q 92 155 80 155 Q 68 155 59 146 Z"
          fill={`url(#bronze-${uid})`}
        />
        {/* Subtle ProofSnap "P" chest lanyard badge */}
        <g transform="translate(93, 114)">
          <line x1="2" y1="-4" x2="5" y2="3" stroke="#3E4452" strokeWidth="1.2" />
          <rect x="1" y="3" width="9" height="11" rx="2.2" fill="#3B4252" />
          <text
            x="5.5"
            y="11"
            textAnchor="middle"
            fill="#F0D49E"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="sans-serif"
          >
            P
          </text>
        </g>
        {/* Glowing Amber Chest Core */}
        <circle cx="80" cy="129" r="11" fill={`url(#bronze-${uid})`} />
        <circle cx="80" cy="129" r="7.5" fill={`url(#core-${uid})`} filter={`url(#glow-${uid})`} />
        <circle cx="78" cy="126.5" r="2.2" fill="#FFFFFF" opacity="0.7" />

        {/* Left Arm (gentle resting or cheering on 5★) */}
        {mood === 'rate_5' ? (
          <g transform="translate(24, 96) rotate(-32 20 20)">
            <circle cx="24" cy="20" r="5" fill="#5D616D" />
            <rect x="6" y="13" width="18" height="12" rx="6" fill={`url(#ceramic-${uid})`} stroke="#C7C1B5" strokeWidth="1" />
            <circle cx="6" cy="19" r="5.5" fill="#8C909B" />
          </g>
        ) : (
          <g>
            <circle cx="46" cy="118" r="5.2" fill={`url(#bronze-${uid})`} />
            <path
              d="M 43 120 C 34 126, 30 135, 34 143 C 38 147, 45 144, 46 136"
              fill={`url(#ceramic-${uid})`}
              stroke="#C7C1B5"
              strokeWidth="1.2"
            />
            <circle cx="37" cy="143" r="4.8" fill="#8A8E99" />
          </g>
        )}

        {/* Right Arm: Thumbs-Up on Close, Wave on Hover/Open, Cheering on 5★, or Resting */}
        {isThumbsUp ? (
          <g className="ps-mascot-thumbs">
            <circle cx="114" cy="118" r="5.4" fill={`url(#bronze-${uid})`} />
            {/* Forearm lifted cleanly */}
            <path
              d="M 116 118 L 130 107"
              stroke={`url(#ceramic-${uid})`}
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d="M 116 118 L 130 107"
              stroke="#C7C1B5"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.5"
            />
            {/* Crisp Golden-Ceramic Thumbs-Up Hand */}
            <g transform="translate(124, 83)">
              {/* Glow aura behind thumbs-up */}
              <circle cx="14" cy="14" r="16" fill="#D6B26E" opacity="0.24" filter={`url(#glow-${uid})`} />
              {/* Fist palm */}
              <rect x="6" y="12" width="16" height="14" rx="5.5" fill="#F5F2EC" stroke="#C99D5E" strokeWidth="1.6" />
              {/* Folded fingers lines */}
              <line x1="16" y1="16" x2="21" y2="16" stroke="#C99D5E" strokeWidth="1.2" strokeLinecap="round" />
              <line x1="16" y1="20" x2="21" y2="20" stroke="#C99D5E" strokeWidth="1.2" strokeLinecap="round" />
              {/* Raised Thumb */}
              <path
                d="M 10 13 L 10 4 C 10 1.2, 16.5 1.2, 16.5 4.8 L 16.5 13 Z"
                fill="#FFE09E"
                stroke="#C99D5E"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </g>
          </g>
        ) : isWaving || mood === 'rate_5' ? (
          <g className={mood === 'rate_5' ? '' : 'ps-mascot-wave-arm'}>
            <circle cx="114" cy="118" r="5.2" fill={`url(#bronze-${uid})`} />
            <path
              d="M 116 118 C 126 113, 134 102, 135 93"
              stroke={`url(#ceramic-${uid})`}
              strokeWidth="10"
              strokeLinecap="round"
            />
            {/* Friendly open waving hand */}
            <circle cx="136" cy="90" r="6" fill="#9296A1" />
            <line x1="132" y1="86" x2="129" y2="80" stroke="#9296A1" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="136" y1="85" x2="136" y2="78" stroke="#9296A1" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="140" y1="86" x2="143" y2="80" stroke="#9296A1" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <circle cx="114" cy="118" r="5.2" fill={`url(#bronze-${uid})`} />
            <path
              d="M 117 120 C 126 126, 130 135, 126 143 C 122 147, 115 144, 114 136"
              fill={`url(#ceramic-${uid})`}
              stroke="#C7C1B5"
              strokeWidth="1.2"
            />
            <circle cx="123" cy="143" r="4.8" fill="#8A8E99" />
          </g>
        )}

        {/* Porcelain Rounded Head Shell */}
        <rect
          x="35"
          y="38"
          width="90"
          height="69"
          rx="32"
          fill={`url(#ceramic-${uid})`}
          stroke="#CEC8BC"
          strokeWidth="1.4"
        />
        {/* Brushed bronze crown plate */}
        <path
          d="M 65 39 Q 80 35 95 39 Q 92 46 80 46 Q 68 46 65 39 Z"
          fill={`url(#bronze-${uid})`}
        />

        {/* Headset Earcups (Bronze + Dark Slate Trim) */}
        <rect x="27" y="61" width="11" height="26" rx="5.5" fill={`url(#bronze-${uid})`} stroke="#3E4452" strokeWidth="2" />
        <rect x="122" y="61" width="11" height="26" rx="5.5" fill={`url(#bronze-${uid})`} stroke="#3E4452" strokeWidth="2" />

        {/* Recessed Dark Glass Visor */}
        <rect
          x="45"
          y="50"
          width="70"
          height="50"
          rx="20"
          fill={`url(#visor-${uid})`}
          stroke="#2E2F36"
          strokeWidth="2.4"
        />
        {/* Subtle curved glass specular highlight */}
        <path
          d="M 56 56 Q 80 51 104 56 Q 94 61 80 60 Q 66 61 56 56 Z"
          fill="#FFFFFF"
          opacity="0.11"
        />
        {/* LED Scanlines overlay */}
        <rect x="46" y="51" width="68" height="48" rx="19" fill={`url(#scan-${uid})`} />

        {/* Animated Facial Expression */}
        {renderFaceExpression()}

        {/* Support Headset Boom Mic extending from left earcup */}
        <path
          d="M 33 84 C 35 96, 48 102, 62 101"
          fill="none"
          stroke="#464C5A"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <rect x="59" y="98.2" width="10" height="5.4" rx="2.7" fill="#2A2E38" />
        <circle
          cx="66.5"
          cy="100.9"
          r="1.2"
          fill={mood === 'thinking' || mood === 'open_welcome' ? '#45C494' : '#D6B26E'}
        />
      </g>
    </svg>
  );
};

"use client";

interface GaugeDialProps {
  label: string;
  value: number;
  max: number;
  unit?: string;
  sublabel?: string;
  colorMode?: "tank" | "points";
}

export function GaugeDial({
  label,
  value,
  max,
  unit = "",
  sublabel,
  colorMode = "tank",
}: GaugeDialProps) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const angleDeg = -90 + pct * 180;

  let strokeColor = "#2E8B57";
  if (colorMode === "tank") {
    if (pct < 0.2) strokeColor = "#C0392B";
    else if (pct < 0.4) strokeColor = "#F2A93B";
  } else {
    strokeColor = "#F2A93B";
  }

  const radius = 70;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="bg-white border border-[#E4DFD1] rounded-2xl p-4 flex flex-col items-center">
      <span className="font-display text-xs text-[#5C6672]">{label}</span>
      <svg viewBox="0 0 180 105" className="w-44 h-28 mt-1 overflow-visible">
        <path
          d="M 20 90 A 70 70 0 0 1 160 90"
          fill="none"
          stroke="#E4DFD1"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 20 90 A 70 70 0 0 1 160 90"
          fill="none"
          stroke={strokeColor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
        <g transform={`translate(90, 90) rotate(${angleDeg})`}>
          <line x1="0" y1="0" x2="0" y2="-54" stroke="#0B2545" strokeWidth="3" strokeLinecap="round" />
          <circle cx="0" cy="0" r="6" fill="#0B2545" />
        </g>
      </svg>
      <div className="font-mono text-xl font-bold text-[#0B2545] -mt-2">
        {value.toLocaleString()}
        {unit && <span className="text-xs font-normal text-[#5C6672] ml-1">{unit}</span>}
      </div>
      {sublabel && <span className="text-xs text-[#5C6672] mt-0.5">{sublabel}</span>}
    </div>
  );
}

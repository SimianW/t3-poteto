import type { CSSProperties } from "react";

export function SettingSlider({
  id,
  label,
  min,
  max,
  step,
  unit,
  value,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Follows the number, with its own space when it needs one. */
  readonly unit: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  const ratio = (value - min) / (max - min);
  return (
    <div className="flex w-full items-center gap-3 @min-[32rem]/settings-row:w-52">
      <input
        aria-label={label}
        className="settings-slider min-w-0 flex-1"
        id={id}
        max={max}
        min={min}
        onChange={(event) => {
          const next = Number(event.currentTarget.value);
          if (Number.isInteger(next) && next >= min && next <= max) onChange(next);
        }}
        step={step}
        style={
          {
            "--settings-slider-progress": `${ratio * 100}%`,
            "--settings-slider-fill-offset": `${0.5 - ratio}rem`,
          } as CSSProperties
        }
        type="range"
        value={value}
      />
      <output className="w-14 shrink-0 text-end text-xs tabular-nums text-foreground" htmlFor={id}>
        {`${value}${unit}`}
      </output>
    </div>
  );
}

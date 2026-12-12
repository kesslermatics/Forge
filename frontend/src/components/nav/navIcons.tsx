/**
 * Tab icons drawn for Forge: the hearth (home), the anvil (plan), the coach's word with a spark, the
 * fuel flame (nutrition) and the darkroom aperture (progress). Line icons like the rest of the app;
 * the active one gets a faint fill of its colour.
 */
type IconProps = { active: boolean; size?: number };

function Frame({ active, size = 23, children }: IconProps & { children: React.ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    data-active={active || undefined}>{children}</svg>;
}
const fill = (active: boolean) => ({ fill: 'currentColor', fillOpacity: active ? 0.2 : 0, transition: 'fill-opacity 0.25s' });

export function HearthIcon(props: IconProps) {
  return <Frame {...props}>
    <path d="M5.5 10v10h13V10" style={fill(props.active)} />
    <path d="M3 11.5 12 4l9 7.5" />
    <path d="M15.8 6.5V3.6h2.6v5" />
    <path d="M10 20v-4a2 2 0 0 1 4 0v4" />
    {props.active && <><circle cx="19.6" cy="1.9" r="0.55" fill="currentColor" stroke="none" /><circle cx="21.2" cy="3.4" r="0.4" fill="currentColor" stroke="none" /></>}
  </Frame>;
}

export function AnvilIcon(props: IconProps) {
  return <Frame {...props}>
    <path d="M7.5 6.5H20.5v2c0 1.7-1.8 3-4.5 3v3l2.5 3.5h-13L8 14.5v-3c-1.4 0-2.4-.7-2.9-1.8H2.5c0-1.9 2.2-3.2 5-3.2Z" style={fill(props.active)} />
    <path d="M4 21h16" />
  </Frame>;
}

export function CoachIcon(props: IconProps) {
  return <Frame {...props}>
    <path d="M7.9 20A9 9 0 1 0 4 16.1L2.5 21.5Z" style={fill(props.active)} />
    <path d="m12 8.2 1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1Z" fill="currentColor" strokeWidth={1.2} />
  </Frame>;
}

export function FuelIcon(props: IconProps) {
  return <Frame {...props}>
    <path d="M12 21.5c-3.7 0-6.3-2.5-6.3-5.9 0-3.1 2.1-5.1 3.7-7.4.6 1.8 1.6 2.9 2.8 2.9.3-2.3 1-4.5 2.7-6.4 1.7 2.5 3.4 5.3 3.4 9.5 0 4.6-2.6 7.3-6.3 7.3Z" style={fill(props.active)} />
    <path d="M12 18.6c-1.2 0-2.1-.8-2.1-2 0-1.1.7-1.8 1.3-2.7.5 1 1.3 1 1.7.3.6.7 1.2 1.5 1.2 2.4 0 1.2-.9 2-2.1 2Z" />
  </Frame>;
}

export function ApertureIcon(props: IconProps) {
  return <Frame {...props}>
    <circle cx="12" cy="12" r="9.5" style={fill(props.active)} />
    <path d="m14.31 8 5.74 9.94" /><path d="M9.69 8h11.48" /><path d="m7.38 12 5.74-9.94" />
    <path d="M9.69 16 3.95 6.06" /><path d="M14.31 16H2.83" /><path d="m16.62 12-5.74 9.94" />
  </Frame>;
}

/** Ragnarök: the Schmiedestadt's skyline with the forge's glow behind it. */
export function RagnarokIcon(props: IconProps) {
  return <Frame {...props} size={props.size ?? 26}>
    <circle cx="12" cy="10.5" r="5.2" fill="currentColor" fillOpacity={props.active ? 0.32 : 0.16} stroke="none" />
    <path d="M2.5 20.5v-5l2.2-1.6 2.2 1.6v-3.6l2.6-2.2 2.6 2.2V9.2L12 7.6l-.1 1.6h.2v2.7l2.6-2.2 2.6 2.2v3.6l2.2-1.6 2.2 1.6v5Z" style={fill(props.active)} />
    <path d="M10.6 20.5v-2.6a1.4 1.4 0 0 1 2.8 0v2.6" />
  </Frame>;
}

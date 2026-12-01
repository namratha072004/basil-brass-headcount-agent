import { GUEST_STATES, type GuestState } from "@/design/tokens";

/** Status is never colour alone: colour + icon + text label, all from the one status map. */
export default function StatusChip({ state }: { state: GuestState }) {
  const s = GUEST_STATES[state];
  return <span className={`chip ${s.tone}`}><i aria-hidden="true">{s.icon}</i>{s.label}</span>;
}
export function VipChip() { return <span className="chip vip"><i aria-hidden="true">★</i>VIP</span>; }

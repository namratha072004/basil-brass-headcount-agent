import Tile from "./Tile";
export interface FunnelData { invited: number; replied: number; coming: number; declined: number; onHold: number; noReply: number; optedOut: number; waitlisted: number }
export default function Funnel({ f }: { f: FunnelData }) {
  return (
    <div className="funnel" role="list" aria-label="Reply funnel">
      {([["Invited", f.invited], ["Replied", f.replied], ["Coming", f.coming], ["Declined", f.declined], ["On hold", f.onHold], ["No reply", f.noReply], ["Opted out", f.optedOut], ["Waitlisted", f.waitlisted]] as const).map(([l, v]) => <div role="listitem" key={l} style={{ display: "contents" }}><Tile value={v} label={l} /></div>)}
    </div>
  );
}

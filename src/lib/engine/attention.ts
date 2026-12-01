// "Needs attention" across a set of events: silent VIPs, open decisions, failed or blocked emails. No guest email addresses.
import type { Sql } from "../db/sql";

export async function loadAttention(sql: Sql, eventPks: string[]) {
  const q = async (text: string) => (eventPks.length ? sql.query<any>(text, [eventPks]) : []);
  const [escalations, review, mail, extras] = await Promise.all([
    q("select es.event_pk, g.guest_id, c.name, es.opened_at from escalations es join guests g on g.id = es.guest_pk join guest_contacts c on c.guest_pk = g.id where es.event_pk = any($1::uuid[]) and es.resolved_at is null order by es.opened_at desc"),
    q("select r.event_pk, r.reason, r.detail, r.created_at, g.guest_id from host_review_queue r left join guests g on g.id = r.guest_pk where r.event_pk = any($1::uuid[]) and r.status = 'open' and r.reason <> 'email blocked' order by r.created_at desc limit 40"),
    q("select o.event_pk, o.kind, o.status, left(coalesce(o.error,''), 140) as error, o.created_at from outbox o where o.event_pk = any($1::uuid[]) and o.status in ('failed','blocked') order by o.created_at desc limit 60"),
    q("select g.event_pk, g.guest_id, c.name, g.vip_extra_plus_ones from guests g join guest_contacts c on c.guest_pk = g.id join events e on e.id = g.event_pk where g.event_pk = any($1::uuid[]) and e.status = 'running' and g.vip and g.vip_extra_plus_ones > 0 and not g.host_extra_decided"),
  ]);
  return { escalations, review, mail, extras };
}

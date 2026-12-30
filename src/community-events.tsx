import React from "react";
import "./community-events.css";

type EventItem = {
  id: string; title: string; description: string; starts_at: string; ends_at?: string | null;
  location: string; meeting_url?: string | null; capacity?: number | null; status: string;
  creator_name: string; going_count: number; interested_count: number; my_rsvp?: "going" | "interested" | "";
  is_creator?: number;
};
type Attendee = { id: string; display_name: string; avatar_url?: string | null; status: "going" | "interested" };
type Props = { apiBase: string; communityId: string; isMember: boolean };

function eventDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date to be confirmed";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}
function eventTime(value: string) { const time = Date.parse(value); return Number.isFinite(time) ? time : null; }
function isPast(value: string) { const time = eventTime(value); return time !== null && time < Date.now(); }

export function CommunityEvents({ apiBase, communityId, isMember }: Props) {
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [showForm, setShowForm] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startsAt, setStartsAt] = React.useState("");
  const [endsAt, setEndsAt] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [meetingUrl, setMeetingUrl] = React.useState("");
  const [capacity, setCapacity] = React.useState("");
  const [attendeesByEvent, setAttendeesByEvent] = React.useState<Record<string, Attendee[]>>({});
  const [expandedAttendees, setExpandedAttendees] = React.useState("");
  const [attendeesBusy, setAttendeesBusy] = React.useState("");
  const loadRevision = React.useRef(0);
  const attendeeRequestRevision = React.useRef(0);

  const load = React.useCallback(async () => {
    const revision = ++loadRevision.current;
    setLoading(true);
    try {
      const response = await fetch(apiBase + "/api/communities/events?communityId=" + encodeURIComponent(communityId), { credentials: "include", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Events could not be loaded");
      if (revision !== loadRevision.current) return;
      setEvents(Array.isArray(data.events) ? data.events : []);
      setMessage("");
    } catch (error) {
      if (revision === loadRevision.current) setMessage(error instanceof Error ? error.message : "Events could not be loaded");
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }, [apiBase, communityId]);

  React.useEffect(() => {
    setEvents([]);
    setAttendeesByEvent({});
    setExpandedAttendees("");
    setAttendeesBusy("");
    void load();
    return () => { loadRevision.current++; attendeeRequestRevision.current++; };
  }, [load]);

  async function createEvent(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || !startsAt) return;
    setBusy("create"); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/communities/events", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          communityId, title: title.trim(), description: description.trim(),
          startsAt: new Date(startsAt).toISOString(), endsAt: endsAt ? new Date(endsAt).toISOString() : null,
          location: location.trim(), meetingUrl: meetingUrl.trim(), capacity: capacity ? Number(capacity) : null
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Event could not be created");
      setTitle(""); setDescription(""); setStartsAt(""); setEndsAt(""); setLocation(""); setMeetingUrl(""); setCapacity("");
      setShowForm(false); setMessage("Event published. Members can now RSVP."); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Event could not be created"); }
    finally { setBusy(""); }
  }

  async function rsvp(item: EventItem, status: "going" | "interested" | "cancel") {
    setBusy(item.id); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/communities/events/rsvp", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: item.id, status })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Your RSVP could not be saved");
      attendeeRequestRevision.current++;
      setAttendeesBusy("");
      setAttendeesByEvent(current => { const next = { ...current }; delete next[item.id]; return next; });
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Your RSVP could not be saved"); }
    finally { setBusy(""); }
  }

  async function toggleAttendees(item: EventItem) {
    if (expandedAttendees === item.id) {
      attendeeRequestRevision.current++;
      setAttendeesBusy("");
      setExpandedAttendees("");
      return;
    }
    setExpandedAttendees(item.id);
    if (attendeesByEvent[item.id]) return;
    const listRevision = loadRevision.current;
    const requestRevision = ++attendeeRequestRevision.current;
    setAttendeesBusy(item.id);
    try {
      const response = await fetch(apiBase + "/api/communities/events/attendees?eventId=" + encodeURIComponent(item.id), { credentials: "include", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Attendees could not be loaded");
      if (listRevision !== loadRevision.current || requestRevision !== attendeeRequestRevision.current) return;
      setAttendeesByEvent(current => ({ ...current, [item.id]: Array.isArray(data.attendees) ? data.attendees : [] }));
    } catch (error) {
      if (listRevision !== loadRevision.current || requestRevision !== attendeeRequestRevision.current) return;
      setExpandedAttendees("");
      setMessage(error instanceof Error ? error.message : "Attendees could not be loaded");
    } finally {
      if (listRevision === loadRevision.current && requestRevision === attendeeRequestRevision.current) setAttendeesBusy("");
    }
  }

  async function cancelEvent(item: EventItem) {
    if (!window.confirm("Cancel this community event? Members will no longer be able to RSVP.")) return;
    setBusy(item.id); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/communities/events/manage", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: item.id, action: "cancel" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Event could not be cancelled");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Event could not be cancelled"); }
    finally { setBusy(""); }
  }

  const upcoming = events.filter(item => eventTime(item.starts_at) !== null && !isPast(item.starts_at)).sort((a, b) => (eventTime(a.starts_at) ?? Number.MAX_SAFE_INTEGER) - (eventTime(b.starts_at) ?? Number.MAX_SAFE_INTEGER));
  const past = events.filter(item => isPast(item.starts_at)).sort((a, b) => (eventTime(b.starts_at) ?? 0) - (eventTime(a.starts_at) ?? 0));
  const undated = events.filter(item => eventTime(item.starts_at) === null);
  return <section className="community-events" aria-labelledby="community-events-title">
    <header className="community-events-heading">
      <div><span className="community-events-kicker">MEET, LEARN & BUILD TOGETHER</span><h3 id="community-events-title">Community events</h3><p>Host meetups, workshops, AMAs, study sessions and online hangouts.</p></div>
      <div className="community-events-heading-actions"><span>{upcoming.length} upcoming</span><button type="button" onClick={() => void load()} disabled={loading}>↻ Refresh</button>{isMember && <button type="button" onClick={() => setShowForm(value => !value)}>{showForm ? "Close" : "＋ Host an event"}</button>}</div>
    </header>
    {showForm && <form className="community-event-form" onSubmit={createEvent}>
      <h4>Create an event</h4>
      <label>Event title<input value={title} onChange={e => setTitle(e.target.value)} minLength={5} maxLength={100} required placeholder="e.g. Nairobi builders monthly meetup"/></label>
      <label>What will happen?<textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} rows={3} placeholder="Share the agenda, who should attend and what members will gain."/></label>
      <div className="community-event-form-grid"><label>Starts<input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} required/></label><label>Ends (optional)<input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} min={startsAt || undefined}/></label></div>
      <div className="community-event-form-grid"><label>Venue or meeting location<input value={location} onChange={e => setLocation(e.target.value)} maxLength={200} placeholder="Nairobi, Kenya · or Online"/></label><label>Capacity (optional)<input type="number" value={capacity} onChange={e => setCapacity(e.target.value)} min={2} max={100000} placeholder="No limit"/></label></div>
      <label>Online meeting link (HTTPS)<input type="url" value={meetingUrl} onChange={e => setMeetingUrl(e.target.value)} maxLength={500} placeholder="https://…"/></label>
      <button type="submit" disabled={busy === "create" || title.trim().length < 5 || !startsAt}>{busy === "create" ? "Publishing…" : "Publish event"}</button>
    </form>}
    {message && <p className="community-events-message" role="status">{message}</p>}
    {loading ? <p className="community-events-empty">Loading community events…</p> : <>
      {upcoming.length > 0 && <div className="community-event-list">{upcoming.map(item => <article className="community-event-card" key={item.id}>
        <div className="community-event-date"><b>{new Date(item.starts_at).getDate()}</b><span>{new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(item.starts_at))}</span></div>
        <div className="community-event-main"><div className="community-event-meta"><span>{eventDate(item.starts_at)}</span>{item.capacity && <span>{item.going_count}/{item.capacity} places</span>}</div><h4>{item.title}</h4>{item.description && <p>{item.description}</p>}<div className="community-event-details">{item.location && <span>⌖ {item.location}</span>}{item.meeting_url && <a href={item.meeting_url} target="_blank" rel="noopener noreferrer">Join online ↗</a>}</div><small>Hosted by {item.creator_name} · {item.going_count} going · {item.interested_count} interested</small>
          <div className="community-event-actions">{isMember && <><button type="button" className={item.my_rsvp === "going" ? "selected" : ""} disabled={busy === item.id} onClick={() => void rsvp(item, item.my_rsvp === "going" ? "cancel" : "going")}>{item.my_rsvp === "going" ? "✓ Going" : "I'm going"}</button><button type="button" className={item.my_rsvp === "interested" ? "selected" : ""} disabled={busy === item.id} onClick={() => void rsvp(item, item.my_rsvp === "interested" ? "cancel" : "interested")}>{item.my_rsvp === "interested" ? "★ Interested" : "Interested"}</button></>}{!!item.is_creator && <button type="button" className="community-event-cancel" disabled={busy === item.id} onClick={() => void cancelEvent(item)}>Cancel event</button>}</div>
          {isMember && <div className="community-event-attendee-control"><button type="button" onClick={() => void toggleAttendees(item)}>{attendeesBusy === item.id ? "Loading attendees…" : expandedAttendees === item.id ? "Hide attendees" : "See who’s going"}</button>{expandedAttendees === item.id && <div className="community-event-attendees">{(attendeesByEvent[item.id] || []).map(person => <span key={person.id}>{person.display_name}<small>{person.status === "going" ? "Going" : "Interested"}</small></span>)}{!attendeesBusy && !(attendeesByEvent[item.id] || []).length && <small>No RSVPs yet. Be the first to join.</small>}</div>}</div>}
        </div>
      </article>)}</div>}
      {!upcoming.length && <div className="community-events-empty"><b>No upcoming events yet</b><p>{isMember ? "Start something useful for your community—host a meetup, workshop or live discussion." : "Join this community to RSVP and help shape its next event."}</p></div>}
      {undated.length > 0 && <p className="community-events-message" role="status">{undated.length} event{undated.length === 1 ? "" : "s"} need a valid start date and are not included in the chronological lists.</p>}
      {past.length > 0 && <details className="community-events-past"><summary>Past events ({past.length})</summary><div>{past.map(item => <article key={item.id}><b>{item.title}</b><span>{eventDate(item.starts_at)} · {item.going_count} attended/registered</span></article>)}</div></details>}
    </>}
  </section>;
}

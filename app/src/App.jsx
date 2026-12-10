import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from './supabase'

const PING_SELECT =
  '*, from_g:groups!pings_from_group_fkey(id,name,size,vibe), to_g:groups!pings_to_group_fkey(id,name,size,vibe)'

export default function App() {
  const [loading, setLoading] = useState(true)
  const [group, setGroup] = useState(null)
  const [chatPing, setChatPing] = useState(null)
  const [error, setError] = useState('')

  const loadGroup = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    const { data } = await supabase.from('groups').select('*').eq('owner_id', user.id).maybeSingle()
    setGroup(data)
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) {
          const { error } = await supabase.auth.signInAnonymously()
          if (error) throw error
        }
        await loadGroup()
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    })()
  }, [loadGroup])

  let screen
  if (loading) screen = <p className="center muted">Loading…</p>
  else if (error) screen = <p className="center error">{error}</p>
  else if (!group) screen = <CreateGroup onDone={setGroup} />
  else if (!group.venue_id) screen = <CheckIn group={group} onDone={loadGroup} />
  else if (chatPing) screen = <Chat group={group} ping={chatPing} onBack={() => setChatPing(null)} />
  else screen = <Venue group={group} setGroup={setGroup} onOpenChat={setChatPing} />

  return (
    <div className="app">
      <header className="top">
        <span className="logo">🍻 Pocha</span>
        {group && <span className="me">{group.name} · {group.size}</span>}
      </header>
      {screen}
    </div>
  )
}

/* ① Create group — FR-1..3 */
function CreateGroup({ onDone }) {
  const [name, setName] = useState('')
  const [size, setSize] = useState(3)
  const [vibe, setVibe] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const { data, error } = await supabase
      .from('groups')
      .insert({ name: name.trim(), size: Number(size), vibe: vibe.trim() })
      .select()
      .single()
    setBusy(false)
    if (error) return setErr(error.message)
    onDone(data)
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h1>Who's out tonight?</h1>
      <p className="muted">Set up your group. Other groups at your bar will see this.</p>
      <label>Group name
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Soju Bros" maxLength={40} required />
      </label>
      <label>How many of you?
        <input type="number" min={1} max={10} value={size} onChange={e => setSize(e.target.value)} required />
      </label>
      <label>Vibe
        <input value={vibe} onChange={e => setVibe(e.target.value)} placeholder="first round on us" maxLength={80} />
      </label>
      {err && <p className="error">{err}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : "Let's go"}</button>
    </form>
  )
}

/* ② Check in — FR-4, FR-5 */
function CheckIn({ group, onDone }) {
  const [status, setStatus] = useState('idle') // idle | locating | none | error
  const [msg, setMsg] = useState('')
  const [venues, setVenues] = useState([])

  useEffect(() => {
    supabase.from('venues').select('*').order('name').then(({ data }) => setVenues(data || []))
  }, [])

  function locate() {
    if (!navigator.geolocation) {
      setStatus('none')
      setMsg('Location is not available on this device. Pick your bar below.')
      return
    }
    setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { data, error } = await supabase.rpc('check_in', {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        })
        if (error) { setStatus('error'); setMsg(error.message); return }
        if (!data || !data.id) {
          setStatus('none')
          setMsg("We couldn't find a bar near you. Pick one below.")
          return
        }
        onDone()
      },
      () => {
        setStatus('none')
        setMsg('Location was blocked or timed out. Pick your bar below.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function pick(venueId) {
    await supabase.from('groups').update({ venue_id: venueId, checked_in_at: new Date().toISOString() }).eq('id', group.id)
    onDone()
  }

  return (
    <div className="card stack">
      <h1>Where are you?</h1>
      <p className="muted">We use your location once to confirm your bar. We don't store it.</p>
      <button className="primary" onClick={locate} disabled={status === 'locating'}>
        {status === 'locating' ? '📍 Finding your bar…' : '📍 Check in with my location'}
      </button>
      {msg && <p className={status === 'error' ? 'error' : 'muted'}>{msg}</p>}
      <div className="divider">or pick your bar</div>
      <div className="stack">
        {venues.map(v => (
          <button key={v.id} className="row-btn" onClick={() => pick(v.id)}>{v.name}</button>
        ))}
      </div>
    </div>
  )
}

/* ③ Venue — FR-6..14 */
function Venue({ group, setGroup, onOpenChat }) {
  const [venue, setVenue] = useState(null)
  const [others, setOthers] = useState([])
  const [pings, setPings] = useState([])
  const [pingTarget, setPingTarget] = useState(null)

  const loadOthers = useCallback(async () => {
    const { data } = await supabase
      .from('groups')
      .select('*')
      .eq('venue_id', group.venue_id)
      .eq('is_available', true)
      .neq('id', group.id)
      .order('checked_in_at', { ascending: false })
    setOthers(data || [])
  }, [group.venue_id, group.id])

  const loadPings = useCallback(async () => {
    const { data } = await supabase.from('pings').select(PING_SELECT).order('created_at', { ascending: false })
    setPings(data || [])
  }, [])

  useEffect(() => {
    supabase.from('venues').select('*').eq('id', group.venue_id).single().then(({ data }) => setVenue(data))
    loadOthers()
    loadPings()
    const ch = supabase
      .channel('venue-' + group.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, loadOthers)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pings' }, loadPings)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [group.venue_id, group.id, loadOthers, loadPings])

  async function toggleAvailable() {
    const { data } = await supabase
      .from('groups').update({ is_available: !group.is_available }).eq('id', group.id).select().single()
    if (data) setGroup(data)
  }

  async function checkOut() {
    const { data } = await supabase
      .from('groups').update({ venue_id: null, is_available: false }).eq('id', group.id).select().single()
    if (data) setGroup(data)
  }

  async function respond(ping, accept) {
    const { error } = await supabase.rpc('respond_ping', { ping_id: ping.id, accept })
    if (error) return alertInline(error.message)
    await loadPings()
    if (accept) onOpenChat({ ...ping, status: 'accepted' })
  }

  const incoming = pings.filter(p => p.to_group === group.id && p.status === 'pending')
  const matches = pings.filter(p => p.status === 'accepted')
  const sentTo = Object.fromEntries(
    pings.filter(p => p.from_group === group.id).map(p => [p.to_group, p])
  )

  return (
    <div className="stack">
      <div className="card venue-head">
        <div>
          <div className="muted small">You're at</div>
          <h1>{venue?.name || '…'}</h1>
        </div>
        <button className={'toggle ' + (group.is_available ? 'on' : '')} onClick={toggleAvailable}>
          {group.is_available ? '● Available' : '○ Hidden'}
        </button>
      </div>

      {!group.is_available && (
        <p className="hint">Switch on <b>Available</b> so other groups here can see and ping you.</p>
      )}

      {incoming.map(p => (
        <div key={p.id} className="card ping-in">
          <div>🔔 <b>{p.from_g?.name}</b> · {p.from_g?.size} pinged you</div>
          {p.note && <div className="note">“{p.note}”</div>}
          <div className="actions">
            <button className="primary" onClick={() => respond(p, true)}>Accept</button>
            <button onClick={() => respond(p, false)}>Decline</button>
          </div>
        </div>
      ))}

      {matches.length > 0 && (
        <div className="card stack">
          <h2>Your chats</h2>
          {matches.map(p => {
            const other = p.from_group === group.id ? p.to_g : p.from_g
            return (
              <button key={p.id} className="row-btn" onClick={() => onOpenChat(p)}>
                💬 {other?.name} · {other?.size}
              </button>
            )
          })}
        </div>
      )}

      <div className="card stack">
        <h2>Groups here now <span className="muted small">({others.length})</span></h2>
        {others.length === 0 && <p className="muted">No other groups are available yet. Check back soon.</p>}
        {others.map(g => {
          const sent = sentTo[g.id]
          return (
            <div key={g.id} className="group-row">
              <div>
                <div><b>{g.name}</b> · {g.size}</div>
                {g.vibe && <div className="muted small">“{g.vibe}”</div>}
              </div>
              {sent?.status === 'accepted' ? (
                <button onClick={() => onOpenChat(sent)}>Chat</button>
              ) : sent?.status === 'pending' ? (
                <span className="muted small">Pinged…</span>
              ) : (
                <button className="primary" onClick={() => setPingTarget(g)}>Ping</button>
              )}
            </div>
          )
        })}
      </div>

      <button className="link" onClick={checkOut}>Check out</button>

      {pingTarget && (
        <PingSheet group={group} target={pingTarget} onClose={() => { setPingTarget(null); loadPings() }} />
      )}
    </div>
  )
}

function alertInline(msg) {
  console.warn(msg)
}

function PingSheet({ group, target, onClose }) {
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(e) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('pings').insert({
      from_group: group.id, to_group: target.id, venue_id: group.venue_id, note: note.trim(),
    })
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? 'You already pinged them.' : error.message)
    onClose()
  }

  return (
    <div className="sheet-bg" onClick={onClose}>
      <form className="sheet stack" onClick={e => e.stopPropagation()} onSubmit={send}>
        <h2>Ping {target.name}</h2>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Join us for a round? 🍻" maxLength={140} autoFocus />
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send ping'}</button>
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </form>
    </div>
  )
}

/* ④ Chat — FR-15..17 */
function Chat({ group, ping, onBack }) {
  const [messages, setMessages] = useState([])
  const [body, setBody] = useState('')
  const endRef = useRef(null)
  const other = ping.from_group === group.id ? ping.to_g : ping.from_g

  useEffect(() => {
    supabase.from('messages').select('*').eq('ping_id', ping.id).order('created_at')
      .then(({ data }) => setMessages(data || []))
    const ch = supabase
      .channel('chat-' + ping.id)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `ping_id=eq.${ping.id}` },
        payload => setMessages(m => (m.some(x => x.id === payload.new.id) ? m : [...m, payload.new])))
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [ping.id])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  async function send(e) {
    e.preventDefault()
    const text = body.trim()
    if (!text) return
    setBody('')
    const { data } = await supabase.from('messages')
      .insert({ ping_id: ping.id, sender_group: group.id, body: text }).select().single()
    if (data) setMessages(m => (m.some(x => x.id === data.id) ? m : [...m, data]))
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <button className="link" onClick={onBack}>← Back</button>
        <b>{other?.name} · {other?.size}</b>
      </div>
      <div className="chat-body">
        {messages.length === 0 && <p className="muted center">You matched! Say where you're sitting 👋</p>}
        {messages.map(m => (
          <div key={m.id} className={'bubble ' + (m.sender_group === group.id ? 'mine' : 'theirs')}>{m.body}</div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <input value={body} onChange={e => setBody(e.target.value)} placeholder="Message…" maxLength={500} />
        <button className="primary">Send</button>
      </form>
    </div>
  )
}

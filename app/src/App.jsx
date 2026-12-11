import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from './supabase'

const PING_SELECT =
  '*, from_g:groups!pings_from_group_fkey(id,name,size,vibe,photo_url), to_g:groups!pings_to_group_fkey(id,name,size,vibe,photo_url)'

// Downscale to max 800px JPEG, upload to Storage under <uid>/, return public URL
async function uploadPhoto(file) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 800 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.82))
  const { data: { user } } = await supabase.auth.getUser()
  const path = `${user.id}/${Date.now()}.jpg`
  const { error } = await supabase.storage.from('group-photos').upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  return supabase.storage.from('group-photos').getPublicUrl(path).data.publicUrl
}

function Avatar({ g, size = 48 }) {
  return g?.photo_url
    ? <img className="avatar" loading="lazy" src={g.photo_url} alt="" style={{ width: size, height: size }} />
    : <div className="avatar ph" style={{ width: size, height: size }}>🍻</div>
}

// Current person's user id (set once at startup, before any screen renders)
let ME = null

// venue_groups returns names (old) or {name, photo_url} (new): accept both
const normMembers = ms => (ms || []).map(m => (typeof m === 'string' ? { name: m } : m))

function Face({ name, photo, size = 28, i = 0, ring }) {
  const style = { width: size, height: size, fontSize: size * 0.42 }
  return photo
    ? <img className={'face' + (ring ? ' ring' : '')} loading="lazy" src={photo} alt={name || ''} style={style} />
    : <span className={'face grad-' + (i % 4) + (ring ? ' ring' : '')} style={style}>{(name || '?')[0]?.toUpperCase()}</span>
}

function throttle(fn, ms = 400) {
  let t = null
  return () => { if (t) return; t = setTimeout(() => { t = null; fn() }, ms) }
}

function minsAgo(ts) {
  const m = Math.floor((Date.now() - new Date(ts).getTime()) / 60000)
  return m < 2 ? null : `${m} min ago`
}

export default function App() {
  const [loading, setLoading] = useState(true)
  const [group, setGroup] = useState(null)
  const [chatPing, setChatPing] = useState(null)
  const [error, setError] = useState('')
  // First visit shows the intro page; "Enter" remembers the choice on this device
  const [entered, setEntered] = useState(() => !!localStorage.getItem('pocha_entered'))
  const enter = () => { localStorage.setItem('pocha_entered', '1'); setEntered(true) }

  const loadGroup = useCallback(async () => {
    const { data: gid, error } = await supabase.rpc('my_group_id')
    if (error) throw error // don't fall through to "create a group" on a bad connection
    if (!gid) return setGroup(null)
    const { data, error: gErr } = await supabase.from('groups').select('*').eq('id', gid).maybeSingle()
    if (gErr) throw gErr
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
        const { data: { session: s } } = await supabase.auth.getSession()
        ME = s?.user?.id || null
        await loadGroup()
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    })()
  }, [loadGroup])

  // Heartbeat: "still here" every 30 s while the app is open (hides stale groups after 15 min)
  const groupId = group?.id
  useEffect(() => {
    if (!groupId) return
    const beat = () => { if (document.visibilityState === 'visible') supabase.rpc('heartbeat').then(() => {}) }
    beat()
    const t = setInterval(beat, 30000)
    document.addEventListener('visibilitychange', beat)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat) }
  }, [groupId])

  // Keep my group in sync when a friend in the group checks in, toggles, or changes the photo
  const [members, setMembers] = useState([])
  useEffect(() => {
    if (!groupId) return
    const loadMembers = () => supabase.from('group_members').select('*')
      .eq('group_id', groupId).order('joined_at').then(({ data }) => setMembers(data || []))
    loadMembers()
    const ch = supabase.channel('mine-' + groupId)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${groupId}` },
        p => setGroup(p.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, loadMembers)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [groupId])

  if (!entered) return <Intro onEnter={enter} />

  let screen
  if (loading) screen = <p className="center muted">Loading…</p>
  else if (error) screen = (
    <div className="card stack center">
      <p className="error">Something went wrong: {error}</p>
      <button className="primary" onClick={() => location.reload()}>Try again</button>
    </div>
  )
  else if (!group) screen = <Onboard onDone={setGroup} />
  else if (!group.venue_id || Date.now() - new Date(group.checked_in_at) > 6 * 3600e3) screen = <CheckIn group={group} members={members} onDone={loadGroup} />
  else if (chatPing) screen = <Chat group={group} ping={chatPing} onBack={() => setChatPing(null)} />
  else screen = <Venue group={group} members={members} setGroup={setGroup} onOpenChat={setChatPing} />

  return (
    <div className="app">
      <header className="top">
        <button className="logo logo-btn" title="What is Pocha?" onClick={() => setEntered(false)}>pocha<span className="logo-dot">.</span></button>
        {group && <span className="me">{group.name} · {group.size}</span>}
      </header>
      {screen}
    </div>
  )
}

/* ⓪ Intro — shown before the app on a first visit, in two steps:
   1. the video (app/public/intro.mp4; the animated demo shows if it can't load)
   2. when and how to use Pocha, then Enter */
function Intro({ onEnter }) {
  const [step, setStep] = useState(0)
  const invited = new URLSearchParams(location.search).has('join')
  const enterLabel = invited ? 'Join your friends →' : 'Enter →'
  return step === 0
    ? <IntroFilm onNext={() => setStep(1)} />
    : <IntroHow onBack={() => setStep(0)} onEnter={onEnter} enterLabel={enterLabel} />
}

function IntroFilm({ onNext }) {
  const ref = useRef(null)
  const [ready, setReady] = useState(false)     // video can be shown
  const [stalled, setStalled] = useState(false) // phone blocked autoplay: show a play button
  const play = () => ref.current?.play().then(() => setStalled(false)).catch(() => setStalled(true))

  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.muted = true // phones only autoplay muted video, and React doesn't write the attribute
    play()
    const t = setTimeout(() => { if (v.paused) setStalled(true) }, 1500)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="intro-dark">
      <div className="intro-film">
        <div className="intro-stage" onClick={play}>
          <div className="intro-demo" aria-hidden="true">
            <span className="chip">● Soju House · right now</span>
            <div className="demo-card demo-b">
              <div className="bubbles"><Face name="S" size={26} i={0} ring /><Face name="A" size={26} i={2} ring /><Face name="J" size={26} i={3} ring /></div>
              <div><b>Sunday Scaries</b><div className="muted small">“celebrating a birthday”</div></div>
            </div>
            <div className="demo-card demo-a">
              <div className="bubbles"><Face name="M" size={26} i={1} ring /><Face name="D" size={26} i={3} ring /><Face name="K" size={26} i={0} ring /></div>
              <div><b>Soju Bros</b><div className="muted small">“first round on us”</div></div>
            </div>
            <div className="demo-ping">👋 Join us for a round?</div>
            <div className="demo-match">Matched 🎉</div>
          </div>
          <video
            ref={ref} className={'intro-video' + (ready ? ' on' : '')}
            src="/intro.mp4" poster="/intro.jpg" autoPlay muted loop playsInline preload="auto"
            onLoadedMetadata={() => setReady(true)} onPlaying={() => { setReady(true); setStalled(false) }}
            onError={() => { setReady(false); setStalled(false) }}
          />
          {ready && stalled && <span className="intro-play" aria-label="Play video">▶</span>}
          <span className="logo intro-logo">pocha<span className="logo-dot">.</span></span>
        </div>
        <div className="intro-film-copy">
          <h1>Meet the table<br />next to you.</h1>
          <p>Pocha turns any bar into a place to meet the group at the next table.</p>
        </div>
        <div className="intro-film-cta">
          <button className="wide" onClick={onNext}>See how it works →</button>
        </div>
      </div>
    </div>
  )
}

function IntroHow({ onBack, onEnter, enterLabel }) {
  return (
    <div className="app intro-how">
      <header className="top">
        <span className="logo">pocha<span className="logo-dot">.</span></span>
        <button className="link" onClick={onBack}>← Back</button>
      </header>

      <div className="stack">
        <div className="card when">
          <div className="when-label">When to use it</div>
          <p className="vibe">You're out with friends at a bar or restaurant, and you'd be up for meeting another group.</p>
        </div>

        <h2 className="section-title">How it works</h2>
        <div className="card how-step">
          <span className="how-num">1</span>
          <div><b>Check in at your bar</b><p className="muted">Create your group and check in. Friends join with your invite code.</p></div>
        </div>
        <div className="card how-step">
          <span className="how-num">2</span>
          <div><b>See who's open to meeting</b><p className="muted">Browse the groups at the same bar who switched on Available.</p></div>
        </div>
        <div className="card how-step">
          <span className="how-num">3</span>
          <div><b>Ping, match, say hi</b><p className="muted">Send a ping. If they accept, a chat opens so you can find each other.</p></div>
        </div>

        <p className="muted small how-note">Nobody sees your group unless you're Available, and a chat only opens when both sides say yes.</p>
      </div>

      <div className="intro-cta">
        <button className="primary wide" onClick={onEnter}>{enterLabel}</button>
        <p className="muted small">Free · no account needed</p>
      </div>
    </div>
  )
}

/* ① Onboard — your name, then create a group or join one with a code */
function Onboard({ onDone }) {
  const [mode, setMode] = useState('create')
  const [me, setMe] = useState(localStorage.getItem('pocha_name') || '')
  const [code, setCode] = useState(new URLSearchParams(location.search).get('join') || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [myFile, setMyFile] = useState(null)
  useEffect(() => { if (code) setMode('join') }, [])

  // Upload my personal photo once (cached), → params for join_group
  const photoCache = useRef({ file: null, url: null })
  async function joinParams(join_code) {
    const params = { join_code, display_name: me.trim() }
    if (myFile) {
      if (photoCache.current.file !== myFile) photoCache.current = { file: myFile, url: await uploadPhoto(myFile) }
      params.photo_url = photoCache.current.url
    }
    return params
  }
  useEffect(() => { localStorage.setItem('pocha_name', me) }, [me])

  async function join(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    let params
    try { params = await joinParams(code) } catch (e2) { setBusy(false); return setErr('Photo upload failed: ' + e2.message) }
    const { data, error } = await supabase.rpc('join_group', params)
    setBusy(false)
    if (error) return setErr(error.message)
    history.replaceState(null, '', location.pathname)
    onDone(data)
  }

  return (
    <div className="stack">
      <div className="card stack">
        <h1>Who's out tonight?</h1>
        <p className="muted">Like a Korean <b>hunting pocha</b>, at any bar: check in with your friends, see which groups here are open to meeting, and send a ping 👋</p>
        <label className="me-pick">
          {myFile
            ? <img className="face ring" src={URL.createObjectURL(myFile)} alt="" style={{ width: 84, height: 84 }} />
            : <span className="face grad-1 ring" style={{ width: 84, height: 84, fontSize: 30 }}>🤳</span>}
          <span>{myFile ? 'Looking good ✨ tap to change' : 'Add your photo'}</span>
          <input type="file" accept="image/*" hidden onChange={e => setMyFile(e.target.files?.[0] || null)} />
        </label>
        <label>Your name
          <input value={me} onChange={e => setMe(e.target.value)} placeholder="Patrick" maxLength={30} required />
        </label>
        <div className="tabs">
          <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Create a group</button>
          <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>Join with code</button>
        </div>
      </div>
      {mode === 'join' ? (
        <form className="card stack" onSubmit={join}>
          <label>Invite code from your friend
            <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="K7Q2MX9A" maxLength={8} required className="code-input" />
          </label>
          {err && <p className="error">{err}</p>}
          {!me.trim() && <p className="muted small">Enter your name above first.</p>}
          <button className="primary" disabled={busy || !me.trim()}>{busy ? 'Joining…' : 'Join group'}</button>
        </form>
      ) : (
        <CreateGroup me={me} joinParams={joinParams} onDone={onDone} />
      )}
    </div>
  )
}

function CreateGroup({ me, joinParams, onDone }) {
  const [name, setName] = useState('')
  const [size, setSize] = useState(3)
  const [vibe, setVibe] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const created = useRef(null) // group created on a previous attempt whose join failed

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    // Upload my personal photo first, so a failed upload never leaves a group behind
    try { await joinParams('') } catch (e2) { setBusy(false); return setErr('Photo upload failed: ' + e2.message) }
    if (created.current) return finishJoin(created.current)
    let photo_url = null
    if (file) {
      try { photo_url = await uploadPhoto(file) } catch (e) { setBusy(false); return setErr('Photo upload failed: ' + e.message) }
    }
    const { data, error } = await supabase
      .from('groups')
      .insert({ name: name.trim(), size: Number(size), vibe: vibe.trim(), photo_url })
      .select()
      .single()
    if (error) { setBusy(false); return setErr(error.message) }
    created.current = data
    return finishJoin(data)
  }

  async function finishJoin(data) {
    const inv = await supabase.from('group_invites').select('code').eq('group_id', data.id).single()
    if (inv.error) { setBusy(false); return setErr(inv.error.message) }
    let params
    try { params = await joinParams(inv.data.code) } catch (e2) { setBusy(false); return setErr('Photo upload failed: ' + e2.message) }
    const j = await supabase.rpc('join_group', params)
    setBusy(false)
    if (j.error) return setErr(j.error.message)
    onDone(data)
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <p className="muted">Other groups at your bar will see this. You'll get a code to invite your friends.</p>
      <label>Group name
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Soju Bros" maxLength={40} required />
      </label>
      <label>How many of you?
        <input type="number" min={1} max={10} value={size} onChange={e => setSize(e.target.value)} required />
      </label>
      <label>Vibe
        <input value={vibe} onChange={e => setVibe(e.target.value)} placeholder="first round on us" maxLength={80} />
      </label>
      <label className="photo-pick">
        {file ? <img className="avatar" src={URL.createObjectURL(file)} alt="" style={{ width: 64, height: 64 }} /> : <div className="avatar ph" style={{ width: 64, height: 64 }}>📸</div>}
        <span>{file ? 'Change group photo' : 'Group photo (optional)'}</span>
        <input type="file" accept="image/*" hidden onChange={e => setFile(e.target.files?.[0] || null)} />
      </label>
      {err && <p className="error">{err}</p>}
      {!me.trim() && <p className="muted small">Enter your name above first.</p>}
      <button className="primary" disabled={busy || !me.trim()}>{busy ? 'Saving…' : "Let's go"}</button>
    </form>
  )
}

function InviteCard({ group, members }) {
  const [copied, setCopied] = useState(false)
  const [code, setCode] = useState(null)
  useEffect(() => {
    supabase.from('group_invites').select('code').eq('group_id', group.id).maybeSingle()
      .then(({ data }) => setCode(data?.code || null))
  }, [group.id])
  const link = `${location.origin}/?join=${code}`
  const [photoErr, setPhotoErr] = useState('')
  async function changeMine(e) {
    const f = e.target.files?.[0]
    if (!f) return
    setPhotoErr('')
    try {
      const url = await uploadPhoto(f)
      const { error } = await supabase.rpc('set_my_photo', { photo_url: url })
      if (error) throw error
    } catch (err) { setPhotoErr("Couldn't update your photo") }
  }
  async function share() {
    const text = `Join my group "${group.name}" on Pocha: ${link}`
    if (navigator.share) { try { await navigator.share({ text }) } catch { /* cancelled */ } return }
    await navigator.clipboard.writeText(text)
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }
  if (!code) return null
  return (
    <div className="card invite">
      <div>
        <div className="muted small">Invite code</div>
        <div className="code">{code}</div>
        <div className="bubbles" style={{ marginTop: 6 }}>
          {members.map((m, k) => m.user_id === ME ? (
            <label key={m.user_id} className="me-face" title="Change your photo">
              <Face name={m.display_name} photo={m.photo_url} size={34} i={k} ring />
              <input type="file" accept="image/*" hidden onChange={changeMine} />
            </label>
          ) : <Face key={m.user_id} name={m.display_name} photo={m.photo_url} size={34} i={k} ring />)}
          <span className="muted small">{members.map(m => m.user_id === ME ? 'You' : m.display_name).join(', ') || 'Just you so far'}</span>
        </div>
        {photoErr && <div className="error small">{photoErr}</div>}
      </div>
      <button onClick={share}>{copied ? 'Copied!' : 'Invite friends'}</button>
    </div>
  )
}

/* ② Check in — FR-4, FR-5 */
function CheckIn({ group, members, onDone }) {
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
        await supabase.from('groups').update({ is_available: true }).eq('id', group.id)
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
    await supabase.from('groups')
      .update({ venue_id: venueId, checked_in_at: new Date().toISOString(), is_available: true }).eq('id', group.id)
    history.replaceState(null, '', location.pathname) // so "Check out" doesn't auto-check back in
    onDone()
  }

  // Demo shortcut: ?at=blender checks straight into the matching venue (no GPS)
  const at = new URLSearchParams(location.search).get('at')
  useEffect(() => {
    if (!at || venues.length === 0) return
    const v = venues.find(x => x.name.toLowerCase().includes(at.toLowerCase()))
    if (v) pick(v.id)
  }, [at, venues])

  return (
    <div className="stack">
    <InviteCard group={group} members={members} />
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
    </div>
  )
}

/* ③ Venue — FR-6..14 */
function Venue({ group, members, setGroup, onOpenChat }) {
  const [venue, setVenue] = useState(null)
  const [others, setOthers] = useState([])
  const [pings, setPings] = useState([])
  const [pingTarget, setPingTarget] = useState(null)
  const [peopleOf, setPeopleOf] = useState(null)
  const [actErr, setActErr] = useState('')

  const loadOthers = useCallback(async () => {
    const { data } = await supabase.rpc('venue_groups', { v: group.venue_id })
    setOthers(data || [])
  }, [group.venue_id])

  const loadPings = useCallback(async () => {
    const { data } = await supabase.from('pings').select(PING_SELECT).order('created_at', { ascending: false })
    setPings(data || [])
  }, [])

  useEffect(() => {
    supabase.from('venues').select('*').eq('id', group.venue_id).single().then(({ data }) => setVenue(data))
    loadOthers()
    loadPings()
    // Jittered so 380 phones don't all refetch in the same instant
    const others = throttle(loadOthers, 3000 + Math.random() * 4000), pingsD = throttle(loadPings, 400)
    const ch = supabase
      .channel('venue-' + group.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups', filter: `venue_id=eq.${group.venue_id}` }, others)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pings', filter: `to_group=eq.${group.id}` }, pingsD)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pings', filter: `from_group=eq.${group.id}` }, pingsD)
      .subscribe()
    // Fallback if realtime is unavailable (free-plan connection cap): poll groups + pings
    const t = setInterval(() => { loadOthers(); loadPings() }, 15000 + Math.random() * 5000)
    // Phones drop the live connection when locked: catch up on unlock
    const onVis = () => { if (document.visibilityState === 'visible') { loadOthers(); loadPings() } }
    document.addEventListener('visibilitychange', onVis)
    return () => { supabase.removeChannel(ch); clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [group.venue_id, group.id, loadOthers, loadPings])

  async function changePhoto(e) {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const photo_url = await uploadPhoto(f)
      const { data } = await supabase.from('groups').update({ photo_url }).eq('id', group.id).select().single()
      if (data) setGroup(data)
    } catch (err) { console.warn(err) }
  }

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
    if (error) { setActErr("Couldn't respond: " + error.message); return loadPings() }
    setActErr('')
    await loadPings()
    if (accept) onOpenChat({ ...ping, status: 'accepted' })
  }

  const incoming = pings.filter(p => p.to_group === group.id && p.status === 'pending')
  const matches = pings.filter(p => p.status === 'accepted')
  // Best relationship with each other group: accepted (either direction) > my newest pending
  const sentTo = {}
  for (const p of [...pings].reverse()) { // oldest → newest, so newer overwrite older
    const other = p.from_group === group.id ? p.to_group : p.from_group
    if (p.status === 'accepted') sentTo[other] = p
    else if (p.from_group === group.id && sentTo[other]?.status !== 'accepted') sentTo[other] = p
  }

  return (
    <div className="stack">
      <div className="card venue-head">
        <label className="me-photo" title="Change group photo">
          <Avatar g={group} size={52} />
          <input type="file" accept="image/*" hidden onChange={changePhoto} />
        </label>
        <div style={{ flex: 1 }}>
          <div className="muted small">You're at</div>
          <h1>{venue?.name || '…'}</h1>
        </div>
        <button className={'toggle ' + (group.is_available ? 'on' : '')} onClick={toggleAvailable}>
          {group.is_available ? '● Available' : '○ Hidden'}
        </button>
      </div>

      <InviteCard group={group} members={members} />

      {actErr && <p className="error">{actErr}</p>}

      {!group.is_available && (
        <p className="hint">Switch on <b>Available</b> so other groups here can see and ping you.</p>
      )}

      {incoming.map(p => (
        <div key={p.id} className="card ping-in">
          <div className="who"><Avatar g={p.from_g} size={44} /><div>🔔 <b>{p.from_g?.name}</b> · {p.from_g?.size} pinged you</div></div>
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
              <button key={p.id} className="row-btn who" onClick={() => onOpenChat(p)}>
                <Avatar g={other} size={36} /> 💬 {other?.name} · {other?.size}
              </button>
            )
          })}
        </div>
      )}

      <h2 className="section-title">Groups here now <span className="count">{others.length}</span></h2>
      {others.length === 0 && (
        <div className="card empty">
          <div className="empty-emoji">👀</div>
          <p>No other groups yet.<br />Invite friends or check back in a bit.</p>
        </div>
      )}
      {others.map((g, i) => {
        const sent = sentTo[g.id]
        return (
          <div key={g.id} className="profile-card">
            <div className={'profile-photo grad-' + (i % 4)}>
              {g.photo_url ? <img loading="lazy" src={g.photo_url} alt="" /> : <span className="profile-emoji">🍻</span>}
              <span className="chip">{minsAgo(g.last_seen) || '● active now'}</span>
            </div>
            <div className="profile-body">
              <div className="profile-name">{g.name} <span className="size-pill">{g.size} ppl</span></div>
              {g.vibe && <div className="vibe">“{g.vibe}”</div>}
              {normMembers(g.members).length > 0 && (
                <button className="bubbles people-btn" onClick={() => setPeopleOf(g)}>
                  {normMembers(g.members).slice(0, 5).map((m, k) => <Face key={k} name={m.name} photo={m.photo_url} size={34} i={i + k} ring />)}
                  <span className="muted small">{normMembers(g.members).map(m => m.name).join(', ')} ›</span>
                </button>
              )}
              {sent?.status === 'accepted' ? (
                <button className="primary wide" onClick={() => onOpenChat(sent)}>💬 Open chat</button>
              ) : sent?.status === 'pending' ? (
                <button className="wide" disabled>Pinged ✨ waiting…</button>
              ) : (
                <button className="primary wide" onClick={() => setPingTarget(g)}>👋 Send a ping</button>
              )}
            </div>
          </div>
        )
      })}

      <button className="link" onClick={checkOut}>Check out</button>

      {peopleOf && (
        <div className="sheet-bg" onClick={() => setPeopleOf(null)}>
          <div className="sheet stack" onClick={e => e.stopPropagation()}>
            <h2>{peopleOf.name}</h2>
            <div className="people-grid">
              {normMembers(peopleOf.members).map((m, k) => (
                <div key={k} className="person">
                  {m.photo_url ? <img loading="lazy" src={m.photo_url} alt="" /> : <div className={'person-ph grad-' + (k % 4)}>{(m.name || '?')[0]?.toUpperCase()}</div>}
                  <div className="person-name">{m.name}</div>
                </div>
              ))}
            </div>
            <button className="primary wide" onClick={() => { setPingTarget(peopleOf); setPeopleOf(null) }}>👋 Send a ping</button>
          </div>
        </div>
      )}

      {pingTarget && (
        <PingSheet group={group} target={pingTarget} onClose={() => { setPingTarget(null); loadPings() }} />
      )}
    </div>
  )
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
  const [people, setPeople] = useState({})
  useEffect(() => {
    supabase.from('group_members').select('*').in('group_id', [ping.from_group, ping.to_group])
      .then(({ data }) => setPeople(Object.fromEntries((data || []).map(m => [m.user_id, m]))))
  }, [ping.from_group, ping.to_group])

  useEffect(() => {
    const load = () => supabase.from('messages').select('*').eq('ping_id', ping.id).order('created_at')
      .then(({ data }) => setMessages(data || []))
    load()
    const onVis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(load, 4000) // fallback if realtime is unavailable
    const ch = supabase
      .channel('chat-' + ping.id)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `ping_id=eq.${ping.id}` },
        payload => setMessages(m => (m.some(x => x.id === payload.new.id) ? m : [...m, payload.new])))
      .subscribe()
    return () => { supabase.removeChannel(ch); clearInterval(poll); document.removeEventListener('visibilitychange', onVis) }
  }, [ping.id])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  async function send(e) {
    e.preventDefault()
    const text = body.trim()
    if (!text) return
    setBody('')
    const { data, error } = await supabase.from('messages')
      .insert({ ping_id: ping.id, sender_group: group.id, body: text }).select().single()
    if (error) { setBody(text); return }
    if (data) setMessages(m => (m.some(x => x.id === data.id) ? m : [...m, data]))
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <button className="link" onClick={onBack}>← Back</button>
        <Avatar g={other} size={36} />
        <b>{other?.name} · {other?.size}</b>
      </div>
      <div className="chat-body">
        {messages.length === 0 && <p className="muted center">You matched! Say where you're sitting 👋</p>}
        {messages.map((m, idx) => {
          // Older messages have no sender_user: fall back to the group
          const mine = m.sender_user ? m.sender_user === ME : m.sender_group === group.id
          const friend = !mine && m.sender_group === group.id
          const person = people[m.sender_user]
          const name = person?.display_name || (m.sender_group === group.id ? group.name : other?.name)
          const prev = messages[idx - 1]
          const newSender = !prev || prev.sender_user !== m.sender_user || prev.sender_group !== m.sender_group
          return (
            <div key={m.id} className={'msg-row' + (mine ? ' mine' : '')}>
              {!mine && (newSender ? <Face name={name} photo={person?.photo_url} size={30} i={friend ? 1 : 0} /> : <span style={{ width: 30, flexShrink: 0 }} />)}
              <div className="msg-col">
                {!mine && newSender && <div className="sender">{name}{friend ? ' · your group' : ''}</div>}
                <div className={'bubble ' + (mine ? 'mine' : friend ? 'friend' : 'theirs')}>{m.body}</div>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <input value={body} onChange={e => setBody(e.target.value)} placeholder="Message…" maxLength={500} />
        <button className="primary">Send</button>
      </form>
    </div>
  )
}

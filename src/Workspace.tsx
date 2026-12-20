import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, CalendarDays, Camera, Check, CheckCircle2, ChevronDown, Circle, Clock3, FileImage, Flame, LogOut, Pencil, Plus, RotateCcw, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

type Category = 'coding' | 'dsa' | 'studies' | 'projects' | 'fitness' | 'personal_development' | 'personal'
type Task = { id: string; title: string; details: string; category: Category; priority: 'low' | 'normal' | 'high'; due_time: string | null }
type Occurrence = { id: string; task_id: string; title_snapshot: string; details_snapshot: string; category_snapshot: Category; priority_snapshot: Task['priority']; due_time_snapshot: string | null; status: 'pending' | 'completed' | 'missed' | 'cancelled'; completed_at: string | null; task: Task }
const categories: { value: Category; label: string; color: string }[] = [
  { value: 'coding', label: 'Coding', color: '#87cba0' }, { value: 'dsa', label: 'DSA', color: '#9cb4ed' },
  { value: 'studies', label: 'Studies', color: '#d1a7e8' }, { value: 'projects', label: 'Projects', color: '#e8b778' },
  { value: 'fitness', label: 'Fitness', color: '#e78e8a' }, { value: 'personal_development', label: 'Growth', color: '#a4c980' }, { value: 'personal', label: 'Personal', color: '#9fa69e' },
]
const bytesLabel = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export default function Workspace({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const [items, setItems] = useState<Occurrence[]>([])
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [setupRequired, setSetupRequired] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [showCreate, setShowCreate] = useState(false)
  const [editTask, setEditTask] = useState<Task | null>(null)
  const [page, setPage] = useState<'today' | 'evidence'>('today')
  const [proofFor, setProofFor] = useState<Occurrence | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [description, setDescription] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')
  const previewRef = useRef('')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const dayLabel = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'long', day: 'numeric' }).format(now)
  const pending = useMemo(() => items.filter((item) => item.status === 'pending'), [items])
  const completed = useMemo(() => items.filter((item) => item.status === 'completed'), [items])

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error: loadError } = await supabase.from('task_occurrences')
      .select('id,task_id,title_snapshot,details_snapshot,category_snapshot,priority_snapshot,due_time_snapshot,status,completed_at,task:tasks!inner(archived_at)')
      .eq('user_id', session.user.id).eq('scheduled_for', today).neq('status', 'cancelled').is('task.archived_at', null).order('created_at')
    if (loadError) {
      const schemaMissing = loadError.message.toLowerCase().includes('schema cache') || loadError.code === 'PGRST205'
      setSetupRequired(schemaMissing)
      setError(loadError.message)
    }
    else { setError(''); setItems((data ?? []).filter((row) => row.task).map((row) => ({ ...row, task: { id: row.task_id, title: row.title_snapshot, details: row.details_snapshot, category: row.category_snapshot as Category, priority: row.priority_snapshot as Task['priority'], due_time: row.due_time_snapshot } })) as Occurrence[]) }
    setLoading(false)
  }, [session.user.id, today])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current) }, [])

  function selectFile(next: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = next?.type.startsWith('image/') ? URL.createObjectURL(next) : ''
    setPreviewUrl(previewRef.current)
    setFile(next)
  }

  function closeProof() {
    setProofFor(null)
    setCameraOpen(false)
    selectFile(null)
    setDescription('')
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    const data = new FormData(event.currentTarget)
    setWorking(true); setError('')
    const recurrence = String(data.get('recurrence')) as 'once' | 'daily' | 'weekly'
    const taskInput = {
      user_id: session.user.id, title: String(data.get('title')).trim(), details: String(data.get('details') ?? '').trim(),
      category: String(data.get('category')) as Category, priority: String(data.get('priority')) as Task['priority'],
      starts_on: today, due_time: String(data.get('due_time') || '') || null, recurrence: { frequency: recurrence },
    }
    const { data: task, error: taskError } = await supabase.from('tasks').insert(taskInput).select('id').single()
    if (taskError) { setError(taskError.message); setWorking(false); return }
    const dates: string[] = []
    const start = new Date(`${today}T00:00:00.000Z`)
    const end = new Date(start); end.setUTCDate(end.getUTCDate() + (recurrence === 'once' ? 0 : 89))
    for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
      if (recurrence === 'weekly' && date.getUTCDay() !== start.getUTCDay()) continue
      dates.push(date.toISOString().slice(0, 10))
    }
    const { error: occurrenceError } = await supabase.from('task_occurrences').insert(dates.map((scheduled_for) => ({
      user_id: session.user.id, task_id: task.id, scheduled_for, title_snapshot: taskInput.title, details_snapshot: taskInput.details,
      category_snapshot: taskInput.category, priority_snapshot: taskInput.priority, due_time_snapshot: taskInput.due_time,
    })))
    if (occurrenceError) {
      await supabase.from('tasks').delete().eq('id', task.id).eq('user_id', session.user.id)
      setError(`Could not schedule the task: ${occurrenceError.message}`)
    } else { setShowCreate(false); await load() }
    setWorking(false)
  }

  async function removeTask(item: Occurrence) {
    if (!supabase || !window.confirm(`Archive “${item.task.title}”? Its history and evidence will be kept.`)) return
    setWorking(true); setError('')
    const { error: cancelError } = await supabase.from('task_occurrences').update({ status: 'cancelled' }).eq('task_id', item.task.id).eq('user_id', session.user.id).eq('status', 'pending').gte('scheduled_for', today)
    const { error: archiveError } = await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).eq('id', item.task.id).eq('user_id', session.user.id)
    if (cancelError) setError(cancelError.message)
    else if (archiveError) setError(archiveError.message)
    await load()
    setWorking(false)
  }

  async function saveTaskEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !editTask) return
    const data = new FormData(event.currentTarget)
    setWorking(true); setError('')
    const { error: updateError } = await supabase.from('tasks').update({
      title: String(data.get('title')).trim(), details: String(data.get('details') ?? '').trim(),
      category: String(data.get('category')), priority: String(data.get('priority')),
      due_time: String(data.get('due_time') || '') || null,
    }).eq('id', editTask.id).eq('user_id', session.user.id)
    if (updateError) setError(updateError.message)
    else {
      const { error: snapshotError } = await supabase.from('task_occurrences').update({
        title_snapshot: String(data.get('title')).trim(), details_snapshot: String(data.get('details') ?? '').trim(),
        category_snapshot: String(data.get('category')), priority_snapshot: String(data.get('priority')),
        due_time_snapshot: String(data.get('due_time') || '') || null,
      }).eq('task_id', editTask.id).eq('user_id', session.user.id).eq('status', 'pending').gte('scheduled_for', today)
      if (snapshotError) setError(snapshotError.message)
      else setEditTask(null)
      await load()
    }
    setWorking(false)
  }

  async function completeWithProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !proofFor || !file) return
    if (file.type !== 'image/jpeg') { setError('Capture a new photo with the camera to continue.'); return }
    setWorking(true); setError('')
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${session.user.id}/${proofFor.id}/${crypto.randomUUID()}-${safeName}`
    const { error: uploadError } = await supabase.storage.from('proof-evidence').upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) { setError(uploadError.message); setWorking(false); return }
    const { error: completeError } = await supabase.rpc('complete_occurrence_with_evidence', {
      p_occurrence_id: proofFor.id, p_storage_path: path, p_file_name: file.name, p_mime_type: file.type,
      p_file_size: file.size, p_description: description.trim(),
    })
    if (completeError) {
      await supabase.storage.from('proof-evidence').remove([path])
      setError(completeError.message)
    } else {
      setProofFor(null); setCameraOpen(false); selectFile(null); setDescription(''); await load()
    }
    setWorking(false)
  }

  if (setupRequired) return <main className="workspace"><header className="workspace-top"><a className="wordmark" href="/" aria-label="Proof home"><span className="mark"><Check size={19} strokeWidth={3} /></span>proof<span className="wordmark-dot">.</span></a><div className="user-menu"><span className="user-email">{session.user.email}</span><button className="icon-button" type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out"><LogOut size={15} /></button></div></header><section className="setup-screen"><div className="setup-icon"><ShieldCheck size={24} /></div><span className="summary-label">ONE-TIME DATABASE SETUP</span><h1>Connect your workspace.</h1><p>Proof signed you in, but Supabase is missing the app tables. Run the project migration once to enable tasks, reflections, and your productivity history.</p><ol><li><span>1</span><div><strong>Open the Supabase SQL Editor</strong><small>It will open your project’s SQL workspace.</small></div></li><li><span>2</span><div><strong>Paste the project migration</strong><small>Use <code>supabase/migrations/202612200001_initial_schema.sql</code> from the Proof folder.</small></div></li><li><span>3</span><div><strong>Run it, then check again</strong><small>The migration creates the tables, private evidence bucket, and user access policies.</small></div></li></ol><a className="primary-button setup-open" href="https://supabase.com/dashboard/project/kjaqawctubnqimhiyozj/sql/new" target="_blank" rel="noreferrer">Open Supabase SQL Editor <ArrowDown size={16} /></a><button className="secondary-button setup-check" type="button" onClick={() => { setSetupRequired(false); setLoading(true); void load() }}>I ran it — check again</button>{error && <p className="setup-error-detail">Last response: {error}</p>}<p className="setup-hint">If you already ran the migration, execute <code>NOTIFY pgrst, 'reload schema';</code> in the SQL Editor, then check again.</p></section></main>

  const progress = items.length ? Math.round(completed.length / items.length * 100) : 0
  return <main className="workspace">
    <header className="workspace-top"><a className="wordmark" href="/" aria-label="Proof home"><span className="mark"><Check size={19} strokeWidth={3} /></span>proof<span className="wordmark-dot">.</span></a><div className="user-menu"><span className="user-avatar">{session.user.email?.[0]?.toUpperCase() ?? 'P'}</span><span className="user-email">{session.user.email}</span><button className="icon-button" type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out"><LogOut size={15} /></button></div></header>
    <div className="workspace-layout"><aside className="side-nav"><div className="side-label">WORKSPACE</div><button className={`nav-item ${page === 'today' ? 'selected' : ''}`} type="button" onClick={() => setPage('today')}><CalendarDays size={17} /> Today <span>{pending.length}</span></button><button className={`nav-item ${page === 'evidence' ? 'selected' : ''}`} type="button" onClick={() => setPage('evidence')}><FileImage size={17} /> Evidence</button><div className="side-label second">YOUR ACCOUNT</div><button className="nav-item" type="button" onClick={onSignOut}><ShieldCheck size={17} /> Account & sign out</button><div className="side-note"><div className="side-note-icon"><Flame size={16} /></div><div><strong>Show up for today.</strong><p>Consistency starts with one promise kept.</p></div></div></aside>
      {page === 'today' ? <section className="today-view"><div className="mobile-tabs"><button className={page === 'today' ? 'active' : ''} onClick={() => setPage('today')} type="button"><CalendarDays size={15} /> Today</button><button onClick={() => setPage('evidence')} type="button"><FileImage size={15} /> Evidence</button></div><div className="today-heading"><div><div className="today-date">{dayLabel} <span>· IST</span></div><h1>Today</h1><p>A clear plan. An honest record.</p></div><button className="add-task" type="button" onClick={() => setShowCreate(true)}><Plus size={17} /> Add task</button></div>
        <div className="daily-summary"><div className="summary-main"><div className="summary-copy"><span className="summary-label">DAILY COMMITMENTS</span><strong>{completed.length}<span> / {items.length} done</span></strong><p>{items.length === 0 ? 'Start with one thing you want to follow through on.' : pending.length === 0 ? 'You kept every promise on today’s list.' : `${pending.length} ${pending.length === 1 ? 'commitment' : 'commitments'} still waiting on you.`}</p></div><div className="progress-ring" style={{ '--progress': `${progress}%` } as React.CSSProperties}><div><b>{progress}</b><small>%</small></div></div></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>
        <div className="task-section-heading"><div><h2>Commitments</h2><span>{pending.length} to do <i>·</i> {completed.length} completed</span></div><span className="sort-button"><CalendarDays size={13} /> Today</span></div>
        {error && <div className="workspace-error" role="alert">{error}</div>}
        {loading ? <div className="loading-row"><span className="loader" /> Loading your day…</div> : items.length === 0 ? <div className="empty-tasks"><div className="empty-mark"><CheckCircle2 size={23} /></div><h3>Make today intentional.</h3><p>Add a commitment. When it’s done, attach the work so the record stays honest.</p><button className="add-task empty-add" type="button" onClick={() => setShowCreate(true)}><Plus size={16} /> Create your first task</button></div> : <div className="task-list">{items.map((item) => <TaskCard key={item.id} item={item} onComplete={() => { setProofFor(item); setCameraOpen(false); selectFile(null); setDescription('') }} onEdit={() => setEditTask(item.task)} onDelete={() => void removeTask(item)} disabled={working} />)}</div>}
        <div className="record-note"><ShieldCheck size={15} /><span>Tasks only count as complete when you attach evidence. Proof is a personal record, not verification of authenticity.</span></div>
        <DailyReflection userId={session.user.id} today={today} items={items} />
        <ConsistencySummary userId={session.user.id} today={today} />
      </section> : <EvidenceGallery onToday={() => setPage('today')} />}
    </div>
    {showCreate && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false) }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="create-title"><div className="dialog-head"><div><span className="form-kicker">MAKE A COMMITMENT</span><h2 id="create-title">Add a task</h2></div><button className="icon-button" type="button" onClick={() => setShowCreate(false)} aria-label="Close"><X size={18} /></button></div><form onSubmit={(event) => void createTask(event)}><label htmlFor="task-title">What will you do?</label><input className="text-field" id="task-title" name="title" maxLength={160} placeholder="e.g. Solve two graph problems" required autoFocus /><label htmlFor="task-details">A little context <span>optional</span></label><textarea className="text-field textarea" id="task-details" name="details" maxLength={1000} placeholder="What does done look like?" /><div className="form-grid"><div><label htmlFor="task-category">Category</label><div className="select-wrap"><select id="task-category" name="category" defaultValue="coding">{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select><ChevronDown size={15} /></div></div><div><label htmlFor="task-priority">Priority</label><div className="select-wrap"><select id="task-priority" name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select><ChevronDown size={15} /></div></div></div><div className="form-grid"><div><label htmlFor="task-due">Deadline <span>optional</span></label><input className="text-field" id="task-due" name="due_time" type="time" /></div><div><label htmlFor="task-recurrence">Repeat</label><div className="select-wrap"><select id="task-recurrence" name="recurrence"><option value="once">Just today</option><option value="daily">Every day</option><option value="weekly">Every week</option></select><ChevronDown size={15} /></div></div></div><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setShowCreate(false)}>Cancel</button><button className="primary-button dialog-submit" disabled={working}>{working ? 'Saving…' : 'Add commitment'} <ArrowDown size={16} /></button></div></form></section></div>}
    {editTask && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditTask(null) }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="edit-title"><div className="dialog-head"><div><span className="form-kicker">UPDATE COMMITMENT</span><h2 id="edit-title">Edit task</h2></div><button className="icon-button" type="button" onClick={() => setEditTask(null)} aria-label="Close"><X size={18} /></button></div><form onSubmit={(event) => void saveTaskEdit(event)}><label htmlFor="edit-task-title">What will you do?</label><input className="text-field" id="edit-task-title" name="title" maxLength={160} defaultValue={editTask.title} required autoFocus /><label htmlFor="edit-task-details">A little context <span>optional</span></label><textarea className="text-field textarea" id="edit-task-details" name="details" maxLength={1000} defaultValue={editTask.details} /><div className="form-grid"><div><label htmlFor="edit-task-category">Category</label><div className="select-wrap"><select id="edit-task-category" name="category" defaultValue={editTask.category}>{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select><ChevronDown size={15} /></div></div><div><label htmlFor="edit-task-priority">Priority</label><div className="select-wrap"><select id="edit-task-priority" name="priority" defaultValue={editTask.priority}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select><ChevronDown size={15} /></div></div></div><div><label htmlFor="edit-task-due">Deadline <span>optional</span></label><input className="text-field" id="edit-task-due" name="due_time" type="time" defaultValue={editTask.due_time ?? ''} /></div><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setEditTask(null)}>Cancel</button><button className="primary-button dialog-submit" disabled={working}>{working ? 'Saving…' : 'Save changes'} <Check size={16} /></button></div></form></section></div>}
    {proofFor && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeProof() }}><section className="dialog proof-dialog" role="dialog" aria-modal="true" aria-labelledby="proof-title"><div className="dialog-head"><div><span className="form-kicker">KEEP AN HONEST RECORD</span><h2 id="proof-title">Add your proof</h2></div><button className="icon-button" type="button" onClick={closeProof} aria-label="Close"><X size={18} /></button></div><div className="proof-task"><CheckCircle2 size={17} /><span>{proofFor.task.title}</span></div><form onSubmit={(event) => void completeWithProof(event)}><label>Current photo</label>{file && previewUrl ? <><div className="file-preview"><img src={previewUrl} alt="Camera-captured evidence preview" /></div><button className="secondary-button retake-button" type="button" onClick={() => { selectFile(null); setCameraOpen(true) }}><RotateCcw size={14} /> Retake photo</button><p className="camera-help">Captured now with this device’s camera · {bytesLabel(file.size)}</p></> : cameraOpen ? <LiveCamera onCapture={(captured) => { selectFile(captured); setCameraOpen(false); setError('') }} onCancel={() => setCameraOpen(false)} /> : <div className="camera-start"><p>Take a new photo now. Choosing a file from your gallery is disabled.</p><button className="upload-box" type="button" onClick={() => { setError(''); setCameraOpen(true) }}><Camera size={22} /><strong>Open camera</strong><span>Capture a current photo to attach to this task</span></button></div>}<label htmlFor="proof-description">What did you get done? <span>optional</span></label><textarea className="text-field textarea" id="proof-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="A short note to your future self…" /><p className="upload-privacy"><ShieldCheck size={14} /> Stored privately with your task record.</p>{error && <div className="workspace-error" role="alert">{error}</div>}<div className="dialog-actions"><button className="secondary-button" type="button" onClick={closeProof}>Cancel</button><button className="primary-button dialog-submit" disabled={working || !file}>{working ? 'Saving proof…' : 'Confirm completion'} <Check size={16} /></button></div></form></section></div>}
  </main>
}

function LiveCamera({ onCapture, onCancel }: { onCapture: (photo: File) => void; onCancel: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const activeRef = useRef(false)
  const [ready, setReady] = useState(false)
  const [starting, setStarting] = useState(true)
  const [error, setError] = useState('')

  const startCamera = useCallback(async () => {
    setStarting(true)
    setReady(false)
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not provide camera access.')
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      if (!activeRef.current) { stream.getTracks().forEach((track) => track.stop()); return }
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : ''
      setError(name === 'NotAllowedError' || name === 'PermissionDeniedError'
        ? 'Camera access is blocked. Allow camera access for this site in your browser settings, then try again.'
        : 'Could not open a camera on this device. Check that a camera is connected and try again.')
      setStarting(false)
    }
  }, [])

  useEffect(() => {
    activeRef.current = true
    void startCamera()
    return () => { activeRef.current = false; streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null }
  }, [startCamera])

  function capturePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) { setError('Could not capture this photo. Please try again.'); return }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) { setError('Could not capture this photo. Please try again.'); return }
      const capturedAt = new Date()
      onCapture(new File([blob], `proof-${capturedAt.toISOString().replace(/[:.]/g, '-')}.jpg`, { type: 'image/jpeg', lastModified: capturedAt.getTime() }))
    }, 'image/jpeg', 0.9)
  }

  return <div className="camera-capture">
    {error ? <div className="camera-error" role="alert"><p>{error}</p><div><button className="secondary-button" type="button" onClick={onCancel}>Back</button><button className="secondary-button" type="button" onClick={() => void startCamera()}>Try camera again</button></div></div> : <>
      <div className="camera-stage"><video ref={videoRef} autoPlay muted playsInline onCanPlay={() => { setReady(true); setStarting(false) }} />{starting && <span className="camera-loading">Starting camera…</span>}</div>
      <div className="camera-controls"><button className="secondary-button" type="button" onClick={onCancel}>Cancel</button><button className="primary-button" type="button" disabled={!ready} onClick={capturePhoto}><Camera size={15} /> Capture photo</button></div>
    </>}
  </div>
}

type EvidenceRecord = { id: string; storage_path: string; file_name: string; mime_type: string; file_size: number; description: string; created_at: string; occurrence: { scheduled_for: string; title_snapshot: string; category_snapshot: Category } }

function DailyReflection({ userId, today, items }: { userId: string; today: string; items: Occurrence[] }) {
  const [reflection, setReflection] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function fetchReflection() {
      if (!supabase) return
      const { data, error: fetchError } = await supabase.from('daily_reflections').select('reflection').eq('user_id', userId).eq('reflection_date', today).maybeSingle()
      if (active && !fetchError) setReflection(data?.reflection ?? '')
      if (active && fetchError) setError(fetchError.message)
    }
    void fetchReflection()
    return () => { active = false }
  }, [today, userId])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setError(''); setSaved(false)
    const planned = items.map((item) => `${item.status === 'completed' ? '[DONE]' : '[OPEN]'} ${item.task.title}`).join('\n')
    const { error: saveError } = await supabase.from('daily_reflections').upsert({ user_id: userId, reflection_date: today, planned_summary: planned, reflection }, { onConflict: 'user_id,reflection_date' })
    if (saveError) setError(saveError.message)
    else setSaved(true)
    setBusy(false)
  }
  return <section className="reflection-panel"><div className="reflection-heading"><div><span className="summary-label">CLOSE THE LOOP</span><h2>Daily reality check</h2><p>What you planned beside what actually happened.</p></div><span className="reflection-day">{items.filter((item) => item.status === 'completed').length} / {items.length} done</span></div><div className="reflection-plan">{items.length ? items.map((item) => <div key={item.id} className="reflection-plan-row"><span className={`reflection-status ${item.status === 'completed' ? 'done' : ''}`}>{item.status === 'completed' ? <Check size={12} /> : <Circle size={11} />}</span><span className={item.status === 'completed' ? 'reflection-done-text' : ''}>{item.task.title}</span></div>) : <p className="reflection-no-plan">No tasks were scheduled for today.</p>}</div><form onSubmit={(event) => void save(event)}><label htmlFor="daily-reflection">What did you learn about how today went?</label><textarea id="daily-reflection" className="text-field textarea" maxLength={5000} value={reflection} onChange={(event) => { setReflection(event.target.value); setSaved(false) }} placeholder="A note for your future self…" />{error && <div className="workspace-error" role="alert">{error}</div>}<div className="reflection-actions">{saved && <span className="saved-label"><Check size={13} /> Saved privately</span>}<button className="secondary-button" disabled={busy}>{busy ? 'Saving…' : 'Save reflection'}</button></div></form></section>
}

function ConsistencySummary({ userId, today }: { userId: string; today: string }) {
  const [rows, setRows] = useState<{ scheduled_for: string; status: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function fetchActivity() {
      if (!supabase) return
      const { data, error: fetchError } = await supabase.from('task_occurrences').select('scheduled_for,status').eq('user_id', userId).lte('scheduled_for', today).order('scheduled_for').limit(10000)
      if (active) { if (fetchError) setError(fetchError.message); else setRows(data ?? []); setLoading(false) }
    }
    void fetchActivity()
    return () => { active = false }
  }, [today, userId])
  const dayCounts = new Map<string, { all: number; done: number }>()
  for (const row of rows) {
    const stat = dayCounts.get(row.scheduled_for) ?? { all: 0, done: 0 }
    if (row.status !== 'cancelled') stat.all += 1
    if (row.status === 'completed') stat.done += 1
    dayCounts.set(row.scheduled_for, stat)
  }
  const dates = Array.from({ length: 365 }, (_, index) => { const date = new Date(`${today}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() - (364 - index)); return date.toISOString().slice(0, 10) })
  const productive = (date: string) => (dayCounts.get(date)?.done ?? 0) > 0
  let current = 0
  const check = new Date(`${today}T00:00:00.000Z`)
  if (!productive(today)) check.setUTCDate(check.getUTCDate() - 1)
  while (productive(check.toISOString().slice(0, 10)) && current < 10000) { current += 1; check.setUTCDate(check.getUTCDate() - 1) }
  let longest = 0; let run = 0
  for (const date of dates) { if (productive(date)) { run += 1; longest = Math.max(longest, run) } else run = 0 }
  const week = dates.slice(-7).filter(productive).length
  const month = dates.slice(-30).filter(productive).length
  const taskTotal = rows.filter((row) => row.status === 'completed').length
  return <section className="consistency-panel"><div className="reflection-heading"><div><span className="summary-label">CONSISTENCY, OVER TIME</span><h2>Your rhythm</h2><p>Productive days are based on tasks completed with evidence.</p></div></div>{error && <div className="workspace-error" role="alert">{error}</div>}{loading ? <div className="loading-row"><span className="loader" /> Loading your history…</div> : <><div className="stats-row"><Stat label="CURRENT STREAK" value={`${current}`} suffix="days" /><Stat label="LONGEST STREAK" value={`${longest}`} suffix="days" /><Stat label="PRODUCTIVE DAYS" value={`${dates.filter(productive).length}`} suffix="this year" /><Stat label="TASKS COMPLETED" value={`${taskTotal}`} suffix="all time" /></div><div className="consistency-bars"><div><span>7 day consistency</span><strong>{Math.round(week / 7 * 100)}%</strong></div><div className="mini-track"><i style={{ width: `${week / 7 * 100}%` }} /></div><div><span>30 day consistency</span><strong>{Math.round(month / 30 * 100)}%</strong></div><div className="mini-track"><i style={{ width: `${month / 30 * 100}%` }} /></div></div><div className="heatmap-heading"><strong>Past year</strong><span>Less <i className="heat-cell level-0" /><i className="heat-cell level-1" /><i className="heat-cell level-2" /><i className="heat-cell level-3" /> More</span></div><div className="heatmap-scroll"><div className="heatmap-grid">{dates.map((date) => { const stat = dayCounts.get(date); const level = !stat?.done ? '0' : stat.done === 1 ? '1' : stat.done === 2 ? '2' : '3'; const status = stat?.all && !stat.done && date < today ? ' missed' : ''; return <span key={date} className={`heat-cell level-${level}${status}`} title={`${date}: ${stat?.done ?? 0} completed, ${stat?.all ?? 0} planned`} /> })}</div></div></>}</section>
}

function Stat({ label, value, suffix }: { label: string; value: string; suffix: string }) {
  return <div className="stat-card"><span>{label}</span><strong>{value}<small> {suffix}</small></strong></div>
}

function EvidenceGallery({ onToday }: { onToday: () => void }) {
  const [records, setRecords] = useState<(EvidenceRecord & { url: string })[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function fetchRecords() {
      if (!supabase) return
      setLoading(true); setError('')
      const { data, error: listError } = await supabase.from('evidence').select('id,storage_path,file_name,mime_type,file_size,description,created_at,occurrence:task_occurrences!inner(scheduled_for,title_snapshot,category_snapshot)').order('created_at', { ascending: false }).limit(100)
      if (listError) { if (active) { setError(listError.message); setLoading(false) }; return }
      const list = await Promise.all((data ?? []).map(async (row) => {
        const occurrence = Array.isArray(row.occurrence) ? row.occurrence[0] : row.occurrence
        const { data: signed, error: signError } = await supabase!.storage.from('proof-evidence').createSignedUrl(row.storage_path, 300)
        if (!occurrence || signError || !signed) return null
        return { ...row, occurrence: { scheduled_for: occurrence.scheduled_for, title_snapshot: occurrence.title_snapshot, category_snapshot: occurrence.category_snapshot as Category }, url: signed.signedUrl } as EvidenceRecord & { url: string }
      }))
      if (active) { setRecords(list.filter((record): record is EvidenceRecord & { url: string } => record !== null)); setLoading(false) }
    }
    void fetchRecords()
    return () => { active = false }
  }, [])
  const filtered = records.filter((record) => {
    const matchesQuery = `${record.file_name} ${record.description} ${record.occurrence.title_snapshot}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (category === 'all' || record.occurrence.category_snapshot === category) && (!from || record.occurrence.scheduled_for >= from) && (!to || record.occurrence.scheduled_for <= to)
  })
  return <section className="today-view evidence-view"><div className="mobile-tabs"><button type="button" onClick={onToday}><CalendarDays size={15} /> Today</button><button className="active" type="button"><FileImage size={15} /> Evidence</button></div><div className="today-heading"><div><div className="today-date">YOUR ACCOUNTABILITY RECORD</div><h1>Evidence</h1><p>Work you completed, with the record attached.</p></div></div><div className="gallery-tools"><label className="search-field"><Search size={16} /><input aria-label="Search evidence" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files, tasks, notes…" /></label><div className="select-wrap gallery-category"><select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><ChevronDown size={15} /></div><label className="date-filter"><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className="date-filter"><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div>{error && <div className="workspace-error" role="alert">{error}</div>}{loading ? <div className="loading-row"><span className="loader" /> Loading your evidence…</div> : filtered.length === 0 ? <div className="empty-tasks gallery-empty"><div className="empty-mark"><FileImage size={21} /></div><h3>{records.length ? 'No matching evidence.' : 'Your record starts with a task.'}</h3><p>{records.length ? 'Try changing your search or filters.' : 'When you complete a task with an attachment, it will appear here.'}</p></div> : <div className="evidence-grid">{filtered.map((record) => { const option = categories.find((entry) => entry.value === record.occurrence.category_snapshot) ?? categories[categories.length - 1]; return <article className="evidence-card" key={record.id}><a className="evidence-thumb" href={record.url} target="_blank" rel="noreferrer" aria-label={`Open ${record.file_name}`}>{record.mime_type.startsWith('image/') ? <img src={record.url} alt={record.file_name} loading="lazy" /> : <div className="pdf-thumb"><FileImage size={29} /><span>PDF</span></div>}</a><div className="evidence-info"><div className="evidence-info-top"><span className="category-tag" style={{ color: option.color, background: `${option.color}12` }}>{option.label}</span><time>{new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(`${record.occurrence.scheduled_for}T12:00:00+05:30`))}</time></div><h3>{record.occurrence.title_snapshot}</h3>{record.description && <p>{record.description}</p>}<div className="file-name">{record.file_name} · {bytesLabel(record.file_size)}</div></div></article>})}</div>}</section>
}

function TaskCard({ item, onComplete, onEdit, onDelete, disabled }: { item: Occurrence; onComplete: () => void; onEdit: () => void; onDelete: () => void; disabled: boolean }) {
  const category = categories.find((option) => option.value === item.task.category) ?? categories[categories.length - 1]
  const done = item.status === 'completed'
  const deadline = item.task.due_time ? new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(`2000-01-01T${item.task.due_time}+05:30`)) : null
  return <article className={`task-card ${done ? 'is-done' : ''}`}><div className="task-category-dot" style={{ background: category.color }} /><div className="task-content"><div className="task-title-line"><h3>{item.task.title}</h3>{item.task.priority === 'high' && <span className="priority-tag"><ArrowUp size={12} /> High</span>}{item.task.priority === 'low' && <span className="priority-tag low"><ArrowDown size={12} /> Low</span>}</div>{item.task.details && <p className="task-details">{item.task.details}</p>}<div className="task-meta"><span className="category-tag" style={{ color: category.color, background: `${category.color}12` }}>{category.label}</span>{deadline && <span className="deadline-tag"><Clock3 size={13} /> {deadline}</span>}{done && item.completed_at && <span className="done-time">Completed {new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(item.completed_at))}</span>}</div></div>{done ? <span className="completed-check" title="Completed with evidence"><Check size={17} /></span> : <div className="task-actions"><button className="complete-button" disabled={disabled} type="button" onClick={onComplete}><Circle size={16} /> Complete</button><button className="icon-button delete-button" type="button" onClick={onEdit} disabled={disabled} aria-label={`Edit ${item.task.title}`} title="Edit task"><Pencil size={14} /></button><button className="icon-button delete-button" type="button" onClick={onDelete} disabled={disabled} aria-label={`Archive ${item.task.title}`} title="Archive task"><Trash2 size={15} /></button></div>}</article>
}

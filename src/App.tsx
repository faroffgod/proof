import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles } from 'lucide-react'
import { supabase } from './lib/supabase'
import Workspace from './Workspace'

type Mode = 'signin' | 'signup' | 'reset'

const copy = {
  signin: { title: 'Welcome back.', detail: 'Pick up where you left off.', action: 'Sign in', switch: 'New to Proof?', switchAction: 'Create an account' },
  signup: { title: 'Make it count.', detail: 'A little consistency changes everything.', action: 'Create account', switch: 'Already have an account?', switchAction: 'Sign in' },
  reset: { title: 'Reset your password.', detail: 'We’ll send a secure reset link to your inbox.', action: 'Send reset link', switch: 'Remembered it?', switchAction: 'Sign in' },
}

function App() {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const text = copy[mode]

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  async function signOut() {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setError(signOutError.message)
  }

  if (session) return <Workspace session={session} onSignOut={() => void signOut()} />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!supabase) {
      setError('Connect your Supabase project to enable sign in.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
        if (authError) throw authError
        setNotice('Signed in. Your workspace is ready.')
      } else if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email, password })
        if (authError) throw authError
        setNotice(data.session ? 'Account created. Welcome to Proof.' : 'Account created. Check your email to confirm your address.')
      } else {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
        if (authError) throw authError
        setNotice('If an account exists for that address, a reset link is on its way.')
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setNotice('')
  }

  return (
    <main className="auth-shell">
      <section className="brand-panel" aria-label="Proof introduction">
        <div className="brand-top"><a className="wordmark" href="/" aria-label="Proof home"><span className="mark"><Check size={19} strokeWidth={3} /></span>proof<span className="wordmark-dot">.</span></a><span className="brand-caption">PERSONAL ACCOUNTABILITY</span></div>
        <div className="brand-message">
          <div className="eyebrow"><span className="eyebrow-dot" /> BUILT FOR FOLLOW THROUGH</div>
          <h1>Keep the promises<br />you make to <em>yourself.</em></h1>
          <p>Plan with intention. Show up. Keep a record of the work you put in.</p>
          <div className="principle"><span>PLAN</span><i /><span>EXECUTE</span><i /><span>PROVE</span><i /><span>GROW</span></div>
        </div>
        <div className="brand-bottom"><div className="orbit"><Sparkles size={16} /></div><p>Your effort, made visible.</p><span>01 / 04</span></div>
        <div className="brand-glow" />
      </section>

      <section className="form-panel" aria-label="Account access">
        <div className="mobile-wordmark"><span className="mark"><Check size={19} strokeWidth={3} /></span>proof<span className="wordmark-dot">.</span></div>
        <div className="auth-card">
          <div className="form-heading"><div className="form-kicker"><LockKeyhole size={14} /> YOUR PRIVATE WORKSPACE</div><h2>{text.title}</h2><p>{text.detail}</p></div>
          <form onSubmit={submit}>
            <label htmlFor="email">Email address</label>
            <div className="field"><Mail size={17} /><input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            {mode !== 'reset' && <><div className="password-label"><label htmlFor="password">Password</label>{mode === 'signin' && <button type="button" className="text-button" onClick={() => switchMode('reset')}>Forgot password?</button>}</div><div className="field"><LockKeyhole size={17} /><input id="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="reveal" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></>}
            {error && <div className="feedback error" role="alert">{error}</div>}
            {notice && <div className="feedback success" role="status">{notice}</div>}
            <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Please wait…' : text.action}<ArrowRight size={17} /></button>
          </form>
          <div className="switch-mode">{text.switch} <button type="button" onClick={() => switchMode(mode === 'signup' ? 'signin' : 'signup')}>{text.switchAction}</button></div>
          <div className="privacy-note"><ShieldCheck size={15} /><span>Your work and evidence are private to your account.</span></div>
        </div>
        <footer className="form-footer"><span>PROOF · YOUR WORK, ON RECORD</span><span>IST · UTC +05:30</span></footer>
      </section>
    </main>
  )
}

export default App

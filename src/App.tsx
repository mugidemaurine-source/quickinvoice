import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import Invoices from './Invoices';

type Business = { id: string; name: string; plan: string; currency: string };

function Auth() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [msg, setMsg] = useState('');

  async function submit() {
    setMsg('');
    const { error } =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    if (error) setMsg(error.message);
    else if (mode === 'signup')
      setMsg('Account created. If asked, confirm your email, then log in.');
  }

  return (
    <div className="card">
      <h1>{mode === 'login' ? 'Log in' : 'Create account'}</h1>
      <input
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        type="password"
        placeholder="Password (6+ characters)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button onClick={submit}>
        {mode === 'login' ? 'Log in' : 'Sign up'}
      </button>
      <p
        className="link"
        onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
      >
        {mode === 'login'
          ? 'New here? Create an account'
          : 'Have an account? Log in'}
      </p>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

function BusinessSetup({
  userId,
  onDone,
}: {
  userId: string;
  onDone: (b: Business) => void;
}) {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [msg, setMsg] = useState('');

  async function save() {
    if (!name.trim()) return setMsg('Enter your business name');
    const { data, error } = await supabase
      .from('businesses')
      .insert({ owner_id: userId, name, currency })
      .select()
      .single();
    if (error) setMsg(error.message);
    else onDone(data as Business);
  }

  return (
    <div className="card">
      <h1>Set up your business</h1>
      <input
        placeholder="Business name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        placeholder="Currency (USD, UGX, KES...)"
        value={currency}
        onChange={(e) => setCurrency(e.target.value.toUpperCase())}
      />
      <button onClick={save}>Continue</button>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) =>
      setSession(s)
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setBusiness(null);
      setLoading(false);
      return;
    }
    supabase
      .from('businesses')
      .select('id,name,plan,currency')
      .eq('owner_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        setBusiness(data as Business | null);
        setLoading(false);
      });
  }, [session]);

  if (loading) return <p className="center">Loading...</p>;
  if (!session) return <Auth />;
  if (!business)
    return <BusinessSetup userId={session.user.id} onDone={setBusiness} />;
  return (
    <div className="wide">
      <div className="topbar">
        <b>{business.name}</b>
        <span className="hint">Plan: {business.plan}</span>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>
          Log out
        </button>
      </div>
      <Invoices business={business} />
    </div>
  );
}

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [signUpSubmitted, setSignUpSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });

      if (error) {
        setError(error.message);
      } else {
        setSignUpSubmitted(true);
      }
      setLoading(false);
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        if (error.message?.toLowerCase().includes('email not confirmed')) {
          setError('Your email is not confirmed yet. Please check your inbox and click the verification link, then log in.');
        } else {
          setError(error.message);
        }
        setLoading(false);
      } else {
        navigate('/dashboard');
      }
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-primary)' }}>
      {/* Left side: branding/image */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '60px', background: 'linear-gradient(135deg, var(--bg-surface) 0%, var(--bg-primary) 100%)', borderRight: '1px solid var(--border-light)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '40px' }}>
          <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: 'var(--accent-emerald)', boxShadow: '0 0 20px var(--accent-emerald)' }}></div>
          <span style={{ fontSize: '32px', fontWeight: 'bold', letterSpacing: '1px', color: 'var(--text-primary)' }}>CloseIQ</span>
        </div>
        <h1 style={{ fontSize: '48px', fontWeight: '800', lineHeight: '1.1', marginBottom: '24px', background: 'linear-gradient(to right, #f8fafc, #94a3b8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          Master Every<br/>Sales Conversation.
        </h1>
        <p style={{ fontSize: '18px', color: 'var(--text-secondary)', maxWidth: '400px', lineHeight: '1.6' }}>
          Access your sales analytics, customize playbooks, and review your performance across all calls.
        </p>
      </div>

      {/* Right side: login form */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
        <div className="glass-panel" style={{ width: '100%', maxWidth: '420px', padding: '40px' }}>
          {signUpSubmitted ? (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div style={{ fontSize: '48px', marginBottom: '16px' }}>✉️</div>
              <h2 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '12px', color: 'var(--text-primary)' }}>Verify Your Email</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
                We sent a confirmation link to <strong style={{ color: 'var(--text-primary)' }}>{email}</strong>. 
                Please click the link in your email to activate your account.
              </p>
              <button 
                onClick={() => { setSignUpSubmitted(false); setIsSignUp(false); }}
                style={{
                  padding: '12px 24px',
                  background: 'var(--accent-indigo)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                Back to Sign In →
              </button>
            </div>
          ) : (
            <>
              <h2 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '8px', color: 'var(--text-primary)' }}>
                {isSignUp ? 'Create an Account' : 'Welcome Back'}
              </h2>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '32px', fontSize: '15px' }}>
                {isSignUp ? 'Sign up with your organization email.' : 'Sign in with your organization email.'}
              </p>

              <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>Work Email</label>
                  <input 
                    type="email" 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    required
                    style={{
                      padding: '12px 16px',
                      background: 'rgba(0,0,0,0.2)',
                      border: '1px solid var(--border-medium)',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '15px',
                      outline: 'none',
                      transition: 'border-color 0.2s'
                    }}
                    onFocus={(e) => e.target.style.borderColor = 'var(--accent-indigo)'}
                    onBlur={(e) => e.target.style.borderColor = 'var(--border-medium)'}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>Password</label>
                  <input 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    style={{
                      padding: '12px 16px',
                      background: 'rgba(0,0,0,0.2)',
                      border: '1px solid var(--border-medium)',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '15px',
                      outline: 'none',
                      transition: 'border-color 0.2s'
                    }}
                    onFocus={(e) => e.target.style.borderColor = 'var(--accent-indigo)'}
                    onBlur={(e) => e.target.style.borderColor = 'var(--border-medium)'}
                  />
                </div>

                {error && (
                  <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', color: '#ef4444', fontSize: '13px', lineHeight: '1.5' }}>
                    ⚠️ {error}
                  </div>
                )}

                <button 
                  type="submit" 
                  disabled={loading}
                  style={{
                    marginTop: '8px',
                    padding: '14px',
                    background: 'linear-gradient(135deg, var(--accent-indigo), var(--accent-purple))',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    cursor: loading ? 'wait' : 'pointer',
                    transition: 'opacity 0.2s',
                    opacity: loading ? 0.7 : 1
                  }}
                >
                  {loading ? 'Processing...' : (isSignUp ? 'Sign Up' : 'Sign In')}
                </button>
                
                <div style={{ textAlign: 'center', marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => { setIsSignUp(!isSignUp); setError(''); }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      fontSize: '13px',
                      cursor: 'pointer',
                      textDecoration: 'underline'
                    }}
                  >
                    {isSignUp ? 'Already have an account? Sign In' : 'Need an account? Sign Up'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Login;

import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { isValidEmail } from '../shared/rules.ts';
import type { AuthSessionResponse, UserRole } from '../shared/types.ts';
import { Avatar } from '../components/ui/Avatar.tsx';

interface LoginPageProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
}

const DEMO_ROLES: Array<{
  role: UserRole;
  name: string;
  title: string;
  scope: string;
  avatar: string;
}> = [
  {
    role: 'ADMIN',
    name: 'Maya Lin',
    title: 'VP of People',
    scope: 'Full org access, employee setup & approvals',
    avatar: '/src/assets/images/avatar_maya_lin_1798724998977.jpg',
  },
  {
    role: 'MANAGER',
    name: 'David Chen',
    title: 'Engineering Manager',
    scope: 'Direct team directory & leave approvals',
    avatar: '/src/assets/images/avatar_david_chen_1798724998801.jpg',
  },
  {
    role: 'EMPLOYEE',
    name: 'Sarah Jenkins',
    title: 'Senior Product Designer',
    scope: 'Personal profile, balances & time-off requests',
    avatar: '/src/assets/images/avatar_sarah_jenkins_1798724998716.jpg',
  },
];

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingRole, setLoadingRole] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDemoClick(role: UserRole) {
    setError(null);
    setLoadingRole(role);
    try {
      const session = await api.demoSignIn(role);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start demo session.');
    } finally {
      setLoadingRole(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();

    if (mode === 'register') {
      if (!trimmedFirst || !trimmedLast) {
        setError('Please enter both your first and last name.');
        return;
      }
      if (!isValidEmail(trimmedEmail)) {
        setError('Please enter a valid email address (for example, name@company.com).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
    } else if (!isValidEmail(trimmedEmail) || !password) {
      setError('Please enter your work email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const session =
        mode === 'login'
          ? await api.login(trimmedEmail, password)
          : await api.register({
              firstName: trimmedFirst,
              lastName: trimmedLast,
              email: trimmedEmail,
              password,
              jobTitle: jobTitle.trim(),
            });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-10 sm:px-6">
      <main className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xs p-6 sm:p-8 space-y-7">
        <div className="space-y-4">
          <div className="text-sm font-semibold tracking-tight text-[#0F172A]">Pro HR</div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {mode === 'login' ? 'Sign in to Pro HR' : 'Create your employee account'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'login'
                ? 'Choose a workspace role below to preview instantly, or sign in with your registered email.'
                : 'New accounts receive an Employee profile and standard annual leave balances.'}
            </p>
          </div>
        </div>

          {/* Segmented mode switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-first-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                      First name
                    </label>
                    <input
                      id="auth-first-name"
                      type="text"
                      required
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        setError(null);
                      }}
                      placeholder="Jordan"
                      className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-last-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Last name
                    </label>
                    <input
                      id="auth-last-name"
                      type="text"
                      required
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value);
                        setError(null);
                      }}
                      placeholder="Rivera"
                      className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-job-title" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Job title <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="auth-job-title"
                    type="text"
                    autoComplete="organization-title"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Product Analyst"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Work email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="you@company.com"
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter password'}
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="h-9 w-9 absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {mode === 'register' && (
                <p className="mt-1 text-xs text-slate-500">
                  Use at least 8 characters.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || loadingRole !== null}
              className="w-full h-11 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>

          {/* Demo Role Switcher */}
          <div className="pt-6 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-3">
              Explore workspace with a role
            </p>
            <div className="space-y-2">
              {DEMO_ROLES.map((item) => {
                const [first, last] = item.name.split(' ');
                const isBusy = loadingRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    disabled={loadingRole !== null || submitting}
                    onClick={() => handleDemoClick(item.role)}
                    className="w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 transition-colors text-left disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Avatar firstName={first} lastName={last} src={item.avatar} size="md" decorative />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-slate-900 truncate">{item.name}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-xs font-medium text-blue-700 whitespace-nowrap">
                          {item.role === 'ADMIN' ? 'Admin' : item.role === 'MANAGER' ? 'Manager' : 'Employee'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{item.scope}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    {isBusy && <span className="sr-only">Signing in...</span>}
                  </button>
                );
              })}
            </div>
          </div>
      </main>
    </div>
  );
}

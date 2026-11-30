import { useMutation } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  api,
  ApiError,
  AuthCard,
  Checkbox,
  Field,
  FormError,
  LockIcon,
  MailIcon,
  errorMessage,
  useAuth,
  type Problem,
  type Session,
} from '@fleetos/web-kit';
import { resetSignedOutFlag } from '../signedOut';

interface MfaProblem extends Problem {
  mfaToken?: string;
}

interface SetupInfo {
  otpauthUri: string;
  secret: string;
}

type Step =
  | { kind: 'credentials'; notice?: string }
  | ({ kind: 'setup'; mfaToken: string } & SetupInfo)
  | { kind: 'recovery'; codes: string[] }
  | { kind: 'code'; mfaToken: string };

type LoginResult =
  | { kind: 'session'; session: Session }
  | Exclude<Step, { kind: 'credentials' | 'recovery' }>;

const RESTART_NOTICE =
  'That sign-in expired. Enter your email and password to start again.';

function mfaTokenOf(error: ApiError): string | undefined {
  return (error.problem as MfaProblem | null)?.mfaToken;
}

function isCode(error: Error, code: string): boolean {
  return error instanceof ApiError && error.problem?.code === code;
}

/** Message for a failed MFA call; the field-level wording for a wrong code. */
function mfaErrorMessage(error: Error | null, recovery = false): string | null {
  if (!error) return null;
  if (isCode(error, 'INVALID_MFA_CODE'))
    return recovery
      ? 'That recovery code is not valid, or it was already used.'
      : 'That code is not right. Check your authenticator app and try again.';
  return errorMessage(error);
}

function QrCode({ uri }: { uri: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(uri, { margin: 1, width: 200 })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [uri]);
  if (!src) return <div className="qr qr--empty" aria-hidden="true" />;
  return (
    <img
      className="qr"
      src={src}
      width="200"
      height="200"
      alt="QR code for your authenticator app"
    />
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState<boolean>(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard blocked: the text stays selectable on screen.
    }
  }
  return (
    <button type="button" className="btn-small" onClick={() => void copy()}>
      {copied ? 'Copied' : label}
    </button>
  );
}

function Credentials({
  notice,
  onStep,
  onSession,
}: {
  notice?: string;
  onStep: (step: Step) => void;
  onSession: (session: Session) => void;
}) {
  const { client } = useAuth();
  const login = useMutation({
    mutationFn: async (body: {
      email: string;
      password: string;
    }): Promise<LoginResult> => {
      try {
        const session = await api<Session>('/v1/auth/login', {
          method: 'POST',
          body: { ...body, client },
        });
        return { kind: 'session', session };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          const mfaToken = mfaTokenOf(error);
          const code = error.problem?.code;
          if (mfaToken && code === 'MFA_SETUP_REQUIRED') {
            const setup = await api<SetupInfo>('/v1/auth/mfa/setup', {
              method: 'POST',
              body: { mfaToken },
            });
            return { kind: 'setup', mfaToken, ...setup };
          }
          if (mfaToken && code === 'MFA_REQUIRED')
            return { kind: 'code', mfaToken };
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.kind === 'session') onSession(result.session);
      else onStep(result);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    login.mutate({
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
    });
  }

  return (
    <AuthCard title="Admin sign in" subtitle="FleetOS platform administration.">
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={onSubmit} noValidate>
        <FormError error={login.error} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          icon={<MailIcon />}
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          icon={<LockIcon />}
          required
        />
        <button type="submit" className="btn" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthCard>
  );
}

/** Controlled 6-digit (or recovery) code form shared by setup confirm and verify. */
function CodeForm({
  label,
  recovery = false,
  pending,
  error,
  submitLabel,
  onSubmit,
}: {
  label: string;
  recovery?: boolean;
  pending: boolean;
  error: Error | null;
  submitLabel: string;
  onSubmit: (value: string) => void;
}) {
  const [local, setLocal] = useState<string | undefined>(undefined);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get('code') ?? '');
    const value = recovery ? raw.trim() : raw.replace(/\s/g, '');
    if (!recovery && !/^\d{6}$/.test(value)) {
      setLocal('Enter the 6-digit code.');
      return;
    }
    if (recovery && !value) {
      setLocal('Enter a recovery code.');
      return;
    }
    setLocal(undefined);
    onSubmit(value);
  }
  const message = mfaErrorMessage(error, recovery);
  return (
    <form onSubmit={submit} noValidate>
      {message && (
        <p className="alert" role="alert">
          {message}
        </p>
      )}
      <Field
        label={label}
        name="code"
        type="text"
        icon={<LockIcon />}
        autoComplete={recovery ? 'off' : 'one-time-code'}
        inputMode={recovery ? undefined : 'numeric'}
        maxLength={recovery ? 40 : 7}
        autoFocus
        required
        error={local}
      />
      <button type="submit" className="btn" disabled={pending}>
        {pending ? 'Checking…' : submitLabel}
      </button>
    </form>
  );
}

function Setup({
  step,
  onStep,
}: {
  step: Extract<Step, { kind: 'setup' }>;
  onStep: (step: Step) => void;
}) {
  const confirm = useMutation({
    mutationFn: (code: string) =>
      api<{ recoveryCodes: string[] }>('/v1/auth/mfa/confirm', {
        method: 'POST',
        body: { mfaToken: step.mfaToken, code },
      }),
    onSuccess: ({ recoveryCodes }) =>
      onStep({ kind: 'recovery', codes: recoveryCodes }),
    onError: (error) => {
      if (isCode(error, 'MFA_TOKEN_INVALID'))
        onStep({ kind: 'credentials', notice: RESTART_NOTICE });
    },
  });
  return (
    <AuthCard
      title="Set up two-step sign-in"
      subtitle="Admin accounts need an authenticator app. Scan the code, then enter the 6-digit code it shows."
      icon={<LockIcon />}
    >
      <div className="setup">
        <QrCode uri={step.otpauthUri} />
        <p className="hint">Cannot scan? Enter this key in your app.</p>
        <div className="secret-row">
          <input
            className="secret"
            readOnly
            value={step.secret}
            aria-label="Setup key"
            onFocus={(event) => event.currentTarget.select()}
          />
          <CopyButton text={step.secret} label="Copy" />
        </div>
      </div>
      <CodeForm
        label="6-digit code"
        pending={confirm.isPending}
        error={confirm.error}
        submitLabel="Confirm"
        onSubmit={(code) => confirm.mutate(code)}
      />
    </AuthCard>
  );
}

function RecoveryCodes({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const [saved, setSaved] = useState<boolean>(false);
  return (
    <AuthCard
      title="Save your recovery codes"
      subtitle="Each code works once if you lose your authenticator. They are shown only now."
      icon={<LockIcon />}
    >
      <ul className="codes" aria-label="Recovery codes">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <CopyButton text={codes.join('\n')} label="Copy all codes" />
      <Checkbox
        name="saved"
        label="I have saved these"
        checked={saved}
        onChange={(event) => setSaved(event.target.checked)}
      />
      <button type="button" className="btn" disabled={!saved} onClick={onDone}>
        Continue
      </button>
    </AuthCard>
  );
}

function Verify({
  mfaToken,
  onStep,
  onSession,
}: {
  mfaToken: string;
  onStep: (step: Step) => void;
  onSession: (session: Session) => void;
}) {
  const [useRecovery, setUseRecovery] = useState<boolean>(false);
  const verify = useMutation({
    mutationFn: (value: string) =>
      api<Session>('/v1/auth/mfa/verify', {
        method: 'POST',
        body: useRecovery
          ? { mfaToken, recoveryCode: value }
          : { mfaToken, code: value },
      }),
    onSuccess: onSession,
    onError: (error) => {
      if (isCode(error, 'MFA_TOKEN_INVALID'))
        onStep({ kind: 'credentials', notice: RESTART_NOTICE });
    },
  });
  return (
    <AuthCard
      title={useRecovery ? 'Use a recovery code' : 'Enter your code'}
      subtitle={
        useRecovery
          ? 'Enter one of the recovery codes you saved. Each works once.'
          : 'Open your authenticator app and enter the 6-digit code.'
      }
      icon={<LockIcon />}
    >
      <CodeForm
        key={useRecovery ? 'recovery' : 'code'}
        label={useRecovery ? 'Recovery code' : '6-digit code'}
        recovery={useRecovery}
        pending={verify.isPending}
        error={verify.error}
        submitLabel="Verify"
        onSubmit={(value) => verify.mutate(value)}
      />
      <p className="auth-alt-inline">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            verify.reset();
            setUseRecovery((v) => !v);
          }}
        >
          {useRecovery
            ? 'Use my authenticator app'
            : 'Use a recovery code instead'}
        </button>
      </p>
    </AuthCard>
  );
}

/** Admin sign in: password, then TOTP (with first-time setup and recovery codes). */
export function SignIn() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const { state } = useLocation() as { state: { notice?: string } | null };
  const [step, setStep] = useState<Step>({
    kind: 'credentials',
    notice: state?.notice,
  });

  function onSession(session: Session) {
    resetSignedOutFlag();
    signIn(session);
    void navigate('/operators', { replace: true });
  }

  switch (step.kind) {
    case 'credentials':
      return (
        <Credentials
          notice={step.notice}
          onStep={setStep}
          onSession={onSession}
        />
      );
    case 'setup':
      return <Setup step={step} onStep={setStep} />;
    case 'recovery':
      return (
        <RecoveryCodes
          codes={step.codes}
          onDone={() =>
            setStep({
              kind: 'credentials',
              notice: 'Two-step sign-in is set up. Sign in again to continue.',
            })
          }
        />
      );
    case 'code':
      return (
        <Verify
          mfaToken={step.mfaToken}
          onStep={setStep}
          onSession={onSession}
        />
      );
  }
}

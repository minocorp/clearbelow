import { type FormEvent, useState } from "react";
import { Field } from "@/components/Field";
import { Sheet } from "@/components/Sheet";
import { signInWithEmail, signUpWithEmail } from "@/lib/amplify";
import type { AuthUser } from "@/lib/types";

const MIN_PASSWORD = 8;
const MODES = { signIn: "Sign in", signUp: "Create account" } as const;

type Mode = keyof typeof MODES;
type Problems = { email?: string; password?: string };

function findProblems(mode: Mode, email: string, password: string): Problems {
  return {
    ...(!/^\S+@\S+\.\S+$/.test(email.trim()) && { email: "Enter an email address, such as name@plant.com." }),
    ...(!password && { password: "Enter your password." }),
    ...(mode === "signUp" && password.length < MIN_PASSWORD && { password: `Use at least ${MIN_PASSWORD} characters.` }),
  };
}

interface AuthDialogProps {
  purpose: string;
  onSignedIn: (user: AuthUser) => void;
  onClose: () => void;
}

export function AuthDialog({ purpose, onSignedIn, onClose }: AuthDialogProps) {
  const [mode, setMode] = useState<Mode>("signIn");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = findProblems(mode, email, password);
    setProblems(found);
    setError(null);
    if (Object.keys(found).length > 0) return;
    setSending(true);
    try {
      const result = await (mode === "signIn" ? signInWithEmail(email, password) : signUpWithEmail(email, password, name));
      if (result.user) {
        onSignedIn(result.user);
        return;
      }
      setError(result.error ?? "The account has no active session. Try signing in.");
    } catch {
      setError("The sign-in service did not answer. Try again.");
    }
    setSending(false);
  };

  return (
    <Sheet title={MODES[mode]} placement="center" compact onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4 p-4">
        <p className="text-muted">{purpose}</p>
        <div className="grid grid-cols-2 border border-rule">
          {(Object.keys(MODES) as Mode[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                setProblems({});
                setError(null);
              }}
              className={`px-2 py-1.5 text-[12px] first:border-r first:border-rule ${mode === id ? "bg-row text-ink" : "text-muted hover:text-ink"}`}
            >
              {MODES[id]}
            </button>
          ))}
        </div>
        {mode === "signUp" && (
          <Field label="Name (optional)">
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="Email" problem={problems.email}>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" problem={problems.password}>
          <input
            type="password"
            autoComplete={mode === "signIn" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error && <p role="alert" className="border border-[#6b2226] bg-[#2a1013] px-3 py-2">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={sending}>
          {sending ? "One moment" : MODES[mode]}
        </button>
      </form>
    </Sheet>
  );
}

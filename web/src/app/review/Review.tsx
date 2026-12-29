"use client";

import { createClient, type Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { formatArea, formatDate } from "@/lib/format";
import { BASE, MAIN_SITE } from "@/lib/site";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// A link from an email puts its result after the #. Read it before the client clears it.
const link = new URLSearchParams(typeof window === "undefined" ? "" : window.location.hash.slice(1));
const fromResetEmail = link.get("type") === "recovery";
const linkFailed = link.has("error");

const db = url && key ? createClient(url, key) : null;

type Status = "open" | "confirmed" | "dismissed";
type Flag = {
  id: number;
  rule: string;
  value: number;
  status: Status;
  lakes: { name: string; slug: string };
  observations: { acquired_at: string; area_m2: number };
};

const RULES: Record<string, string> = { growth: "Grew", shrinkage: "Shrank", new_water: "New water" };
const ACTIONS: Record<Status, [Status, string][]> = {
  open: [
    ["confirmed", "Confirm"],
    ["dismissed", "Dismiss"],
  ],
  confirmed: [["open", "Reopen"]],
  dismissed: [["open", "Reopen"]],
};
const button =
  "cursor-pointer rounded-md border border-line bg-card px-3 py-1.5 hover:border-lake disabled:opacity-50";
const field = "mt-1 block w-full rounded-md border border-line bg-card px-3 py-2";
const primary = "cursor-pointer rounded-md bg-lake px-4 py-2 font-semibold text-white";

function ChangePassword() {
  const [message, setMessage] = useState("");
  async function submit(form: FormData) {
    const password = String(form.get("new-password"));
    if (password !== form.get("repeat-password")) {
      setMessage("The two passwords are different. Type them again.");
      return;
    }
    const { error } = await db!.auth.updateUser({ password });
    setMessage(error ? `The password was not changed: ${error.message}` : "Your password is changed.");
  }
  return (
    <details className="mt-8" open={fromResetEmail}>
      <summary className="cursor-pointer text-lake">Change password</summary>
      <form action={submit} className="mt-4 max-w-sm space-y-4">
        {[
          ["new-password", "New password, at least 10 characters"],
          ["repeat-password", "New password again"],
        ].map(([name, label]) => (
          <label key={name} className="block">
            {label}
            <input
              name={name}
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              className={field}
            />
          </label>
        ))}
        <button className={primary}>Change password</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}

function SignIn() {
  const [message, setMessage] = useState(
    linkFailed ? "That link has expired or was already used. For a new one, type your email and choose “Forgot password”." : "",
  );
  const [email, setEmail] = useState("");
  async function submit(form: FormData) {
    const { error } = await db!.auth.signInWithPassword({
      email,
      password: String(form.get("password")),
    });
    setMessage(error ? "That email and password did not work. Check both and try again." : "");
  }
  async function sendReset() {
    if (!email) {
      setMessage("Type your email first.");
      return;
    }
    const { error } = await db!.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${BASE}/review`,
    });
    setMessage(
      error
        ? "The email could not be sent. Wait an hour and try again."
        : "If this email has an account, a link to set a new password is on its way.",
    );
  }
  return (
    <form action={submit} className="mt-8 max-w-sm space-y-4">
      <label className="block">
        Email
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
      </label>
      <label className="block">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={field} />
      </label>
      <button className={primary}>Sign in</button>
      <button type="button" onClick={sendReset} className="link ml-4 cursor-pointer">
        Forgot password
      </button>
      <p role="alert">{message}</p>
    </form>
  );
}

function Flags({ session }: { session: Session }) {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [problem, setProblem] = useState("");
  const admin = session.user.app_metadata.role === "admin";

  const load = useCallback(async () => {
    const { data, error } = await db!
      .from("flags")
      .select("id,rule,value,status,lakes(name,slug),observations(acquired_at,area_m2)")
      .order("id", { ascending: false })
      .overrideTypes<Flag[], { merge: false }>();
    if (error) setProblem("The list could not be loaded. Reload the page to try again.");
    else setFlags(data);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    if (admin) load();
  }, [admin, load]);

  async function review(flag: Flag, status: Status) {
    const { error } = await db!.from("flags").update({ status }).eq("id", flag.id);
    setProblem(error ? "That change was not saved. Try again." : "");
    await load();
  }

  return (
    <div className="mt-8">
      <p className="flex flex-wrap items-center justify-between gap-3">
        Signed in as {session.user.email}
        <button type="button" className={button} onClick={() => db!.auth.signOut()}>
          Sign out
        </button>
      </p>
      {fromResetEmail && <ChangePassword />}
      <p role="alert">{problem}</p>
      {!admin && <p className="mt-6">This account is not allowed to review changes.</p>}
      {admin && flags?.length === 0 && <p className="mt-6">Nothing to review.</p>}
      <ul className="mt-6 space-y-3">
        {flags?.map((f) => (
          <li
            key={f.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-card p-4"
          >
            <div>
              <a href={`${BASE}/lakes/${f.lakes.slug}`} className="link font-semibold">
                {f.lakes.name}
              </a>
              <p>
                {RULES[f.rule]} by {formatArea(Math.abs(f.value) / 1e6)} km² to{" "}
                {formatArea(f.observations.area_m2 / 1e6)} km² on {formatDate(f.observations.acquired_at)}
              </p>
              <p className="text-muted">{f.status === "open" ? "Not reviewed" : f.status === "confirmed" ? "Confirmed" : "Dismissed"}</p>
            </div>
            <div className="flex gap-2">
              {ACTIONS[f.status].map(([status, label]) => (
                <button key={status} type="button" className={button} onClick={() => review(f, status)}>
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {!fromResetEmail && <ChangePassword />}
    </div>
  );
}

export function Review() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  if (!db) {
    return (
      <p className="mt-8">
        This copy of the site has no sign in. Reviews are done on the main site:{" "}
        <a href={`${MAIN_SITE}/review`} className="link">
          open the review page there
        </a>
        .
      </p>
    );
  }
  if (session === undefined) return <p className="mt-8">Loading…</p>;
  return session ? <Flags session={session} /> : <SignIn />;
}

"""Check who can read and review flags, through the real login and API of a local Supabase."""

import os
import secrets

import requests

URL, PUBLIC, SECRET = (
    os.environ[k] for k in ("API_URL", "PUBLISHABLE_KEY", "SECRET_KEY")
)


def call(method, path, key=PUBLIC, token=None, **options):
    headers = {"apikey": key, "Prefer": "return=representation"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return requests.request(method, URL + path, headers=headers, timeout=30, **options)


def sign_in(role):
    """Make a throwaway user and log in as them."""
    email, password = (
        f"{role}-{secrets.token_hex(4)}@example.test",
        secrets.token_urlsafe(16),
    )
    user = {"email": email, "password": password, "email_confirm": True,
            "app_metadata": {"role": role}}  # fmt: skip
    call("POST", "/auth/v1/admin/users", key=SECRET, json=user).raise_for_status()
    login = {"email": email, "password": password}
    reply = call("POST", "/auth/v1/token?grant_type=password", json=login)
    reply.raise_for_status()
    return reply.json()["access_token"]


def check(name, passed):
    print("ok  " if passed else "FAIL", name)
    if not passed:
        raise SystemExit(1)


FLAGS = "/rest/v1/flags?select=id,rule,value,status,lakes(name,slug),observations(acquired_at,area_m2)"
admin, visitor = sign_in("admin"), sign_in("visitor")
check(
    "the public can read observations",
    call("GET", "/rest/v1/observations?limit=1").json(),
)
check("the public cannot read flags", not call("GET", FLAGS).ok)
check("a normal account sees no flags", call("GET", FLAGS, token=visitor).json() == [])
flags = call("GET", FLAGS, token=admin).json()
check(f"an admin sees the {len(flags)} flags with lake and area",
      flags and all(f["lakes"]["name"] and f["observations"]["area_m2"] for f in flags))  # fmt: skip
one = f"/rest/v1/flags?id=eq.{flags[0]['id']}"
check("a normal account cannot review",
      call("PATCH", one, token=visitor, json={"status": "confirmed"}).json() == [])  # fmt: skip
done = call("PATCH", one + "&select=status,reviewed_by,reviewed_at", token=admin,
            json={"status": "confirmed"}).json()[0]  # fmt: skip
check("an admin's review is saved with their name",
      done["status"] == "confirmed" and done["reviewed_by"] and done["reviewed_at"])  # fmt: skip
check("an admin cannot change a flag's value",
      not call("PATCH", one, token=admin, json={"value": 1}).ok)  # fmt: skip
call("PATCH", one, token=admin, json={"status": "open"})
runs = call("GET", "/rest/v1/pipeline_runs?select=status", token=admin).json()
check("upload runs are recorded", {"status": "ok"} in runs)

import json
import re
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "output"
TYPES = ["OK", "LATE", "EXCUSED"]
TOKEN_LENGTH = 16
ID_LENGTH = 8
ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


class AttendanceError(Exception):
    pass


def random_string(length):
    return "".join(secrets.choice(ALPHABET) for _ in range(length))


def run(main):
    try:
        main()
    except AttendanceError as error:
        sys.exit(f"Error: {error}")


def claim_prefix():
    return read_config("SITE_URL").rstrip("/") + "/claim/?t="


def read_config(name):
    text = (ROOT / "config.js").read_text(encoding="utf-8")
    match = re.search(rf"\b{name}\s*=\s*(['\"`])(.*?)\1", text)
    if not match or not match[2] or "YOUR_" in match[2]:
        raise AttendanceError(f"Set {name} in config.js first.")
    return match[2]


def read_admin_key():
    path = ROOT / ".env"
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    match = re.search(r"^\s*ADMIN_KEY\s*=\s*(.+?)\s*$", text, re.MULTILINE)
    key = match[1].strip("'\"") if match else ""
    if not key or key.startswith("replace-with"):
        raise AttendanceError("Set ADMIN_KEY in .env first (see .env.example).")
    return key


def call_admin(action, **params):
    body = {**params, "action": action, "adminKey": read_admin_key()}
    request = urllib.request.Request(
        read_config("APPS_SCRIPT_URL"),
        data=json.dumps(body).encode(),
        headers={"Content-Type": "text/plain;charset=utf-8"},
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            reply = json.load(response)
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise AttendanceError(f"Could not get an answer from Apps Script: {error}") from error
    if not reply["ok"]:
        raise AttendanceError(reply["error"]["message"])
    return reply["data"]


def output_path(name):
    OUTPUT.mkdir(exist_ok=True)
    return OUTPUT / re.sub(r"[^\w.-]+", "_", name)

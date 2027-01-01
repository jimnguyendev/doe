"""Give a request the header X-Signing-Key: {{signing_key}}. The key itself is never sent.

Signed is TIMESTAMP.METHOD.PATH.BODY, sent as X-Timestamp and X-Signature. Change `signed` to what
your server expects.
"""
import hashlib
import hmac
import json
import sys
import time
from urllib.parse import urlsplit

KEY_HEADER = "x-signing-key"


def signed(stamp, request):
    url = urlsplit(request["url"])
    path = (url.path or "/") + ("?" + url.query if url.query else "")
    return f"{stamp}.{request['method']}.{path}.{request['body'].get('text', '')}"


def sign(request):
    key = next((h["value"] for h in request["headers"] if h["name"].lower() == KEY_HEADER), None)
    if key is None:
        return {"request": request}
    if request["body"]["type"] not in ("none", "json", "text"):
        return {"stop": f"A body of type {request['body']['type']} cannot be signed here. Use JSON or text."}
    stamp = str(int(time.time()))
    mac = hmac.new(key.encode(), signed(stamp, request).encode(), hashlib.sha256)
    kept = [h for h in request["headers"] if h["name"].lower() != KEY_HEADER]
    kept.append({"name": "X-Timestamp", "value": stamp})
    kept.append({"name": "X-Signature", "value": mac.hexdigest()})
    return {"request": {"headers": kept}}


for line in sys.stdin:
    call = json.loads(line)
    print(json.dumps({"id": call["id"], **sign(call["request"])}), flush=True)

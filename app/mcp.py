"""MCP server for AI assistants (FM-101): FileMill's tools for Claude, Copilot and other MCP clients.

Streamable HTTP at POST /mcp, answering each JSON-RPC message with plain JSON (no event stream: every tool finishes
within the job time limit). Files go in as base64 in the tool arguments and come back as an image or an embedded
resource, so nothing is fetched from or sent to anywhere else. The routes in app/main.py do the work, so the same
limits, virus scan, switched-off tools and audit log apply as on the page. Contract in docs/api.md."""
import base64
from typing import Awaitable, Callable

from . import combine as combine_mod, tools
from .admin_settings import AI_TOOLS, TOOLS

PROTOCOL_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26")
SERVER_INFO = {"name": "FileMill", "title": "FileMill", "version": "0.1.0"}
INSTRUCTIONS = ("FileMill converts and edits pictures and PDFs on the company's own server. Send each file as base64 "
                "in `file` (or `files` for combine); every tool returns a new file and never changes the original.")

LABELS = {"convert": "Convert", **TOOLS}
DESCRIPTIONS = {
    "convert": "Convert a picture or PDF to another format: PNG, JPG, WEBP, PDF, TIFF, GIF, BMP or ICO. iPhone photos (HEIC) work too. A PDF becomes one picture per page (in a ZIP when there are several).",
    "combine": "Put 2 to 50 pictures and PDFs into one PDF, in the order given.",
    "crop": "Crop, rotate, flip or turn a picture black and white. `ratio` is orig, sq, 32, 43 or 169; `scale` (0.1 to 1) is how much of the picture to keep around the centre (`cx`, `cy`, 0 to 1); `rot` is 0, 90, 180 or 270.",
    "resize": "Make a picture smaller so its longest side is at most `max` pixels. Never makes it bigger.",
    "compress": "Make a picture file smaller in the same format: `quality` 40 to 95, or `target_kb` to get it under a size (for example 2000 for 2 MB).",
    "clean": "Remove location (GPS), camera and date details from a photo. The picture looks the same.",
    "trim": "Cut away the transparent edges around a picture.",
    "adjust": "Change a photo's brightness `b`, contrast `c`, saturation `s` and warmth `w`, each -50 to 50.",
    "blur": "Blur, pixelate or black out parts of a picture, such as faces or number plates: `boxes` are fractions 0 to 1 of the picture ({x0, y0, x1, y1}), `style` blur, pixelate or box.",
    "trace": "Turn a logo, signature or simple drawing into an SVG.",
    "pages": "Reorder, rotate or delete PDF pages: `pages` lists the pages to keep in the new order, each {n, rot}.",
    "split": "Split a PDF: every page on its own (`mode` each), some pages pulled out into one PDF (extract, `ranges` like \"1-3, 5\"), or several parts (ranges).",
    "protect": "Add a diagonal watermark (`watermark`), page numbers (`numbers`: left, center or right) or an opening password (`password`, 8+ characters) to a PDF.",
    "pdfcompress": "Make a PDF smaller for email: `level` small, balanced or light, or `target_kb` to get it under a size.",
    "ocr": "Make a scanned PDF or a photo of a document searchable: an invisible text layer is added over the scanned pages; they look the same. `lang` is Tesseract language codes, e.g. eng or eng+deu.",
    "text": "Read the text in a picture or a PDF (scans included) and return it as plain text. `lang` as for ocr; `layout` paragraphs or lines.",
    "sign": "Put a signature picture (PNG in `images`), a date or text on PDF pages at the given places (fractions of the page, 0 to 1). A visible signature, not a certified digital one.",
}
FILE = {"type": "object", "description": "A file: its name and its contents, base64-encoded.",
        "properties": {"name": {"type": "string"}, "data": {"type": "string", "contentEncoding": "base64"}},
        "required": ["name", "data"], "additionalProperties": False}


def input_schema(tool: str, formats: list[str]) -> dict:
    if tool == "convert":
        return {"type": "object", "properties": {
            "file": FILE, "to": {"type": "string", "enum": formats, "description": "The format to convert to."},
            "quality": {"type": "integer", "minimum": 40, "maximum": 100, "description": "JPG and WEBP only."},
            "dpi": {"type": "integer", "enum": [72, 200, 300], "description": "PDF pages to pictures only."}},
            "required": ["file", "to"], "additionalProperties": False}
    if tool == "combine":
        return {"type": "object", "properties": {"files": {"type": "array", "items": FILE, "minItems": 2, "maxItems": combine_mod.MAX_FILES}},
                "required": ["files"], "additionalProperties": False}
    params = tools.PARAMS[tool].model_json_schema()
    params.pop("title", None)
    return {"type": "object", "properties": {"file": FILE, "params": params}, "required": ["file"], "additionalProperties": False}


def tool_list(allowed: list[str], formats: list[str]) -> list[dict]:
    return [{"name": t, "title": LABELS[t], "description": DESCRIPTIONS[t], "inputSchema": input_schema(t, formats),
             "annotations": {"readOnlyHint": True, "openWorldHint": False}} for t in AI_TOOLS if t in allowed]


def decode(f) -> tuple[str, bytes]:
    """A file argument → (name, bytes). Raises ValueError with a message for the assistant."""
    if not isinstance(f, dict) or not isinstance(f.get("name"), str) or not isinstance(f.get("data"), str):
        raise ValueError("Each file needs a `name` and base64 `data`.")
    data = f["data"].split(",", 1)[1] if f["data"].startswith("data:") else f["data"]
    try:
        return f["name"][:200] or "file", base64.b64decode(data, validate=True)
    except ValueError:
        raise ValueError(f"{f['name']}: `data` isn't valid base64.")


def result_content(name: str, mime: str, data: bytes, note: str) -> dict:
    b64 = base64.b64encode(data).decode()
    text = f"{name} ({len(data):,} bytes)." + (f" {note}" if note else "")
    if mime in ("image/png", "image/jpeg", "image/webp", "image/gif"):
        return {"content": [{"type": "text", "text": text}, {"type": "image", "data": b64, "mimeType": mime}]}
    return {"content": [{"type": "text", "text": text}, {"type": "resource", "resource": {"uri": f"filemill://result/{name}", "mimeType": mime, "blob": b64}}]}


def error(rid, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": rid, "error": {"code": code, "message": message}}


def tool_error(message: str) -> dict:
    return {"content": [{"type": "text", "text": message}], "isError": True}


Call = Callable[[str, dict], Awaitable[dict]]


async def handle(msg, allowed: list[str], formats: list[str], call: Call) -> tuple[dict | None, dict | None]:
    """One JSON-RPC message → (reply, or None for a notification; the client's info if it was `initialize`)."""
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
        return error(msg.get("id") if isinstance(msg, dict) else None, -32600, "Not a JSON-RPC 2.0 request."), None
    rid, method, params = msg.get("id"), msg["method"], msg.get("params") or {}
    if "id" not in msg:
        return None, None  # notifications (initialized, cancelled) need no answer
    if method == "initialize":
        asked = params.get("protocolVersion")
        version = asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0]
        client = params.get("clientInfo") if isinstance(params.get("clientInfo"), dict) else {}
        return {"jsonrpc": "2.0", "id": rid, "result": {"protocolVersion": version, "capabilities": {"tools": {"listChanged": False}},
                                                         "serverInfo": SERVER_INFO, "instructions": INSTRUCTIONS}}, client
    if method == "ping":
        return {"jsonrpc": "2.0", "id": rid, "result": {}}, None
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": rid, "result": {"tools": tool_list(allowed, formats)}}, None
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        if name not in AI_TOOLS or not isinstance(args, dict):
            return error(rid, -32602, f"Unknown tool: {name}"), None
        if name not in allowed:
            return {"jsonrpc": "2.0", "id": rid, "result": tool_error(f"Your IT team hasn't allowed assistants to use {LABELS[name]}.")}, None
        return {"jsonrpc": "2.0", "id": rid, "result": await call(name, args)}, None
    return error(rid, -32601, f"Method not found: {method}"), None


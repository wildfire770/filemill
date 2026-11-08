"""Every message a person can see comes from here. Text must match docs/api.md."""


class FileMillError(Exception):
    def __init__(self, status: int, detail: str, reason: str | None = None, headers: dict | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        # The message without any file name, for the audit log.
        self.reason = reason or detail
        self.headers = headers or {}


def too_big(max_mb: int) -> FileMillError:
    return FileMillError(413, f"This file is over {max_mb} MB. Try a smaller one.")


def too_many_pixels(max_pixels: int) -> FileMillError:
    return FileMillError(413, f"This picture is over {max_pixels // 1_000_000} megapixels. Try a smaller one.")


def pdf_locked() -> FileMillError:
    # The header tells the page to ask for the password and try again (mock "FileMill App Moments v2").
    return FileMillError(422, "This PDF is password-protected. Type its password and try again.", headers={"X-FileMill-Locked": "1"})


def pdf_wrong_password() -> FileMillError:
    return FileMillError(422, "That password didn't open it. Check with whoever sent it.", headers={"X-FileMill-Locked": "wrong"})


def unknown_type() -> FileMillError:
    return FileMillError(415, "FileMill can't read this kind of file yet.")


def engine_missing(type_name: str, engine: str) -> FileMillError:
    return FileMillError(501, f"{type_name} files need {engine} on the server. Not set up yet.")


def damaged() -> FileMillError:
    return FileMillError(422, "This file looks damaged and couldn't be opened.")


def unknown_format(to: str) -> FileMillError:
    return FileMillError(400, f'Unknown format "{to}".')


def unknown_tool(tool: str) -> FileMillError:
    return FileMillError(404, f'Unknown tool "{tool}".')


def bad_params(tool: str) -> FileMillError:
    return FileMillError(400, f"The {tool} settings weren't valid. Reload the page and try again.")


def fully_transparent() -> FileMillError:
    return FileMillError(422, "The picture is fully transparent.")


def nothing_to_trace() -> FileMillError:
    return FileMillError(422, "There's nothing to trace: the picture is one plain colour.")


def too_detailed() -> FileMillError:
    return FileMillError(422, "This picture has too much detail to trace. Tracing works best on logos, signatures and simple drawings.")


def empty_selection() -> FileMillError:
    return FileMillError(422, "Nothing is left inside the selection. Draw it again around the part to keep.")


def cant_shrink(target: str, best: str, pdf: bool = False) -> FileMillError:
    why = "Most of it is probably text and fonts, which don't shrink. Try splitting it into parts." if pdf else "Any smaller and the picture would be too small to use."
    return FileMillError(422, f"This can't get under {target}. The smallest FileMill could make was {best}. {why}")


def assistants_off() -> FileMillError:
    return FileMillError(403, "Your IT team has turned AI assistants off. Your keys are kept and will work again when it's turned back on.")


def malware() -> FileMillError:
    return FileMillError(422, "This file was blocked because it contains malware. It has been deleted.")


def too_big_to_scan() -> FileMillError:
    return FileMillError(413, "This file is too big for the virus scanner, so it wasn't accepted. Try a smaller file, or ask IT to raise the scanner's limit.")


def scanner_down() -> FileMillError:
    return FileMillError(503, "FileMill can't check files for viruses right now, so it isn't accepting uploads. Try again in a few minutes.")


def pdf_only() -> FileMillError:
    return FileMillError(415, "This tool works on PDFs. Pictures have their own tools.")


def bad_ranges() -> FileMillError:
    return FileMillError(400, "Type the pages like this: 1-3, 5, 8-")


def pages_not_in_pdf(token: str, count: int) -> FileMillError:
    plural = "s" if count != 1 else ""
    return FileMillError(400, f"Pages \"{token}\" aren't in this PDF. It has {count} page{plural}.")


def too_many_pages(n: int, tool: str = "The page organizer") -> FileMillError:
    return FileMillError(413, f"{tool} handles up to {n} pages. Split this PDF first.")


def nothing_marked() -> FileMillError:
    return FileMillError(400, "Nothing is marked on this PDF, so nothing was removed. Mark what to hide, or leave this PDF out.")


def redact_unconfirmed() -> FileMillError:
    return FileMillError(422, "FileMill couldn't confirm the marked text was removed, so it didn't save a copy. Ask IT to look at this PDF.")


def not_combinable() -> FileMillError:
    return FileMillError(415, "Only pictures and PDFs can go into one PDF.")


def length_required() -> FileMillError:
    return FileMillError(411, "FileMill couldn't tell how big this upload is. Try again from the FileMill page.")


def combine_too_big(total_mb: int) -> FileMillError:
    return FileMillError(413, f"These files add up to over {total_mb} MB. Combine fewer at a time.")


def too_few_files() -> FileMillError:
    return FileMillError(400, "Add at least two files to combine.")


def too_many_files(n: int) -> FileMillError:
    return FileMillError(413, f"Combine up to {n} files at a time.")


def in_file(name: str, err: FileMillError) -> FileMillError:
    """Name the file that failed in a job with several files."""
    return FileMillError(err.status, f"{name}: {err.detail}", err.reason)


def sign_in_required() -> FileMillError:
    return FileMillError(401, "Sign in to use FileMill.")


def sign_in_failed(mode: str) -> FileMillError:
    return FileMillError(401, "That trial password isn't right." if mode == "trial" else "That username or password didn't work. Use the same ones as for your computer.")


def trial_name() -> FileMillError:
    return FileMillError(400, "Type your name (2 to 60 characters).")


def too_many_tries() -> FileMillError:
    return FileMillError(429, "Too many tries. Wait 15 minutes, then try again.")


def not_allowed() -> FileMillError:
    return FileMillError(403, "Your account isn't set up to use FileMill. Ask IT to add you to the FileMill group.")


def directory_down() -> FileMillError:
    return FileMillError(503, "FileMill can't reach the company directory right now. Try again in a few minutes.")


def turned_off(what: str) -> FileMillError:
    return FileMillError(403, f"Your IT team has turned off {what}.")


def admins_only() -> FileMillError:
    return FileMillError(403, "Only FileMill admins can see this.")


def too_much_memory() -> FileMillError:
    return FileMillError(413, "This file needs more memory than FileMill allows for one job. Try a smaller one.")


def too_busy(retry_s: int) -> FileMillError:
    return FileMillError(429, "You're sending files faster than FileMill allows for one person. It will carry on in a moment.",
                         headers={"Retry-After": str(retry_s)})


def timed_out() -> FileMillError:
    return FileMillError(504, "This file took too long to process. Try a smaller one.")

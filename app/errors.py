"""Every message a person can see comes from here. Text must match docs/api.md."""


class FileMillError(Exception):
    def __init__(self, status: int, detail: str, reason: str | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        # The message without any file name, for the audit log.
        self.reason = reason or detail


def too_big(max_mb: int) -> FileMillError:
    return FileMillError(413, f"This file is over {max_mb} MB. Try a smaller one.")


def too_many_pixels(max_pixels: int) -> FileMillError:
    return FileMillError(413, f"This picture is over {max_pixels // 1_000_000} megapixels. Try a smaller one.")


def pdf_locked() -> FileMillError:
    return FileMillError(422, "This PDF is password-protected. Remove the password and try again.")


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


def malware() -> FileMillError:
    return FileMillError(422, "This file was blocked because it contains malware. It has been deleted.")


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


def timed_out() -> FileMillError:
    return FileMillError(504, "This file took too long to process. Try a smaller one.")

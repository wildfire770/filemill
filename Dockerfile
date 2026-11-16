FROM python:3.12-slim

# ImageMagick is the fallback for ICO and unusual TIFFs. HEIC support comes from the pillow-heif
# wheel, which bundles libheif. Tesseract does text recognition (FM-059, FM-112), driven by OCRmyPDF
# from the Python dependencies; add more tesseract-ocr-<lang> packages (e.g. tesseract-ocr-deu, -fra,
# -spa) for other languages.
ARG OCR_LANGS="tesseract-ocr-eng"
# Office documents to PDF (FM-058): LibreOffice without its desktop, plus fonts with the same widths as Microsoft's
# (Liberation for Arial/Times/Courier, Carlito for Calibri, Caladea for Cambria) so layouts match. About 450 MB.
# Build with --build-arg OFFICE=false for a smaller image without it; the Office tools then say they aren't set up.
ARG OFFICE="true"
RUN apt-get update \
 && apt-get install -y --no-install-recommends imagemagick tesseract-ocr ${OCR_LANGS} \
 && if [ "$OFFICE" = "true" ]; then apt-get install -y --no-install-recommends libreoffice-writer-nogui libreoffice-calc-nogui \
      libreoffice-impress-nogui fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu-core; fi \
 && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
# --no-cache: uv's download cache would otherwise stay in the image (about 360 MB).
RUN uv sync --frozen --no-dev --no-install-project --no-cache

COPY app ./app
COPY web ./web

# /data holds the job history when sign-in is on (FM-099); mount a volume there to keep it across upgrades.
RUN useradd --system --no-create-home filemill && mkdir -p /tmp/filemill /data && chown filemill /tmp/filemill /data
USER filemill
VOLUME /data

ENV PATH="/app/.venv/bin:$PATH" FILEMILL_TMP=/tmp FILEMILL_DATA_DIR=/data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]

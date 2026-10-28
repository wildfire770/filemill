FROM python:3.12-slim

# ImageMagick is the fallback for ICO and unusual TIFFs. HEIC support comes from the pillow-heif
# wheel, which bundles libheif. Tesseract and OCRmyPDF do text recognition (FM-059, FM-112); add more
# tesseract-ocr-<lang> packages (e.g. tesseract-ocr-deu, -fra, -spa) for other languages.
ARG OCR_LANGS="tesseract-ocr-eng"
RUN apt-get update \
 && apt-get install -y --no-install-recommends imagemagick tesseract-ocr ${OCR_LANGS} ocrmypdf \
 && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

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

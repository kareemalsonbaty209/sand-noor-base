FROM python:3.11-slim

RUN useradd -m -u 1000 user
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user:user . .
RUN mkdir -p /app/static/uploads && chown -R user:user /app && chmod +x /app/start_hf.sh

USER user
ENV PORT=7860
EXPOSE 7860

CMD ["/app/start_hf.sh"]

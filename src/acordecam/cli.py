"""Interface de linha de comando: inicia o servidor local e abre o navegador."""

from __future__ import annotations

import argparse
import os
import threading
import time
import webbrowser
from pathlib import Path

from . import __version__


def _open_browser_later(url: str, delay: float = 1.0) -> None:
    def _open() -> None:
        time.sleep(delay)
        try:
            webbrowser.open(url)
        except Exception:
            pass

    threading.Thread(target=_open, daemon=True, name="acordecam-open-browser").start()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="acordecam",
        description="AcordeCam — reconhece acordes de violão/guitarra pela câmera e monta a tablatura.",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Endereço para escutar (padrão: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8765, help="Porta local (padrão: 8765).")
    parser.add_argument("--no-browser", action="store_true", help="Não abrir o navegador automaticamente.")
    parser.add_argument("--model", type=Path, default=None, help="Caminho alternativo para hand_landmarker.task.")
    parser.add_argument("--version", action="version", version=f"AcordeCam {__version__}")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    os.environ.setdefault("ACORDECAM_NO_BROWSER", "1" if args.no_browser else "0")

    import uvicorn

    from .app import create_app

    url_host = "localhost" if args.host in ("0.0.0.0", "127.0.0.1", "::") else args.host
    url = f"http://{url_host}:{args.port}/"
    print()
    print("  AcordeCam")
    print("  ------------------------------------------------------------")
    print(f"  Abra no navegador: {url}")
    print("  A câmera é processada localmente. Ctrl+C encerra o servidor.")
    print()

    if not args.no_browser and os.environ.get("ACORDECAM_NO_BROWSER") != "1":
        _open_browser_later(url)

    application = create_app(model_path=args.model)
    uvicorn.run(application, host=args.host, port=args.port, log_level="info")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())

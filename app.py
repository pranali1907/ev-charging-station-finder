import subprocess
import sys
from pathlib import Path


if __name__ == "__main__":
    backend_app = Path(__file__).resolve().parent / "backend" / "app.py"
    subprocess.run([sys.executable, str(backend_app)], check=True)

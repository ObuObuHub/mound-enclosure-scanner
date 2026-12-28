"""python -m scanner: opens the scanner in the browser of this computer."""
import argparse
import os

from .app import App, serve
from .networks import searches

if __name__ == "__main__":
    p = argparse.ArgumentParser(prog="python -m scanner", description="Finds burial mounds and earthwork enclosures in LiDAR terrain. Opens the scanner in the browser.")
    p.add_argument("--folder", default="~/lidar-scans", help="where scans are kept (default: %(default)s)")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--no-browser", action="store_true", help="only print the address")
    a = p.parse_args()
    folder = os.path.expanduser(a.folder)
    serve(App(searches(), os.path.join(folder, "tiles"), folder), a.port, not a.no_browser)

#!/usr/bin/env python3
"""
Gadgetbridge QR Installer for Amazfit Smart Alarm
Extracts individual .zpk and direct .zip packages from .zab and serves them over LAN.
Includes no-cache headers and dynamic packaging to ensure the watch always receives latest code.
"""

import argparse
import glob
import http.server
import io
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import urllib.parse
import zipfile
from datetime import datetime

PORT_DEFAULT = 8080

def get_app_version(repo_root):
    try:
        app_json_path = os.path.join(repo_root, "app.json")
        if os.path.exists(app_json_path):
            with open(app_json_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data.get("app", {}).get("version", {}).get("name", "1.2.0")
    except Exception:
        pass
    return "1.2.0"

def get_lan_ip(override_ip=None):
    """
    Detects the primary physical LAN/Wi-Fi IP address.
    Ignores VPN (tun, tap, wg, tailscale) and container (docker, br-, veth) interfaces.
    """
    if override_ip:
        return override_ip

    # 1. Inspect Linux network interfaces via `ip -br -4 addr`
    try:
        out = subprocess.check_output(["ip", "-br", "-4", "addr"], stderr=subprocess.DEVNULL).decode("utf-8")
        candidates = []
        ignored_prefixes = ("lo", "docker", "tun", "tap", "veth", "br-", "tailscale", "wg", "virbr", "ppp")

        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 3:
                iface, state, ip_cidr = parts[0], parts[1], parts[2]
                if state.upper() == "UP" and not any(iface.startswith(p) for p in ignored_prefixes):
                    ip = ip_cidr.split("/")[0]
                    candidates.append((iface, ip))

        if candidates:
            # Prioritize Wi-Fi interfaces (wl*), then Ethernet (en*, eth*), then others
            candidates.sort(key=lambda c: (
                0 if c[0].startswith("wl") else (1 if c[0].startswith(("en", "eth")) else 2)
            ))
            return candidates[0][1]
    except Exception:
        pass

    # 2. Fallback probe towards common home router IP
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    for probe_ip in ("192.168.0.1", "192.168.1.1", "10.0.0.1"):
        try:
            s.connect((probe_ip, 1))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
        except Exception:
            continue
        finally:
            s.close()
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.close()

    return "127.0.0.1"

def print_qr(url):
    """Prints a QR code in the terminal using qrencode."""
    try:
        result = subprocess.run(
            ['qrencode', '-t', 'UTF8', '-m', '2', url],
            capture_output=True,
            text=True,
            check=True
        )
        print(result.stdout)
    except Exception:
        print(f"\n[!] Unable to display QR code automatically.")
        print(f"    Open this URL on your phone: {url}\n")

def unpack_packages(dist_dir, repo_root=None):
    """
    Extracts individual .zpk and direct .zip packages from the newest .zab bundle.
    Gadgetbridge cannot install .zab multi-bundles; it requires individual .zpk or direct app zips.
    """
    if repo_root is None:
        repo_root = os.path.abspath(os.path.join(dist_dir, ".."))

    ver = get_app_version(repo_root)
    zab_files = glob.glob(os.path.join(dist_dir, "*.zab"))
    if not zab_files:
        return {}

    zab_files.sort(key=os.path.getmtime, reverse=True)
    latest_zab = zab_files[0]
    packages = {}

    with zipfile.ZipFile(latest_zab, "r") as z:
        manifest = {}
        if "manifest.json" in z.namelist():
            try:
                manifest = json.loads(z.read("manifest.json").decode("utf-8"))
            except Exception:
                manifest = {}

        # Map zpk file name -> screenType
        zpk_types = {}
        for item in manifest.get("zpks", []):
            fname = item.get("name")
            plats = item.get("platforms", [{}])
            stype = plats[0].get("screenType", "").lower()
            res = plats[0].get("screenResolution", "")
            if fname and stype:
                zpk_types[fname] = (stype, res)

        # Prioritize 390x450 for Amazfit Active 2 Square
        def sort_key(name):
            stype, res = zpk_types.get(name, ("", ""))
            if res == "390x450":
                return 0
            if res == "466x466":
                return 1
            return 2

        sorted_names = sorted([n for n in z.namelist() if n.endswith(".zpk")], key=sort_key)
        for name in sorted_names:
            content = z.read(name)
            stype, res = zpk_types.get(name, ("", ""))
            is_square_390 = stype == "square" and res == "390x450"
            is_square_432 = stype == "square" and res == "432x514"
            is_round = stype == "round" or res == "466x466"

            if is_square_390 and "square" not in packages:
                zpk_name = f"Smart_Alarm-v{ver}-Active2_Square.zpk"
                direct_name = f"Smart_Alarm-v{ver}-Active2_Square-direct.zip"
                legacy_zpk = "Smart_Alarm-Active2_Square.zpk"
                legacy_dir = "Smart_Alarm-Active2_Square-direct.zip"
                target_key = "square"
            elif is_round and "round" not in packages:
                zpk_name = f"Smart_Alarm-v{ver}-Active2_Round.zpk"
                direct_name = f"Smart_Alarm-v{ver}-Active2_Round-direct.zip"
                legacy_zpk = "Smart_Alarm-Active2_Round.zpk"
                legacy_dir = "Smart_Alarm-Active2_Round-direct.zip"
                target_key = "round"
            elif is_square_432 and "bip" not in packages:
                zpk_name = f"Smart_Alarm-v{ver}-BipMax_Square.zpk"
                direct_name = f"Smart_Alarm-v{ver}-BipMax_Square-direct.zip"
                legacy_zpk = "Smart_Alarm-BipMax_Square.zpk"
                legacy_dir = "Smart_Alarm-BipMax_Square-direct.zip"
                target_key = "bip"
            elif (stype == "square" or "rome" in name) and "square" not in packages:
                zpk_name = f"Smart_Alarm-v{ver}-Active2_Square.zpk"
                direct_name = f"Smart_Alarm-v{ver}-Active2_Square-direct.zip"
                legacy_zpk = "Smart_Alarm-Active2_Square.zpk"
                legacy_dir = "Smart_Alarm-Active2_Square-direct.zip"
                target_key = "square"
            else:
                continue

            zpk_path = os.path.join(dist_dir, zpk_name)
            with open(zpk_path, "wb") as f:
                f.write(content)
            # Legacy alias
            with open(os.path.join(dist_dir, legacy_zpk), "wb") as f:
                f.write(content)

            # Extract the inner device.zip as direct zip (contains app.json in root)
            direct_path = os.path.join(dist_dir, direct_name)
            try:
                with zipfile.ZipFile(zpk_path, "r") as zpk_inner:
                    if "device.zip" in zpk_inner.namelist():
                        d_bytes = zpk_inner.read("device.zip")
                        with open(direct_path, "wb") as f_dir:
                            f_dir.write(d_bytes)
                        with open(os.path.join(dist_dir, legacy_dir), "wb") as f_dir:
                            f_dir.write(d_bytes)
            except Exception:
                pass

            packages[target_key] = {
                "zpk_name": zpk_name,
                "zpk_path": zpk_path,
                "zpk_size_kb": f"{os.path.getsize(zpk_path) / 1024.0:.1f}",
                "direct_name": direct_name,
                "direct_path": direct_path,
                "direct_size_kb": f"{os.path.getsize(direct_path) / 1024.0:.1f}" if os.path.exists(direct_path) else "0.0",
            }

        # Generate Universal Package combining all platform IDs into one auto-adapting .zpk
        if packages:
            primary_key = "square" if "square" in packages else list(packages.keys())[0]
            primary_pkg = packages[primary_key]
            try:
                app_json_path = os.path.join(repo_root, "app.json")
                all_platforms = []
                seen_sources = set()
                if os.path.exists(app_json_path):
                    with open(app_json_path, "r", encoding="utf-8") as af:
                        root_cfg = json.load(af)
                    for tname, tcfg in root_cfg.get("targets", {}).items():
                        for p in tcfg.get("platforms", []):
                            ds = p.get("deviceSource")
                            if ds and ds not in seen_sources:
                                seen_sources.add(ds)
                                all_platforms.append(p)

                if all_platforms:
                    with zipfile.ZipFile(primary_pkg["zpk_path"], "r") as z_in:
                        device_zip_bytes = z_in.read("device.zip")
                        app_side_bytes = z_in.read("app-side.zip") if "app-side.zip" in z_in.namelist() else None

                    with zipfile.ZipFile(io.BytesIO(device_zip_bytes), "r") as d_in:
                        d_out_buf = io.BytesIO()
                        with zipfile.ZipFile(d_out_buf, "w", compression=zipfile.ZIP_DEFLATED) as d_out:
                            for item in d_in.namelist():
                                c = d_in.read(item)
                                if item == "app.json":
                                    inner_cfg = json.loads(c.decode("utf-8"))
                                    inner_cfg["platforms"] = all_platforms
                                    c = json.dumps(inner_cfg, indent=2).encode("utf-8")
                                d_out.writestr(item, c)
                        new_device_zip = d_out_buf.getvalue()

                    univ_direct_name = f"Smart_Alarm-v{ver}-Universal-direct.zip"
                    univ_direct_path = os.path.join(dist_dir, univ_direct_name)
                    with open(univ_direct_path, "wb") as f:
                        f.write(new_device_zip)
                    with open(os.path.join(dist_dir, "Smart_Alarm-Universal-direct.zip"), "wb") as f:
                        f.write(new_device_zip)

                    univ_zpk_name = f"Smart_Alarm-v{ver}-Universal.zpk"
                    univ_zpk_path = os.path.join(dist_dir, univ_zpk_name)
                    with zipfile.ZipFile(univ_zpk_path, "w", compression=zipfile.ZIP_DEFLATED) as u_out:
                        u_out.writestr("device.zip", new_device_zip)
                        if app_side_bytes:
                            u_out.writestr("app-side.zip", app_side_bytes)

                    with open(os.path.join(dist_dir, "Smart_Alarm-Universal.zpk"), "wb") as f:
                        with open(univ_zpk_path, "rb") as sf:
                            f.write(sf.read())

                    packages["universal"] = {
                        "zpk_name": univ_zpk_name,
                        "zpk_path": univ_zpk_path,
                        "zpk_size_kb": f"{os.path.getsize(univ_zpk_path) / 1024.0:.1f}",
                        "direct_name": univ_direct_name,
                        "direct_path": univ_direct_path,
                        "direct_size_kb": f"{os.path.getsize(univ_direct_path) / 1024.0:.1f}",
                    }
            except Exception as e:
                pass

    return packages

def render_html_template(template_path, context):
    """Loads and renders the HTML template with given context variables.

    Supports `{{ key }}` substitution and flat `{{#if key}}...{{/if}}` blocks
    (a falsy context value drops the block). The build ships one package per
    watch family, so the page only lists what the current .zab actually has.
    """
    with open(template_path, "r", encoding="utf-8") as f:
        html = f.read()
    for key, val in context.items():
        truthy = str(val) not in ("", "0", "False", "None")
        block = re.compile(
            r"\{\{#if " + re.escape(key) + r"\}\}(.*?)\{\{/if\}\}", re.S
        )
        html = block.sub(lambda m: m.group(1) if truthy else "", html)
        html = html.replace(f"{{{{ {key} }}}}", str(val))
    return html.encode("utf-8")

def create_handler(repo_root, dist_dir, template_path):
    class InstallerHTTPHandler(http.server.BaseHTTPRequestHandler):
        # A phone that connects and then goes away must not pin the handler
        # thread forever: without a timeout a single half-open socket blocks
        # every later request.
        timeout = 15

        def log_message(self, format, *args):
            sys.stderr.write(f"[{datetime.now().strftime('%H:%M:%S')}] {args[0]} - {args[1]}\n")

        def send_headers(self, status, content_type, length, attachment=None):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
            if attachment:
                self.send_header("Content-Disposition", f'attachment; filename="{attachment}"')
            self.end_headers()

        def handle_request(self, send_body=True):
            path = urllib.parse.urlparse(self.path).path
            packages = unpack_packages(dist_dir, repo_root)
            ver = get_app_version(repo_root)

            DOWNLOAD_ROUTES = {}
            if "universal" in packages:
                un = packages["universal"]
                DOWNLOAD_ROUTES["/download/universal-zpk"] = (un["zpk_path"], un["zpk_name"], "application/octet-stream")
                DOWNLOAD_ROUTES["/download/universal-zip"] = (un["direct_path"], un["direct_name"], "application/zip")

            if "square" in packages:
                sq = packages["square"]
                DOWNLOAD_ROUTES["/download/square-zpk"] = (sq["zpk_path"], sq["zpk_name"], "application/octet-stream")
                DOWNLOAD_ROUTES["/download/square-zip"] = (sq["direct_path"], sq["direct_name"], "application/zip")

            if "round" in packages:
                rd = packages["round"]
                DOWNLOAD_ROUTES["/download/round-zpk"] = (rd["zpk_path"], rd["zpk_name"], "application/octet-stream")
                DOWNLOAD_ROUTES["/download/round-zip"] = (rd["direct_path"], rd["direct_name"], "application/zip")

            if "bip" in packages:
                bp = packages["bip"]
                DOWNLOAD_ROUTES["/download/bip-zpk"] = (bp["zpk_path"], bp["zpk_name"], "application/octet-stream")
                DOWNLOAD_ROUTES["/download/bip-zip"] = (bp["direct_path"], bp["direct_name"], "application/zip")

            if path in ("/", "/index.html"):
                context = {
                    "app_version": ver,
                    "universal_zpk_name": packages.get("universal", {}).get("zpk_name", f"Smart_Alarm-v{ver}-Universal.zpk"),
                    "universal_zpk_size": packages.get("universal", {}).get("zpk_size_kb", "42.0"),
                    "universal_direct_name": packages.get("universal", {}).get("direct_name", f"Smart_Alarm-v{ver}-Universal-direct.zip"),
                    "universal_direct_size": packages.get("universal", {}).get("direct_size_kb", "42.0"),
                    "square_zpk_name": packages.get("square", {}).get("zpk_name", f"Smart_Alarm-v{ver}-Active2_Square.zpk"),
                    "square_zpk_size": packages.get("square", {}).get("zpk_size_kb", "42.0"),
                    "square_direct_name": packages.get("square", {}).get("direct_name", f"Smart_Alarm-v{ver}-Active2_Square-direct.zip"),
                    "square_direct_size": packages.get("square", {}).get("direct_size_kb", "42.0"),
                    "round_zpk_name": packages.get("round", {}).get("zpk_name", f"Smart_Alarm-v{ver}-Active2_Round.zpk"),
                    "round_zpk_size": packages.get("round", {}).get("zpk_size_kb", "42.0"),
                    "round_direct_name": packages.get("round", {}).get("direct_name", f"Smart_Alarm-v{ver}-Active2_Round-direct.zip"),
                    "round_direct_size": packages.get("round", {}).get("direct_size_kb", "42.0"),
                    "bip_zpk_name": packages.get("bip", {}).get("zpk_name", f"Smart_Alarm-v{ver}-BipMax_Square.zpk"),
                    "bip_zpk_size": packages.get("bip", {}).get("zpk_size_kb", "42.0"),
                    "bip_direct_name": packages.get("bip", {}).get("direct_name", f"Smart_Alarm-v{ver}-BipMax_Square-direct.zip"),
                    "bip_direct_size": packages.get("bip", {}).get("direct_size_kb", "42.0"),
                }
                device_packages = [k for k in ("square", "round", "bip") if k in packages]
                context["show_square"] = "1" if "square" in packages else ""
                context["show_round"] = "1" if "round" in packages else ""
                context["show_bip"] = "1" if "bip" in packages else ""
                # A universal package only earns its card when there is more
                # than one device package to unify.
                context["show_universal"] = "1" if len(device_packages) > 1 else ""
                context["show_legacy"] = "1" if len(device_packages) > 1 else ""
                html_bytes = render_html_template(template_path, context)
                self.send_headers(200, "text/html; charset=utf-8", len(html_bytes))
                if send_body:
                    self.wfile.write(html_bytes)
                return

            if path in DOWNLOAD_ROUTES:
                fpath, dl_name, content_type = DOWNLOAD_ROUTES[path]
                if not os.path.exists(fpath):
                    self.send_error(404, "File not found on disk")
                    return
                fsize = os.path.getsize(fpath)
                self.send_headers(200, content_type, fsize, attachment=dl_name)
                if send_body:
                    self.stream_file(fpath, dl_name, fsize)
                return

            self.send_error(404, "Not Found")

        def stream_file(self, filepath, download_name, file_bytes):
            try:
                with open(filepath, "rb") as f:
                    shutil.copyfileobj(f, self.wfile)
                print(f" [✔] Phone downloaded file: {download_name} ({file_bytes} bytes)")
            except Exception as e:
                sys.stderr.write(f"[!] Error streaming file: {e}\n")

        def do_HEAD(self):
            self.handle_request(send_body=False)

        def do_GET(self):
            self.handle_request(send_body=True)

    return InstallerHTTPHandler

class ThreadingInstallerServer(http.server.ThreadingHTTPServer):
    """Threaded so one slow or abandoned client cannot block everyone else."""

    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        # Phones abort downloads constantly; that is noise, not a server fault.
        pass


def main():
    parser = argparse.ArgumentParser(description="Gadgetbridge QR Installer for Amazfit Smart Alarm")
    parser.add_argument("--ip", help="Override LAN IP address (default: auto-detected Wi-Fi/Ethernet IP)")
    parser.add_argument("--port", "-p", type=int, default=PORT_DEFAULT, help=f"Port to listen on (default: {PORT_DEFAULT})")
    args = parser.parse_args()

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    dist_dir = os.path.join(repo_root, "dist")
    template_path = os.path.join(os.path.dirname(__file__), "templates", "installer.html")

    packages = unpack_packages(dist_dir, repo_root)
    if not packages:
        print("\n[!] ERROR: No build artifacts found in dist/!")
        print("    Build the app first with: npm run build (or zeus build)")
        sys.exit(1)

    lan_ip = get_lan_ip(args.ip)
    port = args.port

    server = None
    for p in range(port, port + 10):
        try:
            handler_class = create_handler(repo_root, dist_dir, template_path)
            server = ThreadingInstallerServer(("", p), handler_class)
            port = p
            break
        except OSError:
            continue

    if not server:
        print(f"[!] Could not bind to any port in range {PORT_DEFAULT}-{PORT_DEFAULT+9}")
        sys.exit(1)

    url = f"http://{lan_ip}:{port}"

    ver = get_app_version(repo_root)
    print("=" * 64)
    print(f"⌚ SMART ALARM v{ver} - GADGETBRIDGE INSTALLER")
    print("=" * 64)
    for target_key, pkg in sorted(packages.items(), key=lambda x: (0 if x[0] == "universal" else 1)):
        tag = "🌟 [UNIVERSAL]:" if target_key == "universal" else f"📦 [{target_key.upper()}]:"
        print(f"{tag:<16} {pkg['zpk_name']} ({pkg['zpk_size_kb']} KB)")
    print(f"🌐 URL:     {url}")
    print("📲 Scan this QR code with your phone camera (ensure you are on the same Wi-Fi network):")
    print("-" * 64)

    print_qr(url)

    print("-" * 64)
    print(f"Waiting for incoming connections on port {port}... (Press Ctrl+C to stop)")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[i] Installer server stopped.")
        server.server_close()

if __name__ == "__main__":
    main()

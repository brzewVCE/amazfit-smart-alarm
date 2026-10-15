#!/usr/bin/env python3
"""
Syncs compiled Amazfit Smart Alarm package into ZeppOS simulator norflash.bin using mtools.
Supports active (390x450 square), balance (480x480 round), and bip5 (320x380).
"""

import sys
import os
import json
import zipfile
import subprocess
import shutil
from pathlib import Path

DEVICE_TARGETS = {
    'active': {
        'platform_hash': '5ef588f4c6619149b40cec981430eefc',
        'resolution': '390x450',
        'cpu': 'APOLLO',
    },
    'balance': {
        'platform_hash': 'df3bc6efe80537203428e518f8bf61e0',
        'resolution': '480x480',
        'cpu': 'NXP',
    },
    'bip5': {
        'platform_hash': 'ee199b977ba8f1ac10bde923c5454bc1',
        'resolution': '320x380',
        'cpu': 'ZPS',
    },
}

APP_ID_HEX = '001128D7'

def sync(target_device='active'):
    target_info = DEVICE_TARGETS.get(target_device)
    if not target_info:
        print(f"Unknown target '{target_device}'. Available: {list(DEVICE_TARGETS.keys())}")
        sys.exit(1)

    repo_root = Path(__file__).resolve().parent.parent
    dist_dir = repo_root / 'dist'
    zab_files = sorted(dist_dir.glob('*.zab'), key=os.path.getmtime, reverse=True)
    if not zab_files:
        print("No .zab bundle found in dist/. Run 'npm run build' first.")
        sys.exit(1)

    latest_zab = zab_files[0]
    print(f"Reading bundle: {latest_zab.name}")

    # Find matching .zpk in manifest
    matching_zpk_name = None
    with zipfile.ZipFile(latest_zab) as zab:
        manifest = json.loads(zab.read('manifest.json').decode('utf-8'))
        for item in manifest.get('zpks', []):
            for plat in item.get('platforms', []):
                if plat.get('screenResolution') == target_info['resolution'] and (
                    target_info.get('cpu') is None or plat.get('cpuPlatform') == target_info['cpu']
                ):
                    matching_zpk_name = item['name']
                    break
            if matching_zpk_name:
                break
        if not matching_zpk_name:
            matching_zpk_name = manifest['zpks'][0]['name']

        print(f"Target '{target_device}' ({target_info['resolution']}) matched: {matching_zpk_name}")
        zpk_bytes = zab.read(matching_zpk_name)

    # Extract device.zip to temporary staging dir
    staging_dir = Path('/tmp/zeppos_device_sync')
    if staging_dir.exists():
        shutil.rmtree(staging_dir)
    staging_dir.mkdir(parents=True, exist_ok=True)

    import io
    with zipfile.ZipFile(io.BytesIO(zpk_bytes)) as zpk:
        with zipfile.ZipFile(zpk.open('device.zip')) as dev:
            dev.extractall(staging_dir)

    platform_hash = target_info['platform_hash']
    norflash_container_path = f"/root/.zepp/emulator_cache/{platform_hash}/norflash.bin"

    print("Stopping running QEMU instance...")
    subprocess.run(["docker", "exec", "zeppos-sim", "pkill", "-9", "qemu-system-arm"], check=False)

    print(f"Copying staging files into container...")
    subprocess.run(["docker", "cp", f"{staging_dir}/.", "zeppos-sim:/tmp/app_staging/"], check=True)

    print(f"Flashing files into {norflash_container_path} via mtools...")
    subprocess.run(["docker", "exec", "zeppos-sim", "bash", "-c", "echo 'mtools_lower_case=1' > /root/.mtoolsrc"], check=True)
    # Ensure target directory exists in FAT
    subprocess.run(
        ["docker", "exec", "zeppos-sim", "mmd", "-D", "s", "-i", norflash_container_path, f"::/DATA/JS_APPS/{APP_ID_HEX}"],
        check=False
    )
    # Recursively copy and overwrite
    subprocess.run(
        ["docker", "exec", "zeppos-sim", "bash", "-c",
         f"mcopy -s -o -i {norflash_container_path} /tmp/app_staging/* ::/DATA/JS_APPS/{APP_ID_HEX}/"],
        check=True
    )

    print("Restarting simulator...")
    mcp_dir = repo_root.parent / 'zeppos-simulator-mcp'
    if mcp_dir.exists():
        subprocess.run(["npx", "tsx", "scripts/open_simulator.ts"], cwd=mcp_dir, check=True)

    print(f"\nSUCCESS: Smart Alarm flashed into {target_device} simulator.")

if __name__ == '__main__':
    target = sys.argv[1] if len(sys.argv) > 1 else 'active'
    sync(target)

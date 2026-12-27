"""Writes into bin/ what differs between versions and watches: prepare.py store|test <log>

The test version has a name and id of its own, so that it can be next to the one from the
store, and it can record the wrist.
"""

import json
import sys
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

TEST_ID = "7b0f7d1c5e2a4c5f9d3e61a8c4b2f017"
DEVICES = Path.home() / ".Garmin/ConnectIQ/Devices"
IQ = "{http://www.garmin.com/xml/connectiq}"

version, log = sys.argv[1:]
here = Path(__file__).parent
bin = here / "bin"


def write(path: str, text: str) -> None:
    (bin / path).parent.mkdir(parents=True, exist_ok=True)
    (bin / path).write_text(text)


def plain(name: str) -> str:
    """Fenix 7X Pro, of fēnix® 7X Pro / its other names"""
    letters = unicodedata.normalize("NFD", name.split(" / ")[0])
    name = "".join(c for c in letters if not unicodedata.combining(c) and c not in "®™")
    return name[0].upper() + name[1:]


ET.register_namespace("iq", IQ[1:-1])
manifest = ET.parse(here / "manifest.xml")
if version == "test":
    manifest.find(f".//{IQ}application").set("id", TEST_ID)
    ET.SubElement(manifest.find(f".//{IQ}permissions"), f"{IQ}uses-permission", id="SensorLogging")
write("manifest.xml", ET.tostring(manifest.getroot(), encoding="unicode"))
write("source/Log.mc", f'const LOG = "{log}";\n')
name = "Go Juggle" if version == "store" else "Go Juggle test"
write("resources/name.xml", f'<strings><string id="AppName">{name}</string></strings>\n')

jungle = f"""project.manifest = manifest.xml
base.sourcePath = ../source;source
base.resourcePath = ../resources;resources
base.excludeAnnotations = {"testVersion" if version == "store" else "storeVersion"}
"""
icon = (here / "resources/launcher.svg").read_text()
for product in manifest.iter(f"{IQ}product"):
    device = product.get("id")
    about = json.loads((DEVICES / device / "compiler.json").read_text())
    size = about["launcherIcon"]
    write(f"devices/{device}/launcher.svg", icon.replace("<svg ", '<svg width="{width}" height="{height}" '.format(**size), 1))
    write(
        f"devices/{device}/device.xml",
        f"""<resources>
    <drawables><bitmap id="LauncherIcon" filename="launcher.svg"/></drawables>
    <strings><string id="Model">{plain(about["displayName"])}</string></strings>
</resources>
""",
    )
    jungle += f"{device}.resourcePath = $(base.resourcePath);devices/{device}\n"
write("app.jungle", jungle)

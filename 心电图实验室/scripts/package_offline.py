"""Build the offline teaching package from the application directory."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib

root = Path(__file__).resolve().parents[1]
out = root.parents[1] / "output"
out.mkdir(exist_ok=True)
dest = out / "PulseLab-3.0-离线版.zip"
temp = dest.with_suffix(".zip.part")
files = {name: root/name for name in [
    "index.html", "sw.js", "manifest.webmanifest", "package.json", "README.md",
    "CHANGELOG.md", "LICENSE", "output/pdf/心电分析示例.pdf",
]}
for folder in ("src", "vendor", "data", "docs", "results", "scripts", "tests"):
    for file in sorted((root/folder).rglob("*")):
        if file.is_file() and "__pycache__" not in file.parts and not file.name.startswith("."):
            files[file.relative_to(root).as_posix()] = file
sample = root.parent / "可上传心电图-MIT-BIH-100.png"
if sample.exists():
    files[sample.name] = sample
for folder, count in (("hires", 320), ("low", 320), ("replay", 28)):
    assert sum(k.startswith("data/"+folder+"/") and k.endswith(".js") for k in files) == count
assert {"data/deep.js", "vendor/ocr.js", "src/app.js", "data/cases.js", "results/cnn5.onnx"} <= set(files)
with ZipFile(temp, "w", compression=ZIP_DEFLATED, compresslevel=5) as z:
    for key, file in files.items():
        z.write(file, key)
    z.writestr("打开说明.txt", "请先完整解压，再用 Chrome 或 Edge 打开 index.html。无需联网。\r\n教学演示请看 docs/3.0使用与复现.md，版本清单见 CHANGELOG.md。\r\n仅供教学，不用于诊断。完整训练与单元测试需要课程工程中的原始数据备份。\r\n".encode("utf-8-sig"))
with ZipFile(temp) as z:
    assert z.testzip() is None
    assert set(z.namelist()) == set(files) | {"打开说明.txt"}
    print("ZIP CRC OK", len(z.namelist()), "files")
temp.replace(dest)
digest = hashlib.sha256(dest.read_bytes()).hexdigest()
dest.with_suffix(".zip.sha256").write_text(digest+"  "+dest.name+"\n", encoding="utf8")
print(dest.name, dest.stat().st_size, digest)

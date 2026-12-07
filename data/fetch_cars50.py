"""将从 Mendeley Data 下载的 CaRS-50 V1 ZIP 导入 data/cars50/。"""

import argparse
from pathlib import Path, PurePosixPath
import re
import zipfile


SOURCE = "https://data.mendeley.com/datasets/kwr9s5c4nk/1"
DESTINATION = Path(__file__).resolve().parent / "cars50"


def read_xml_files(archive_path):
    files = {}
    with zipfile.ZipFile(archive_path) as archive:
        for member in archive.infolist():
            name = PurePosixPath(member.filename.replace("\\", "/")).name
            if member.is_dir() or not re.fullmatch(r"text[0-9]{3}\.xml", name):
                continue
            if name in files:
                raise ValueError(f"ZIP 中存在重复文件 {name}")
            data = archive.read(member)
            if b"<fulltextID>" not in data or b"<sentence>" not in data:
                raise ValueError(f"{name} 缺少 CaRS-50 的文档或句子标签")
            files[name] = data
    if len(files) != 50:
        raise ValueError(f"需要 50 个 CaRS-50 XML，ZIP 中找到 {len(files)} 个")
    return files


def main():
    parser = argparse.ArgumentParser(
        description=f"请在 {SOURCE} 选择 Download All，然后传入保存的 ZIP 路径。"
    )
    parser.add_argument("archive", type=Path, help="CaRS-50 V1 ZIP 文件路径")
    args = parser.parse_args()

    try:
        files = read_xml_files(args.archive)
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        parser.exit(1, f"导入失败：{error}\n")
    DESTINATION.mkdir(exist_ok=True)
    for name, data in sorted(files.items()):
        (DESTINATION / name).write_bytes(data)
    print(f"已导入 {len(files)} 个 XML 至 {DESTINATION}")


if __name__ == "__main__":
    main()

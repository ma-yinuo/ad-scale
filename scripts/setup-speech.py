#!/usr/bin/env python3
"""语音功能一键初始化脚本（语音播报 TTS + 语音识别 STT）。

克隆仓库后运行本脚本，即可准备好本地运行语音功能所需的虚拟环境、依赖与模型：

    python scripts/setup-speech.py

步骤：
    1. [TTS] 创建 tools/speech-venv（建议 Python 3.11）并安装
       prototypes/speech-broadcast/requirements.txt；
    2. [TTS] 下载 Piper 中文模型 zh_CN-huayan-medium 与 g2pW 中文音素资源到
       prototypes/speech-broadcast/models/，并预缓存 bert-base-chinese 分词器；
    3. [STT] 创建 tools/speech-stt-venv（Python 3.10+）并安装
       services/speech-stt/requirements.txt；
    4. [STT] 下载 faster-whisper large-v2 到
       services/speech-stt/models/faster-whisper-large-v2/；
    5. [可选] --prewarm 预生成固定题目音频到 prototypes/speech-broadcast/audio/。

说明：
    - 模型权重体积大，不入库（已在 .gitignore 中忽略）；脚本可重复执行，
      已存在且非空的文件默认跳过，--force 重新下载。
    - 下载优先使用 hf-mirror.com 镜像，失败后回退 huggingface.co。
    - 两个服务依赖不同，分别使用独立虚拟环境，互不干扰。
    - 依赖安装默认走当前 pip 配置（可设置 PIP_INDEX_URL 使用国内源）。

常用参数：
    python scripts/setup-speech.py --help
    python scripts/setup-speech.py --skip-deps          # 只下模型
    python scripts/setup-speech.py --skip-models        # 只装依赖
    python scripts/setup-speech.py --prewarm            # 同时预生成固定题目音频
    python scripts/setup-speech.py --tts-python "C:/Python311/python.exe"
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='backslashreplace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='backslashreplace')

ROOT = Path(__file__).resolve().parents[1]
TTS_DIR = ROOT / 'prototypes' / 'speech-broadcast'
STT_DIR = ROOT / 'services' / 'speech-stt'
TTS_MODELS = TTS_DIR / 'models'
G2PW_DIR = TTS_MODELS / 'g2pW'
STT_MODEL_DIR = STT_DIR / 'models' / 'faster-whisper-large-v2'

TTS_VENV = ROOT / 'tools' / 'speech-venv'
STT_VENV = ROOT / 'tools' / 'speech-stt-venv'

HF_MIRROR = 'https://hf-mirror.com'
HF_ORIGIN = 'https://huggingface.co'
PIPER_FILES = ('zh_CN-huayan-medium.onnx', 'zh_CN-huayan-medium.onnx.json')
PIPER_REPO_PATH = 'rhasspy/piper-voices/resolve/main/zh/zh_CN/huayan/medium'
G2PW_URL_PATH = (
    'datasets/rhasspy/piper-checkpoints/resolve/main/zh/zh_CN/_resources/g2pw.tar.gz'
)
G2PW_LOOKUP_FILES = (
    'bopomofo_to_pinyin_wo_tune_dict.json',
    'char_bopomofo_dict.json',
    'bert-base-chinese_s2t_dict.txt',
)
STT_REPO_ID = 'Systran/faster-whisper-large-v2'
TOKENIZER_NAME = 'bert-base-chinese'
USER_AGENT = 'ad-scale-setup-speech/1.0'


def log(message: str) -> None:
    print(f'[setup-speech] {message}', flush=True)


def run(cmd: list[str], cwd: Path | None = None, env: dict | None = None) -> None:
    log('$ ' + ' '.join(str(part) for part in cmd))
    subprocess.run(
        [str(part) for part in cmd],
        cwd=str(cwd) if cwd else None,
        env=env,
        check=True,
    )


def capture(cmd: list[str], cwd: Path | None = None, env: dict | None = None) -> str:
    result = subprocess.run(
        [str(part) for part in cmd],
        cwd=str(cwd) if cwd else None,
        env=env,
        check=True,
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
    )
    return (result.stdout or '').strip()


def venv_python(venv: Path) -> Path:
    if os.name == 'nt':
        return venv / 'Scripts' / 'python.exe'
    return venv / 'bin' / 'python'


def ensure_venv(venv: Path, python_exe: str, label: str) -> Path:
    python = venv_python(venv)
    if python.is_file():
        log(f'{label} 虚拟环境已存在：{venv}')
        return python
    log(f'创建 {label} 虚拟环境：{venv}（解释器 {python_exe}）')
    venv.parent.mkdir(parents=True, exist_ok=True)
    run([python_exe, '-m', 'venv', venv])
    if not python.is_file():
        raise SystemExit(f'虚拟环境创建失败：{python} 不存在')
    return python


def check_tts_python(python_exe: str) -> None:
    try:
        version = capture([python_exe, '-c', 'import sys; print("%d.%d" % sys.version_info[:2])'])
    except Exception:  # noqa: BLE001
        return
    if version != '3.11':
        log(
            f'提示：语音播报（Piper）在 Python 3.11 上验证；当前解释器为 {version}，'
            '如安装 piper-tts 失败可改用 --tts-python 指定 Python 3.11。'
        )


def pip_install(python: Path, args: list[str]) -> None:
    run([python, '-m', 'pip', 'install', '--disable-pip-version-check', *args])


def download_with_mirrors(relative_path: str, dest: Path, force: bool) -> None:
    if dest.is_file() and dest.stat().st_size > 0 and not force:
        log(f'已存在，跳过下载：{dest}')
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []
    for base in (HF_MIRROR, HF_ORIGIN):
        url = f'{base}/{relative_path}'
        tmp = dest.with_suffix(dest.suffix + '.part')
        try:
            log(f'下载 {url} -> {dest}')
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                total = int(response.headers.get('Content-Length') or 0)
                received = 0
                last_report = time.monotonic()
                with open(tmp, 'wb') as handle:
                    while True:
                        chunk = response.read(1024 * 256)
                        if not chunk:
                            break
                        handle.write(chunk)
                        received += len(chunk)
                        now = time.monotonic()
                        if now - last_report >= 2:
                            last_report = now
                            if total:
                                log(f'  {received / 1048576:.1f}/{total / 1048576:.1f} MB')
                            else:
                                log(f'  {received / 1048576:.1f} MB')
            if received <= 0:
                raise OSError('下载内容为空')
            tmp.replace(dest)
            log(f'完成：{dest}（{dest.stat().st_size / 1048576:.1f} MB）')
            return
        except Exception as exc:  # noqa: BLE001
            errors.append(f'{url}: {type(exc).__name__}: {exc}')
            try:
                tmp.unlink()
            except OSError:
                pass
    raise SystemExit('下载失败：\n  ' + '\n  '.join(errors))


def copy_g2pw_tables(g2pw_python: Path, force: bool) -> None:
    missing = [
        name for name in G2PW_LOOKUP_FILES
        if force or not (G2PW_DIR / name).is_file()
    ]
    if not missing:
        log('g2pW 查找表已存在，跳过')
        return
    try:
        pip_install(g2pw_python, ['--no-deps', 'g2pW'])
    except subprocess.CalledProcessError:
        log('警告：pip 安装 g2pW 失败，无法自动复制 3 个查找表；请按 README 手动复制。')
        return
    try:
        package_dir = Path(
            capture(
                [
                    g2pw_python,
                    '-c',
                    'import importlib.util, pathlib; '
                    "spec = importlib.util.find_spec('g2pw'); "
                    "print(pathlib.Path(spec.submodule_search_locations[0]) if spec else '')",
                ]
            )
        )
    except subprocess.CalledProcessError:
        package_dir = Path('')
    copied = 0
    for name in G2PW_LOOKUP_FILES:
        source = package_dir / name if str(package_dir) else None
        if source and source.is_file():
            G2PW_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, G2PW_DIR / name)
            copied += 1
        else:
            log(f'警告：未在 g2pW 包中找到 {name}')
    if copied:
        log(f'已复制 g2pW 查找表 {copied}/{len(G2PW_LOOKUP_FILES)} 个到 {G2PW_DIR}')


def setup_tts_models(tts_python: Path, force: bool) -> None:
    log('准备 Piper 中文模型（zh_CN-huayan-medium）')
    for name in PIPER_FILES:
        download_with_mirrors(
            f'{PIPER_REPO_PATH}/{name}', TTS_MODELS / name, force
        )
    log('准备 g2pW 中文音素资源')
    g2pw_ready = (G2PW_DIR / 'g2pw.onnx').is_file() and (
        G2PW_DIR / 'config.py'
    ).is_file()
    if g2pw_ready and not force:
        log(f'已存在，跳过解压：{G2PW_DIR}')
    else:
        with tempfile.TemporaryDirectory(prefix='g2pw-') as temp:
            temp_dir = Path(temp)
            tar_path = temp_dir / 'g2pw.tar.gz'
            download_with_mirrors(G2PW_URL_PATH, tar_path, force=True)
            extract_dir = temp_dir / 'extract'
            extract_dir.mkdir()
            log(f'解压 {tar_path.name}')
            with tarfile.open(tar_path, 'r:gz') as archive:
                archive.extractall(extract_dir)
            candidates = list(extract_dir.rglob('g2pw.onnx'))
            source_dir = candidates[0].parent if candidates else extract_dir
            G2PW_DIR.mkdir(parents=True, exist_ok=True)
            for item in source_dir.iterdir():
                if item.is_file():
                    shutil.copy2(item, G2PW_DIR / item.name)
            log(f'已解压到 {G2PW_DIR}')
    copy_g2pw_tables(tts_python, force)
    cache_tokenizer(tts_python)


def cache_tokenizer(tts_python: Path) -> None:
    """预缓存 bert-base-chinese 分词器，供 Piper 中文音素转换离线使用。"""
    script = (
        'from transformers import BertTokenizer; '
        f'BertTokenizer.from_pretrained({TOKENIZER_NAME!r}); '
        'print("tokenizer ok")'
    )
    for base in (HF_MIRROR, HF_ORIGIN):
        env = os.environ.copy()
        env['HF_ENDPOINT'] = base
        try:
            log(f'预缓存分词器 {TOKENIZER_NAME}（{base}）')
            capture([tts_python, '-c', script], env=env)
            log('分词器缓存完成')
            return
        except subprocess.CalledProcessError as exc:
            log(f'警告：分词器缓存失败（{base}）：{exc}')
    log('提示：跳过分词器预缓存；首次离线使用 Piper 前需联网下载一次。')


def setup_stt_model(stt_python: Path, force: bool) -> None:
    log('准备 faster-whisper large-v2 模型')
    model_bin = STT_MODEL_DIR / 'model.bin'
    if model_bin.is_file() and not force:
        log(f'已存在，跳过下载：{STT_MODEL_DIR}')
        return
    if force:
        if STT_MODEL_DIR.is_symlink() or STT_MODEL_DIR.is_file():
            STT_MODEL_DIR.unlink()
        elif STT_MODEL_DIR.exists():
            shutil.rmtree(STT_MODEL_DIR)
    STT_MODEL_DIR.parent.mkdir(parents=True, exist_ok=True)
    script = (
        'import sys; '
        'from huggingface_hub import snapshot_download; '
        f'snapshot_download(repo_id={STT_REPO_ID!r}, local_dir=sys.argv[1])'
    )
    errors: list[str] = []
    for base in (HF_MIRROR, HF_ORIGIN):
        env = os.environ.copy()
        env['HF_ENDPOINT'] = base
        try:
            log(f'下载 {STT_REPO_ID} -> {STT_MODEL_DIR}（{base}）')
            run([stt_python, '-c', script, STT_MODEL_DIR], env=env)
            if model_bin.is_file():
                log(f'完成：{STT_MODEL_DIR}')
                return
            errors.append(f'{base}: 下载完成但缺少 model.bin')
        except subprocess.CalledProcessError as exc:
            errors.append(f'{base}: 退出码 {exc.returncode}')
    raise SystemExit('下载 faster-whisper 模型失败：\n  ' + '\n  '.join(errors))


def main() -> None:
    parser = argparse.ArgumentParser(
        description='语音功能一键初始化：虚拟环境、依赖、模型与可选预生成音频',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument(
        '--tts-python',
        default=sys.executable,
        help='创建 TTS 虚拟环境用的 Python（建议 3.11，默认当前解释器）',
    )
    parser.add_argument(
        '--stt-python',
        default=sys.executable,
        help='创建 STT 虚拟环境用的 Python（3.10+，默认当前解释器）',
    )
    parser.add_argument('--skip-deps', action='store_true', help='跳过虚拟环境与 pip 安装')
    parser.add_argument('--skip-models', action='store_true', help='跳过模型下载')
    parser.add_argument('--prewarm', action='store_true', help='预生成固定题目音频')
    parser.add_argument('--force', action='store_true', help='重新下载已存在的模型文件')
    args = parser.parse_args()

    log(f'仓库根目录：{ROOT}')
    tts_python = venv_python(TTS_VENV)
    stt_python = venv_python(STT_VENV)

    if not args.skip_deps:
        check_tts_python(args.tts_python)
        tts_python = ensure_venv(TTS_VENV, args.tts_python, 'TTS')
        log('安装语音播报（TTS）依赖')
        pip_install(tts_python, ['-r', str(TTS_DIR / 'requirements.txt')])
        stt_python = ensure_venv(STT_VENV, args.stt_python, 'STT')
        log('安装语音识别（STT）依赖')
        pip_install(stt_python, ['-r', str(STT_DIR / 'requirements.txt')])
    else:
        for label, path in (('TTS', tts_python), ('STT', stt_python)):
            if not path.is_file():
                log(f'提示：{label} 虚拟环境不存在（{path}），模型相关步骤可能跳过。')

    if not args.skip_models:
        if tts_python.is_file():
            setup_tts_models(tts_python, args.force)
        else:
            log('未找到 TTS 虚拟环境 Python，跳过 TTS 模型准备（可先运行不带 --skip-deps）')
        if stt_python.is_file():
            setup_stt_model(stt_python, args.force)
        else:
            log('未找到 STT 虚拟环境 Python，跳过 STT 模型准备（可先运行不带 --skip-deps）')

    if args.prewarm:
        if not tts_python.is_file():
            log('未找到 TTS 虚拟环境，跳过预生成固定题目音频')
        else:
            log('预生成固定题目音频（已存在的会跳过）')
            run(
                [
                    tts_python,
                    TTS_DIR / 'prewarm.py',
                    '--texts',
                    'texts.json',
                    '--out',
                    'audio',
                    '--voice',
                    'zh-CN-XiaoxiaoNeural',
                ],
                cwd=TTS_DIR,
            )

    log('初始化完成。启动方式（分别在终端运行）：')
    log(f'  1) 语音播报 TTS：{tts_python} prototypes/speech-broadcast/server.py --port 8787')
    log(f'  2) 语音识别 STT：{stt_python} services/speech-stt/server.py')
    log('  3) 前端演示/开发：cd frontend && node tests/t019-demo.mjs（或 npm run dev）')
    log('  4) 端到端检查：python frontend/tests/mmse-stt-check.py')
    log('                  python frontend/tests/speech-broadcast-check.py')


if __name__ == '__main__':
    main()

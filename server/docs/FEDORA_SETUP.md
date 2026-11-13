# Fedora 44 Setup Guide

## System packages
```bash
sudo dnf install -y python3 python3-pip nodejs npm cargo rustc webkit2gtk4.1-devel openssl-devel
```

## Python backend
```bash
cd server
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run backend
```bash
./scripts/start_backend.sh
```

## Desktop app
Requires Tauri prerequisites. Do not reinstall NVIDIA drivers unless verified.
```bash
cd NEXUSTRADE
npm install
npm run tauri dev
```

## NVIDIA runtime verification
```bash
nvidia-smi
```
Do not install CUDA toolkit unless nvcc is required by a verified component.

## Android prerequisites
Install Android Studio and SDK separately. Not included in this repo.

## Known limitations
- Ollama not installed; AI disabled by default.
- Mock data only; no live market data.
- Paper trading only; no real orders.
```
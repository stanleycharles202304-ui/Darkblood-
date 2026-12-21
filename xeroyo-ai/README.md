# Xeroyo AI

![Xeroyo](avatar.svg)

Xeroyo is a free AI chat assistant. You don't need an account, an API key or a subscription.
Its "brain" is an open-source language model that runs **on your own device**.

![Screenshot](screenshot.png)

## What it can do
Chat, answer questions, explain things, write stories, essays and poems, brainstorm, translate,
do math, and write and debug code.

## How to run it
1. Open `index.html` in **desktop Chrome or Edge** (they support WebGPU). You can also host this folder on GitHub Pages.
2. Click **Wake Xeroyo**. The first time, it downloads the model (about 1–5 GB, depending on the one you pick). After that it loads from cache.
3. Start chatting.

### Brains you can choose (⚙ Settings)
| Model | Size | Best for |
|---|---|---|
| Llama 3.2 3B (default) | ≈2 GB | everyday chat |
| Qwen 2.5 7B | ≈5 GB | smartest; needs a good GPU |
| Qwen 2.5 Coder 7B | ≈5 GB | programming |
| Phi 3.5 mini | ≈2.5 GB | reasoning |
| Llama 3.2 1B | ≈0.9 GB | phones and weak PCs |

### Bigger brain with Ollama (optional, still free)
1. Install [Ollama](https://ollama.com) and run `ollama pull llama3.1`. Any model works.
2. Start it so the page is allowed to reach it: `OLLAMA_ORIGINS=* ollama serve`
3. In Settings, set Brain to **Ollama**, then click **Wake Xeroyo**.

You can also rewrite Xeroyo's personality in Settings. Your settings are saved in your browser.

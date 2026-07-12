# Aura - Local Voice AI Agent 🎙️🤖

Aura is a beautiful, highly capable local Voice AI Assistant designed to run directly on your machine. Using Aura, you can easily delegate day-to-day tasks (to-do management, writing notes, running system diagnostics, web searches) through conversational voice commands or standard text inputs.

## 🌟 Key Features

1. **Local Speech & Audio Integration**:
   - Uses Web Speech APIs (**SpeechRecognition** & **SpeechSynthesis**) directly from your browser.
   - Zero complex OS-level audio driver configurations required.
   - Elegant dark neon glassmorphism UI with a smooth harmonic waveform canvas visualizer.
   - **Hands-Free Mode**: Continuous listing option that automatically resumes listening once Aura is done responding.

2. **Powerhouse Local Skills**:
   - 📅 **Date & Time Assistant**: Keeps track of local current date/time instantly.
   - 📝 **Local File & Notes Manager**: Write, append, list, and read local markdown files (`.md` or `.txt`) inside the workspace directory.
   - ✅ **To-Do List Manager**: Track, complete, delete, and list tasks with due dates.
   - 🔍 **Real-time Web Searcher**: Queries DuckDuckGo and aggregates snippets without tracking.
   - 💻 **System Metrics Diagnostics**: Securely run allowed status queries (like `uptime`, `df -h`, `free -m`, `uname -a`) to fetch system load or space.

3. **Hybrid Model Support**:
   - **Ollama (Fully Local & Private)**: Hook up models like `llama3`, `mistral`, or any local LLM.
   - **OpenAI (Cloud)**: Seamlessly toggle and run cloud-based OpenAI models (`gpt-4o-mini`, etc.) by inputting your API key in the settings sidebar.

---

## 🛠️ System Architecture

```
                       ┌─────────────────────────┐
                       │   Vanilla JS Frontend   │ (Web Speech API STT/TTS)
                       └────────────┬────────────┘
                                    │
                         HTTP REST  │  JSON Payloads
                                    ▼
                       ┌─────────────────────────┐
                       │     FastAPI Backend     │ (Runs on http://localhost:8000)
                       └────────────┬────────────┘
                                    │
         ┌──────────────────────────┼──────────────────────────┐
         ▼                          ▼                          ▼
┌─────────────────┐        ┌─────────────────┐        ┌─────────────────┐
│  Ollama / OpenAI│        │   Local Tools   │        │ Local Storage   │
│   Reasoning     │        │ (Search, Sys)   │        │ (Notes & Tasks) │
└─────────────────┘        └─────────────────┘        └─────────────────┘
```

---

## 🚀 Getting Started

### 1. Installation

Ensure you have **Python 3.10+** installed. Clone this repository, and inside the root directory run:

```bash
pip install -r backend/requirements.txt
```

### 2. Launching the Backend

Launch the FastAPI server by executing:

```bash
python3 -m uvicorn backend.main:app --reload --port 8000
```

The terminal will print:
`INFO:     Uvicorn running on http://127.0.0.1:8000`

### 3. Accessing the Application

Open your browser (Chrome or Edge are highly recommended for the best Speech API compatibility) and go to:

👉 **[http://127.0.0.1:8000](http://127.0.0.1:8000)**

---

## 🎙️ Sample Voice Commands

Try telling or typing some of the following commands to Aura:

* **General**:
  * *"Hi Aura, how are you today?"*
  * *"What is the current time and date?"*
* **Tasks & Todo**:
  * *"Add buy fresh groceries to my todo list"*
  * *"Show me all pending tasks on my list"*
  * *"Complete task number 1"*
* **Notes**:
  * *"Write a note named journal.md with content: Had a productive day coding Aura today!"*
  * *"Append We also setup local unit testing to the note journal.md"*
  * *"Read the note named journal.md"*
  * *"List all notes"*
* **Web Search**:
  * *"Search the web for what is the latest version of Python"*
* **Diagnostics**:
  * *"Tell me my system uptime"*

---

## 🧪 Testing the Agent

Run the pytest unit tests to verify backend routines:

```bash
python3 -m pytest tests/test_agent.py
```

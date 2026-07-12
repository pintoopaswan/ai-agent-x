import json
import datetime
import os
import subprocess
from typing import Dict, List, Any
from duckduckgo_search import DDGS
from backend.config import NOTES_DIR, TASKS_FILE

# --- TASK MANAGER TOOLS ---
def load_tasks() -> List[Dict[str, Any]]:
    """Loads tasks from the local tasks file."""
    if not TASKS_FILE.exists():
        return []
    try:
        with open(TASKS_FILE, "r") as f:
            return json.load(f)
    except Exception:
        return []

def save_tasks(tasks: List[Dict[str, Any]]):
    """Saves tasks list to the local tasks file."""
    with open(TASKS_FILE, "w") as f:
        json.dump(tasks, f, indent=2)

def add_todo_item(title: str, due_date: str = None) -> str:
    """Adds a item to the local to-do list."""
    tasks = load_tasks()
    task_id = len(tasks) + 1
    new_task = {
        "id": task_id,
        "title": title,
        "completed": False,
        "due_date": due_date,
        "created_at": str(datetime.date.today())
    }
    tasks.append(new_task)
    save_tasks(tasks)
    return f"Task '{title}' successfully added with ID: {task_id}."

def list_todo_items(status: str = "all") -> str:
    """Lists current to-do items. Optional status can be 'all', 'pending', or 'completed'."""
    tasks = load_tasks()
    if not tasks:
        return "Your to-do list is empty."

    filtered = []
    for t in tasks:
        if status == "pending" and t["completed"]:
            continue
        if status == "completed" and not t["completed"]:
            continue
        filtered.append(t)

    if not filtered:
        return f"No tasks found with status '{status}'."

    output = []
    for t in filtered:
        status_symbol = "[x]" if t["completed"] else "[ ]"
        due = f" (Due: {t['due_date']})" if t.get("due_date") else ""
        output.append(f"{t['id']}. {status_symbol} {t['title']}{due}")
    return "\n".join(output)

def complete_todo_item(task_id: int) -> str:
    """Marks a task as completed."""
    tasks = load_tasks()
    for t in tasks:
        if t["id"] == task_id:
            t["completed"] = True
            save_tasks(tasks)
            return f"Task {task_id} marked as completed."
    return f"Task with ID {task_id} not found."

def delete_todo_item(task_id: int) -> str:
    """Deletes a task from the to-do list."""
    tasks = load_tasks()
    original_len = len(tasks)
    tasks = [t for t in tasks if t["id"] != task_id]
    if len(tasks) < original_len:
        save_tasks(tasks)
        return f"Task {task_id} has been deleted."
    return f"Task with ID {task_id} not found."


# --- NOTES & LOCAL FILES MANAGER ---
def write_note(filename: str, content: str) -> str:
    """Writes a local note to a file. Filename should have a suffix like '.txt' or '.md'."""
    if not filename.endswith((".txt", ".md")):
        filename += ".md"
    file_path = NOTES_DIR / filename
    with open(file_path, "w") as f:
        f.write(content)
    return f"Successfully saved note to {filename}."

def append_to_note(filename: str, content: str) -> str:
    """Appends content to an existing local note file."""
    if not filename.endswith((".txt", ".md")):
        filename += ".md"
    file_path = NOTES_DIR / filename
    with open(file_path, "a") as f:
        f.write("\n" + content)
    return f"Successfully appended content to {filename}."

def read_note(filename: str) -> str:
    """Reads the contents of a local note."""
    if not filename.endswith((".txt", ".md")):
        filename += ".md"
    file_path = NOTES_DIR / filename
    if not file_path.exists():
        return f"Note {filename} does not exist."
    with open(file_path, "r") as f:
        return f.read()

def list_notes() -> str:
    """Lists all local notes and text files."""
    notes = [f.name for f in NOTES_DIR.glob("*") if f.is_file()]
    if not notes:
        return "No local notes found."
    return "Local Notes:\n" + "\n".join(f"- {n}" for n in notes)


# --- WEB SEARCH TOOL ---
def search_web(query: str) -> str:
    """Searches the web via DuckDuckGo and returns key snippets."""
    try:
        with DDGS() as ddgs:
            results = list(ddgs.text(query, max_results=4))
            if not results:
                return "No search results found."
            output = []
            for r in results:
                output.append(f"Title: {r.get('title')}\nLink: {r.get('href')}\nSnippet: {r.get('body')}\n")
            return "\n".join(output)
    except Exception as e:
        return f"Search error occurred: {str(e)}"


# --- DATE & TIME TOOL ---
def get_current_datetime() -> str:
    """Returns current system date and time."""
    now = datetime.datetime.now()
    return f"Current date and time is: {now.strftime('%A, %B %d, %Y - %I:%M %p')}"


# --- SYSTEM/SHELL COMMAND DIAGNOSTICS ---
def run_diagnostic_cmd(cmd: str) -> str:
    """Safely runs simple informational shell commands (e.g. 'df -h', 'uptime', 'uname -a') to return host metrics."""
    allowed_commands = ["df -h", "uptime", "uname -a", "free -m", "whoami"]
    if cmd not in allowed_commands:
        return f"Security restriction: Command '{cmd}' is not allowed. Supported diagnostic commands are: {', '.join(allowed_commands)}"
    try:
        res = subprocess.run(cmd, shell=True, text=True, capture_output=True, timeout=5)
        if res.returncode == 0:
            return res.stdout
        else:
            return f"Error executing command: {res.stderr}"
    except Exception as e:
        return f"Exception executing command: {str(e)}"


# --- MAP TOOL NAMES TO FUNCTIONS ---
TOOLS_MAP = {
    "add_todo_item": add_todo_item,
    "list_todo_items": list_todo_items,
    "complete_todo_item": complete_todo_item,
    "delete_todo_item": delete_todo_item,
    "write_note": write_note,
    "append_to_note": append_to_note,
    "read_note": read_note,
    "list_notes": list_notes,
    "search_web": search_web,
    "get_current_datetime": get_current_datetime,
    "run_diagnostic_cmd": run_diagnostic_cmd
}

TOOLS_METADATA = [
    {
        "name": "add_todo_item",
        "description": "Adds a task/item to the to-do list.",
        "parameters": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "The title or action description of the task."},
                "due_date": {"type": "string", "description": "Optional due date (e.g. YYYY-MM-DD or today)."}
            },
            "required": ["title"]
        }
    },
    {
        "name": "list_todo_items",
        "description": "Lists current to-do items.",
        "parameters": {
            "type": "object",
            "properties": {
                "status": {"type": "string", "enum": ["all", "pending", "completed"], "description": "Filter task status."}
            }
        }
    },
    {
        "name": "complete_todo_item",
        "description": "Marks a specific task ID as completed.",
        "parameters": {
            "type": "object",
            "properties": {
                "task_id": {"type": "integer", "description": "The numeric ID of the task to complete."}
            },
            "required": ["task_id"]
        }
    },
    {
        "name": "delete_todo_item",
        "description": "Deletes a specific task ID from the to-do list.",
        "parameters": {
            "type": "object",
            "properties": {
                "task_id": {"type": "integer", "description": "The numeric ID of the task to delete."}
            },
            "required": ["task_id"]
        }
    },
    {
        "name": "write_note",
        "description": "Creates a new note/file with content.",
        "parameters": {
            "type": "object",
            "properties": {
                "filename": {"type": "string", "description": "Name of the note file (e.g. ideas.md, journal.txt)."},
                "content": {"type": "string", "description": "Content body to write to the note."}
            },
            "required": ["filename", "content"]
        }
    },
    {
        "name": "append_to_note",
        "description": "Appends content/text to an existing note file.",
        "parameters": {
            "type": "object",
            "properties": {
                "filename": {"type": "string", "description": "Name of the note file."},
                "content": {"type": "string", "description": "Content body to append."}
            },
            "required": ["filename", "content"]
        }
    },
    {
        "name": "read_note",
        "description": "Reads the entire content of a specific note file.",
        "parameters": {
            "type": "object",
            "properties": {
                "filename": {"type": "string", "description": "Name of the note file to read."}
            },
            "required": ["filename"]
        }
    },
    {
        "name": "list_notes",
        "description": "Lists all notes stored locally.",
        "parameters": {"type": "object", "properties": {}}
    },
    {
        "name": "search_web",
        "description": "Searches Google/DuckDuckGo for a query.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "The query string to search for."}
            },
            "required": ["query"]
        }
    },
    {
        "name": "get_current_datetime",
        "description": "Returns current date and time.",
        "parameters": {"type": "object", "properties": {}}
    },
    {
        "name": "run_diagnostic_cmd",
        "description": "Runs basic host diagnostics command. Allowed commands: 'df -h', 'uptime', 'uname -a', 'free -m', 'whoami'.",
        "parameters": {
            "type": "object",
            "properties": {
                "cmd": {"type": "string", "description": "The command line string."}
            },
            "required": ["cmd"]
        }
    }
]

import json
import pytest
from unittest.mock import patch, MagicMock
from backend.tools import (
    add_todo_item,
    list_todo_items,
    complete_todo_item,
    delete_todo_item,
    write_note,
    read_note,
    list_notes,
    get_current_datetime,
    run_diagnostic_cmd,
    load_tasks,
    save_tasks,
    TASKS_FILE,
    NOTES_DIR
)
from backend.agent import parse_json_response, generate_tools_documentation, run_agent_turn

@pytest.fixture(autouse=True)
def setup_test_env(tmp_path):
    """Sets up a clean temporary environment for note and task tools."""
    # Patch NOTES_DIR and TASKS_FILE path config to write to pytest tmp folder
    notes_temp = tmp_path / "notes"
    notes_temp.mkdir()
    tasks_temp = tmp_path / "tasks.json"

    with patch("backend.tools.NOTES_DIR", notes_temp), \
         patch("backend.tools.TASKS_FILE", tasks_temp), \
         patch("backend.config.NOTES_DIR", notes_temp), \
         patch("backend.config.TASKS_FILE", tasks_temp):
        yield

def test_todo_items():
    # 1. Initial State
    assert "Your to-do list is empty." in list_todo_items()

    # 2. Add item
    res = add_todo_item("Buy organic milk", "2026-10-15")
    assert "Buy organic milk" in res
    assert "ID: 1" in res

    # 3. List pending item
    list_res = list_todo_items("pending")
    assert "1. [ ] Buy organic milk (Due: 2026-10-15)" in list_res

    # 4. Mark item complete
    comp_res = complete_todo_item(1)
    assert "marked as completed" in comp_res

    # 5. List completed item
    comp_list_res = list_todo_items("completed")
    assert "1. [x] Buy organic milk" in comp_list_res

    # 6. Delete item
    del_res = delete_todo_item(1)
    assert "has been deleted" in del_res
    assert "Your to-do list is empty." in list_todo_items()

def test_notes_management():
    # 1. Initially empty
    assert "No local notes found." in list_notes()

    # 2. Write note
    res = write_note("meeting.md", "Discuss architecture specs.")
    assert "Successfully saved note" in res

    # 3. Read note
    content = read_note("meeting.md")
    assert "Discuss architecture specs." in content

    # 4. List notes
    note_list = list_notes()
    assert "meeting.md" in note_list

def test_get_current_datetime():
    dt = get_current_datetime()
    assert "Current date and time is" in dt

def test_run_diagnostic_cmd():
    # Allowed command
    res = run_diagnostic_cmd("uptime")
    assert res is not None

    # Disallowed command
    disallowed_res = run_diagnostic_cmd("rm -rf /")
    assert "Security restriction" in disallowed_res

def test_parse_json_response():
    # Clean JSON
    raw_json = '{"thought": "test-thought", "tool_calls": null, "response": "Hello"}'
    parsed = parse_json_response(raw_json)
    assert parsed["thought"] == "test-thought"
    assert parsed["response"] == "Hello"

    # Embedded JSON block
    raw_md_json = '```json\n{"thought": "test-md", "tool_calls": [], "response": "Hi"}\n```'
    parsed_md = parse_json_response(raw_md_json)
    assert parsed_md["thought"] == "test-md"
    assert parsed_md["response"] == "Hi"

def test_generate_tools_documentation():
    docs = generate_tools_documentation()
    assert "add_todo_item" in docs
    assert "write_note" in docs
    assert "search_web" in docs
